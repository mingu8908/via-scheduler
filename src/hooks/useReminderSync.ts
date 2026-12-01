import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import { cancelEventReminders, ensureReminderPermission, eventIdFromResponse, syncReminders } from '../lib/reminders';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import { useI18n } from '../providers/LanguageProvider';
import { useSpaces } from './useSpaces';

/**
 * 이 폰의 일정 알림을 서버 일정과 계속 맞춥니다. (루트에서 한 번만 사용)
 * - 로그인 + 캘린더가 하나 이상 있으면: 권한 요청 → 내 모든 캘린더의 앞으로 30일 알림 예약
 * - 앱이 다시 켜질 때 / 누가 일정을 바꿀 때(Realtime) / 캘린더가 늘거나 줄 때: 다시 예약
 * - 로그아웃: 예약된 알림 취소
 * - 알림을 누르면 해당 일정 상세 페이지로 이동
 *
 * @param ready 메인 화면 라우팅이 끝났는지 (그 전에 이동하면 리다이렉트에 덮임)
 */
export function useReminderSync(ready: boolean) {
  const { session, initializing } = useAuth();
  const { spaces, loaded } = useSpaces();
  const router = useRouter();
  const userId = session?.user.id ?? null;
  // 캘린더 목록이 바뀔 때만 다시 구독하도록 문자열 키로
  const spaceKey = useMemo(() => spaces.map((s) => s.space.id).sort().join(','), [spaces]);
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;
  const { lang } = useI18n();

  // 언어를 바꾸면 이미 예약된 알림 문구도 새 언어로 다시 예약
  const prevLang = useRef(lang);
  useEffect(() => {
    if (prevLang.current === lang) return;
    prevLang.current = lang;
    if (userId && spaceKey) void syncReminders(spaceKey.split(','), userId);
  }, [lang, userId, spaceKey]);

  useEffect(() => {
    if (initializing) return;
    if (!userId) {
      void cancelEventReminders();
      return;
    }
    if (!loaded) return;
    if (!spaceKey) {
      // 캘린더를 모두 나갔으면 남은 알림 정리
      void cancelEventReminders();
      return;
    }
    const spaceIds = spaceKey.split(',');

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resync = () => {
      clearTimeout(timer);
      // 여러 변경이 한꺼번에 와도 한 번만
      timer = setTimeout(() => void syncReminders(spaceIds, userId), 1500);
    };

    (async () => {
      await ensureReminderPermission();
      if (!cancelled) await syncReminders(spaceIds, userId);
    })();

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') resync();
    });

    const channel = supabase
      .channel(`reminders:${userId}:${instanceId}`)
      // 보안 규칙(RLS) 때문에 내가 멤버인 캘린더의 일정 변경만 들어옴
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events' }, resync)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'events' }, resync)
      // DELETE 는 filter 가 적용되지 않으므로 필터 없이 구독
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'events' }, resync)
      .subscribe();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      appStateSub.remove();
      supabase.removeChannel(channel);
    };
  }, [initializing, userId, loaded, spaceKey, instanceId]);

  // 알림 탭 → 일정 상세
  const lastResponse = Notifications.useLastNotificationResponse();
  const handledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !lastResponse) return;
    const key = `${lastResponse.notification.request.identifier}:${lastResponse.notification.date}`;
    if (handledRef.current === key) return;
    handledRef.current = key;
    const target = eventIdFromResponse(lastResponse);
    if (target) {
      router.push({
        pathname: '/event/[id]',
        params: target.occurrence ? { id: target.id, occ: target.occurrence } : { id: target.id },
      });
    }
  }, [ready, lastResponse, router]);
}
