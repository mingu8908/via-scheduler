import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IOS } from '../../lib/colors';
import { addMonths, formatYearMonth, getMonthGrid, isSameDay, isSameMonth, toDateKey, WEEKDAY_LABELS } from '../../lib/dates';
import { DayCell } from './DayCell';

interface Props {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  /** 이전/다음 달 화살표 */
  onChangeMonth: (date: Date) => void;
  dotColorsByKey: Map<string, string[]>;
}

/** 월간 달력 (6주 × 7일) */
export function MonthGrid({ selectedDate, onSelectDate, onChangeMonth, dotColorsByKey }: Props) {
  const days = getMonthGrid(selectedDate);
  const today = new Date();
  const weeks = Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7));

  return (
    <View style={styles.container}>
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
        {WEEKDAY_LABELS.map((label, i) => (
          <Text key={`${label}-${i}`} style={[styles.weekday, i === 0 && { color: IOS.red }]}>
            {label}
          </Text>
        ))}
      </View>

      {weeks.map((week) => (
        <View key={toDateKey(week[0])} style={styles.weekRow}>
          {week.map((d) => (
            <DayCell
              key={toDateKey(d)}
              date={d}
              selected={isSameDay(d, selectedDate)}
              isToday={isSameDay(d, today)}
              dimmed={!isSameMonth(d, selectedDate)}
              dotColors={dotColorsByKey.get(toDateKey(d))}
              onPress={onSelectDate}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 8,
    paddingBottom: 8,
    backgroundColor: IOS.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: IOS.separator,
  },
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
  weekRow: { flexDirection: 'row' },
});
