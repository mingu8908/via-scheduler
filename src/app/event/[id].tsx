import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCouple } from '../../hooks/useCouple';
import { getEventPalette, IOS } from '../../lib/colors';
import { addDays, formatMonthDayWeekday, formatTime, isSameDay } from '../../lib/dates';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import type { CalendarEvent } from '../../types/database';

const EVENT_COLUMNS =
  'id, space_id, creator_id, title, description, location, start_time, end_time, is_all_day, owner_type, color_hex, remind_minutes_before';

function formatAlert(minutes: number | null): string {
  if (minutes === null) return 'None';
  if (minutes === 0) return 'At time of event';
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'} before`;
  return `${minutes} minutes before`;
}

function formatDuration(start: Date, end: Date): string {
  const mins = Math.round((end.getTime() - start.getTime()) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h} hr ${m} min`;
  if (h) return `${h} hr`;
  return `${m} min`;
}

/** 일정 상세 페이지 (캘린더에서 일정 블록을 누르면 열림) */
export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const { me, partner } = useCouple();
  const userId = session?.user.id ?? '';

  const [event, setEvent] = useState<CalendarEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase.from('events').select(EVENT_COLUMNS).eq('id', id).maybeSingle();
    if (error) console.warn('[event] failed to load:', error.message);
    setEvent((data as CalendarEvent | null) ?? null);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // 상대가 이 일정을 수정/삭제하면 바로 반영
  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`event:${id}:${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'events', filter: `id=eq.${id}` }, (p) =>
        setEvent(p.new as CalendarEvent),
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'events' }, (p) => {
        if ((p.old as Partial<CalendarEvent>).id === id) setEvent(null);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  const confirmDelete = () => {
    if (!event) return;
    Alert.alert('Delete this event?', "It will also be removed from your partner's calendar.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete Event',
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          const { error } = await supabase.from('events').delete().eq('id', event.id);
          setDeleting(false);
          if (error) {
            Alert.alert('Could not delete', error.message);
            return;
          }
          router.back();
        },
      },
    ]);
  };

  // 기본 헤더 대신 직접 만든 상단 바 사용 (상태바와 겹치지 않도록 SafeArea 위쪽 여백 포함)
  const header = (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={26} color={IOS.red} />
          <Text style={styles.backText}>Calendar</Text>
        </Pressable>
      </View>
    </>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {header}
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      </SafeAreaView>
    );
  }

  if (!event) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {header}
        <View style={styles.center}>
          <Ionicons name="calendar-outline" size={40} color={IOS.secondaryLabel} />
          <Text style={styles.emptyText}>This event no longer exists.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const palette = getEventPalette(event, userId, me, partner);
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  const ownerLabel =
    palette.owner === 'both'
      ? 'Together'
      : palette.owner === 'mine'
        ? me?.nickname || 'Me'
        : partner?.nickname || 'Partner';
  const creatorName = event.creator_id === userId ? me?.nickname || 'You' : partner?.nickname || 'Partner';

  // 종일 일정의 end 는 다음날 00:00 (배타적) 이므로 하루 빼서 표시
  const allDayLastDay = addDays(end, -1);
  const dateLine = event.is_all_day
    ? isSameDay(start, allDayLastDay)
      ? formatMonthDayWeekday(start)
      : `${formatMonthDayWeekday(start)} – ${formatMonthDayWeekday(allDayLastDay)}`
    : isSameDay(start, end)
      ? formatMonthDayWeekday(start)
      : `${formatMonthDayWeekday(start)} – ${formatMonthDayWeekday(end)}`;
  const timeLine = event.is_all_day
    ? 'All day'
    : `${formatTime(start)} – ${formatTime(end)}  ·  ${formatDuration(start, end)}`;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        {/* 제목 + 누구의 일정 */}
        <View style={styles.titleRow}>
          <View style={styles.titleBar}>
            {palette.barColors.map((c, i) => (
              <View key={`${c}-${i}`} style={[styles.titleBarPart, { backgroundColor: c }]} />
            ))}
          </View>
          <View style={styles.titleTextBox}>
            <Text style={styles.title}>{event.title}</Text>
            <View style={[styles.ownerChip, { backgroundColor: palette.background }]}>
              <Text style={[styles.ownerChipText, { color: palette.text }]}>{ownerLabel}</Text>
            </View>
          </View>
        </View>

        {/* 날짜/시간 */}
        <View style={styles.group}>
          <InfoRow icon="calendar-outline" label={dateLine} sub={timeLine} />
          {!!event.location && (
            <>
              <View style={styles.separator} />
              <InfoRow icon="location-outline" label={event.location} />
            </>
          )}
          <View style={styles.separator} />
          <InfoRow icon="notifications-outline" label="Alert" value={formatAlert(event.remind_minutes_before)} />
        </View>

        {/* 메모 */}
        {!!event.description && (
          <>
            <Text style={styles.groupHeader}>NOTES</Text>
            <View style={[styles.group, styles.groupAfterHeader]}>
              <Text style={styles.notes}>{event.description}</Text>
            </View>
          </>
        )}

        <Text style={styles.meta}>Added by {creatorName}</Text>

        <Pressable
          onPress={confirmDelete}
          disabled={deleting}
          style={({ pressed }) => [styles.group, styles.deleteRow, (pressed || deleting) && styles.pressed]}
        >
          {deleting ? <ActivityIndicator /> : <Text style={styles.deleteText}>Delete Event</Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({
  icon,
  label,
  sub,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub?: string;
  value?: ReactNode;
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={22} color={IOS.secondaryLabel} />
      </View>
      <View style={styles.infoTextBox}>
        <Text style={styles.infoLabel}>{label}</Text>
        {!!sub && <Text style={styles.infoSub}>{sub}</Text>}
      </View>
      {value !== undefined && <Text style={styles.infoValue}>{value}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: IOS.groupedBackground },
  emptyText: { fontSize: 16, color: IOS.secondaryLabel },
  navBar: { height: 44, justifyContent: 'center', paddingHorizontal: 8 },
  backButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
  backText: { fontSize: 17, color: IOS.red, marginLeft: -2 },
  content: { padding: 16, paddingBottom: 48 },

  titleRow: { flexDirection: 'row', marginTop: 4, marginBottom: 20 },
  titleBar: { width: 6, borderRadius: 3, overflow: 'hidden', marginRight: 12 },
  titleBarPart: { flex: 1 },
  titleTextBox: { flex: 1, alignItems: 'flex-start' },
  title: { fontSize: 28, fontWeight: '800', color: IOS.label, letterSpacing: -0.4 },
  ownerChip: { marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  ownerChipText: { fontSize: 13, fontWeight: '700' },

  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  groupHeader: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  groupAfterHeader: { marginTop: 0 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 50 },

  infoRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, minHeight: 52 },
  infoIcon: { width: 34, alignItems: 'flex-start' },
  infoTextBox: { flex: 1 },
  infoLabel: { fontSize: 17, color: IOS.label },
  infoSub: { fontSize: 15, color: IOS.secondaryLabel, marginTop: 2 },
  infoValue: { fontSize: 16, color: IOS.secondaryLabel, marginLeft: 8 },

  notes: { fontSize: 16, lineHeight: 23, color: IOS.label, padding: 16 },
  meta: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 16, marginLeft: 4 },

  deleteRow: { marginTop: 28, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 17, color: IOS.red, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
