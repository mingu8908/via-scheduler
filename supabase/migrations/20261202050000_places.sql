-- =====================================================================
-- via-scheduler: 장소 (맛집, 버킷리스트, 직접 만든 리스트)
-- ---------------------------------------------------------------------
-- - 캘린더마다 리스트가 따로 있고, 그 캘린더 멤버 모두가 보고 고칠 수 있음
-- - 기본 리스트 두 개(맛집 food, 버킷리스트 bucket)는 캘린더마다 하나씩 자동으로 생김
-- - 장소: 이름, 주소, 좌표(버킷리스트는 없어도 됨), 메모, 가 봤어요(날짜 + 한 줄)
--
-- 20261202000000_multi_calendars.sql 을 먼저 실행해야 합니다 (is_space_member 사용).
-- Supabase 대시보드 > SQL Editor 에 그대로 붙여 넣고 실행하세요. 여러 번 실행해도 안전합니다.
-- =====================================================================

create table if not exists public.place_lists (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  kind text not null default 'custom' check (kind in ('food', 'bucket', 'custom')),
  -- 기본 리스트(food, bucket)는 앱에서 언어에 맞는 이름으로 보여 줌
  name text check (name is null or char_length(name) between 1 and 20),
  color_hex text not null default '#8E8E93',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 기본 리스트는 캘린더마다 하나씩만
create unique index if not exists place_lists_default_kind_idx
  on public.place_lists (space_id, kind) where kind in ('food', 'bucket');

create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  list_id uuid not null references public.place_lists (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  address text,
  category text,
  lat double precision,
  lng double precision,
  -- 검색으로 저장한 장소의 Google 장소 id (직접 찍은 곳은 null)
  external_id text,
  memo text,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  visited boolean not null default false,
  visited_on date,
  visit_note text,
  visited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((lat is null) = (lng is null))
);

create index if not exists place_lists_space_idx on public.place_lists (space_id);
create index if not exists places_space_idx on public.places (space_id);
create index if not exists places_list_idx on public.places (list_id);

grant select, insert, update, delete on public.place_lists to authenticated;
grant select, insert, update, delete on public.places to authenticated;
alter table public.place_lists enable row level security;
alter table public.places enable row level security;

-- 리스트: 캘린더 멤버 모두
drop policy if exists place_lists_select on public.place_lists;
create policy place_lists_select on public.place_lists
  for select to authenticated using (public.is_space_member(space_id));

drop policy if exists place_lists_insert on public.place_lists;
create policy place_lists_insert on public.place_lists
  for insert to authenticated
  with check (public.is_space_member(space_id) and kind = 'custom' and name is not null);

drop policy if exists place_lists_update on public.place_lists;
create policy place_lists_update on public.place_lists
  for update to authenticated
  using (public.is_space_member(space_id))
  with check (public.is_space_member(space_id));

-- 기본 리스트(맛집, 버킷리스트)는 지울 수 없음
drop policy if exists place_lists_delete on public.place_lists;
create policy place_lists_delete on public.place_lists
  for delete to authenticated using (public.is_space_member(space_id) and kind = 'custom');

-- 장소의 리스트가 같은 캘린더 것인지
create or replace function public.place_list_in_space(p_list_id uuid, p_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.place_lists where id = p_list_id and space_id = p_space_id);
$$;

-- 장소: 캘린더 멤버 모두 (같이 쓰는 위시리스트)
drop policy if exists places_select on public.places;
create policy places_select on public.places
  for select to authenticated using (public.is_space_member(space_id));

drop policy if exists places_insert on public.places;
create policy places_insert on public.places
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.is_space_member(space_id)
    and public.place_list_in_space(list_id, space_id)
  );

drop policy if exists places_update on public.places;
create policy places_update on public.places
  for update to authenticated
  using (public.is_space_member(space_id))
  with check (public.is_space_member(space_id) and public.place_list_in_space(list_id, space_id));

drop policy if exists places_delete on public.places;
create policy places_delete on public.places
  for delete to authenticated using (public.is_space_member(space_id));

-- 기본 리스트 만들기 (앱이 장소 탭을 열 때 부름. 이미 있으면 그대로)
create or replace function public.ensure_place_lists(p_space_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_space_member(p_space_id) then
    raise exception 'NOT_A_MEMBER';
  end if;
  insert into public.place_lists (space_id, kind, color_hex, created_by)
  values (p_space_id, 'food', '#FF9500', auth.uid()), (p_space_id, 'bucket', '#5856D6', auth.uid())
  on conflict (space_id, kind) where kind in ('food', 'bucket') do nothing;
end;
$$;

grant execute on function public.ensure_place_lists(uuid) to authenticated;

-- 실시간 반영
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'place_lists'
  ) then
    alter publication supabase_realtime add table public.place_lists;
  end if;
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'places'
  ) then
    alter publication supabase_realtime add table public.places;
  end if;
end;
$$;
