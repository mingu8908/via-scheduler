import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { SpaceInfo } from '../../hooks/useSpaces';
import { IOS } from '../../lib/colors';
import { formatLongDate, getDdayCount, monthName } from '../../lib/dates';
import { deviceTimeZone, formatTimeInZone, hasTimeDifference, weekdayInZone } from '../../lib/timeZones';
import { useI18n } from '../../providers/LanguageProvider';
import type { Member } from '../../types/database';
import { MemberAvatars } from '../spaces/MemberAvatars';

interface Props {
  selectedDate: Date;
  info: SpaceInfo;
  viewerId: string;
  /** D-day 기준 날짜 (D-day 를 끈 캘린더는 null) */
  anniversary: Date | null;
  isMonthView: boolean;
  onToggleMonthView: () => void;
  onPressToday: () => void;
  /** 캘린더 목록으로 */
  onPressBack: () => void;
  /** 오른쪽 위 ⋯ (캘린더 설정 / 초대 코드) */
  onPressMenu: () => void;
  /** 배너 탭 (캘린더 설정, 상대를 기다리는 중이면 초대 코드 복사) */
  onPressBanner: () => void;
}

export function formatDday(dday: number): string {
  return dday > 0 ? `D+${dday}` : `D${dday - 1}`;
}

export function CalendarHeader({
  selectedDate,
  info,
  viewerId,
  anniversary,
  isMonthView,
  onToggleMonthView,
  onPressToday,
  onPressBack,
  onPressMenu,
  onPressBanner,
}: Props) {
  const { t } = useI18n();
  const { space, members, me, partner } = info;
  const isCouple = space.kind === 'couple';
  const dday = anniversary ? getDdayCount(anniversary) : null;
  const clock = useMemberClock(members, viewerId);

  // 배너 제목/부제
  const myName = me?.nickname || t('me');
  const title = space.name?.trim()
    ? space.name.trim()
    : isCouple
      ? partner
        ? `${myName} & ${partner.nickname || t('partner')}`
        : t('waitingPartner')
      : t('calendar');
  const sub = isCouple
    ? !partner
      ? t('tapToShareInvite')
      : anniversary
        ? t('since', { date: formatLongDate(anniversary) })
        : space.name?.trim()
          ? `${myName} & ${partner.nickname || t('partner')}`
          : null
    : t('membersCount', { n: members.length });

  // 아바타: 나를 먼저
  const ordered = me ? [me, ...members.filter((m) => m.id !== me.id)] : members;
  const people = ordered.map((m) => ({ id: m.id, name: m.nickname || '?', color: m.color_hex }));

  return (
    <View style={styles.container}>
      <View style={styles.navRow}>
        <Pressable onPress={onPressBack} hitSlop={12} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={24} color={IOS.red} />
          <Text style={styles.backText}>{t('calendars')}</Text>
        </Pressable>
        <Pressable
          onPress={onPressMenu}
          hitSlop={10}
          style={({ pressed }) => pressed && styles.pressed}
          accessibilityLabel={t('menu')}
        >
          <Ionicons name="ellipsis-horizontal-circle" size={28} color={IOS.red} />
        </Pressable>
      </View>

      <View style={styles.topRow}>
        <Pressable onPress={onToggleMonthView} style={styles.titleButton} hitSlop={8}>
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
        <Pressable onPress={onPressToday} style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}>
          <Text style={styles.todayText}>{t('today')}</Text>
        </Pressable>
      </View>

      <Pressable onPress={onPressBanner} style={({ pressed }) => [styles.banner, pressed && styles.pressed]}>
        <View style={styles.avatars}>
          <MemberAvatars
            people={people}
            size={32}
            max={4}
            showEmptySlot={isCouple && !partner}
            ringColor={IOS.groupedBackground}
          />
        </View>

        <View style={styles.bannerTextBox}>
          <Text style={styles.bannerNames} numberOfLines={1}>
            {title}
          </Text>
          {!!sub && (
            <Text style={styles.bannerSub} numberOfLines={1}>
              {sub}
            </Text>
          )}
        </View>

        <View style={styles.bannerRight}>
          {dday !== null && <Text style={styles.bannerDday}>{formatDday(dday)}</Text>}
          {clock && (
            <View style={styles.clockRow}>
              <Ionicons name="time-outline" size={11} color={IOS.secondaryLabel} />
              <Text style={styles.clockText} numberOfLines={1}>
                {clock.name} {clock.time}
              </Text>
            </View>
          )}
        </View>
      </Pressable>
    </View>
  );
}

/**
 * 나와 시차가 있는 멤버의 현지 시각 (30초마다 갱신). 여러 명이면 먼저 들어온 사람.
 * 시차가 있는 멤버가 없으면 null
 */
function useMemberClock(members: Member[], viewerId: string): { name: string; time: string } | null {
  const [now, setNow] = useState(() => new Date());
  const myZone = deviceTimeZone();
  const other = members.find(
    (m) => m.id !== viewerId && !!m.time_zone && hasTimeDifference(myZone, m.time_zone ?? null, now),
  );
  const zone = other?.time_zone ?? null;

  useEffect(() => {
    if (!zone) return;
    const timer = setInterval(() => setNow(new Date()), 30 * 1000);
    return () => clearInterval(timer);
  }, [zone]);

  if (!other || !zone || !myZone) return null;
  const time = formatTimeInZone(now, zone);
  if (!time) return null;
  // 상대 쪽 날짜가 다르면 요일도 같이 (예: 'Mon 10:00 PM')
  const theirDay = weekdayInZone(now, zone);
  const myDay = weekdayInZone(now, myZone);
  return { name: other.nickname || '?', time: theirDay && theirDay !== myDay ? `${theirDay} ${time}` : time };
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 0, paddingBottom: 8, backgroundColor: IOS.background },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 36, marginLeft: -8 },
  back: { flexDirection: 'row', alignItems: 'center' },
  backText: { fontSize: 17, color: IOS.red, marginLeft: -2 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleButton: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 6 },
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
  avatars: { marginRight: 10 },
  bannerTextBox: { flex: 1, marginRight: 8 },
  bannerNames: { fontSize: 15, fontWeight: '700', color: IOS.label },
  bannerSub: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 1 },
  bannerRight: { alignItems: 'flex-end' },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 1 },
  clockText: { fontSize: 11, fontWeight: '600', color: IOS.secondaryLabel, fontVariant: ['tabular-nums'] },
  bannerDday: { fontSize: 20, fontWeight: '800', color: IOS.label, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
});
