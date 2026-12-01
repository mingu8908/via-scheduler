-- 각자 폰의 시간대를 저장해서 상대 화면에 내 현지 시각을 보여 줍니다.
alter table public.profiles add column if not exists time_zone text;

-- 앱이 내 프로필의 time_zone 을 직접 업데이트할 수 있어야 합니다.
-- 이미 비슷한 정책이 있으면 아무 것도 하지 않습니다.
do $$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename  = 'profiles'
       and cmd        = 'UPDATE'
  ) then
    create policy profiles_update_own on public.profiles
      for update to authenticated
      using (id = auth.uid())
      with check (id = auth.uid());
  end if;
end;
$$;
