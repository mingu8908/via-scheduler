import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { CalendarEvent } from '../types/database';
import { fromDbEvents } from './allDay';
import { resolveViewerOwner } from './colors';
import { formatMonthDayWeekday, formatTime } from './dates';
import { supabase } from './supabase';

/** 앞으로 며칠 안의 일정까지 알림을 예약할지 */
const LOOKAHEAD_DAYS = 30;
/** iOS 는 앱당 예약 알림을 64개까지만 보관하므로 여유 있게 제한 */
const MAX_SCHEDULED = 60;
/** 종일 일정 알림 기준 시각 (애플 캘린더처럼 당일 오전 9시) */
const ALL_DAY_REMINDER_HOUR = 9;

const REMINDER_KIND = 'event-reminder';
const ANDROID_CHANNEL = 'reminders';

const EVENT_COLUMNS =
  'id, space_id, creator_id, title, description, location, start_time, end_time, is_all_day, owner_type, color_hex, remind_minutes_before';

// 앱을 보고 있을 때도 알림 배너를 띄움
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type ReminderPermission = 'granted' | 'denied' | 'undetermined';

export async function getReminderPermission(): Promise<ReminderPermission> {
  const { status } = await Notifications.getPermissionsAsync();
  return status as ReminderPermission;
}

/** 처음 한 번만 시스템 권한 팝업을 띄움 (이미 거절했다면 다시 묻지 않음) */
export async function ensureReminderPermission(): Promise<ReminderPermission> {
  const current = await getReminderPermission();
  if (current !== 'undetermined') return current;
  const { status } = await Notifications.requestPermissionsAsync();
  return status as ReminderPermission;
}

/** 알림이 울릴 시각. 종일 일정은 당일 오전 9시 기준 */
export function reminderTime(event: CalendarEvent): Date | null {
  if (event.remind_minutes_before === null) return null;
  const base = new Date(event.start_time);
  if (event.is_all_day) base.setHours(ALL_DAY_REMINDER_HOUR, 0, 0, 0);
  return new Date(base.getTime() - event.remind_minutes_before * 60 * 1000);
}

function reminderBody(event: CalendarEvent): string {
  const start = new Date(event.start_time);
  const minutes = event.remind_minutes_before ?? 0;
  let when: string;
  if (event.is_all_day) {
    when = `All day · ${formatMonthDayWeekday(start)}`;
  } else if (minutes === 0) {
    when = `Now · ${formatTime(start)}`;
  } else {
    const lead = minutes >= 60 && minutes % 60 === 0 ? `${minutes / 60} hr` : `${minutes} min`;
    when = `In ${lead} · ${formatTime(start)}`;
  }
  return event.location ? `${when} · ${event.location}` : when;
}

/** 내 일정 + 함께하는 일정만 내 폰에서 알림 (상대 개인 일정은 제외) */
function isMineOrTogether(event: CalendarEvent, viewerId: string): boolean {
  return resolveViewerOwner(event, viewerId) !== 'partner';
}

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: 'Event reminders',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

let syncing: Promise<void> | null = null;
let pendingArgs: [string, string] | null = null;

/**
 * 서버에서 앞으로 30일 일정을 다시 읽어 이 폰의 예약 알림을 전부 새로 맞춥니다.
 * (상대가 일정을 추가/수정/삭제해도 이 함수를 다시 부르면 반영됨)
 */
export function syncReminders(spaceId: string, viewerId: string): Promise<void> {
  if (syncing) {
    // 진행 중이면 끝난 뒤 한 번만 더 실행
    pendingArgs = [spaceId, viewerId];
    return syncing;
  }
  syncing = doSync(spaceId, viewerId).finally(() => {
    syncing = null;
    if (pendingArgs) {
      const [s, v] = pendingArgs;
      pendingArgs = null;
      void syncReminders(s, v);
    }
  });
  return syncing;
}

async function doSync(spaceId: string, viewerId: string) {
  if ((await getReminderPermission()) !== 'granted') return;

  const now = new Date();
  const until = new Date(now.getTime() + LOOKAHEAD_DAYS * 24 * 60 * 60 * 1000);
  const { data, error } = await supabase
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('space_id', spaceId)
    .not('remind_minutes_before', 'is', null)
    // 종일 일정(UTC 자정 저장)이 시간대 차이로 빠지지 않도록 하루 여유
    .gte('end_time', new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString())
    .lt('start_time', until.toISOString())
    .order('start_time', { ascending: true });
  if (error) {
    console.warn('[reminders] failed to load events:', error.message);
    return;
  }

  const upcoming = fromDbEvents(data as CalendarEvent[] | null)
    .filter((e) => isMineOrTogether(e, viewerId))
    .map((e) => ({ event: e, at: reminderTime(e) }))
    .filter((r): r is { event: CalendarEvent; at: Date } => r.at !== null && r.at.getTime() > now.getTime())
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_SCHEDULED);

  await ensureAndroidChannel();
  await cancelEventReminders();
  for (const { event, at } of upcoming) {
    await Notifications.scheduleNotificationAsync({
      identifier: `event-${event.id}`,
      content: {
        title: event.title,
        body: reminderBody(event),
        sound: 'default',
        data: { kind: REMINDER_KIND, eventId: event.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: ANDROID_CHANNEL,
      },
    });
  }
}

/** 이 앱이 예약한 일정 알림만 취소 (로그아웃 시에도 사용) */
export async function cancelEventReminders() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as { kind?: string } | null)?.kind === REMINDER_KIND)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/** 알림을 눌렀을 때 열 일정 id */
export function eventIdFromResponse(response: Notifications.NotificationResponse | null): string | null {
  const data = response?.notification.request.content.data as { kind?: string; eventId?: string } | undefined;
  return data?.kind === REMINDER_KIND && data.eventId ? data.eventId : null;
}
