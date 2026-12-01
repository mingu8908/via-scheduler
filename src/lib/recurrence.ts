import type { CalendarEvent, Recurrence } from '../types/database';
import { addDays, addMonths, differenceInCalendarDays, fromDateKey, startOfDay, toDateKey } from './dates';
import type { MessageKey } from './i18n';

export const RECURRENCE_OPTIONS: { labelKey: MessageKey; value: Recurrence | null }[] = [
  { labelKey: 'repeatNever', value: null },
  { labelKey: 'repeatDaily', value: 'daily' },
  { labelKey: 'repeatWeekly', value: 'weekly' },
  { labelKey: 'repeatMonthly', value: 'monthly' },
];

/** 상세 페이지용 'Repeats every week' / '매주 반복' */
export function repeatsKey(r: Recurrence): MessageKey {
  return r === 'daily' ? 'repeatsDaily' : r === 'weekly' ? 'repeatsWeekly' : 'repeatsMonthly';
}

/** 최대 몇 회차까지 펼칠지 (안전장치) */
const MAX_OCCURRENCES = 1000;

/** n번째 회차 시작 시각 (로컬 벽시계 시간을 유지해서 서머타임에도 같은 시각) */
function nthStart(base: Date, recurrence: Recurrence, n: number): Date {
  if (recurrence === 'daily') return addDays(base, n);
  if (recurrence === 'weekly') return addDays(base, n * 7);
  return addMonths(base, n);
}

/** 범위 시작 직전 회차 번호 (먼 과거부터 하나씩 세지 않도록) */
function firstIndexNear(base: Date, recurrence: Recurrence, from: Date): number {
  const days = differenceInCalendarDays(from, base);
  if (days <= 0) return 0;
  if (recurrence === 'daily') return Math.max(0, days - 1);
  if (recurrence === 'weekly') return Math.max(0, Math.floor(days / 7) - 1);
  const months = (from.getFullYear() - base.getFullYear()) * 12 + (from.getMonth() - base.getMonth());
  return Math.max(0, months - 1);
}

/** 반복 일정 하나를 [from, to) 범위의 회차들로 펼침. 반복이 아니면 그대로 (범위 밖이면 빈 배열) */
export function expandEvent(event: CalendarEvent, from: Date, to: Date): CalendarEvent[] {
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  if (!event.recurrence) {
    return start.getTime() < to.getTime() && Math.max(end.getTime(), start.getTime() + 1) > from.getTime() ? [event] : [];
  }

  const excluded = new Set(event.excluded_dates ?? []);
  const until = event.recurrence_until ? addDays(fromDateKey(event.recurrence_until), 1) : null; // 마지막 날 포함
  const allDayDays = event.is_all_day ? Math.max(1, differenceInCalendarDays(end, start)) : 0;
  const durationMs = Math.max(end.getTime() - start.getTime(), 0);
  // 길이만큼 앞에서 시작한 회차도 범위에 걸칠 수 있으므로 넉넉히
  const searchFrom = new Date(from.getTime() - Math.max(durationMs, 0));

  const result: CalendarEvent[] = [];
  for (let n = firstIndexNear(event.is_all_day ? startOfDay(start) : start, event.recurrence, searchFrom), count = 0; count < MAX_OCCURRENCES; n++, count++) {
    const s = nthStart(start, event.recurrence, n);
    if (s.getTime() >= to.getTime()) break;
    if (until && s.getTime() >= until.getTime()) break;
    const e = event.is_all_day ? addDays(s, allDayDays) : new Date(s.getTime() + durationMs);
    if (Math.max(e.getTime(), s.getTime() + 1) <= from.getTime()) continue;
    const key = toDateKey(s);
    if (excluded.has(key)) continue;
    result.push({
      ...event,
      id: `${event.id}@${key}`,
      series_id: event.id,
      occurrence_key: key,
      start_time: s.toISOString(),
      end_time: e.toISOString(),
    });
  }
  return result;
}

export function expandEvents(events: CalendarEvent[], from: Date, to: Date): CalendarEvent[] {
  return events
    .flatMap((e) => expandEvent(e, from, to))
    .sort(
      (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime() || a.title.localeCompare(b.title),
    );
}

/** 상세 페이지: 반복 일정의 특정 회차 날짜로 옮긴 사본 (없으면 원본) */
export function occurrenceOf(event: CalendarEvent, occurrenceKey: string | undefined): CalendarEvent {
  if (!event.recurrence || !occurrenceKey) return event;
  const day = fromDateKey(occurrenceKey);
  const found = expandEvent(event, day, addDays(day, 1)).find((o) => o.occurrence_key === occurrenceKey);
  return found ?? event;
}
