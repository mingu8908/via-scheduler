import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IOS } from '../../lib/colors';
import { formatYearMonth, getDdayCount } from '../../lib/dates';

interface Props {
  selectedDate: Date;
  anniversary: Date | null;
  myName: string;
  partnerName: string | null;
  isMonthView: boolean;
  onToggleMonthView: () => void;
  onPressToday: () => void;
}

export function CalendarHeader({
  selectedDate,
  anniversary,
  myName,
  partnerName,
  isMonthView,
  onToggleMonthView,
  onPressToday,
}: Props) {
  const dday = anniversary ? getDdayCount(anniversary) : null;

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <Pressable onPress={onToggleMonthView} style={styles.titleButton} hitSlop={8}>
          <Text style={styles.title}>{formatYearMonth(selectedDate)}</Text>
          <Ionicons
            name={isMonthView ? 'chevron-up' : 'chevron-down'}
            size={20}
            color={IOS.red}
            style={styles.chevron}
          />
        </Pressable>
        <Pressable onPress={onPressToday} style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}>
          <Text style={styles.todayText}>오늘</Text>
        </Pressable>
      </View>

      {dday !== null && (
        <View style={styles.banner}>
          <Text style={styles.bannerNames} numberOfLines={1}>
            {myName} <Text style={styles.heart}>♥</Text> {partnerName ?? '상대를 기다리는 중'}
          </Text>
          <Text style={styles.bannerDday}>{dday > 0 ? `D+${dday}` : `D${dday - 1}`}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, backgroundColor: IOS.background },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleButton: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '800', color: IOS.label, letterSpacing: -0.5 },
  chevron: { marginLeft: 4, marginTop: 2 },
  todayButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: IOS.groupedBackground,
  },
  pressed: { opacity: 0.6 },
  todayText: { fontSize: 15, fontWeight: '600', color: IOS.red },
  banner: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFF0F3',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerNames: { flex: 1, fontSize: 14, fontWeight: '600', color: '#5C2B36', marginRight: 8 },
  heart: { color: '#FF2D55' },
  bannerDday: { fontSize: 18, fontWeight: '800', color: '#FF2D55' },
});
