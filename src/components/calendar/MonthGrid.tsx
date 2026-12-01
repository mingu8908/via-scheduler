import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { IOS, type EventPalette } from '../../lib/colors';
import { addMonths, formatYearMonth, getMonthGrid, isSameDay, isSameMonth, toDateKey, weekdayLabels } from '../../lib/dates';
import { useI18n } from '../../providers/LanguageProvider';
import { eventsOnDay } from '../../lib/layoutEvents';
import { isSpanningEvent, layoutWeekBars, type WeekBarSegment } from '../../lib/monthLayout';
import type { CalendarEvent } from '../../types/database';
import { DayCell } from './DayCell';

const CELL_TOP = 2 + 34; // DayCell 위쪽 여백 + 날짜 동그라미
const BAR_GAP_TOP = 3;
const BAR_HEIGHT = 15;
const BAR_ROW = BAR_HEIGHT + 2;
/** 한 칸에 보여 줄 줄 수 (막대 줄 + 시간 일정 줄, 최소 1줄). 넘치면 아래에 '+N' */
const MAX_ROWS_PER_CELL = 3;

interface Props {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  /** 이전/다음 달 화살표 */
  onChangeMonth: (date: Date) => void;
  /** 6주 그리드 범위의 일정 */
  events: CalendarEvent[];
  paletteOf: (event: CalendarEvent) => EventPalette;
}

/**
 * 월간 달력 (6주 × 7일)
 * - 종일/여러 날 일정: 날짜 아래 이어지는 막대 (주당 최대 2줄)
 * - 시간 일정: 칸 안에 짧은 제목 (넘치면 '+N')
 * 월간 보기일 때는 화면 전체를 쓰고, 길면 스크롤
 */
export function MonthGrid({ selectedDate, onSelectDate, onChangeMonth, events, paletteOf }: Props) {
  useI18n(); // 언어가 바뀌면 다시 그리기
  const days = getMonthGrid(selectedDate);
  const today = new Date();
  const monthKey = toDateKey(days[0]);

  const weeks = useMemo(
    () =>
      Array.from({ length: 6 }, (_, w) => {
        const weekDays = days.slice(w * 7, w * 7 + 7);
        const bars = layoutWeekBars(events, weekDays[0]);
        const itemLimit = Math.max(1, MAX_ROWS_PER_CELL - bars.laneCount);
        const cells = weekDays.map((d, col) => {
          const items = [...eventsOnDay(events, d).filter((e) => !isSpanningEvent(e)), ...bars.hiddenByCol[col]];
          // 넘치는 일정은 마지막에 '+N' 한 줄로
          const visible = items.slice(0, itemLimit);
          return { visible, more: items.length - visible.length };
        });
        return { days: weekDays, bars, cells };
      })
        // 다음 달 날짜로만 채워진 마지막 줄은 숨김 (5주인 달은 5줄)
        .filter((week) => week.days.some((d) => isSameMonth(d, selectedDate))),
    // days 는 monthKey 로 결정됨
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [monthKey, events],
  );

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <View style={styles.navRow}>
        <Pressable onPress={() => onChangeMonth(addMonths(selectedDate, -1))} hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color={IOS.red} />
        </Pressable>
        <Text style={styles.navTitle}>{formatYearMonth(selectedDate)}</Text>
        <Pressable onPress={() => onChangeMonth(addMonths(selectedDate, 1))} hitSlop={10}>
          <Ionicons name="chevron-forward" size={22} color={IOS.red} />
        </Pressable>
      </View>

      <View style={styles.weekdayRow}>
        {weekdayLabels().map((label, i) => (
          <Text key={`${label}-${i}`} style={[styles.weekday, i === 0 && { color: IOS.red }]}>
            {label}
          </Text>
        ))}
      </View>

      {weeks.map((week) => {
        const barSpace = week.bars.laneCount > 0 ? BAR_GAP_TOP + week.bars.laneCount * BAR_ROW : 0;
        return (
          <View key={toDateKey(week.days[0])} style={styles.weekRow}>
            {week.days.map((d, col) => (
              <DayCell
                key={toDateKey(d)}
                date={d}
                selected={isSameDay(d, selectedDate)}
                isToday={isSameDay(d, today)}
                dimmed={!isSameMonth(d, selectedDate)}
                barSpace={barSpace}
                footer={
                  <>
                    {week.cells[col].visible.map((ev) => (
                      <EventLine key={ev.id} event={ev} palette={paletteOf(ev)} />
                    ))}
                    {week.cells[col].more > 0 && <Text style={styles.more}>+{week.cells[col].more}</Text>}
                  </>
                }
                onPress={onSelectDate}
              />
            ))}
            {week.bars.segments.map((seg) => (
              <EventBar key={`${seg.event.id}-${seg.startCol}`} segment={seg} palette={paletteOf(seg.event)} />
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

/** 칸 안의 시간 일정 한 줄: 색 띠 + 제목 */
function EventLine({ event, palette }: { event: CalendarEvent; palette: EventPalette }) {
  return (
    <View style={[styles.line, { backgroundColor: palette.background }]} pointerEvents="none">
      <View style={styles.barStripe}>
        {palette.barColors.map((c, i) => (
          <View key={`${c}-${i}`} style={[styles.barStripePart, { backgroundColor: c }]} />
        ))}
      </View>
      <Text style={[styles.lineText, { color: palette.text }]} numberOfLines={1}>
        {event.title}
      </Text>
    </View>
  );
}

function EventBar({ segment, palette }: { segment: WeekBarSegment; palette: EventPalette }) {
  const { event, startCol, endCol, lane, continuesBefore, continuesAfter } = segment;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.bar,
        {
          top: CELL_TOP + BAR_GAP_TOP + lane * BAR_ROW,
          left: `${(startCol / 7) * 100}%`,
          width: `${((endCol - startCol + 1) / 7) * 100}%`,
          paddingLeft: continuesBefore ? 0 : 2,
          paddingRight: continuesAfter ? 0 : 2,
        },
      ]}
    >
      <View
        style={[
          styles.barInner,
          { backgroundColor: palette.background },
          continuesBefore && styles.flatLeft,
          continuesAfter && styles.flatRight,
        ]}
      >
        {!continuesBefore && (
          <View style={styles.barStripe}>
            {palette.barColors.map((c, i) => (
              <View key={`${c}-${i}`} style={[styles.barStripePart, { backgroundColor: c }]} />
            ))}
          </View>
        )}
        <Text style={[styles.barText, { color: palette.text }]} numberOfLines={1}>
          {event.title}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: IOS.background },
  container: { paddingHorizontal: 8, paddingBottom: 96 },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  navTitle: { fontSize: 15, fontWeight: '600', color: IOS.secondaryLabel },
  weekdayRow: { flexDirection: 'row', marginBottom: 4 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '500', color: IOS.secondaryLabel },
  weekRow: {
    flexDirection: 'row',
    minHeight: 84,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: IOS.separator,
  },
  line: { flexDirection: 'row', alignItems: 'center', height: BAR_HEIGHT, borderRadius: 3, overflow: 'hidden', marginTop: 2 },
  lineText: { flex: 1, fontSize: 10, fontWeight: '600', paddingHorizontal: 2 },
  more: { fontSize: 10, fontWeight: '600', color: IOS.secondaryLabel, marginTop: 2, paddingLeft: 2 },
  bar: { position: 'absolute', height: BAR_HEIGHT },
  barInner: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 4, overflow: 'hidden' },
  flatLeft: { borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  flatRight: { borderTopRightRadius: 0, borderBottomRightRadius: 0 },
  barStripe: { width: 3, alignSelf: 'stretch' },
  barStripePart: { flex: 1 },
  barText: { flex: 1, fontSize: 10, fontWeight: '600', paddingHorizontal: 3 },
});
