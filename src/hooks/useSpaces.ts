import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { DEFAULT_MY_COLOR } from '../lib/colors';
import { supabase } from '../lib/supabase';
import { deviceTimeZone } from '../lib/timeZones';
import { useAuth } from '../providers/AuthProvider';
import type { Member, Profile, Space, SpaceMemberRow } from '../types/database';

/** 캘린더 하나와 그 멤버들 (보는 사람 기준) */
export interface SpaceInfo {
  space: Space;
  /** 들어온 순서 */
  members: Member[];
  me: Member | null;
  /** 커플 캘린더의 상대 (그룹 캘린더는 null) */
  partner: Member | null;
}

interface SpacesState {
  /** 내가 멤버인 캘린더들 (먼저 들어간 순) */
  spaces: SpaceInfo[];
  /** 첫 로딩이 끝났는지 */
  loaded: boolean;
  reload: () => Promise<void>;
}

const SpacesContext = createContext<SpacesState | undefined>(undefined);

/**
 * 내 캘린더 목록 + 각 캘린더의 멤버(프로필 + 캘린더별 색상)를 한 곳에서만 불러오고 구독합니다.
 * (화면마다 따로 구독하면 같은 이름의 Realtime 채널이 겹쳐서 오류가 납니다)
 */
export function SpacesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  const [spaces, setSpaces] = useState<SpaceInfo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;

  const reload = useCallback(async () => {
    if (!userId) {
      setSpaces([]);
      setLoaded(false);
      return;
    }
    const mine = await supabase.from('space_members').select('space_id, joined_at').eq('user_id', userId);
    if (mine.error) {
      console.warn('[spaces] failed to load memberships:', mine.error.message);
      setLoaded(true);
      return;
    }
    const order = ((mine.data as { space_id: string; joined_at: string }[] | null) ?? [])
      .sort((a, b) => a.joined_at.localeCompare(b.joined_at))
      .map((r) => r.space_id);
    if (order.length === 0) {
      setSpaces([]);
      setLoaded(true);
      return;
    }

    const [spacesRes, membersRes] = await Promise.all([
      supabase.from('spaces').select('*').in('id', order),
      supabase.from('space_members').select('space_id, user_id, color_hex, joined_at').in('space_id', order),
    ]);
    if (spacesRes.error) console.warn('[spaces] failed to load spaces:', spacesRes.error.message);
    if (membersRes.error) console.warn('[spaces] failed to load members:', membersRes.error.message);
    const memberRows = (membersRes.data as SpaceMemberRow[] | null) ?? [];

    const userIds = Array.from(new Set(memberRows.map((m) => m.user_id)));
    const profilesRes = userIds.length
      ? await supabase.from('profiles').select('*').in('id', userIds)
      : { data: [] as Profile[], error: null };
    if (profilesRes.error) console.warn('[spaces] failed to load profiles:', profilesRes.error.message);
    const profileById = new Map(((profilesRes.data as Profile[] | null) ?? []).map((p) => [p.id, p]));
    const spaceById = new Map(((spacesRes.data as Space[] | null) ?? []).map((s) => [s.id, s]));

    const next: SpaceInfo[] = [];
    for (const id of order) {
      const space = spaceById.get(id);
      if (!space) continue;
      const members: Member[] = memberRows
        .filter((m) => m.space_id === id)
        .sort((a, b) => a.joined_at.localeCompare(b.joined_at))
        .map((m) => {
          const p = profileById.get(m.user_id);
          return {
            id: m.user_id,
            space_id: p?.space_id ?? null,
            nickname: p?.nickname ?? null,
            expo_push_token: p?.expo_push_token ?? null,
            time_zone: p?.time_zone ?? null,
            color_hex: m.color_hex || p?.color_hex || DEFAULT_MY_COLOR,
            joined_at: m.joined_at,
          };
        });
      const me = members.find((m) => m.id === userId) ?? null;
      const partner = space.kind === 'couple' ? (members.find((m) => m.id !== userId) ?? null) : null;
      next.push({ space, members, me, partner });
    }
    setSpaces(next);
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    setLoaded(false);
    reload();
  }, [reload]);

  // 멤버가 들어오거나 나가고, 이름/D-day/색상/프로필이 바뀌면 반영 (여러 변경이 몰려도 한 번만)
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), 400);
    };
    const channel = supabase
      .channel(`spaces:${userId}:${instanceId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'space_members' }, schedule)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'spaces' }, schedule)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, schedule)
      .subscribe();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') schedule();
    });
    return () => {
      clearTimeout(timer);
      appStateSub.remove();
      supabase.removeChannel(channel);
    };
  }, [userId, reload, instanceId]);

  // 내 폰의 시간대를 프로필에 저장 (다른 멤버 화면에 내 현지 시각을 보여 주기 위해).
  // 여행 등으로 바뀔 수 있으니 앱이 다시 켜질 때마다 확인
  const spacesRef = useRef(spaces);
  spacesRef.current = spaces;
  const zoneUnsupportedRef = useRef(false);
  const syncMyTimeZone = useCallback(async () => {
    if (!userId || zoneUnsupportedRef.current) return;
    const mine = spacesRef.current.find((s) => s.me)?.me;
    const zone = deviceTimeZone();
    if (!mine || !zone || mine.time_zone === zone) return;
    const { error } = await supabase.from('profiles').update({ time_zone: zone }).eq('id', userId);
    if (error) {
      zoneUnsupportedRef.current = true;
      console.warn('[spaces] could not save time zone:', error.message);
      return;
    }
    await reload();
  }, [userId, reload]);

  useEffect(() => {
    syncMyTimeZone();
  }, [spaces, syncMyTimeZone]);

  const value = useMemo<SpacesState>(() => ({ spaces, loaded, reload }), [spaces, loaded, reload]);
  return createElement(SpacesContext.Provider, { value }, children);
}

/** 내 캘린더 목록 */
export function useSpaces(): SpacesState {
  const ctx = useContext(SpacesContext);
  if (!ctx) throw new Error('useSpaces must be used inside SpacesProvider.');
  return ctx;
}

/** 캘린더 하나 (없거나 아직 로딩 중이면 null) */
export function useSpace(spaceId: string | null | undefined): SpaceInfo | null {
  const { spaces } = useSpaces();
  return useMemo(() => spaces.find((s) => s.space.id === spaceId) ?? null, [spaces, spaceId]);
}

/** 캘린더 표시 이름: 이름이 있으면 이름, 커플이면 'Mingu & Via' */
export function spaceDisplayName(info: SpaceInfo, fallback: string): string {
  if (info.space.name?.trim()) return info.space.name.trim();
  // 내 이름을 앞에
  const ordered = info.me ? [info.me, ...info.members.filter((m) => m.id !== info.me!.id)] : info.members;
  const names = ordered.map((m) => m.nickname || '?');
  return names.length ? names.join(' & ') : fallback;
}
