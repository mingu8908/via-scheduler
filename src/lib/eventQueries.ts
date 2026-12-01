import type { CalendarEvent } from '../types/database';
import { fromDbEvents } from './allDay';
import { DAY_MS } from './dates';
import { supabase } from './supabase';

export const EVENT_COLUMNS =
  'id, space_id, creator_id, title, description, location, start_time, end_time, is_all_day, owner_type, color_hex, remind_minutes_before, recurrence, recurrence_until, excluded_dates, participant_ids';

/**
 * [from, to) 에 걸칠 수 있는 원본 일정들 (반복 일정은 펼치기 전 원본 그대로).
 * 1) 범위와 겹치는 일반 일정
 * 2) 범위 끝 전에 시작한 반복 일정 (시작이 아무리 옛날이어도 회차가 범위에 들어올 수 있음)
 * 종일 일정은 UTC 자정으로 저장되므로 시간대 차이만큼 하루씩 넉넉하게 조회
 */
export async function fetchSpaceEvents(
  spaceId: string,
  from: Date,
  to: Date,
): Promise<{ data: CalendarEvent[]; error: string | null }> {
  const fromIso = new Date(from.getTime() - DAY_MS).toISOString();
  const toIso = new Date(to.getTime() + DAY_MS).toISOString();

  const [ranged, recurring] = await Promise.all([
    supabase
      .from('events')
      .select(EVENT_COLUMNS)
      .eq('space_id', spaceId)
      .is('recurrence', null)
      .lt('start_time', toIso)
      .gte('end_time', fromIso)
      .order('start_time', { ascending: true }),
    supabase
      .from('events')
      .select(EVENT_COLUMNS)
      .eq('space_id', spaceId)
      .not('recurrence', 'is', null)
      .lt('start_time', toIso),
  ]);

  const error = ranged.error?.message ?? recurring.error?.message ?? null;
  if (error) return { data: [], error };
  return {
    data: fromDbEvents([...((ranged.data as CalendarEvent[] | null) ?? []), ...((recurring.data as CalendarEvent[] | null) ?? [])]),
    error: null,
  };
}
