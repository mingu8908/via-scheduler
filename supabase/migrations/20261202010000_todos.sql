-- =====================================================================
-- via-scheduler: 할 일 (To-Do)
-- ---------------------------------------------------------------------
-- - space_id 가 있으면 그 캘린더 멤버 모두가 보고 체크할 수 있음
-- - space_id 가 null 이면 "나만 보기" (만든 사람만)
-- - due_date 가 있으면 그날 캘린더에 체크박스로 표시
-- - assignee_id: 그룹 캘린더에서 담당자 (null = 누구나)
--
-- 20261202000000_multi_calendars.sql 을 먼저 실행해야 합니다 (is_space_member 사용).
-- Supabase 대시보드 > SQL Editor 에 그대로 붙여 넣고 실행하세요. 여러 번 실행해도 안전합니다.
-- =====================================================================

create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  space_id uuid references public.spaces (id) on delete cascade,
  creator_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  note text,
  due_date date,
  assignee_id uuid references auth.users (id) on delete set null,
  done boolean not null default false,
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists todos_space_id_idx on public.todos (space_id);
create index if not exists todos_creator_id_idx on public.todos (creator_id);

grant select, insert, update, delete on public.todos to authenticated;
alter table public.todos enable row level security;

-- 볼 수 있는 할 일: 내가 멤버인 캘린더의 할 일 + 내가 만든 "나만 보기" 할 일
create or replace function public.can_access_todo(p_space_id uuid, p_creator_id uuid)
returns boolean
language sql
stable
as $$
  select case
    when p_space_id is null then p_creator_id = auth.uid()
    else public.is_space_member(p_space_id)
  end;
$$;

drop policy if exists todos_select on public.todos;
create policy todos_select on public.todos
  for select to authenticated
  using (public.can_access_todo(space_id, creator_id));

drop policy if exists todos_insert on public.todos;
create policy todos_insert on public.todos
  for insert to authenticated
  with check (creator_id = auth.uid() and public.can_access_todo(space_id, creator_id));

drop policy if exists todos_update on public.todos;
create policy todos_update on public.todos
  for update to authenticated
  using (public.can_access_todo(space_id, creator_id))
  with check (public.can_access_todo(space_id, creator_id));

drop policy if exists todos_delete on public.todos;
create policy todos_delete on public.todos
  for delete to authenticated
  using (public.can_access_todo(space_id, creator_id));

-- 실시간 반영 (다른 멤버가 체크하면 바로 보이도록)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'todos'
  ) then
    alter publication supabase_realtime add table public.todos;
  end if;
end;
$$;
