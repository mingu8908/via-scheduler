import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  LayoutAnimation,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CalendarHeader } from '../../components/calendar/CalendarHeader';
import { DayTimeline } from '../../components/calendar/DayTimeline';
import { MonthGrid } from '../../components/calendar/MonthGrid';
import { WeekStrip } from '../../components/calendar/WeekStrip';
import { AddEventModal, type EventFormValues } from '../../components/events/AddEventModal';
import { useCouple } from '../../hooks/useCouple';
import { useEvents } from '../../hooks/useEvents';
import { colorForNewEvent, DEFAULT_MY_COLOR, DEFAULT_PARTNER_COLOR, getEventPalette, IOS } from '../../lib/colors';
import {
  addDays,
  formatMonthDayWeekday,
  formatTime,
  fromDateKey,
  getMonthGrid,
  isSameDay,
  roundToQuarterHour,
  startOfDay,
  toDateKey,
} from '../../lib/dates';
import { eventsOnDay } from '../../lib/layoutEvents';
import { useAuth } from '../../providers/AuthProvider';
import type { CalendarEvent } from '../../types/database';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function CalendarScreen() {
  const { session, profile, signOut } = useAuth();
  const router = useRouter();
  const userId = session?.user.id ?? '';
  const spaceId = profile?.space_id ?? null;

  const { space, me, partner } = useCouple();

  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [isMonthView, setIsMonthView] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalStart, setModalStart] = useState(() => roundToQuarterHour(new Date()));

  // 선택한 날짜가 속한 달의 6주 그리드 전체를 조회 범위로 사용 (월이 바뀔 때만 재조회)
  const monthKey = `${selectedDate.getFullYear()}-${selectedDate.getMonth()}`;
  const [rangeStart, rangeEnd] = useMemo(() => {
    const grid = getMonthGrid(selectedDate);
    return [grid[0], addDays(grid[grid.length - 1], 1)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey]);

  const { events, loading, error, addEvent, deleteEvent } = useEvents(spaceId, rangeStart, rangeEnd);

  // 날짜별 점 색상 (최대 3개)
  const dotColorsByKey = useMemo(() => {
    const map = new Map<string, string[]>();
    for (let d = new Date(rangeStart); d < rangeEnd; d = addDays(d, 1)) {
      const dayEvents = eventsOnDay(events, d);
      if (dayEvents.length === 0) continue;
      const colors: string[] = [];
      for (const ev of dayEvents) {
        const c = getEventPalette(ev, userId, me, partner).barColors[0];
        if (!colors.includes(c)) colors.push(c);
        if (colors.length >= 3) break;
      }
      map.set(toDateKey(d), colors);
    }
    return map;
  }, [events, rangeStart, rangeEnd, userId, me, partner]);

  const dayEvents = useMemo(() => eventsOnDay(events, selectedDate), [events, selectedDate]);

  const selectDate = useCallback((d: Date) => setSelectedDate(startOfDay(d)), []);

  const toggleMonthView = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setIsMonthView((v) => !v);
  };

  // 월간 달력에서 날짜를 고르면 주간 보기로 접고 해당 날짜 타임라인을 보여 줌
  const selectFromMonth = (d: Date) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    selectDate(d);
    setIsMonthView(false);
  };

  const openAddModal = (start?: Date) => {
    if (start) {
      setModalStart(start);
    } else {
      // + 버튼: 선택한 날짜 + 현재 시각(15분 반올림)
      const now = roundToQuarterHour(new Date());
      const s = new Date(selectedDate);
      s.setHours(now.getHours(), now.getMinutes(), 0, 0);
      setModalStart(s);
    }
    setModalVisible(true);
  };

  const handleSubmit = async (v: EventFormValues) => {
    if (!spaceId || !userId) throw new Error('Couple space not found.');
    await addEvent({
      space_id: spaceId,
      creator_id: userId,
      title: v.title,
      description: v.description,
      location: v.location,
      start_time: v.start.toISOString(),
      end_time: v.end.toISOString(),
      is_all_day: v.isAllDay,
      owner_type: v.ownerType,
      color_hex: colorForNewEvent(v.ownerType, me, partner),
      remind_minutes_before: v.remindMinutesBefore,
    });
    if (!isSameDay(v.start, selectedDate)) selectDate(v.start);
  };

  const handlePressEvent = (ev: CalendarEvent) => {
    const start = new Date(ev.start_time);
    const end = new Date(ev.end_time);
    const owner = getEventPalette(ev, userId, me, partner).owner;
    const ownerLabel =
      owner === 'both' ? 'Together' : owner === 'mine' ? me?.nickname || 'Me' : partner?.nickname || 'Partner';
    const timeText = ev.is_all_day
      ? 'All day'
      : `${formatMonthDayWeekday(start)} ${formatTime(start)} – ${
          isSameDay(start, end) ? '' : `${formatMonthDayWeekday(end)} `
        }${formatTime(end)}`;
    const lines = [timeText, `👤 ${ownerLabel}`, ev.location ? `📍 ${ev.location}` : null, ev.description]
      .filter(Boolean)
      .join('\n');

    Alert.alert(ev.title, lines, [
      { text: 'Close', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Delete this event?', 'It will also be removed from your partner\'s calendar.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                try {
                  await deleteEvent(ev.id);
                } catch (e) {
                  Alert.alert('Could not delete', e instanceof Error ? e.message : String(e));
                }
              },
            },
          ]);
        },
      },
    ]);
  };

  const showInviteCode = () => {
    if (!space) return;
    Alert.alert(
      `Invite code: ${space.invite_code}`,
      partner
        ? `You're already connected with ${partner.nickname || 'your partner'}.`
        : 'Ask your partner to tap "Join with Code" in the app and enter this code.',
      [
        { text: 'Close', style: 'cancel' },
        {
          text: 'Share',
          onPress: () => {
            Share.share({ message: `Join our shared calendar on via! Invite code: ${space.invite_code}` });
          },
        },
      ],
    );
  };

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'You can sign in with a different account.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => signOut() },
    ]);
  };

  const openMenu = () => {
    const title = `${me?.nickname || 'Me'} · ${session?.user.email ?? ''}`;
    const actions = [showInviteCode, () => router.navigate('/settings'), confirmSignOut];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          options: ['Show Invite Code', 'Settings', 'Sign Out', 'Cancel'],
          destructiveButtonIndex: 2,
          cancelButtonIndex: 3,
        },
        (index) => actions[index]?.(),
      );
    } else {
      Alert.alert(title, undefined, [
        { text: 'Show Invite Code', onPress: showInviteCode },
        { text: 'Sign Out', style: 'destructive', onPress: confirmSignOut },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  // 라우팅 분기 직전 잠깐 렌더될 수 있으므로 가드
  if (!session || !spaceId) return null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <CalendarHeader
        selectedDate={selectedDate}
        anniversary={space?.anniversary_date ? fromDateKey(space.anniversary_date) : null}
        myName={me?.nickname || 'Me'}
        myColor={me?.color_hex || DEFAULT_MY_COLOR}
        partnerColor={partner?.color_hex || DEFAULT_PARTNER_COLOR}
        partnerName={partner?.nickname ?? null}
        isMonthView={isMonthView}
        onToggleMonthView={toggleMonthView}
        onPressToday={() => selectDate(new Date())}
        onPressMenu={openMenu}
        onPressBanner={showInviteCode}
      />

      {isMonthView ? (
        <MonthGrid
          selectedDate={selectedDate}
          onSelectDate={selectFromMonth}
          onChangeMonth={selectDate}
          dotColorsByKey={dotColorsByKey}
        />
      ) : (
        <WeekStrip selectedDate={selectedDate} onSelectDate={selectDate} dotColorsByKey={dotColorsByKey} />
      )}

      <View style={styles.dayBar}>
        <Text style={styles.dayBarText}>{formatMonthDayWeekday(selectedDate)}</Text>
        {loading ? (
          <ActivityIndicator size="small" />
        ) : (
          <Text style={styles.dayBarCount}>{dayEvents.length === 0 ? 'No events' : `${dayEvents.length} event${dayEvents.length > 1 ? 's' : ''}`}</Text>
        )}
      </View>
      {error && <Text style={styles.error}>Could not load events: {error}</Text>}

      <DayTimeline
        date={selectedDate}
        events={dayEvents}
        viewerId={userId}
        me={me}
        partner={partner}
        onPressEvent={handlePressEvent}
        onPressEmptySlot={(start) => openAddModal(start)}
      />

      <Pressable
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        onPress={() => openAddModal()}
        accessibilityLabel="Add event"
      >
        <Ionicons name="add" size={32} color="#fff" />
      </Pressable>

      <AddEventModal
        visible={modalVisible}
        initialStart={modalStart}
        me={me}
        partner={partner}
        onClose={() => setModalVisible(false)}
        onSubmit={handleSubmit}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.background },
  dayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: IOS.separator,
  },
  dayBarText: { fontSize: 15, fontWeight: '700', color: IOS.label },
  dayBarCount: { fontSize: 13, color: IOS.secondaryLabel },
  error: { color: IOS.red, fontSize: 12, paddingHorizontal: 16, paddingVertical: 4 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: IOS.red,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabPressed: { transform: [{ scale: 0.94 }], opacity: 0.9 },
});
