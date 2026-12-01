-- =====================================================================
-- via-scheduler: 할 일 주인 (To-Do owner)
-- ---------------------------------------------------------------------
-- - 할 일마다 주인(assignee_id)이 한 명. 비어 있으면 만든 사람
-- - 체크(완료)는 주인만 할 수 있음
-- - 내용 수정/삭제는 만든 사람이나 주인
-- - 같은 캘린더 멤버는 계속 볼 수 있음 (캘린더에 읽기 전용으로 표시)
-- - 다른 멤버에게 할 일을 부탁할 수 있음 (주인 = 그 멤버)
--
-- 20261202010000_todos.sql 을 먼저 실행해야 합니다.
-- Supabase 대시보드 > SQL Editor 에 그대로 붙여 넣고 실행하세요. 여러 번 실행해도 안전합니다.
-- =====================================================================

-- 기존 할 일: 주인이 없으면 만든 사람이 주인
update public.todos set assignee_id = creator_id where assignee_id is null;

alter table public.todos alter column assignee_id set default auth.uid();
alter table public.todos alter column assignee_id set not null;

-- 주인이 탈퇴하면 그 사람의 할 일도 삭제 (예전: null 로 바꿈)
alter table public.todos drop constraint if exists todos_assignee_id_fkey;
alter table public.todos
  add constraint todos_assignee_id_fkey foreign key (assignee_id) references auth.users (id) on delete cascade;

create index if not exists todos_assignee_id_idx on public.todos (assignee_id);

-- 주인이 될 수 있는 사람: 나만 보기면 나, 캘린더면 그 캘린더 멤버
create or replace function public.can_own_todo(p_space_id uuid, p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_space_id is null then p_owner_id = auth.uid()
    else exists (
      select 1 from public.space_members
       where space_id = p_space_id and user_id = p_owner_id
    )
  end;
$$;

drop policy if exists todos_insert on public.todos;
create policy todos_insert on public.todos
  for insert to authenticated
  with check (
    creator_id = auth.uid()
    and public.can_access_todo(space_id, creator_id)
    and public.can_own_todo(space_id, assignee_id)
  );

drop policy if exists todos_update on public.todos;
create policy todos_update on public.todos
  for update to authenticated
  using (
    public.can_access_todo(space_id, creator_id)
    and auth.uid() in (creator_id, assignee_id)
  )
  with check (
    public.can_access_todo(space_id, creator_id)
    and public.can_own_todo(space_id, assignee_id)
    and auth.uid() in (creator_id, assignee_id)
  );

drop policy if exists todos_delete on public.todos;
create policy todos_delete on public.todos
  for delete to authenticated
  using (
    public.can_access_todo(space_id, creator_id)
    and auth.uid() in (creator_id, assignee_id)
  );

-- 체크(완료/취소)는 주인만
create or replace function public.todos_check_owner_only()
returns trigger
language plpgsql
as $$
begin
  if new.done is distinct from old.done
     and auth.uid() is not null
     and auth.uid() is distinct from new.assignee_id then
    raise exception 'NOT_TODO_OWNER';
  end if;
  return new;
end;
$$;

drop trigger if exists todos_check_owner_only on public.todos;
create trigger todos_check_owner_only
  before update on public.todos
  for each row execute function public.todos_check_owner_only();
