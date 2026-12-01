import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { DAILY_NEW_KIND } from '../lib/dailyReminder';
import { t } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import type { DailyPhoto } from '../types/database';
import { useSpaces } from './useSpaces';

const SEEN_KEY = 'via.dailySeenAt';

interface DailyNoticeState {
  /** 하루 한 장 탭을 마지막으로 본 뒤 다른 멤버가 올린 사진 수 */
  unseen: number;
  /** 하루 한 장 탭을 보고 있는지 (보는 중이면 배지/배너 없음) */
  setFocused: (focused: boolean) => void;
}

const DailyNoticeContext = createContext<DailyNoticeState | undefined>(undefined);

/**
 * 다른 멤버가 하루 한 장을 올리면 알려 줍니다 (루트에서 한 번만 사용)
 * - 앱을 쓰는 중이면 바로 배너 알림 (누르면 그날 사진)
 * - 하루 한 장 탭에 새 사진 수 배지
 * 앱이 꺼져 있을 때의 알림은 서버 푸시가 필요해서 나중에 추가
 */
export function DailyNoticeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { spaces } = useSpaces();
  const me = session?.user.id ?? null;
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const focusedRef = useRef(false);
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;
  const spaceKey = useMemo(() => spaces.map((s) => s.space.id).sort().join(','), [spaces]);
  const spacesRef = useRef(spaces);
  spacesRef.current = spaces;

  // 마지막으로 본 시각 (처음 쓰는 폰이면 지금부터)
  useEffect(() => {
    AsyncStorage.getItem(SEEN_KEY)
      .then((v) => {
        if (v) setSeenAt(v);
        else {
          const now = new Date().toISOString();
          setSeenAt(now);
          void AsyncStorage.setItem(SEEN_KEY, now);
        }
      })
      .catch(() => setSeenAt(new Date().toISOString()));
  }, []);

  const markSeen = useCallback(() => {
    const now = new Date().toISOString();
    setSeenAt(now);
    setUnseen(0);
    AsyncStorage.setItem(SEEN_KEY, now).catch(() => undefined);
  }, []);

  const recount = useCallback(async () => {
    if (!me || !seenAt || !spaceKey || focusedRef.current) {
      setUnseen(0);
      return;
    }
    const { count, error } = await supabase
      .from('daily_photos')
      .select('id', { count: 'exact', head: true })
      .in('space_id', spaceKey.split(','))
      .neq('user_id', me)
      .gt('created_at', seenAt);
    if (!error) setUnseen(count ?? 0);
  }, [me, seenAt, spaceKey]);

  useEffect(() => {
    recount();
  }, [recount]);

  useEffect(() => {
    if (!me) return;
    const onInsert = (row: DailyPhoto) => {
      if (row.user_id === me) return;
      const info = spacesRef.current.find((s) => s.space.id === row.space_id);
      if (!info) return;
      if (focusedRef.current) {
        markSeen();
        return;
      }
      recount();
      if (AppState.currentState === 'active') {
        const name = info.members.find((m) => m.id === row.user_id)?.nickname || '?';
        void Notifications.scheduleNotificationAsync({
          content: {
            title: t('partnerPostedTitle', { name }),
            body: row.caption || t('partnerPostedBody'),
            sound: 'default',
            data: { kind: DAILY_NEW_KIND, spaceId: row.space_id, date: row.local_date },
          },
          trigger: null,
        }).catch(() => undefined);
      }
    };
    const channel = supabase
      .channel(`daily-notice:${me}:${instanceId}`)
      // 보안 규칙(RLS) 때문에 내가 멤버인 캘린더의 사진만 들어옴
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'daily_photos' }, (p) => onInsert(p.new as DailyPhoto))
      .subscribe();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') recount();
    });
    return () => {
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [me, instanceId, recount, markSeen]);

  const setFocused = useCallback(
    (focused: boolean) => {
      focusedRef.current = focused;
      if (focused) markSeen();
    },
    [markSeen],
  );

  const value = useMemo(() => ({ unseen, setFocused }), [unseen, setFocused]);
  return createElement(DailyNoticeContext.Provider, { value }, children);
}

export function useDailyNotice(): DailyNoticeState {
  const ctx = useContext(DailyNoticeContext);
  if (!ctx) throw new Error('useDailyNotice must be used inside DailyNoticeProvider.');
  return ctx;
}
