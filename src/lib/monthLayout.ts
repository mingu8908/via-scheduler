import type { CalendarEvent } from '../types/database';
import { addDays, DAY_MS, differenceInCalendarDays, startOfDay } from './dates';

/** 월간 달력 한 주에 보여 줄 막대 줄 수 (넘치면 점으로 표시) */
export const MAX_MONTH_LANES = 2;

/** 월간 달력에서 점이 아니라 막대로 그릴 일정: 종일 일정 또는 24시간 이상 이어지는 일정 */
export function isSpanningEvent(e: CalendarEvent): boolean {
  if (e.is_all_day) return true;
  return new Date(e.end_time).getTime() - new Date(e.start_time).getTime() >= DAY_MS;
}

/** 일정이 걸친 첫날과 마지막 날 (로컬 자정). end_time 은 배타적이라 1ms 빼서 계산 */
export function eventDayRange(e: CalendarEvent): { first: Date; last: Date } {
  const s = new Date(e.start_time).getTime();
  const end = new Date(e.end_time).getTime();
  return { first: startOfDay(new Date(s)), last: startOfDay(new Date(Math.max(end - 1, s))) };
}

/** 여러 날 일정이면 { day: 몇째 날, total: 전체 일수 }, 하루짜리면 null */
export function multiDayPosition(e: CalendarEvent, day: Date): { day: number; total: number } | null {
  const { first, last } = eventDayRange(e);
  const total = differenceInCalendarDays(last, first) + 1;
  if (total < 2) return null;
  return { day: differenceInCalendarDays(day, first) + 1, total };
}

export interface WeekBarSegment {
  event: CalendarEvent;
  /** 0(일) ~ 6(토) */
  startCol: number;
  endCol: number;
  lane: number;
  /** 지난주에서 이어지는 막대 (왼쪽 모서리를 각지게) */
  continuesBefore: boolean;
  /** 다음 주로 이어지는 막대 (오른쪽 모서리를 각지게) */
  continuesAfter: boolean;
}

export interface WeekBarLayout {
  segments: WeekBarSegment[];
  laneCount: number;
  /** 줄이 모자라 막대로 못 그린 일정 (요일별) → 점으로 표시 */
  hiddenByCol: CalendarEvent[][];
}

/** 한 주(일요일 시작) 안에서 여러 날/종일 일정을 겹치지 않는 줄(lane)에 배치 */
export function layoutWeekBars(events: CalendarEvent[], weekStart: Date): WeekBarLayout {
  const weekEnd = addDays(weekStart, 6);

  const items = events
    .filter(isSpanningEvent)
    .map((event) => ({ event, ...eventDayRange(event) }))
    .filter(({ first, last }) => first.getTime() <= weekEnd.getTime() && last.getTime() >= weekStart.getTime())
    .map(({ event, first, last }) => ({
      event,
      startCol: Math.max(0, differenceInCalendarDays(first, weekStart)),
      endCol: Math.min(6, differenceInCalendarDays(last, weekStart)),
      continuesBefore: first.getTime() < weekStart.getTime(),
      continuesAfter: last.getTime() > weekEnd.getTime(),
    }))
    // 먼저 시작하고, 길고, 제목 순
    .sort(
      (a, b) =>
        a.startCol - b.startCol ||
        b.endCol - b.startCol - (a.endCol - a.startCol) ||
        a.event.title.localeCompare(b.event.title),
    );

  const laneEnds: number[] = [];
  const segments: WeekBarSegment[] = [];
  const hiddenByCol: CalendarEvent[][] = Array.from({ length: 7 }, () => []);

  for (const item of items) {
    let lane = laneEnds.findIndex((end) => end < item.startCol);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.endCol);
    } else {
      laneEnds[lane] = item.endCol;
    }

    if (lane < MAX_MONTH_LANES) {
      segments.push({ ...item, lane });
    } else {
      for (let c = item.startCol; c <= item.endCol; c++) hiddenByCol[c].push(item.event);
    }
  }

  return { segments, laneCount: Math.min(laneEnds.length, MAX_MONTH_LANES), hiddenByCol };
}
