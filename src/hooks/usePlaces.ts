import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { toDateKey } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import type { Place, PlaceList } from '../types/database';

export type PlaceInput = Pick<Place, 'list_id' | 'name' | 'address' | 'category' | 'lat' | 'lng' | 'external_id' | 'memo'>;

const LIST_ORDER: Record<PlaceList['kind'], number> = { food: 0, bucket: 1, custom: 2 };

/**
 * 한 캘린더의 장소 리스트와 장소들. 멤버 누가 바꿔도 바로 반영
 * 처음 열 때 기본 리스트(맛집, 버킷리스트)가 없으면 만듦
 */
export function usePlaces(spaceId: string | null) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [lists, setLists] = useState<PlaceList[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [loaded, setLoaded] = useState(false);
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;

  const reload = useCallback(async () => {
    if (!spaceId) {
      setLists([]);
      setPlaces([]);
      return;
    }
    const ensured = await supabase.rpc('ensure_place_lists', { p_space_id: spaceId });
    if (ensured.error) console.warn('[places] could not create default lists:', ensured.error.message);
    const [l, p] = await Promise.all([
      supabase.from('place_lists').select('*').eq('space_id', spaceId),
      supabase.from('places').select('*').eq('space_id', spaceId).order('created_at', { ascending: false }),
    ]);
    if (l.error) console.warn('[places] failed to load lists:', l.error.message);
    else setLists(sortLists((l.data as PlaceList[] | null) ?? []));
    if (p.error) console.warn('[places] failed to load:', p.error.message);
    else setPlaces((p.data as Place[] | null) ?? []);
    setLoaded(true);
  }, [spaceId]);

  useEffect(() => {
    setLoaded(false);
    reload();
  }, [reload]);

  useEffect(() => {
    if (!spaceId) return;
    const filter = `space_id=eq.${spaceId}`;
    const upsertPlace = (row: Place) => setPlaces((prev) => [row, ...prev.filter((x) => x.id !== row.id)]);
    const upsertList = (row: PlaceList) => setLists((prev) => sortLists([...prev.filter((x) => x.id !== row.id), row]));
    const channel = supabase
      .channel(`places:${spaceId}:${instanceId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'places', filter }, (p) => upsertPlace(p.new as Place))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'places', filter }, (p) => upsertPlace(p.new as Place))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'places' }, (p) => {
        const id = (p.old as Partial<Place>).id;
        if (id) setPlaces((prev) => prev.filter((x) => x.id !== id));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'place_lists', filter }, (p) => upsertList(p.new as PlaceList))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'place_lists', filter }, (p) => upsertList(p.new as PlaceList))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'place_lists' }, (p) => {
        const id = (p.old as Partial<PlaceList>).id;
        if (id) {
          setLists((prev) => prev.filter((x) => x.id !== id));
          setPlaces((prev) => prev.filter((x) => x.list_id !== id));
        }
      })
      .subscribe();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') reload();
    });
    return () => {
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [spaceId, instanceId, reload]);

  const addPlace = useCallback(
    async (input: PlaceInput): Promise<Place> => {
      if (!spaceId || !userId) throw new Error('Not ready');
      const { data, error } = await supabase
        .from('places')
        .insert({ ...input, space_id: spaceId, created_by: userId })
        .select('*')
        .single();
      if (error) throw error;
      const row = data as Place;
      setPlaces((prev) => [row, ...prev.filter((x) => x.id !== row.id)]);
      return row;
    },
    [spaceId, userId],
  );

  const updatePlace = useCallback(async (id: string, patch: Partial<Place>): Promise<Place> => {
    const { data, error } = await supabase
      .from('places')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    const row = data as Place;
    setPlaces((prev) => prev.map((x) => (x.id === id ? row : x)));
    return row;
  }, []);

  /** 가 봤어요 체크 / 취소 (체크하면 오늘 날짜) */
  const setVisited = useCallback(
    (place: Place, visited: boolean) =>
      updatePlace(place.id, {
        visited,
        visited_on: visited ? (place.visited_on ?? toDateKey(new Date())) : null,
        visited_by: visited ? userId : null,
      }),
    [updatePlace, userId],
  );

  const deletePlace = useCallback(async (id: string) => {
    const { error } = await supabase.from('places').delete().eq('id', id);
    if (error) throw error;
    setPlaces((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const addList = useCallback(
    async (name: string, colorHex: string): Promise<PlaceList> => {
      if (!spaceId) throw new Error('Not ready');
      const { data, error } = await supabase
        .from('place_lists')
        .insert({ space_id: spaceId, name, color_hex: colorHex, kind: 'custom' })
        .select('*')
        .single();
      if (error) throw error;
      const row = data as PlaceList;
      setLists((prev) => sortLists([...prev.filter((x) => x.id !== row.id), row]));
      return row;
    },
    [spaceId],
  );

  const deleteList = useCallback(async (id: string) => {
    const { error } = await supabase.from('place_lists').delete().eq('id', id);
    if (error) throw error;
    setLists((prev) => prev.filter((x) => x.id !== id));
    setPlaces((prev) => prev.filter((x) => x.list_id !== id));
  }, []);

  return { lists, places, loaded, reload, addPlace, updatePlace, setVisited, deletePlace, addList, deleteList };
}

function sortLists(lists: PlaceList[]): PlaceList[] {
  return [...lists].sort((a, b) => LIST_ORDER[a.kind] - LIST_ORDER[b.kind] || a.created_at.localeCompare(b.created_at));
}
