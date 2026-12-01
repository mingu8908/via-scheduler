import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IOS, withAlpha } from '../../lib/colors';
import { ViaLogo } from '../ViaLogo';
import { formatLongDate, getDdayCount, monthName } from '../../lib/dates';
import { useI18n } from '../../providers/LanguageProvider';
import { deviceTimeZone, formatTimeInZone, hasTimeDifference, weekdayInZone } from '../../lib/timeZones';

interface Props {
  selectedDate: Date;
  anniversary: Date | null;
  myName: string;
  myColor: string;
  partnerName: string | null;
  partnerColor: string;
  /** 상대 프로필의 시간대 (다르면 배너에 상대 현재 시각 표시) */
  partnerTimeZone: string | null;
  isMonthView: boolean;
  onToggleMonthView: () => void;
  onPressToday: () => void;
  /** 오른쪽 위 프로필 버튼 (초대 코드 / 설정 / 로그아웃 메뉴) */
  onPressMenu: () => void;
  /** 디데이 배너 탭 (초대 코드 보기) */
  onPressBanner: () => void;
}

function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : '?';
}

export function CalendarHeader({
  selectedDate,
  anniversary,
  myName,
  myColor,
  partnerName,
  partnerColor,
  partnerTimeZone,
  isMonthView,
  onToggleMonthView,
  onPressToday,
  onPressMenu,
  onPressBanner,
}: Props) {
  const { t } = useI18n();
  const dday = anniversary ? getDdayCount(anniversary) : null;
  const partnerClock = usePartnerClock(partnerName ? partnerTimeZone : null);

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <Pressable onPress={onToggleMonthView} style={styles.titleButton} hitSlop={8}>
          <ViaLogo size={38} />
          {/* 애플 캘린더처럼 연도는 위에 작게, 월은 크게 */}
          <View style={styles.titleBox}>
            <Text style={styles.titleYear}>{selectedDate.getFullYear()}</Text>
            <Text style={styles.title} numberOfLines={1}>
              {monthName(selectedDate.getMonth())}
            </Text>
          </View>
          <Ionicons
            name={isMonthView ? 'chevron-up' : 'chevron-down'}
            size={20}
            color={IOS.red}
            style={styles.chevron}
          />
        </Pressable>
        <View style={styles.actions}>
          <Pressable onPress={onPressToday} style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}>
            <Text style={styles.todayText}>{t('today')}</Text>
          </Pressable>
          <Pressable
            onPress={onPressMenu}
            hitSlop={8}
            style={({ pressed }) => pressed && styles.pressed}
            accessibilityLabel={t('menu')}
          >
            <Ionicons name="person-circle-outline" size={30} color={IOS.red} />
          </Pressable>
        </View>
      </View>

      {dday !== null && (
        <Pressable onPress={onPressBanner} style={({ pressed }) => [styles.banner, pressed && styles.pressed]}>
          {/* 두 사람의 색상 아바타를 살짝 겹쳐서 커플을 표현 */}
          <View style={styles.avatars}>
            <View style={[styles.avatar, { backgroundColor: myColor }]}>
              <Text style={styles.avatarText}>{initialOf(myName)}</Text>
            </View>
            <View
              style={[
                styles.avatar,
                styles.avatarOverlap,
                partnerName
                  ? { backgroundColor: partnerColor }
                  : { backgroundColor: withAlpha(IOS.secondaryLabel, 0.25) },
              ]}
            >
              {partnerName ? (
                <Text style={styles.avatarText}>{initialOf(partnerName)}</Text>
              ) : (
                <Ionicons name="add" size={18} color={IOS.secondaryLabel} />
              )}
            </View>
          </View>

          <View style={styles.bannerTextBox}>
            <Text style={styles.bannerNames} numberOfLines={1}>
              {partnerName ? `${myName} & ${partnerName}` : t('waitingPartner')}
            </Text>
            <Text style={styles.bannerSub} numberOfLines={1}>
              {partnerName && anniversary ? t('since', { date: formatLongDate(anniversary) }) : t('tapToShareInvite')}
            </Text>

          </View>

          <View style={styles.bannerRight}>
            <Text style={styles.bannerDday}>{dday > 0 ? `D+${dday}` : `D${dday - 1}`}</Text>
            {partnerClock && (
              <View style={styles.clockRow}>
                <Ionicons name="time-outline" size={11} color={IOS.secondaryLabel} />
                <Text style={styles.clockText} numberOfLines={1}>
                  {partnerName} {partnerClock.time}
                </Text>
              </View>
            )}
          </View>
        </Pressable>
      )}
    </View>
  );
}

/** 상대 현지 시각 (30초마다 갱신). 시차가 없으면 null */
function usePartnerClock(partnerZone: string | null): { time: string } | null {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!partnerZone) return;
    const timer = setInterval(() => setNow(new Date()), 30 * 1000);
    return () => clearInterval(timer);
  }, [partnerZone]);

  const myZone = deviceTimeZone();
  if (!partnerZone || !myZone || !hasTimeDifference(myZone, partnerZone, now)) return null;
  const time = formatTimeInZone(now, partnerZone);
  if (!time) return null;
  // 상대 쪽 날짜가 다르면 요일도 같이 (예: 'Mon 10:00 PM')
  const theirDay = weekdayInZone(now, partnerZone);
  const myDay = weekdayInZone(now, myZone);
  return { time: theirDay && theirDay !== myDay ? `${theirDay} ${time}` : time };
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, backgroundColor: IOS.background },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleButton: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 26, fontWeight: '800', color: IOS.label, letterSpacing: -0.5, flexShrink: 1 },
  titleBox: { flexShrink: 1 },
  titleYear: { fontSize: 13, fontWeight: '700', color: IOS.red, marginBottom: -2 },
  chevron: { marginTop: 16 },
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
    backgroundColor: IOS.groupedBackground,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatars: { flexDirection: 'row', marginRight: 10 },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: IOS.groupedBackground,
  },
  avatarOverlap: { marginLeft: -10 },
  avatarText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  bannerTextBox: { flex: 1, marginRight: 8 },
  bannerNames: { fontSize: 15, fontWeight: '700', color: IOS.label },
  bannerSub: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 1 },
  bannerRight: { alignItems: 'flex-end' },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 1 },
  clockText: { fontSize: 11, fontWeight: '600', color: IOS.secondaryLabel, fontVariant: ['tabular-nums'] },
  bannerDday: { fontSize: 20, fontWeight: '800', color: IOS.label, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
});
