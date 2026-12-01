import type { CalendarEvent } from '../types/database';
import { fromDateKey, toDateKey } from './dates';

/**
 * 종일 일정은 "시각"이 아니라 "날짜"라서, 두 사람이 다른 시간대에 있어도 같은 날로 보여야 합니다.
 *
 * DB 저장: 날짜를 UTC 자정으로 저장 (12월 4일 종일 → 2026-12-04T00:00Z ~ 2026-12-05T00:00Z)
 * 앱 표시: 그 날짜를 각자 폰의 로컬 자정으로 바꿔서 사용 → 나머지 화면 코드는 그대로
 *
 * 예전 방식(만든 사람의 로컬 자정)으로 저장된 일정도 UTC 기준 ±12시간 안이라
 * 가장 가까운 UTC 자정으로 반올림하면 원래 날짜가 나옵니다.
 */
const HALF_DAY_MS = 12 * 60 * 60 * 1000;

/** DB 의 종일 일정 시각 → 'YYYY-MM-DD' */
function dateKeyFromDb(iso: string): string {
  return new Date(new Date(iso).getTime() + HALF_DAY_MS).toISOString().slice(0, 10);
}

/** 로컬 자정 Date → DB 저장용 UTC 자정 ISO */
function dbFromLocalMidnight(date: Date): string {
  return `${toDateKey(date)}T00:00:00.000Z`;
}

/** DB 에서 읽은 일정을 화면용으로 변환 (종일 일정만 바뀜) */
export function fromDbEvent(row: CalendarEvent): CalendarEvent {
  if (!row.is_all_day) return row;
  return {
    ...row,
    start_time: fromDateKey(dateKeyFromDb(row.start_time)).toISOString(),
    end_time: fromDateKey(dateKeyFromDb(row.end_time)).toISOString(),
  };
}

export function fromDbEvents(rows: CalendarEvent[] | null | undefined): CalendarEvent[] {
  return (rows ?? []).map(fromDbEvent);
}

/** 저장할 start_time / end_time (종일이면 날짜 기준 UTC 자정, 아니면 그대로) */
export function toDbTimes(start: Date, end: Date, isAllDay: boolean): { start_time: string; end_time: string } {
  if (!isAllDay) return { start_time: start.toISOString(), end_time: end.toISOString() };
  return { start_time: dbFromLocalMidnight(start), end_time: dbFromLocalMidnight(end) };
}
