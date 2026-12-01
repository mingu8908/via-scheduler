import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IOS } from '../../lib/colors';

interface Props {
  date: Date;
  selected: boolean;
  isToday: boolean;
  dimmed?: boolean;
  dotColors?: string[];
  weekdayLabel?: string;
  /** 월간 달력: 날짜와 점 사이에 여러 날 일정 막대가 들어갈 높이 */
  barSpace?: number;
  /** 월간 달력: 점 대신 칸 아래에 보여 줄 내용 (일정 제목 목록) */
  footer?: ReactNode;
  onPress: (date: Date) => void;
}

/** 주간 스트립 / 월간 달력 공용 날짜 셀 */
function DayCellBase({ date, selected, isToday, dimmed, dotColors, weekdayLabel, barSpace = 0, footer, onPress }: Props) {
  const day = date.getDay();
  const weekendColor = day === 0 ? IOS.red : day === 6 ? IOS.blue : IOS.label;

  return (
    <Pressable style={styles.cell} onPress={() => onPress(date)} hitSlop={2}>
      {weekdayLabel !== undefined && (
        <Text style={[styles.weekday, { color: day === 0 ? IOS.red : IOS.secondaryLabel }]}>{weekdayLabel}</Text>
      )}
      <View
        style={[
          styles.circle,
          selected && (isToday ? styles.circleToday : styles.circleSelected),
        ]}
      >
        <Text
          style={[
            styles.dayText,
            { color: weekendColor },
            dimmed && styles.dimmed,
            isToday && !selected && styles.todayText,
            selected && styles.selectedText,
          ]}
        >
          {date.getDate()}
        </Text>
      </View>
      {barSpace > 0 && <View style={{ height: barSpace }} />}
      {footer !== undefined ? (
        <View style={[styles.footer, dimmed && styles.dimmedFooter]}>{footer}</View>
      ) : (
        <View style={styles.dots}>
          {(dotColors ?? []).slice(0, 3).map((c, i) => (
            <View key={`${c}-${i}`} style={[styles.dot, { backgroundColor: c }, dimmed && styles.dimmed]} />
          ))}
        </View>
      )}
    </Pressable>
  );
}

export const DayCell = memo(DayCellBase);

const styles = StyleSheet.create({
  cell: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  weekday: { fontSize: 11, fontWeight: '500', marginBottom: 4 },
  circle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  circleSelected: { backgroundColor: IOS.label },
  circleToday: { backgroundColor: IOS.red },
  dayText: { fontSize: 17, fontWeight: '500' },
  dimmed: { opacity: 0.3 },
  todayText: { color: IOS.red, fontWeight: '700' },
  selectedText: { color: '#fff', fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 2, height: 6, marginTop: 2 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  footer: { alignSelf: 'stretch', paddingHorizontal: 2, paddingBottom: 2 },
  dimmedFooter: { opacity: 0.4 },
});
