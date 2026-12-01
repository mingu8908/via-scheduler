-- =====================================================================
-- via-scheduler: 하루 한 장 (Daily photo)
-- ---------------------------------------------------------------------
-- - 캘린더마다, 사람마다, 하루에 한 장 (사진 + 한 줄 설명)
-- - local_date: 올린 사람이 있는 곳 기준 날짜
-- - 같은 캘린더 멤버는 모두 볼 수 있고, 올리기/바꾸기/지우기는 본인만
-- - 사진 파일은 Storage 의 비공개 버킷 daily-photos 에 저장
--   경로: <space_id>/<user_id>/<파일 이름>.jpg
--
-- 20261202000000_multi_calendars.sql 을 먼저 실행해야 합니다 (is_space_member 사용).
-- Supabase 대시보드 > SQL Editor 에 그대로 붙여 넣고 실행하세요. 여러 번 실행해도 안전합니다.
-- =====================================================================

create table if not exists public.daily_photos (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_date date not null,
  caption text check (caption is null or char_length(caption) <= 100),
  photo_path text not null,
  width int,
  height int,
  time_zone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (space_id, user_id, local_date)
);

create index if not exists daily_photos_space_date_idx on public.daily_photos (space_id, local_date);

grant select, insert, update, delete on public.daily_photos to authenticated;
alter table public.daily_photos enable row level security;

drop policy if exists daily_photos_select on public.daily_photos;
create policy daily_photos_select on public.daily_photos
  for select to authenticated
  using (public.is_space_member(space_id));

drop policy if exists daily_photos_insert on public.daily_photos;
create policy daily_photos_insert on public.daily_photos
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_space_member(space_id));

drop policy if exists daily_photos_update on public.daily_photos;
create policy daily_photos_update on public.daily_photos
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_space_member(space_id));

drop policy if exists daily_photos_delete on public.daily_photos;
create policy daily_photos_delete on public.daily_photos
  for delete to authenticated
  using (user_id = auth.uid());

-- 실시간 반영 (상대가 올리면 바로 보이도록)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_photos'
  ) then
    alter publication supabase_realtime add table public.daily_photos;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 사진 파일 (Storage)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('daily-photos', 'daily-photos', false, 10485760, array['image/jpeg'])
on conflict (id) do nothing;

-- 경로 첫 폴더(캘린더 id)의 멤버인지. 이상한 경로면 false
create or replace function public.daily_photo_space_member(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_space uuid;
begin
  begin
    v_space := (string_to_array(p_name, '/'))[1]::uuid;
  exception when others then
    return false;
  end;
  return public.is_space_member(v_space);
end;
$$;

-- 경로 두 번째 폴더가 내 id 인지
create or replace function public.daily_photo_is_mine(p_name text)
returns boolean
language sql
stable
as $$
  select (string_to_array(p_name, '/'))[2] = auth.uid()::text;
$$;

drop policy if exists daily_photos_files_select on storage.objects;
create policy daily_photos_files_select on storage.objects
  for select to authenticated
  using (bucket_id = 'daily-photos' and public.daily_photo_space_member(name));

drop policy if exists daily_photos_files_insert on storage.objects;
create policy daily_photos_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'daily-photos'
    and public.daily_photo_is_mine(name)
    and public.daily_photo_space_member(name)
  );

drop policy if exists daily_photos_files_update on storage.objects;
create policy daily_photos_files_update on storage.objects
  for update to authenticated
  using (bucket_id = 'daily-photos' and public.daily_photo_is_mine(name))
  with check (bucket_id = 'daily-photos' and public.daily_photo_is_mine(name));

drop policy if exists daily_photos_files_delete on storage.objects;
create policy daily_photos_files_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'daily-photos' and public.daily_photo_is_mine(name));
