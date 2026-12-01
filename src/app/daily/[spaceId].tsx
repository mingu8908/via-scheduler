import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DailyPhotoModal } from '../../components/daily/DailyPhotoModal';
import { orderedMembers, photoAspect, postedTimeLabel } from '../../components/daily/dailyUtils';
import { PhotoImage } from '../../components/daily/PhotoImage';
import { useDailyPhotos } from '../../hooks/useDailyPhotos';
import { spaceDisplayName, useSpace } from '../../hooks/useSpaces';
import { IOS } from '../../lib/colors';
import { deleteDailyPhoto } from '../../lib/dailyPhotos';
import { syncDailyReminders } from '../../lib/dailyReminder';
import { addDays, formatMonthDayWeekday, fromDateKey, startOfDay, toDateKey } from '../../lib/dates';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { DailyPhoto } from '../../types/database';

/** 하루 보기: 그날 멤버들의 사진과 한 줄 */
export default function DailyDayScreen() {
  const { spaceId, date: dateParam } = useLocalSearchParams<{ spaceId: string; date?: string }>();
  const router = useRouter();
  const { t } = useI18n();
  const { session } = useAuth();
  const me = session?.user.id ?? null;
  const info = useSpace(spaceId);
  const myToday = toDateKey(startOfDay(new Date()));
  const [date, setDate] = useState(dateParam ?? myToday);
  const { photos, loaded, applyLocal } = useDailyPhotos(spaceId ?? null, date, date);
  const [editing, setEditing] = useState<DailyPhoto | null>(null);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/daily');
  };

  if (!info || !spaceId) return <SafeAreaView style={styles.safe} />;

  const members = orderedMembers(info);
  const posts = members
    .map((m) => ({ member: m, photo: photos.find((p) => p.user_id === m.id) ?? null }))
    .filter((x): x is { member: typeof x.member; photo: DailyPhoto } => !!x.photo);

  const shiftDay = (days: number) => setDate(toDateKey(addDays(fromDateKey(date), days)));

  const openMenu = (photo: DailyPhoto) => {
    const canChange = photo.local_date === myToday;
    const remove = () =>
      Alert.alert(t('deletePhotoQ'), undefined, [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteDailyPhoto(photo);
              applyLocal(null, photo.id);
              void syncDailyReminders(me);
            } catch (e) {
              Alert.alert(t('couldNotDelete'), e instanceof Error ? e.message : String(e));
            }
          },
        },
      ]);
    const options = [...(canChange ? [t('edit')] : []), t('deletePhoto'), t('cancel')];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: options.length - 2 },
        (i) => {
          if (canChange && i === 0) setEditing(photo);
          else if (i === options.length - 2) remove();
        },
      );
    } else {
      Alert.alert(t('menu'), undefined, [
        ...(canChange ? [{ text: t('edit'), onPress: () => setEditing(photo) }] : []),
        { text: t('deletePhoto'), style: 'destructive' as const, onPress: remove },
        { text: t('cancel'), style: 'cancel' as const },
      ]);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.navBar}>
        <Pressable onPress={goBack} hitSlop={12} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={26} color={IOS.red} />
          <Text style={styles.backText}>{t('dailyTitle')}</Text>
        </Pressable>
        <View style={styles.dayNav}>
          <Pressable onPress={() => shiftDay(-1)} hitSlop={10}>
            <Ionicons name="chevron-up" size={24} color={IOS.red} />
          </Pressable>
          <Pressable onPress={() => shiftDay(1)} hitSlop={10} disabled={date >= myToday}>
            <Ionicons name="chevron-down" size={24} color={date >= myToday ? IOS.separator : IOS.red} />
          </Pressable>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{formatMonthDayWeekday(fromDateKey(date))}</Text>
        <Text style={styles.subtitle}>{spaceDisplayName(info, t('calendar'))}</Text>

        {posts.map(({ member, photo }) => {
          const { time, place } = postedTimeLabel(photo);
          return (
            <View key={photo.id} style={styles.post}>
              <PhotoImage path={photo.photo_path} style={[styles.photo, { aspectRatio: photoAspect(photo, 0.8, 1.8) }]} />
              <View style={styles.byline}>
                <View style={[styles.avatar, { backgroundColor: member.color_hex }]}>
                  <Text style={styles.avatarText}>{(member.nickname || '?').slice(0, 1).toUpperCase()}</Text>
                </View>
                <Text style={styles.name}>{member.nickname || '?'}</Text>
                <Text style={styles.time}>{place ? t('timeInPlace', { time, place }) : time}</Text>
                <View style={styles.flex} />
                {photo.user_id === me && (
                  <Pressable onPress={() => openMenu(photo)} hitSlop={10}>
                    <Ionicons name="ellipsis-horizontal" size={20} color={IOS.secondaryLabel} />
                  </Pressable>
                )}
              </View>
              {!!photo.caption && <Text style={styles.caption}>{photo.caption}</Text>}
            </View>
          );
        })}
        {loaded && posts.length === 0 && <Text style={styles.empty}>{t('noPhotosThisDay')}</Text>}
      </ScrollView>

      <DailyPhotoModal
        visible={!!editing}
        spaceId={spaceId}
        date={myToday}
        existing={editing}
        onClose={() => setEditing(null)}
        onSaved={(p) => applyLocal(p)}
        onDeleted={(id) => applyLocal(null, id)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  flex: { flex: 1 },
  navBar: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 8, paddingRight: 16 },
  back: { flexDirection: 'row', alignItems: 'center' },
  backText: { fontSize: 17, color: IOS.red, marginLeft: -2 },
  dayNav: { flexDirection: 'row', gap: 18 },
  pressed: { opacity: 0.6 },
  content: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 28, fontWeight: '800', color: IOS.label, letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 4 },
  post: { marginTop: 18 },
  photo: { width: '100%', borderRadius: 14 },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  avatar: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  name: { fontSize: 15, fontWeight: '700', color: IOS.label },
  time: { fontSize: 13, color: IOS.secondaryLabel },
  caption: { fontSize: 15, lineHeight: 21, color: IOS.label, marginTop: 6 },
  empty: { fontSize: 15, color: IOS.secondaryLabel, marginTop: 32, textAlign: 'center' },
});
