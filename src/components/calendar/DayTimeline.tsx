import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { getEventPalette, IOS } from '../../lib/colors';
import { formatHourLabel, formatTime, formatTimeShort, isSameDay, minutesSinceStartOfDay, startOfDay } from '../../lib/dates';
import { useI18n } from '../../providers/LanguageProvider';
import { getAllDayEvents, layoutDayEvents, type PositionedEvent } from '../../lib/layoutEvents';
import { multiDayPosition } from '../../lib/monthLayout';
import type { CalendarEvent, Profile } from '../../types/database';

export const HOUR_HEIGHT = 60; // 1시간 = 60px → 1분 = 1px
const GUTTER_WIDTH = 64; // 왼쪽 시간 라벨 영역
const TOP_PADDING = 10; // 00시 라벨이 잘리지 않도록
const BLOCK_GAP = 2;
const MIN_BLOCK_HEIGHT = 20;
const TOTAL_HEIGHT = HOUR_HEIGHT * 24;
const MAX_ALL_DAY_COLLAPSED = 2; // 종일 일정이 많으면 2개만 보이고 나머지는 접기

interface Props {
  date: Date;
  events: CalendarEvent[];
  viewerId: string;
  me: Profile | null;
  partner: Profile | null;
  onPressEvent: (event: CalendarEvent) => void;
  /** 빈 시간대를 눌렀을 때 (30분 단위로 내림한 시각) */
  onPressEmptySlot: (start: Date) => void;
}

const minutesToY = (minutes: number) => TOP_PADDING + (minutes / 60) * HOUR_HEIGHT;

export function DayTimeline({ date, events, viewerId, me, partner, onPressEvent, onPressEmptySlot }: Props) {
  const { t } = useI18n();
  const scrollRef = useRef<ScrollView>(null);
  const [columnAreaWidth, setColumnAreaWidth] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const dayStart = useMemo(() => startOfDay(date), [date]);
  const isToday = isSameDay(dayStart, now);

  const positioned = useMemo(() => layoutDayEvents(events, dayStart), [events, dayStart]);
  // 여러 날 일정(긴 것)을 위에, 나머지는 시작 순
  const allDayEvents = useMemo(
    () =>
      getAllDayEvents(events, dayStart).sort(
        (a, b) =>
          new Date(b.end_time).getTime() -
            new Date(b.start_time).getTime() -
            (new Date(a.end_time).getTime() - new Date(a.start_time).getTime()) ||
          a.start_time.localeCompare(b.start_time),
      ),
    [events, dayStart],
  );
  const [allDayExpanded, setAllDayExpanded] = useState(false);
  const allDayOverflow = allDayEvents.length - MAX_ALL_DAY_COLLAPSED;
  const visibleAllDay =
    allDayExpanded || allDayOverflow <= 1 ? allDayEvents : allDayEvents.slice(0, MAX_ALL_DAY_COLLAPSED);

  // 현재 시각 표시줄: 30초마다 갱신
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30 * 1000);
    return () => clearInterval(timer);
  }, []);

  // 날짜가 바뀌면 보기 좋은 위치로 자동 스크롤
  const dayKey = dayStart.getTime();
  useEffect(() => {
    const firstEvent = positioned.reduce<number | null>(
      (min, p) => (min === null || p.startMinutes < min ? p.startMinutes : min),
      null,
    );
    let targetMinutes: number;
    if (isSameDay(dayStart, new Date())) targetMinutes = minutesSinceStartOfDay(new Date()) - 90;
    else if (firstEvent !== null) targetMinutes = firstEvent - 30;
    else targetMinutes = 8 * 60;

    const y = Math.max(0, minutesToY(targetMinutes) - TOP_PADDING);
    const t = setTimeout(() => scrollRef.current?.scrollTo({ y, animated: false }), 0);
    return () => clearTimeout(t);
    // 일정이 실시간으로 바뀔 때마다 스크롤이 튀지 않도록 날짜 변경 시에만 실행
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);

  const onColumnLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w !== columnAreaWidth) setColumnAreaWidth(w);
  };

  const handleEmptyPress = (e: GestureResponderEvent) => {
    const y = e.nativeEvent.locationY - TOP_PADDING;
    const minutes = Math.max(0, Math.min(23 * 60 + 30, Math.floor((y / HOUR_HEIGHT) * 2) * 30));
    const start = new Date(dayStart);
    start.setMinutes(minutes);
    onPressEmptySlot(start);
  };

  const nowMinutes = minutesSinceStartOfDay(now);
  const nowY = minutesToY(nowMinutes);

  return (
    <View style={styles.container}>
      {allDayEvents.length > 0 && (
        <View style={styles.allDayRow}>
          <Text style={styles.allDayLabel}>{t('allDayShort')}</Text>
          <View style={styles.allDayList}>
            {visibleAllDay.map((ev) => {
              const palette = getEventPalette(ev, viewerId, me, partner);
              const span = multiDayPosition(ev, dayStart);
              return (
                <Pressable
                  key={ev.id}
                  onPress={() => onPressEvent(ev)}
                  style={[styles.allDayChip, { backgroundColor: palette.background }]}
                >
                  <ColorBar colors={palette.barColors} />
                  <Text style={[styles.allDayText, { color: palette.text }]} numberOfLines={1}>
                    {ev.title}
                  </Text>
                  {span && (
                    <Text style={[styles.allDaySpan, { color: palette.text }]}>
                      {t('dayNofM', { n: span.day, m: span.total })}
                    </Text>
                  )}
                </Pressable>
              );
            })}
            {allDayOverflow > 1 && (
              <Pressable onPress={() => setAllDayExpanded((v) => !v)} hitSlop={6} style={styles.allDayMore}>
                <Text style={styles.allDayMoreText}>
                  {allDayExpanded ? t('showLess') : t('nMore', { n: allDayOverflow })}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

      <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={{ height: TOTAL_HEIGHT + TOP_PADDING * 2 }}>
        {/* 시간 눈금 + 라벨 */}
        {Array.from({ length: 25 }, (_, hour) => {
          const y = minutesToY(hour * 60);
          const hideLabel = isToday && Math.abs(nowMinutes - hour * 60) < 14;
          return (
            <View key={hour} style={[styles.hourRow, { top: y }]} pointerEvents="none">
              <Text style={[styles.hourLabel, hideLabel && styles.hidden]}>{formatHourLabel(hour)}</Text>
              <View style={styles.hourLine} />
            </View>
          );
        })}

        {/* 30분 보조선 */}
        {Array.from({ length: 24 }, (_, hour) => (
          <View
            key={`half-${hour}`}
            pointerEvents="none"
            style={[styles.halfLine, { top: minutesToY(hour * 60 + 30) }]}
          />
        ))}

        {/* 일정 블록 영역 */}
        <View style={styles.columnArea} onLayout={onColumnLayout}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleEmptyPress} />
          {columnAreaWidth > 0 &&
            positioned.map((p) => (
              <EventBlock
                key={p.event.id}
                item={p}
                areaWidth={columnAreaWidth}
                viewerId={viewerId}
                me={me}
                partner={partner}
                onPress={onPressEvent}
              />
            ))}
        </View>

        {/* 현재 시각 빨간 선 */}
        {isToday && (
          <View style={[styles.nowRow, { top: nowY - 6 }]} pointerEvents="none">
            <View style={styles.nowLabelBox}>
              <Text style={styles.nowLabel}>{formatTimeShort(now)}</Text>
            </View>
            <View style={styles.nowDot} />
            <View style={styles.nowLine} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function ColorBar({ colors }: { colors: string[] }) {
  return (
    <View style={styles.bar}>
      {colors.map((c, i) => (
        <View key={`${c}-${i}`} style={[styles.barPart, { backgroundColor: c }]} />
      ))}
    </View>
  );
}

interface EventBlockProps {
  item: PositionedEvent;
  areaWidth: number;
  viewerId: string;
  me: Profile | null;
  partner: Profile | null;
  onPress: (event: CalendarEvent) => void;
}

function EventBlock({ item, areaWidth, viewerId, me, partner, onPress }: EventBlockProps) {
  const { event, startMinutes, endMinutes, column, span, totalColumns } = item;
  const palette = getEventPalette(event, viewerId, me, partner);

  const columnWidth = areaWidth / totalColumns;
  const top = minutesToY(startMinutes) - TOP_PADDING + 1;
  const height = Math.max(((endMinutes - startMinutes) / 60) * HOUR_HEIGHT - BLOCK_GAP, MIN_BLOCK_HEIGHT);
  const left = column * columnWidth;
  const width = columnWidth * span - BLOCK_GAP;

  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  const compact = height < 40;

  return (
    <Pressable
      onPress={() => onPress(event)}
      style={({ pressed }) => [
        styles.block,
        { top, left, width, height, backgroundColor: palette.background },
        pressed && styles.blockPressed,
      ]}
    >
      <ColorBar colors={palette.barColors} />
      <View style={styles.blockBody}>
        {compact ? (
          <Text style={[styles.blockTitle, { color: palette.text }]} numberOfLines={1}>
            {event.title}
            <Text style={styles.blockTimeInline}>  {formatTime(start)}</Text>
          </Text>
        ) : (
          <>
            <Text style={[styles.blockTitle, { color: palette.text }]} numberOfLines={height > 70 ? 2 : 1}>
              {event.title}
            </Text>
            <Text style={[styles.blockTime, { color: palette.text }]} numberOfLines={1}>
              {formatTime(start)} – {formatTime(end)}
            </Text>
            {height > 70 && !!event.location && (
              <Text style={[styles.blockTime, { color: palette.text }]} numberOfLines={1}>
                📍 {event.location}
              </Text>
            )}
          </>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: IOS.background },
  scroll: { flex: 1 },

  allDayRow: {
    flexDirection: 'row',
    paddingVertical: 6,
    paddingRight: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: IOS.separator,
  },
  allDayLabel: {
    width: GUTTER_WIDTH,
    textAlign: 'right',
    paddingRight: 8,
    fontSize: 11,
    color: IOS.secondaryLabel,
    paddingTop: 4,
  },
  allDayList: { flex: 1, gap: 3 },
  allDayChip: { flexDirection: 'row', borderRadius: 5, overflow: 'hidden', height: 24, alignItems: 'center' },
  allDayText: { fontSize: 13, fontWeight: '600', marginLeft: 6, flex: 1 },
  allDaySpan: { fontSize: 11, opacity: 0.75, marginHorizontal: 6, fontVariant: ['tabular-nums'] },
  allDayMore: { alignSelf: 'flex-start', paddingVertical: 2 },
  allDayMoreText: { fontSize: 12, fontWeight: '600', color: IOS.red },

  hourRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', height: 14, marginTop: -7 },
  hourLabel: {
    width: GUTTER_WIDTH,
    textAlign: 'right',
    paddingRight: 8,
    fontSize: 11,
    color: IOS.secondaryLabel,
    fontVariant: ['tabular-nums'],
  },
  hidden: { opacity: 0 },
  hourLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator },
  halfLine: {
    position: 'absolute',
    left: GUTTER_WIDTH,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F2F2F5',
  },

  columnArea: {
    position: 'absolute',
    top: TOP_PADDING,
    left: GUTTER_WIDTH + 2,
    right: 6,
    height: TOTAL_HEIGHT,
  },

  block: {
    position: 'absolute',
    flexDirection: 'row',
    borderRadius: 5,
    overflow: 'hidden',
  },
  blockPressed: { opacity: 0.6 },
  bar: { width: 4, flexDirection: 'column', alignSelf: 'stretch' },
  barPart: { flex: 1 },
  blockBody: { flex: 1, paddingHorizontal: 5, paddingVertical: 2 },
  blockTitle: { fontSize: 13, fontWeight: '700' },
  blockTimeInline: { fontSize: 11, fontWeight: '400' },
  blockTime: { fontSize: 11, marginTop: 1, opacity: 0.85 },

  nowRow: { position: 'absolute', left: 0, right: 0, height: 12, flexDirection: 'row', alignItems: 'center' },
  nowLabelBox: { width: GUTTER_WIDTH - 4, alignItems: 'flex-end', paddingRight: 4 },
  nowLabel: { fontSize: 11, fontWeight: '700', color: IOS.red, fontVariant: ['tabular-nums'] },
  nowDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: IOS.red, marginLeft: -2 },
  nowLine: { flex: 1, height: 1.5, backgroundColor: IOS.red },
});
