import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from '../lib/supabase';
import type { DailyPhoto } from '../types/database';

/**
 * 한 캘린더의 하루 한 장 사진들 (from ~ to 날짜, 'YYYY-MM-DD')
 * 다른 멤버가 올리거나 바꾸면 바로 반영
 */
export function useDailyPhotos(spaceId: string | null, from: string, to: string) {
  const [photos, setPhotos] = useState<DailyPhoto[]>([]);
  const [loaded, setLoaded] = useState(false);
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;

  const reload = useCallback(async () => {
    if (!spaceId) {
      setPhotos([]);
      return;
    }
    const { data, error } = await supabase
      .from('daily_photos')
      .select('*')
      .eq('space_id', spaceId)
      .gte('local_date', from)
      .lte('local_date', to)
      .order('local_date', { ascending: true });
    if (error) console.warn('[daily] failed to load:', error.message);
    else setPhotos((data as DailyPhoto[] | null) ?? []);
    setLoaded(true);
  }, [spaceId, from, to]);

  useEffect(() => {
    setLoaded(false);
    reload();
  }, [reload]);

  useEffect(() => {
    if (!spaceId) return;
    const inRange = (row: DailyPhoto) => row.local_date >= from && row.local_date <= to;
    const upsert = (row: DailyPhoto) =>
      setPhotos((prev) => [...prev.filter((x) => x.id !== row.id), ...(inRange(row) ? [row] : [])]);
    const channel = supabase
      .channel(`daily:${spaceId}:${from}:${instanceId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'daily_photos', filter: `space_id=eq.${spaceId}` },
        (p) => upsert(p.new as DailyPhoto),
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'daily_photos', filter: `space_id=eq.${spaceId}` },
        (p) => upsert(p.new as DailyPhoto),
      )
      // DELETE 는 filter 가 적용되지 않으므로 필터 없이
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'daily_photos' }, (p) => {
        const id = (p.old as Partial<DailyPhoto>).id;
        if (id) setPhotos((prev) => prev.filter((x) => x.id !== id));
      })
      .subscribe();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') reload();
    });
    return () => {
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [spaceId, from, to, instanceId, reload]);

  /** 저장/삭제 직후 화면에 바로 반영 (Realtime 을 기다리지 않음) */
  const applyLocal = useCallback(
    (row: DailyPhoto | null, removedId?: string) =>
      setPhotos((prev) => [
        ...prev.filter((x) => x.id !== removedId && x.id !== row?.id),
        ...(row && row.local_date >= from && row.local_date <= to ? [row] : []),
      ]),
    [from, to],
  );

  return { photos, loaded, reload, applyLocal };
}
