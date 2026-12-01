-- =====================================================================
-- via-scheduler: 여러 캘린더 (커플 / 그룹, D-day 선택)
-- ---------------------------------------------------------------------
-- 바뀌는 것
--   1) spaces 에 이름, 종류(couple/group), D-day 사용 여부 추가
--   2) space_members: 누가 어떤 캘린더에 속하는지 + 캘린더별 내 색상
--      (지금까지는 profiles.space_id 하나뿐이라 캘린더를 하나만 가질 수 있었음)
--   3) events.participant_ids: 그룹 캘린더 일정에 참여하는 사람들 (null = 모두)
--   4) 보안 규칙(RLS)을 "내가 멤버인 캘린더"로 변경
--   5) 새 RPC: create_space / join_space
--
-- 기존 데이터: 지금 커플 공간은 kind='couple' 로, 두 사람은 space_members 로 옮겨집니다.
-- 여러 번 실행해도 안전하게 작성했습니다 (if not exists / on conflict).
-- Supabase 대시보드 > SQL Editor 에 그대로 붙여 넣고 실행하세요.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) spaces
-- ---------------------------------------------------------------------
alter table public.spaces add column if not exists name text;
alter table public.spaces add column if not exists kind text not null default 'couple';
alter table public.spaces add column if not exists dday_enabled boolean not null default true;
alter table public.spaces add column if not exists created_by uuid references auth.users (id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'spaces_kind_check') then
    alter table public.spaces add constraint spaces_kind_check check (kind in ('couple', 'group'));
  end if;
end;
$$;

-- 기념일이 없던 공간은 D-day 끔
update public.spaces set dday_enabled = false where anniversary_date is null and dday_enabled;

-- ---------------------------------------------------------------------
-- 2) space_members
-- ---------------------------------------------------------------------
create table if not exists public.space_members (
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  color_hex text not null default '#0A84FF',
  joined_at timestamptz not null default now(),
  primary key (space_id, user_id)
);
create index if not exists space_members_user_id_idx on public.space_members (user_id);
grant select, update, delete on public.space_members to authenticated;

-- 기존 커플 연결을 멤버로 옮김 (프로필 색상을 그 캘린더의 내 색상으로)
insert into public.space_members (space_id, user_id, color_hex, joined_at)
select p.space_id, p.id, coalesce(p.color_hex, '#0A84FF'), coalesce(p.updated_at, now())
  from public.profiles p
 where p.space_id is not null
on conflict (space_id, user_id) do nothing;

-- 기존 공간을 처음 만든 사람 (먼저 들어온 사람으로 추정)
update public.spaces s
   set created_by = m.user_id
  from (
    select distinct on (space_id) space_id, user_id
      from public.space_members
     order by space_id, joined_at
  ) m
 where m.space_id = s.id and s.created_by is null;

-- ---------------------------------------------------------------------
-- 3) events.participant_ids (그룹 캘린더용. 커플 캘린더는 계속 owner_type 사용)
-- ---------------------------------------------------------------------
alter table public.events add column if not exists participant_ids uuid[];

-- ---------------------------------------------------------------------
-- 4) 보안 규칙 헬퍼 (RLS 안에서 space_members 를 다시 RLS 로 막지 않도록 SECURITY DEFINER)
-- ---------------------------------------------------------------------
create or replace function public.is_space_member(p_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from space_members m where m.space_id = p_space_id and m.user_id = auth.uid()
  );
$$;

-- 나와 같은 캘린더에 있는 사람인지
create or replace function public.shares_space_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from space_members a
      join space_members b on b.space_id = a.space_id
     where a.user_id = auth.uid() and b.user_id = p_user_id
  );
$$;

grant execute on function public.is_space_member(uuid) to authenticated;
grant execute on function public.shares_space_with(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5) 보안 규칙 교체 (get_my_space_id 기반 → 멤버십 기반)
-- ---------------------------------------------------------------------
alter table public.space_members enable row level security;

-- events
drop policy if exists "Space members can manage events" on public.events;
drop policy if exists events_member_all on public.events;
create policy events_member_all on public.events
  for all to authenticated
  using (public.is_space_member(space_id))
  with check (public.is_space_member(space_id));

-- event_comments
drop policy if exists "Space members can manage comments" on public.event_comments;
drop policy if exists event_comments_member_all on public.event_comments;
create policy event_comments_member_all on public.event_comments
  for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_comments.event_id and public.is_space_member(e.space_id)))
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.events e where e.id = event_comments.event_id and public.is_space_member(e.space_id))
  );

-- profiles: 나 + 같은 캘린더 사람들만 보기
drop policy if exists "Users can view profiles in same space" on public.profiles;
drop policy if exists profiles_select_shared on public.profiles;
create policy profiles_select_shared on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_space_with(id));

-- spaces: 멤버만 수정 (보기는 기존 "Users can view their space or search by invite code" 유지)
drop policy if exists "Space members can update their space" on public.spaces;
drop policy if exists spaces_member_update on public.spaces;
create policy spaces_member_update on public.spaces
  for update to authenticated
  using (public.is_space_member(id))
  with check (public.is_space_member(id));

-- space_members: 같은 캘린더 멤버 목록 보기, 내 색상 바꾸기, 내가 나가기
-- (참여는 join_space RPC 로만)
drop policy if exists space_members_select on public.space_members;
create policy space_members_select on public.space_members
  for select to authenticated
  using (public.is_space_member(space_id));

drop policy if exists space_members_update_own on public.space_members;
create policy space_members_update_own on public.space_members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists space_members_delete_own on public.space_members;
create policy space_members_delete_own on public.space_members
  for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 6) 새 캘린더 만들기
--   반환: { space_id, invite_code }
-- ---------------------------------------------------------------------
create or replace function public.create_space(
  p_kind text,
  p_name text,
  p_color_hex text,
  p_dday_enabled boolean,
  p_anniversary_date date
)
returns table (space_id uuid, invite_code text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_space_id uuid;
  v_attempt int := 0;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_kind not in ('couple', 'group') then
    raise exception 'INVALID_KIND';
  end if;
  if p_kind = 'group' and v_name is null then
    raise exception 'NAME_REQUIRED';
  end if;
  if p_dday_enabled and p_anniversary_date is null then
    raise exception 'DDAY_DATE_REQUIRED';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_code := generate_invite_code();
    begin
      insert into spaces (invite_code, anniversary_date, name, kind, dday_enabled, created_by)
      values (v_code, p_anniversary_date, v_name, p_kind, coalesce(p_dday_enabled, false), v_uid)
      returning id into v_space_id;
      exit;
    exception when unique_violation then
      if v_attempt >= 10 then
        raise exception 'INVITE_CODE_GENERATION_FAILED';
      end if;
    end;
  end loop;

  insert into space_members (space_id, user_id, color_hex)
  values (v_space_id, v_uid, coalesce(p_color_hex, '#0A84FF'));

  return query select v_space_id, v_code;
end;
$$;

-- ---------------------------------------------------------------------
-- 7) 초대 코드로 참여하기
--   반환: 참여한 space_id
-- ---------------------------------------------------------------------
create or replace function public.join_space(
  p_invite_code text,
  p_color_hex text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_space spaces%rowtype;
  v_member_count int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_space from spaces s where s.invite_code = upper(trim(p_invite_code));
  if v_space.id is null then
    raise exception 'INVALID_INVITE_CODE';
  end if;

  if exists (select 1 from space_members m where m.space_id = v_space.id and m.user_id = v_uid) then
    raise exception 'ALREADY_MEMBER';
  end if;

  select count(*) into v_member_count from space_members m where m.space_id = v_space.id;
  if v_space.kind = 'couple' and v_member_count >= 2 then
    raise exception 'SPACE_FULL';
  end if;
  if v_member_count >= 30 then
    raise exception 'SPACE_FULL';
  end if;

  insert into space_members (space_id, user_id, color_hex)
  values (v_space.id, v_uid, coalesce(p_color_hex, '#0A84FF'));

  return v_space.id;
end;
$$;

revoke all on function public.create_space(text, text, text, boolean, date) from public, anon;
revoke all on function public.join_space(text, text) from public, anon;
grant execute on function public.create_space(text, text, text, boolean, date) to authenticated;
grant execute on function public.join_space(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8) 실시간 반영: 멤버가 들어오거나 나가면 앱에 바로 보이도록
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'space_members'
  ) then
    alter publication supabase_realtime add table public.space_members;
  end if;
end;
$$;
