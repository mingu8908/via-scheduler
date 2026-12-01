import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatDday } from '../../components/calendar/CalendarHeader';
import { MemberAvatars } from '../../components/spaces/MemberAvatars';
import { TodoSection } from '../../components/todos/TodoSection';
import { ViaLogo } from '../../components/ViaLogo';
import { spaceDisplayName, useSpaces, type SpaceInfo } from '../../hooks/useSpaces';
import { getEventPalette, IOS } from '../../lib/colors';
import { addDays, formatMonthDayWeekday, formatTime, fromDateKey, getDdayCount, isSameDay, startOfDay } from '../../lib/dates';
import { fetchSpaceEvents } from '../../lib/eventQueries';
import { expandEvents } from '../../lib/recurrence';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { CalendarEvent } from '../../types/database';

/** 다음 일정을 찾을 범위 */
const NEXT_EVENT_DAYS = 60;

/** 홈: 내 캘린더 목록 */
export default function CalendarListScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { spaces } = useSpaces();
  const { t } = useI18n();
  const userId = session?.user.id ?? '';

  // 캘린더별 다음 일정 (화면에 돌아올 때마다 새로)
  const [nextBySpace, setNextBySpace] = useState<Record<string, CalendarEvent | null>>({});
  const spaceKey = spaces.map((s) => s.space.id).join(',');
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const ids = spaceKey ? spaceKey.split(',') : [];
      const now = new Date();
      const until = addDays(now, NEXT_EVENT_DAYS);
      Promise.all(
        ids.map(async (id) => {
          const { data } = await fetchSpaceEvents(id, now, until);
          const next = expandEvents(data, now, until)
            .filter((e) => new Date(e.end_time).getTime() > now.getTime())
            .sort((a, b) => a.start_time.localeCompare(b.start_time))[0];
          return [id, next ?? null] as const;
        }),
      ).then((pairs) => {
        if (!cancelled) setNextBySpace(Object.fromEntries(pairs));
      });
      return () => {
        cancelled = true;
      };
    }, [spaceKey]),
  );

  const openCreate = () => router.push('/new-calendar');
  const openJoin = () => router.push('/join-calendar');
  const openAddMenu = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [t('createCalendar'), t('joinWithCode'), t('cancel')], cancelButtonIndex: 2 },
        (i) => (i === 0 ? openCreate() : i === 1 ? openJoin() : undefined),
      );
    } else {
      Alert.alert(t('calendars'), undefined, [
        { text: t('createCalendar'), onPress: openCreate },
        { text: t('joinWithCode'), onPress: openJoin },
        { text: t('cancel'), style: 'cancel' },
      ]);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.titleRow}>
          <View style={styles.titleLeft}>
            <ViaLogo size={34} />
            <Text style={styles.largeTitle}>{t('calendars')}</Text>
          </View>
          <Pressable
            onPress={openAddMenu}
            hitSlop={8}
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
            accessibilityLabel={t('createCalendar')}
          >
            <Ionicons name="add" size={26} color="#fff" />
          </Pressable>
        </View>

        <TodoSection />

        <Text style={styles.count}>
          {spaces.length === 1 ? t('oneCalendar') : t('calendarCount', { n: spaces.length })}
        </Text>

        {spaces.map((info) => (
          <SpaceCard
            key={info.space.id}
            info={info}
            viewerId={userId}
            next={nextBySpace[info.space.id]}
            onPress={() => router.push({ pathname: '/calendar/[spaceId]', params: { spaceId: info.space.id } })}
          />
        ))}

        <View style={styles.buttonRow}>
          <Pressable onPress={openCreate} style={({ pressed }) => [styles.bottomButton, pressed && styles.pressed]}>
            <Text style={styles.bottomButtonText}>{t('createCalendar')}</Text>
          </Pressable>
          <Pressable onPress={openJoin} style={({ pressed }) => [styles.bottomButton, pressed && styles.pressed]}>
            <Text style={styles.bottomButtonText}>{t('joinWithCode')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SpaceCard({
  info,
  viewerId,
  next,
  onPress,
}: {
  info: SpaceInfo;
  viewerId: string;
  /** undefined = 아직 불러오는 중 */
  next: CalendarEvent | null | undefined;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const { space, members, me, partner } = info;
  const ordered = me ? [me, ...members.filter((m) => m.id !== me.id)] : members;
  const people = ordered.map((m) => ({ id: m.id, name: m.nickname || '?', color: m.color_hex }));
  const dday =
    space.dday_enabled && space.anniversary_date ? getDdayCount(fromDateKey(space.anniversary_date)) : null;
  const waiting = space.kind === 'couple' && !partner;

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
      <View style={styles.cardTop}>
        <MemberAvatars people={people} size={30} max={4} showEmptySlot={waiting} />
        <Text style={styles.cardName} numberOfLines={1}>
          {spaceDisplayName(info, t('calendar'))}
        </Text>
        {dday !== null ? (
          <Text style={styles.cardDday}>{formatDday(dday)}</Text>
        ) : space.kind === 'group' ? (
          <Text style={styles.badge}>{t('peopleCount', { n: members.length })}</Text>
        ) : null}
      </View>
      {waiting ? (
        <Text style={styles.nextEmpty}>{t('waitingPartner')}</Text>
      ) : next === undefined ? (
        <View style={styles.nextPlaceholder} />
      ) : next ? (
        <NextEvent event={next} info={info} viewerId={viewerId} />
      ) : (
        <Text style={styles.nextEmpty}>{t('noUpcoming')}</Text>
      )}
    </Pressable>
  );
}

function NextEvent({ event, info, viewerId }: { event: CalendarEvent; info: SpaceInfo; viewerId: string }) {
  const { t } = useI18n();
  const palette = getEventPalette(event, viewerId, {
    kind: info.space.kind,
    me: info.me,
    partner: info.partner,
    members: info.members,
  });
  const start = new Date(event.start_time);
  const today = startOfDay(new Date());
  const time = event.is_all_day ? t('allDayLong') : formatTime(start);
  // 이미 시작한 여러 날 일정은 오늘로 표시
  const shownDay = start.getTime() < today.getTime() ? today : start;
  const when = isSameDay(shownDay, today)
    ? t('todayAt', { time })
    : isSameDay(shownDay, addDays(today, 1))
      ? t('tomorrowAt', { time })
      : `${formatMonthDayWeekday(shownDay)} ${time}`;
  return (
    <View style={styles.next}>
      <View style={styles.nextBar}>
        {palette.barColors.map((c, i) => (
          <View key={`${c}-${i}`} style={[styles.nextBarPart, { backgroundColor: c }]} />
        ))}
      </View>
      <View style={styles.nextText}>
        <Text style={styles.nextTitle} numberOfLines={1}>
          {event.title}
        </Text>
        <Text style={styles.nextWhen} numberOfLines={1}>
          {when}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  content: { padding: 16, paddingBottom: 48 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  largeTitle: { fontSize: 32, fontWeight: '800', color: IOS.label, letterSpacing: -0.5 },
  addButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: IOS.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  count: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: IOS.background, borderRadius: 14, padding: 14, marginBottom: 12 },
  cardPressed: { opacity: 0.7 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { flex: 1, fontSize: 18, fontWeight: '700', color: IOS.label },
  cardDday: { fontSize: 18, fontWeight: '800', color: IOS.label, fontVariant: ['tabular-nums'] },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    color: IOS.secondaryLabel,
    backgroundColor: IOS.groupedBackground,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  next: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 8 },
  nextBar: { width: 4, height: 34, borderRadius: 2, overflow: 'hidden' },
  nextBarPart: { flex: 1 },
  nextText: { flex: 1 },
  nextTitle: { fontSize: 15, fontWeight: '600', color: IOS.label },
  nextWhen: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 1 },
  nextEmpty: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 12 },
  nextPlaceholder: { height: 34, marginTop: 12 },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  bottomButton: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: IOS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomButtonText: { fontSize: 15, fontWeight: '600', color: IOS.blue },
});
