import type { CalendarEvent } from '../types/database';
import { DAY_MS } from './dates';

export interface PositionedEvent {
  event: CalendarEvent;
  /** 선택한 날짜 00:00 기준 분 (잘라낸 값) */
  startMinutes: number;
  endMinutes: number;
  /** 0 부터 시작하는 열 번호 */
  column: number;
  /** 이 블록이 차지하는 열 수 (오른쪽 빈 열까지 확장) */
  span: number;
  /** 같은 겹침 그룹의 전체 열 수 */
  totalColumns: number;
}

const MIN_DURATION_MINUTES = 15; // 너무 짧은 일정도 최소 높이를 갖도록 레이아웃 계산에 사용

interface Slot {
  event: CalendarEvent;
  startMinutes: number;
  endMinutes: number;
  layoutEnd: number;
  column: number;
}

/**
 * 선택한 날짜(dayStart)의 시간 지정 일정을
 * 애플 캘린더처럼 "겹치면 나란히" 배치합니다.
 *
 * 1. 하루 범위로 잘라 분 단위로 변환
 * 2. 시작 시각 순으로 정렬 후, 서로 이어서 겹치는 일정끼리 그룹(cluster)으로 묶음
 * 3. 그룹 안에서 비어 있는 가장 왼쪽 열에 탐욕적으로 배치
 * 4. 오른쪽 열들이 그 시간대에 비어 있으면 span 을 넓혀 공간 활용
 */
export function layoutDayEvents(events: CalendarEvent[], dayStart: Date): PositionedEvent[] {
  const dayStartMs = dayStart.getTime();
  const dayEndMs = dayStartMs + DAY_MS;

  const slots: Slot[] = events
    .filter((e) => !e.is_all_day)
    .map((event) => {
      const s = new Date(event.start_time).getTime();
      const e = new Date(event.end_time).getTime();
      const clippedStart = Math.max(s, dayStartMs);
      const clippedEnd = Math.min(Math.max(e, s), dayEndMs);
      const startMinutes = (clippedStart - dayStartMs) / 60000;
      const endMinutes = (clippedEnd - dayStartMs) / 60000;
      return {
        event,
        startMinutes,
        endMinutes,
        layoutEnd: Math.min(Math.max(endMinutes, startMinutes + MIN_DURATION_MINUTES), 24 * 60),
        column: 0,
      };
    })
    .filter((slot) => slot.startMinutes < 24 * 60 && slot.layoutEnd > 0 && slot.layoutEnd > slot.startMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes || b.layoutEnd - a.layoutEnd);

  const result: PositionedEvent[] = [];
  let cluster: Slot[] = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;

    // 열 배치: columnsEnd[i] = i번째 열의 마지막 일정 종료 시각
    const columnsEnd: number[] = [];
    for (const slot of cluster) {
      let placed = false;
      for (let i = 0; i < columnsEnd.length; i++) {
        if (columnsEnd[i] <= slot.startMinutes) {
          slot.column = i;
          columnsEnd[i] = slot.layoutEnd;
          placed = true;
          break;
        }
      }
      if (!placed) {
        slot.column = columnsEnd.length;
        columnsEnd.push(slot.layoutEnd);
      }
    }

    const totalColumns = columnsEnd.length;
    for (const slot of cluster) {
      // 오른쪽 열이 같은 시간대에 비어 있으면 확장
      let span = 1;
      for (let col = slot.column + 1; col < totalColumns; col++) {
        const blocked = cluster.some(
          (other) =>
            other !== slot &&
            other.column === col &&
            other.startMinutes < slot.layoutEnd &&
            slot.startMinutes < other.layoutEnd,
        );
        if (blocked) break;
        span++;
      }
      result.push({
        event: slot.event,
        startMinutes: slot.startMinutes,
        endMinutes: slot.endMinutes,
        column: slot.column,
        span,
        totalColumns,
      });
    }

    cluster = [];
    clusterEnd = -1;
  };

  for (const slot of slots) {
    if (cluster.length > 0 && slot.startMinutes >= clusterEnd) {
      flushCluster();
    }
    cluster.push(slot);
    clusterEnd = Math.max(clusterEnd, slot.layoutEnd);
  }
  flushCluster();

  return result;
}

/** 해당 날짜에 걸쳐 있는 종일 일정 */
export function getAllDayEvents(events: CalendarEvent[], dayStart: Date): CalendarEvent[] {
  const dayStartMs = dayStart.getTime();
  const dayEndMs = dayStartMs + DAY_MS;
  return events.filter((e) => {
    if (!e.is_all_day) return false;
    const s = new Date(e.start_time).getTime();
    const end = new Date(e.end_time).getTime();
    return s < dayEndMs && end > dayStartMs;
  });
}

/** 해당 날짜에 걸쳐 있는 모든 일정 (달력 점 표시용) */
export function eventsOnDay(events: CalendarEvent[], dayStart: Date): CalendarEvent[] {
  const dayStartMs = dayStart.getTime();
  const dayEndMs = dayStartMs + DAY_MS;
  return events.filter((e) => {
    const s = new Date(e.start_time).getTime();
    const end = Math.max(new Date(e.end_time).getTime(), s + 1);
    return s < dayEndMs && end > dayStartMs;
  });
}
