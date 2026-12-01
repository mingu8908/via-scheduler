import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { isDailyReminderResponse, syncDailyReminders } from '../lib/dailyReminder';
import { useAuth } from '../providers/AuthProvider';
import { useI18n } from '../providers/LanguageProvider';

/**
 * 하루 한 장 알림 예약을 맞춥니다 (루트에서 한 번만 사용)
 * - 앱을 열 때 / 다시 켤 때 / 언어를 바꿀 때 다시 예약
 * - 알림을 누르면 하루 한 장 탭으로 이동
 */
export function useDailyReminderSync(ready: boolean) {
  const { session, initializing } = useAuth();
  const { lang } = useI18n();
  const router = useRouter();
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (initializing) return;
    void syncDailyReminders(userId);
    if (!userId) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncDailyReminders(userId);
    });
    return () => sub.remove();
  }, [initializing, userId, lang]);

  // 알림 탭 → 하루 한 장 탭
  const lastResponse = Notifications.useLastNotificationResponse();
  const handledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !lastResponse || !isDailyReminderResponse(lastResponse)) return;
    const key = `${lastResponse.notification.request.identifier}:${lastResponse.notification.date}`;
    if (handledRef.current === key) return;
    handledRef.current = key;
    router.navigate('/(tabs)/daily');
  }, [ready, lastResponse, router]);
}
