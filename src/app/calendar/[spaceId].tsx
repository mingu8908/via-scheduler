import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  LayoutAnimation,
  Platform,
  Pressable,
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
import { TodoModal } from '../../components/todos/TodoModal';
import { TodoRow } from '../../components/todos/TodoRow';
import { todoOwnerId, useTodos } from '../../hooks/useTodos';
import { toDbTimes } from '../../lib/allDay';
import { spaceDisplayName, useSpace, useSpaces } from '../../hooks/useSpaces';
import { useEvents } from '../../hooks/useEvents';
import { useToast } from '../../components/Toast';
import { copyInviteCode, shareInviteCode } from '../../lib/invite';
import { colorForGroupEvent, colorForNewEvent, getEventPalette, IOS, type PaletteContext } from '../../lib/colors';
import {
  addDays,
  formatMonthDayWeekday,
  fromDateKey,
  getMonthGrid,
  isSameDay,
  roundToQuarterHour,
  startOfDay,
  toDateKey,
} from '../../lib/dates';
import { eventsOnDay } from '../../lib/layoutEvents';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { CalendarEvent, Todo } from '../../types/database';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function CalendarScreen() {
  // todo: 홈에서 '일정으로 만들기'를 누르고 들어온 경우 그 할 일 id
  const {
    spaceId: spaceIdParam,
    todo: todoParam,
    newTitle,
    newLocation,
  } = useLocalSearchParams<{ spaceId: string; todo?: string; newTitle?: string; newLocation?: string }>();
  const { session } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const userId = session?.user.id ?? '';

  const info = useSpace(spaceIdParam);
  const space = info?.space ?? null;
  const spaceId = space?.id ?? null;
  const me = info?.me ?? null;
  const partner = info?.partner ?? null;
  const members = useMemo(() => info?.members ?? [], [info]);
  const kind = space?.kind ?? 'couple';
  const paletteCtx = useMemo<PaletteContext>(() => ({ kind, me, partner, members }), [kind, me, partner, members]);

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

  const { toast, showToast } = useToast();

  const { events, loading, error, addEvent } = useEvents(spaceId, rangeStart, rangeEnd);

  // 날짜별 점 색상 (최대 3개)
  const dotColorsByKey = useMemo(() => {
    const map = new Map<string, string[]>();
    for (let d = new Date(rangeStart); d < rangeEnd; d = addDays(d, 1)) {
      const dayEvents = eventsOnDay(events, d);
      if (dayEvents.length === 0) continue;
      const colors: string[] = [];
      for (const ev of dayEvents) {
        const c = getEventPalette(ev, userId, paletteCtx).barColors[0];
        if (!colors.includes(c)) colors.push(c);
        if (colors.length >= 3) break;
      }
      map.set(toDateKey(d), colors);
    }
    return map;
  }, [events, rangeStart, rangeEnd, userId, paletteCtx]);

  const dayEvents = useMemo(() => eventsOnDay(events, selectedDate), [events, selectedDate]);

  const paletteOf = useCallback(
    (ev: CalendarEvent) => getEventPalette(ev, userId, paletteCtx),
    [userId, paletteCtx],
  );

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

  // ---------- 할 일 ----------
  const { todos, deleteTodo, loaded: todosLoaded } = useTodos();
  const { spaces } = useSpaces();
  const [todoModal, setTodoModal] = useState<{ todo: Todo | null } | null>(null);
  /** 일정으로 바꾸는 중인 할 일 (일정을 저장하면 지움) */
  const [convertingTodo, setConvertingTodo] = useState<Todo | null>(null);
  const dayTodos = useMemo(() => {
    const key = toDateKey(selectedDate);
    return todos
      .filter((x) => x.space_id === spaceId && x.due_date === key)
      .sort(
        (a, b) =>
          Number(a.done) - Number(b.done) ||
          Number(todoOwnerId(a) !== userId) - Number(todoOwnerId(b) !== userId) ||
          a.created_at.localeCompare(b.created_at),
      );
  }, [todos, spaceId, selectedDate, userId]);

  /** 내 할 일이나 내가 부탁한 일만 열어서 고칠 수 있음 (다른 사람 할 일은 보기만) */
  const openTodo = (todo: Todo) => {
    if (todoOwnerId(todo) === userId || todo.creator_id === userId) setTodoModal({ todo });
  };

  const startConvert = (todo: Todo) => {
    setTodoModal(null);
    setConvertingTodo(todo);
    const day = todo.due_date ? fromDateKey(todo.due_date) : selectedDate;
    const now = roundToQuarterHour(new Date());
    const s = new Date(day);
    s.setHours(now.getHours(), now.getMinutes(), 0, 0);
    setModalStart(s);
    // 할 일 모달이 닫히는 애니메이션 뒤에 열기
    setTimeout(() => setModalVisible(true), 350);
  };

  // 홈에서 '일정으로 만들기'로 들어온 경우 바로 일정 입력창 열기 (한 번만)
  const [handledTodoParam, setHandledTodoParam] = useState(false);
  useEffect(() => {
    if (handledTodoParam || !todoParam || !todosLoaded) return;
    setHandledTodoParam(true);
    const todo = todos.find((x) => x.id === todoParam);
    if (todo) {
      if (todo.due_date) selectDate(fromDateKey(todo.due_date));
      startConvert(todo);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todoParam, todosLoaded, todos, handledTodoParam]);

  // 장소에서 '일정 만들기'로 들어온 경우: 제목·장소를 채워서 한 번만 열기
  const [prefill, setPrefill] = useState<{ title?: string; location?: string } | null>(null);
  const [handledPlaceParam, setHandledPlaceParam] = useState(false);
  useEffect(() => {
    if (handledPlaceParam || (!newTitle && !newLocation)) return;
    setHandledPlaceParam(true);
    openAddModal();
    setPrefill({ title: newTitle, location: newLocation });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newTitle, newLocation, handledPlaceParam]);

  const openAddModal = (start?: Date) => {
    setConvertingTodo(null);
    setPrefill(null);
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
    if (!spaceId || !userId) throw new Error(t('spaceNotFound'));
    await addEvent({
      space_id: spaceId,
      creator_id: userId,
      title: v.title,
      description: v.description,
      location: v.location,
      ...toDbTimes(v.start, v.end, v.isAllDay),
      is_all_day: v.isAllDay,
      // 그룹 캘린더는 owner_type 대신 participant_ids 로 누구 일정인지 저장
      owner_type: kind === 'group' ? 'both' : v.ownerType,
      color_hex: kind === 'group' ? colorForGroupEvent(v.participantIds, members) : colorForNewEvent(v.ownerType, me, partner),
      participant_ids: kind === 'group' ? v.participantIds : null,
      remind_minutes_before: v.remindMinutesBefore,
      recurrence: v.recurrence,
      recurrence_until: v.recurrenceUntil ? toDateKey(v.recurrenceUntil) : null,
      excluded_dates: [],
    });
    if (!isSameDay(v.start, selectedDate)) selectDate(v.start);
    // 할 일을 일정으로 옮긴 거면 할 일은 지움
    if (convertingTodo) {
      const id = convertingTodo.id;
      setConvertingTodo(null);
      await deleteTodo(id).catch((e: unknown) => console.warn('[todos] could not remove converted todo:', e));
    }
  };

  // + 버튼: 일정 또는 할 일
  const openAddMenu = () => {
    const addTodo = () => setTodoModal({ todo: null });
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [t('newEvent'), t('addTodo'), t('cancel')], cancelButtonIndex: 2 },
        (i) => (i === 0 ? openAddModal() : i === 1 ? addTodo() : undefined),
      );
    } else {
      Alert.alert(t('addEvent'), undefined, [
        { text: t('newEvent'), onPress: () => openAddModal() },
        { text: t('addTodo'), onPress: addTodo },
        { text: t('cancel'), style: 'cancel' },
      ]);
    }
  };

  // 일정 블록을 누르면 별도 상세 페이지로 이동
  const handlePressEvent = (ev: CalendarEvent) => {
    // 반복 일정의 회차면 원본 id + 회차 날짜로 이동
    router.push({
      pathname: '/event/[id]',
      params: ev.series_id && ev.occurrence_key ? { id: ev.series_id, occ: ev.occurrence_key } : { id: ev.id },
    });
  };

  const handleCopyInviteCode = async () => {
    if (!space) return;
    await copyInviteCode(space.invite_code);
    showToast(t('inviteCodeCopied', { code: space.invite_code }));
  };

  const handleShareInviteCode = () => {
    if (space) shareInviteCode(space.invite_code);
  };

  const openSettings = () => {
    if (spaceId) router.push({ pathname: '/calendar-settings/[spaceId]', params: { spaceId } });
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const openMenu = () => {
    const title = info ? spaceDisplayName(info, t('calendar')) : undefined;
    const actions = [openSettings, handleCopyInviteCode, handleShareInviteCode];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          options: [t('calendarSettings'), t('copyInviteCode'), t('shareInviteCode'), t('cancel')],
          cancelButtonIndex: 3,
        },
        (index) => actions[index]?.(),
      );
    } else {
      Alert.alert(title ?? t('calendar'), undefined, [
        { text: t('calendarSettings'), onPress: openSettings },
        { text: t('copyInviteCode'), onPress: handleCopyInviteCode },
        { text: t('shareInviteCode'), onPress: handleShareInviteCode },
        { text: t('cancel'), style: 'cancel' },
      ]);
    }
  };

  // 캘린더 목록을 읽는 중이거나 (나간 캘린더 등) 찾을 수 없을 때
  if (!session || !info || !spaceId) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <Pressable onPress={goBack} hitSlop={12} style={styles.missingBack}>
          <Ionicons name="chevron-back" size={26} color={IOS.red} />
          <Text style={styles.missingBackText}>{t('calendars')}</Text>
        </Pressable>
        <View style={styles.missing}>
          <ActivityIndicator />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <CalendarHeader
        selectedDate={selectedDate}
        info={info}
        viewerId={userId}
        anniversary={space?.dday_enabled && space.anniversary_date ? fromDateKey(space.anniversary_date) : null}
        isMonthView={isMonthView}
        onToggleMonthView={toggleMonthView}
        onPressToday={() => selectDate(new Date())}
        onPressBack={goBack}
        onPressMenu={openMenu}
        onPressBanner={kind === 'couple' && !partner ? handleCopyInviteCode : openSettings}
      />

      {/* 월간 보기: 달력이 화면 전체를 씀 (날짜를 누르면 주간 + 타임라인으로 돌아감) */}
      {isMonthView ? (
        <>
          {error && <Text style={styles.error}>{t('couldNotLoadEvents', { error })}</Text>}
          <MonthGrid
            selectedDate={selectedDate}
            onSelectDate={selectFromMonth}
            onChangeMonth={selectDate}
            events={events}
            paletteOf={paletteOf}
          />
        </>
      ) : (
        <>
          <WeekStrip selectedDate={selectedDate} onSelectDate={selectDate} dotColorsByKey={dotColorsByKey} />

          <View style={styles.dayBar}>
            <Text style={styles.dayBarText}>{formatMonthDayWeekday(selectedDate)}</Text>
            {loading ? (
              <ActivityIndicator size="small" />
            ) : (
              <Text style={styles.dayBarCount}>
                {dayEvents.length === 0 ? t('noEvents') : dayEvents.length === 1 ? t('oneEvent') : t('eventsCount', { n: dayEvents.length })}
                {dayTodos.length > 0 ? ` · ${dayTodos.length === 1 ? t('oneTodo') : t('todosCount', { n: dayTodos.length })}` : ''}
              </Text>
            )}
          </View>

          {/* 그날 할 일: 내 것은 바로 체크, 다른 사람 것은 보기만 */}
          {dayTodos.length > 0 && (
            <View style={styles.todoStrip}>
              <Text style={styles.todoLabel}>{t('todos')}</Text>
              <View style={styles.todoList}>
                {dayTodos.map((todo) => (
                  <TodoRow key={todo.id} todo={todo} spaces={spaces} compact onPress={openTodo} />
                ))}
              </View>
            </View>
          )}
          {error && <Text style={styles.error}>{t('couldNotLoadEvents', { error })}</Text>}

          <DayTimeline
            date={selectedDate}
            events={dayEvents}
            paletteOf={paletteOf}
            onPressEvent={handlePressEvent}
            onPressEmptySlot={(start) => openAddModal(start)}
          />
        </>
      )}

      <Pressable
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        onPress={openAddMenu}
        accessibilityLabel={t('addEvent')}
      >
        <Ionicons name="add" size={32} color="#fff" />
      </Pressable>

      {toast}

      <AddEventModal
        visible={modalVisible}
        initialStart={modalStart}
        initialTitle={convertingTodo?.title ?? prefill?.title}
        initialLocation={prefill?.location}
        kind={kind}
        me={me}
        partner={partner}
        members={members}
        onClose={() => {
          setModalVisible(false);
          setConvertingTodo(null);
          setPrefill(null);
        }}
        onSubmit={handleSubmit}
      />

      <TodoModal
        visible={!!todoModal}
        todo={todoModal?.todo ?? null}
        defaultSpaceId={spaceId}
        defaultDate={selectedDate}
        onClose={() => setTodoModal(null)}
        onConvert={startConvert}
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
  todoStrip: {
    flexDirection: 'row',
    paddingVertical: 4,
    paddingRight: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: IOS.separator,
  },
  todoLabel: { width: 64, textAlign: 'right', paddingRight: 10, paddingTop: 6, fontSize: 11, color: IOS.secondaryLabel },
  todoList: { flex: 1 },
  error: { color: IOS.red, fontSize: 12, paddingHorizontal: 16, paddingVertical: 4 },
  missingBack: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, height: 44 },
  missingBackText: { fontSize: 17, color: IOS.red, marginLeft: -2 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
