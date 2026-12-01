-- 반복 일정: 매일/매주/매달 + 마지막 날 + 이 회차만 삭제한 날짜들
alter table public.events add column if not exists recurrence text
  check (recurrence in ('daily', 'weekly', 'monthly'));
alter table public.events add column if not exists recurrence_until date;
alter table public.events add column if not exists excluded_dates date[] not null default '{}';
