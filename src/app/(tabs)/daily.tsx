import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DailyPhotoModal } from '../../components/daily/DailyPhotoModal';
import { orderedMembers, postedTimeLabel, todayKeyFor } from '../../components/daily/dailyUtils';
import { PhotoImage } from '../../components/daily/PhotoImage';
import { SpacePill } from '../../components/daily/SpacePill';
import { useChosenSpace } from '../../hooks/useChosenSpace';
import { useDailyNotice } from '../../hooks/useDailyNotice';
import { useDailyPhotos } from '../../hooks/useDailyPhotos';
import { IOS } from '../../lib/colors';
import { thumbPathOf } from '../../lib/dailyPhotos';
import {
  addDays,
  addMonths,
  formatMonthDayWeekday,
  formatYearMonth,
  getMonthGrid,
  isSameMonth,
  startOfDay,
  startOfMonth,
  toDateKey,
  weekdayLabels,
} from '../../lib/dates';
import { formatTimeInZone, hasTimeDifference } from '../../lib/timeZones';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { DailyPhoto, Member } from '../../types/database';

/** 하루 한 장 탭: 오늘 각자의 사진 + 한 달 사진 달력 */
export default function DailyScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { session } = useAuth();
  const me = session?.user.id ?? null;
  const { current, spaces, choose } = useChosenSpace('via.dailySpace');
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [modalOpen, setModalOpen] = useState(false);

  // 이 탭을 보는 동안은 새 사진 배지/배너 없음
  const { setFocused } = useDailyNotice();
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [setFocused]),
  );

  const now = new Date();
  const myToday = toDateKey(startOfDay(now));
  const monthStart = toDateKey(month);
  const monthEnd = toDateKey(addDays(addMonths(month, 1), -1));
  // 달력 범위 + 오늘 앞뒤 하루 (시간대가 다른 사람의 '오늘')
  const yesterday = toDateKey(addDays(startOfDay(now), -1));
  const tomorrow = toDateKey(addDays(startOfDay(now), 1));
  const from = monthStart < yesterday ? monthStart : yesterday;
  const to = monthEnd > tomorrow ? monthEnd : tomorrow;

  const spaceId = current?.space.id ?? null;
  const { photos, applyLocal } = useDailyPhotos(spaceId, from, to);
  const members = useMemo(() => (current ? orderedMembers(current) : []), [current]);

  const photoOf = (userId: string, key: string): DailyPhoto | undefined =>
    photos.find((p) => p.user_id === userId && p.local_date === key);
  const myPhotoToday = me ? photoOf(me, myToday) ?? null : null;

  const openDay = (key: string) => {
    if (!spaceId) return;
    router.push({ pathname: '/daily/[spaceId]', params: { spaceId, date: key } });
  };

  if (!current || !spaceId) return <SafeAreaView style={styles.safe} edges={['top']} />;

  // 한 달 칸 (다음 달만 있는 마지막 줄은 뺌)
  const grid = getMonthGrid(month);
  const weeks: Date[][] = [];
  for (let i = 0; i < grid.length; i += 7) {
    const week = grid.slice(i, i + 7);
    if (week.some((d) => isSameMonth(d, month))) weeks.push(week);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.largeTitle}>{t('dailyTitle')}</Text>
        <View style={styles.pillRow}>
          <SpacePill spaces={spaces} current={current} onChange={choose} />
        </View>

        <Text style={styles.header}>{t('todayWithDate', { date: formatMonthDayWeekday(now) })}</Text>
        <View style={[styles.card, styles.todayCard]}>
          {members.map((m) => (
            <TodaySlot
              key={m.id}
              member={m}
              isMe={m.id === me}
              myZone={members.find((x) => x.id === me)?.time_zone ?? null}
              photo={photoOf(m.id, todayKeyFor(m, m.id === me, now)) ?? null}
              wide={members.length <= 2}
              onAdd={() => setModalOpen(true)}
              onOpen={(p) => (p.user_id === me ? setModalOpen(true) : openDay(p.local_date))}
            />
          ))}
        </View>

        <View style={styles.monthRow}>
          <Text style={styles.monthTitle}>{formatYearMonth(month)}</Text>
          <View style={styles.monthNav}>
            <Pressable onPress={() => setMonth((m) => addMonths(m, -1))} hitSlop={10}>
              <Ionicons name="chevron-back" size={22} color={IOS.red} />
            </Pressable>
            <Pressable onPress={() => setMonth((m) => addMonths(m, 1))} hitSlop={10}>
              <Ionicons name="chevron-forward" size={22} color={IOS.red} />
            </Pressable>
          </View>
        </View>
        <View style={styles.weekRow}>
          {weekdayLabels().map((w, i) => (
            <Text key={i} style={[styles.weekday, i === 0 && styles.sunday]}>
              {w}
            </Text>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={toDateKey(week[0])} style={styles.weekRow}>
            {week.map((day) => {
              const key = toDateKey(day);
              if (!isSameMonth(day, month)) return <View key={key} style={styles.cellEmpty} />;
              const dayPhotos = members.map((m) => photoOf(m.id, key) ?? null);
              return (
                <DayCell
                  key={key}
                  day={day.getDate()}
                  isToday={key === myToday}
                  couple={current.space.kind === 'couple'}
                  photos={dayPhotos}
                  onPress={() => openDay(key)}
                />
              );
            })}
          </View>
        ))}
        <Text style={styles.hint}>{t('dailyHint')}</Text>
      </ScrollView>

      <DailyPhotoModal
        visible={modalOpen}
        spaceId={spaceId}
        date={myToday}
        existing={myPhotoToday}
        onClose={() => setModalOpen(false)}
        onSaved={(p) => applyLocal(p)}
        onDeleted={(id) => applyLocal(null, id)}
      />
    </SafeAreaView>
  );
}

/** 오늘 카드의 한 사람 칸 */
function TodaySlot({
  member,
  isMe,
  myZone,
  photo,
  wide,
  onAdd,
  onOpen,
}: {
  member: Member;
  isMe: boolean;
  myZone: string | null;
  photo: DailyPhoto | null;
  wide: boolean;
  onAdd: () => void;
  onOpen: (photo: DailyPhoto) => void;
}) {
  const { t } = useI18n();
  const name = member.nickname || '?';
  const theirTime =
    !isMe && member.time_zone && hasTimeDifference(myZone, member.time_zone)
      ? formatTimeInZone(new Date(), member.time_zone)
      : null;

  return (
    <View style={wide ? styles.slotWide : styles.slotGrid}>
      {photo ? (
        <Pressable onPress={() => onOpen(photo)}>
          <PhotoImage path={thumbPathOf(photo)} style={styles.slotPhoto} />
        </Pressable>
      ) : isMe ? (
        <Pressable onPress={onAdd} style={({ pressed }) => [styles.slotEmpty, { borderColor: member.color_hex }, pressed && styles.pressed]}>
          <Ionicons name="add" size={26} color={member.color_hex} />
          <Text style={[styles.slotEmptyText, { color: member.color_hex, fontWeight: '600' }]}>{t('addTodaysPhoto')}</Text>
        </Pressable>
      ) : (
        <View style={[styles.slotEmpty, { borderColor: `${member.color_hex}88` }]}>
          <Text style={styles.slotEmptyText}>{t('notPostedYet')}</Text>
          {theirTime && <Text style={styles.slotEmptySub}>{t('theirTimeNow', { name, time: theirTime })}</Text>}
        </View>
      )}
      <View style={styles.slotName}>
        <View style={[styles.dot, { backgroundColor: member.color_hex }]} />
        <Text style={styles.slotNameText} numberOfLines={1}>
          {name}
        </Text>
        {photo && <Text style={styles.slotTime}>{postedTimeLabel(photo).time}</Text>}
      </View>
    </View>
  );
}

/** 달력 한 칸: 커플은 반반(왼쪽 나, 오른쪽 상대), 그룹은 올린 사람 사진을 최대 4장 */
function DayCell({
  day,
  isToday,
  couple,
  photos,
  onPress,
}: {
  day: number;
  isToday: boolean;
  couple: boolean;
  photos: (DailyPhoto | null)[];
  onPress: () => void;
}) {
  const posted = photos.filter((p): p is DailyPhoto => !!p);
  const hasAny = posted.length > 0;
  const tiles: (DailyPhoto | null)[] = couple ? photos.slice(0, 2) : posted.slice(0, 4);
  const grid2x2 = !couple && tiles.length > 2;

  return (
    <Pressable
      onPress={onPress}
      disabled={!hasAny}
      style={({ pressed }) => [styles.cell, isToday && styles.cellToday, pressed && styles.pressed]}
    >
      {hasAny && (
        <View style={[StyleSheet.absoluteFill, styles.cellTiles, grid2x2 && styles.cellTilesWrap]}>
          {tiles.map((p, i) =>
            p ? (
              <PhotoImage key={p.id} path={thumbPathOf(p)} style={grid2x2 ? styles.tileQuarter : styles.tileHalf} />
            ) : (
              <View key={`empty-${i}`} style={[grid2x2 ? styles.tileQuarter : styles.tileHalf, styles.tileEmpty]} />
            ),
          )}
        </View>
      )}
      <Text style={[styles.cellDay, hasAny && styles.cellDayOnPhoto]}>{day}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  content: { padding: 16, paddingBottom: 48 },
  largeTitle: { fontSize: 32, fontWeight: '800', color: IOS.label, letterSpacing: -0.5, marginTop: 8 },
  pillRow: { marginTop: 8 },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 20, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: IOS.background, borderRadius: 14 },
  todayCard: { flexDirection: 'row', flexWrap: 'wrap', padding: 12, gap: 10 },
  slotWide: { flex: 1, minWidth: 0 },
  slotGrid: { width: '47%' },
  slotPhoto: { width: '100%', height: 116, borderRadius: 12 },
  slotEmpty: {
    height: 116,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  slotEmptyText: { fontSize: 13, color: IOS.secondaryLabel, textAlign: 'center' },
  slotEmptySub: { fontSize: 11, color: IOS.secondaryLabel, textAlign: 'center' },
  slotName: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  slotNameText: { fontSize: 13, fontWeight: '600', color: IOS.label, flexShrink: 1 },
  slotTime: { fontSize: 12, color: IOS.secondaryLabel },
  dot: { width: 8, height: 8, borderRadius: 4 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 10, marginHorizontal: 4 },
  monthTitle: { fontSize: 18, fontWeight: '700', color: IOS.label },
  monthNav: { flexDirection: 'row', gap: 18 },
  weekRow: { flexDirection: 'row', gap: 3, marginBottom: 3 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 11, color: IOS.secondaryLabel, marginBottom: 2 },
  sunday: { color: IOS.red },
  cell: { flex: 1, aspectRatio: 1 / 0.95, borderRadius: 7, overflow: 'hidden', backgroundColor: IOS.background },
  cellEmpty: { flex: 1, aspectRatio: 1 / 0.95 },
  cellToday: { borderWidth: 2, borderColor: IOS.red },
  cellTiles: { flexDirection: 'row' },
  cellTilesWrap: { flexWrap: 'wrap' },
  tileHalf: { flex: 1, height: '100%' },
  tileQuarter: { width: '50%', height: '50%' },
  tileEmpty: { backgroundColor: '#E5E5EA' },
  cellDay: { position: 'absolute', left: 4, top: 2, fontSize: 11, fontWeight: '700', color: IOS.secondaryLabel },
  cellDayOnPhoto: { color: '#fff', textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 2, textShadowOffset: { width: 0, height: 1 } },
  hint: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 8, marginLeft: 4 },
  pressed: { opacity: 0.7 },
});
