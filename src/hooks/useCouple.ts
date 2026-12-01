import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { supabase } from '../lib/supabase';
import { deviceTimeZone } from '../lib/timeZones';
import { useAuth } from '../providers/AuthProvider';
import type { Profile, Space } from '../types/database';

interface CoupleState {
  space: Space | null;
  me: Profile | null;
  partner: Profile | null;
  loading: boolean;
  reload: () => Promise<void>;
}

const CoupleContext = createContext<CoupleState | undefined>(undefined);

/**
 * 내 커플 공간 + 나/상대 프로필을 한 곳에서만 불러오고 구독합니다.
 * (화면마다 따로 구독하면 같은 이름의 Realtime 채널이 겹쳐서
 *  "cannot add postgres_changes callbacks after subscribe()" 오류가 납니다.)
 */
export function CoupleProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const spaceId = profile?.space_id ?? null;

  const [space, setSpace] = useState<Space | null>(null);
  const [members, setMembers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;

  const reload = useCallback(async () => {
    if (!spaceId) {
      setSpace(null);
      setMembers([]);
      setLoading(false);
      return;
    }
    const [spaceRes, membersRes] = await Promise.all([
      supabase.from('spaces').select('id, invite_code, anniversary_date, created_at').eq('id', spaceId).maybeSingle(),
      supabase.from('profiles').select('*').eq('space_id', spaceId),
    ]);
    if (spaceRes.error) console.warn('[couple] failed to load space:', spaceRes.error.message);
    if (membersRes.error) console.warn('[couple] failed to load profiles:', membersRes.error.message);
    setSpace((spaceRes.data as Space | null) ?? null);
    setMembers((membersRes.data as Profile[] | null) ?? []);
    setLoading(false);
  }, [spaceId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // 상대가 나중에 참여하거나 기념일이 바뀌면 반영
  useEffect(() => {
    if (!spaceId) return;
    const channel = supabase
      .channel(`space:${spaceId}:${instanceId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spaces', filter: `id=eq.${spaceId}` }, () => {
        reload();
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles', filter: `space_id=eq.${spaceId}` },
        () => {
          reload();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, reload, instanceId]);

  // 내 폰의 시간대를 프로필에 저장 (상대 화면에 내 현지 시각을 보여 주기 위해).
  // 여행 등으로 바뀔 수 있으니 앱이 다시 켜질 때마다 확인
  const membersRef = useRef(members);
  membersRef.current = members;
  const zoneUnsupportedRef = useRef(false);
  const syncMyTimeZone = useCallback(async () => {
    if (!userId || zoneUnsupportedRef.current) return;
    const mine = membersRef.current.find((m) => m.id === userId);
    const zone = deviceTimeZone();
    if (!mine || !zone || mine.time_zone === zone) return;
    const { error } = await supabase.from('profiles').update({ time_zone: zone }).eq('id', userId);
    if (error) {
      // time_zone 컬럼이 아직 없으면 (SQL 미실행) 조용히 중단
      zoneUnsupportedRef.current = true;
      console.warn('[couple] could not save time zone:', error.message);
      return;
    }
    await reload();
  }, [userId, reload]);

  useEffect(() => {
    syncMyTimeZone();
  }, [members, syncMyTimeZone]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncMyTimeZone();
    });
    return () => sub.remove();
  }, [syncMyTimeZone]);

  const value = useMemo<CoupleState>(() => {
    const me = members.find((m) => m.id === userId) ?? profile ?? null;
    const partner = members.find((m) => m.id !== userId) ?? null;
    return { space, me, partner, loading, reload };
  }, [members, userId, profile, space, loading, reload]);

  return createElement(CoupleContext.Provider, { value }, children);
}

/** CoupleProvider 안에서 커플 정보 읽기 */
export function useCouple(): CoupleState {
  const ctx = useContext(CoupleContext);
  if (!ctx) throw new Error('useCouple must be used inside CoupleProvider.');
  return ctx;
}
