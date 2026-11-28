-- =====================================================================
-- via-scheduler: 커플 공간 생성/참여 RPC
-- ---------------------------------------------------------------------
-- 왜 필요한가?
--   RLS 정책이 "같은 space_id 사용자끼리만 조회/수정"이기 때문에,
--   아직 space_id 가 없는(null) 사용자는
--     1) 방금 만든 spaces 행을 다시 SELECT 해서 invite_code 를 받을 수 없고
--     2) 상대방이 만든 spaces 행을 invite_code 로 검색할 수도 없습니다.
--   그래서 SECURITY DEFINER 함수로 "공간 생성 + 내 프로필 연결"과
--   "초대 코드로 참여 + 내 프로필 연결"을 서버에서 한 번에 처리합니다.
--
-- Supabase 대시보드 > SQL Editor 에 그대로 붙여 넣고 실행하면 됩니다.
-- =====================================================================

-- 초대 코드 중복 방지 (이미 있으면 건너뜀)
create unique index if not exists spaces_invite_code_key on public.spaces (invite_code);

-- ---------------------------------------------------------------------
-- 6자리 대문자 초대 코드 생성 (헷갈리는 0/O/1/I 제외)
-- ---------------------------------------------------------------------
create or replace function public.generate_invite_code()
returns text
language plpgsql
as $$
declare
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i int;
begin
  for i in 1..6 loop
    result := result || substr(chars, 1 + floor(random() * length(chars))::int, 1);
  end loop;
  return result;
end;
$$;

-- ---------------------------------------------------------------------
-- 새 커플 공간 만들기
--   반환: { space_id, invite_code }
-- ---------------------------------------------------------------------
create or replace function public.create_couple_space(
  p_nickname text,
  p_color_hex text,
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
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if exists (select 1 from profiles p where p.id = v_uid and p.space_id is not null) then
    raise exception 'ALREADY_IN_SPACE';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_code := generate_invite_code();
    begin
      insert into spaces (invite_code, anniversary_date)
      values (v_code, p_anniversary_date)
      returning id into v_space_id;
      exit; -- 성공
    exception when unique_violation then
      if v_attempt >= 10 then
        raise exception 'INVITE_CODE_GENERATION_FAILED';
      end if;
    end;
  end loop;

  update profiles
     set space_id  = v_space_id,
         nickname  = p_nickname,
         color_hex = p_color_hex
   where id = v_uid;

  return query select v_space_id, v_code;
end;
$$;

-- ---------------------------------------------------------------------
-- 초대 코드로 참여하기
--   반환: 참여한 space_id
-- ---------------------------------------------------------------------
create or replace function public.join_couple_space(
  p_invite_code text,
  p_nickname text,
  p_color_hex text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_space_id uuid;
  v_member_count int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if exists (select 1 from profiles p where p.id = v_uid and p.space_id is not null) then
    raise exception 'ALREADY_IN_SPACE';
  end if;

  select s.id into v_space_id
    from spaces s
   where s.invite_code = upper(trim(p_invite_code));

  if v_space_id is null then
    raise exception 'INVALID_INVITE_CODE';
  end if;

  select count(*) into v_member_count from profiles p where p.space_id = v_space_id;
  if v_member_count >= 2 then
    raise exception 'SPACE_FULL';
  end if;

  update profiles
     set space_id  = v_space_id,
         nickname  = p_nickname,
         color_hex = p_color_hex
   where id = v_uid;

  return v_space_id;
end;
$$;

revoke all on function public.create_couple_space(text, text, date) from public, anon;
revoke all on function public.join_couple_space(text, text, text) from public, anon;
grant execute on function public.create_couple_space(text, text, date) to authenticated;
grant execute on function public.join_couple_space(text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- (권장) 내 프로필 행은 space_id 가 없어도 읽을 수 있어야 라우팅 분기가 동작합니다.
-- 이미 비슷한 정책이 있으면 아무 것도 하지 않습니다.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename  = 'profiles'
       and policyname = 'profiles_select_own'
  ) then
    create policy profiles_select_own on public.profiles
      for select to authenticated
      using (id = auth.uid());
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- (선택) 실시간 DELETE 이벤트에 전체 행이 담기도록 설정.
-- 앱은 id 만으로도 삭제를 반영하므로 필수는 아닙니다.
-- ---------------------------------------------------------------------
-- alter table public.events replica identity full;
