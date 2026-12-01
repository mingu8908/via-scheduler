import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from '../lib/supabase';
import { fromDbEvent } from '../lib/allDay';
import { EVENT_COLUMNS, fetchSpaceEvents } from '../lib/eventQueries';
import { expandEvents } from '../lib/recurrence';
import type { CalendarEvent, NewCalendarEvent } from '../types/database';

function sortEvents(list: CalendarEvent[]): CalendarEvent[] {
  return [...list].sort(
    (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime() || a.title.localeCompare(b.title),
  );
}

function overlapsRange(e: CalendarEvent, from: Date, to: Date): boolean {
  // 반복 일정은 범위 끝 전에 시작했으면 회차가 범위에 들어올 수 있음
  if (e.recurrence) return new Date(e.start_time).getTime() < to.getTime();
  return new Date(e.start_time).getTime() < to.getTime() && new Date(e.end_time).getTime() >= from.getTime();
}

/**
 * [rangeStart, rangeEnd) 범위와 겹치는 일정을 불러오고,
 * Supabase Realtime 으로 상대방의 추가/수정/삭제를 즉시 반영합니다.
 */
export function useEvents(spaceId: string | null, rangeStart: Date, rangeEnd: Date) {
  // 원본 일정 (반복 일정은 펼치기 전)
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fromMs = rangeStart.getTime();
  const toMs = rangeEnd.getTime();

  // 같은 이름의 채널이 겹치지 않도록 훅 인스턴스마다 고유 id
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;

  // Realtime 콜백에서 최신 범위를 참조하기 위한 ref
  const rangeRef = useRef({ from: rangeStart, to: rangeEnd });
  rangeRef.current = { from: new Date(fromMs), to: new Date(toMs) };

  const fetchEvents = useCallback(async () => {
    if (!spaceId) {
      setEvents([]);
      setLoading(false);
      return;
    }
    const { data, error: err } = await fetchSpaceEvents(spaceId, new Date(fromMs), new Date(toMs));
    if (err) {
      setError(err);
    } else {
      setError(null);
      setEvents(sortEvents(data));
    }
    setLoading(false);
  }, [spaceId, fromMs, toMs]);

  useEffect(() => {
    setLoading(true);
    fetchEvents();
  }, [fetchEvents]);

  // 앱이 다시 활성화되면 놓친 변경을 보정하기 위해 재조회
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchEvents();
    });
    return () => sub.remove();
  }, [fetchEvents]);

  // Realtime 구독
  useEffect(() => {
    if (!spaceId) return;

    const handleChange = (payload: RealtimePostgresChangesPayload<CalendarEvent>) => {
      const { from, to } = rangeRef.current;

      if (payload.eventType === 'DELETE') {
        const oldId = (payload.old as Partial<CalendarEvent>).id;
        if (!oldId) return;
        setEvents((prev) => prev.filter((e) => e.id !== oldId));
        return;
      }

      const row = fromDbEvent(payload.new as CalendarEvent);
      if (row.space_id !== spaceId) return;

      setEvents((prev) => {
        const without = prev.filter((e) => e.id !== row.id);
        return overlapsRange(row, from, to) ? sortEvents([...without, row]) : without;
      });
    };

    const channel = supabase
      .channel(`events:${spaceId}:${instanceId}`)
      .on<CalendarEvent>(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'events', filter: `space_id=eq.${spaceId}` },
        handleChange,
      )
      .on<CalendarEvent>(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'events', filter: `space_id=eq.${spaceId}` },
        handleChange,
      )
      // DELETE 는 Supabase 가 filter 를 적용하지 않으므로 필터 없이 구독 후 id 로만 제거
      .on<CalendarEvent>('postgres_changes', { event: 'DELETE', schema: 'public', table: 'events' }, handleChange)
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[events] realtime status:', status);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, instanceId]);

  /** 일정 추가 (낙관적 반영 + Realtime 중복은 id 로 제거됨) */
  const addEvent = useCallback(async (input: NewCalendarEvent): Promise<CalendarEvent> => {
    const { data, error: err } = await supabase.from('events').insert(input).select(EVENT_COLUMNS).single();
    if (err) throw err;
    const row = fromDbEvent(data as CalendarEvent);
    const { from, to } = rangeRef.current;
    setEvents((prev) => {
      const without = prev.filter((e) => e.id !== row.id);
      return overlapsRange(row, from, to) ? sortEvents([...without, row]) : without;
    });
    return row;
  }, []);

  const deleteEvent = useCallback(async (id: string) => {
    const { error: err } = await supabase.from('events').delete().eq('id', id);
    if (err) throw err;
    setEvents((prev) => prev.filter((e) => e.id !== id));
  }, []);

  // 화면에는 반복 일정을 회차별로 펼쳐서 전달 (회차 id 는 '원본id@YYYY-MM-DD')
  const expanded = useMemo(() => expandEvents(events, new Date(fromMs), new Date(toMs)), [events, fromMs, toMs]);

  return { events: expanded, loading, error, refetch: fetchEvents, addEvent, deleteEvent };
}
