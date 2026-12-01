import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

import { addDays, startOfDay, toDateKey } from './dates';
import { t } from './i18n';
import { ANDROID_CHANNEL, ensureAndroidChannel, getReminderPermission } from './reminders';
import { supabase } from './supabase';

const KEY = 'via.dailyReminder';
const KIND = 'daily-photo';
/** 다른 멤버가 사진을 올렸다는 알림 */
export const DAILY_NEW_KIND = 'daily-photo-new';
/** 앞으로 며칠 치를 예약할지 (앱을 열 때마다 다시 채움) */
const DAYS = 7;

export interface DailyReminderPref {
  enabled: boolean;
  hour: number;
  minute: number;
}

const DEFAULT_PREF: DailyReminderPref = { enabled: false, hour: 21, minute: 0 };

export async function getDailyReminderPref(): Promise<DailyReminderPref> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT_PREF, ...(JSON.parse(raw) as Partial<DailyReminderPref>) } : DEFAULT_PREF;
  } catch {
    return DEFAULT_PREF;
  }
}

export async function setDailyReminderPref(pref: DailyReminderPref): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(pref));
}

async function cancelDailyReminders() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as { kind?: string } | null)?.kind === KIND)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/**
 * 하루 한 장 알림을 다시 예약 (앞으로 7일, 정한 시각)
 * 오늘 이미 어느 캘린더에든 올렸으면 오늘 알림은 건너뜀
 */
export async function syncDailyReminders(userId: string | null): Promise<void> {
  try {
    await cancelDailyReminders();
    if (!userId) return;
    const pref = await getDailyReminderPref();
    if (!pref.enabled || (await getReminderPermission()) !== 'granted') return;

    const today = startOfDay(new Date());
    const { data } = await supabase
      .from('daily_photos')
      .select('id')
      .eq('user_id', userId)
      .eq('local_date', toDateKey(today))
      .limit(1);
    const postedToday = (data?.length ?? 0) > 0;

    await ensureAndroidChannel();
    for (let i = 0; i < DAYS; i++) {
      if (i === 0 && postedToday) continue;
      const at = addDays(today, i);
      at.setHours(pref.hour, pref.minute, 0, 0);
      if (at.getTime() <= Date.now()) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: `daily-${toDateKey(at)}`,
        content: { title: t('dailyReminderTitle'), body: t('dailyReminderBody'), sound: 'default', data: { kind: KIND } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: ANDROID_CHANNEL },
      });
    }
  } catch (e) {
    console.warn('[daily] could not schedule reminders:', e);
  }
}

/**
 * 알림을 눌렀을 때 갈 곳
 * - 매일 알림: 하루 한 장 탭
 * - 다른 멤버가 올렸다는 알림: 그날 사진
 */
export function dailyResponseTarget(
  response: Notifications.NotificationResponse | null | undefined,
): { tab: true } | { spaceId: string; date: string } | null {
  const data = response?.notification.request.content.data as { kind?: string; spaceId?: string; date?: string } | null;
  if (data?.kind === KIND) return { tab: true };
  if (data?.kind === DAILY_NEW_KIND && data.spaceId && data.date) return { spaceId: data.spaceId, date: data.date };
  return null;
}
