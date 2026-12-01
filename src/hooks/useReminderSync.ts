import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { cancelEventReminders, ensureReminderPermission, eventIdFromResponse, syncReminders } from '../lib/reminders';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import { useI18n } from '../providers/LanguageProvider';

/**
 * 이 폰의 일정 알림을 서버 일정과 계속 맞춥니다. (루트에서 한 번만 사용)
 * - 로그인 + 커플 연결 후: 권한 요청 → 앞으로 30일 알림 예약
 * - 앱이 다시 켜질 때 / 둘 중 누가 일정을 바꿀 때(Realtime): 다시 예약
 * - 로그아웃: 예약된 알림 취소
 * - 알림을 누르면 해당 일정 상세 페이지로 이동
 *
 * @param ready 메인 화면 라우팅이 끝났는지 (그 전에 이동하면 리다이렉트에 덮임)
 */
export function useReminderSync(ready: boolean) {
  const { session, profile, initializing } = useAuth();
  const router = useRouter();
  const userId = session?.user.id ?? null;
  const spaceId = profile?.space_id ?? null;
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;
  const { lang } = useI18n();

  // 언어를 바꾸면 이미 예약된 알림 문구도 새 언어로 다시 예약
  const prevLang = useRef(lang);
  useEffect(() => {
    if (prevLang.current === lang) return;
    prevLang.current = lang;
    if (userId && spaceId) void syncReminders(spaceId, userId);
  }, [lang, userId, spaceId]);

  useEffect(() => {
    if (initializing) return;
    if (!userId) {
      void cancelEventReminders();
      return;
    }
    if (!spaceId) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resync = () => {
      clearTimeout(timer);
      // 여러 변경이 한꺼번에 와도 한 번만
      timer = setTimeout(() => void syncReminders(spaceId, userId), 1500);
    };

    (async () => {
      await ensureReminderPermission();
      if (!cancelled) await syncReminders(spaceId, userId);
    })();

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') resync();
    });

    const channel = supabase
      .channel(`reminders:${spaceId}:${instanceId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events', filter: `space_id=eq.${spaceId}` }, resync)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'events', filter: `space_id=eq.${spaceId}` }, resync)
      // DELETE 는 filter 가 적용되지 않으므로 필터 없이 구독
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'events' }, resync)
      .subscribe();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      appStateSub.remove();
      supabase.removeChannel(channel);
    };
  }, [initializing, userId, spaceId, instanceId]);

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
