import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ColorRow } from '../../components/spaces/ColorRow';
import { useToast } from '../../components/Toast';
import { spaceDisplayName, useSpace, useSpaces } from '../../hooks/useSpaces';
import { IOS } from '../../lib/colors';
import { fromDateKey, getDdayCount, toDateKey } from '../../lib/dates';
import { copyInviteCode, shareInviteCode } from '../../lib/invite';
import { supabase } from '../../lib/supabase';
import { deviceTimeZone, formatTimeInZone, hasTimeDifference } from '../../lib/timeZones';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { Space } from '../../types/database';

/** 캘린더 하나의 설정: 이름, 멤버, 내 색상, D-day, 초대 코드, 나가기 */
export default function CalendarSettingsScreen() {
  const { spaceId } = useLocalSearchParams<{ spaceId: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const { reload } = useSpaces();
  const info = useSpace(spaceId);
  const { t, lang } = useI18n();
  const { toast, showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const userId = session?.user.id ?? '';

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  if (!info) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <NavBar title={t('calendarSettings')} onBack={goBack} backLabel={t('calendar')} />
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      </SafeAreaView>
    );
  }

  const { space, members, me, partner } = info;
  const isCouple = space.kind === 'couple';
  const anniversary = space.anniversary_date ? fromDateKey(space.anniversary_date) : new Date();
  const myZone = deviceTimeZone();
  const now = new Date();

  const updateSpace = async (patch: Partial<Pick<Space, 'name' | 'dday_enabled' | 'anniversary_date'>>) => {
    setSaving(true);
    const { error } = await supabase.from('spaces').update(patch).eq('id', space.id);
    setSaving(false);
    if (error) {
      Alert.alert(t('couldNotSaveChanges'), error.message);
      return;
    }
    await reload();
  };

  const rename = () => {
    if (Platform.OS !== 'ios') return;
    Alert.prompt(
      t('calendarNamePrompt'),
      undefined,
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('save'),
          onPress: (value?: string) => {
            const next = (value ?? '').trim().slice(0, 24);
            if (!isCouple && !next) {
              Alert.alert(t('enterCalendarName'));
              return;
            }
            void updateSpace({ name: next || null });
          },
        },
      ],
      'plain-text',
      space.name ?? '',
    );
  };

  const changeColor = async (color: string) => {
    if (!me || color === me.color_hex) return;
    setSaving(true);
    const { error } = await supabase
      .from('space_members')
      .update({ color_hex: color })
      .eq('space_id', space.id)
      .eq('user_id', userId);
    setSaving(false);
    if (error) {
      Alert.alert(t('couldNotSaveChanges'), error.message);
      return;
    }
    await reload();
  };

  const toggleDday = (on: boolean) =>
    updateSpace(
      on ? { dday_enabled: true, anniversary_date: space.anniversary_date ?? toDateKey(new Date()) } : { dday_enabled: false },
    );

  const onChangeAnniversary = (event: DateTimePickerEvent, date?: Date) => {
    if (event.type === 'dismissed' || !date) return;
    const key = toDateKey(date);
    if (key !== space.anniversary_date) void updateSpace({ anniversary_date: key });
  };

  const copyCode = async () => {
    await copyInviteCode(space.invite_code);
    showToast(t('inviteCopied'));
  };

  const leave = () => {
    Alert.alert(t('leaveCalendarQ'), t('leaveCalendarDesc'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('leave'),
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase
            .from('space_members')
            .delete()
            .eq('space_id', space.id)
            .eq('user_id', userId);
          if (error) {
            Alert.alert(t('couldNotLeave'), error.message);
            return;
          }
          if (router.canDismiss()) router.dismissAll();
          router.replace('/(tabs)');
          await reload();
        },
      },
    ]);
  };

  // 나를 먼저
  const ordered = me ? [me, ...members.filter((m) => m.id !== me.id)] : members;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <NavBar
        title={t('calendarSettings')}
        onBack={goBack}
        backLabel={spaceDisplayName(info, t('calendar'))}
        busy={saving}
      />
      <ScrollView contentContainerStyle={styles.content}>
        {/* 캘린더 */}
        <Text style={styles.header}>{t('calendarHeader')}</Text>
        <View style={styles.group}>
          <Pressable onPress={rename} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={styles.rowLabel}>{t('nameRow')}</Text>
            <View style={styles.rowRight}>
              <Text style={styles.rowValue} numberOfLines={1}>
                {space.name?.trim() || t('notSet')}
              </Text>
              {Platform.OS === 'ios' && <Ionicons name="chevron-forward" size={16} color={IOS.secondaryLabel} />}
            </View>
          </Pressable>
          <View style={styles.separator} />
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{t('typeRow')}</Text>
            <Text style={styles.rowValue}>{isCouple ? t('kindCouple') : t('kindGroup')}</Text>
          </View>
        </View>

        {/* 멤버 */}
        <Text style={styles.header}>{t('membersHeader')}</Text>
        <View style={styles.group}>
          {ordered.map((m, i) => {
            const zone = m.time_zone ?? null;
            const local = m.id !== userId && zone && hasTimeDifference(myZone, zone, now) ? formatTimeInZone(now, zone) : null;
            return (
              <View key={m.id}>
                {i > 0 && <View style={styles.separator} />}
                <View style={styles.row}>
                  <View style={styles.rowLeft}>
                    <View style={[styles.dot, { backgroundColor: m.color_hex }]} />
                    <Text style={styles.rowLabel}>
                      {m.id === userId ? t('meSuffix', { name: m.nickname || t('me') }) : m.nickname || '?'}
                    </Text>
                  </View>
                  {local && (
                    <View style={styles.rowRight}>
                      <Ionicons name="time-outline" size={13} color={IOS.secondaryLabel} />
                      <Text style={styles.rowValue}>{local}</Text>
                    </View>
                  )}
                </View>
              </View>
            );
          })}
          {isCouple && !partner && (
            <>
              <View style={styles.separator} />
              <Pressable onPress={copyCode} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <Text style={[styles.rowLabel, styles.linkText]}>{t('waitingPartner')}</Text>
                <Ionicons name="copy-outline" size={18} color={IOS.blue} />
              </Pressable>
            </>
          )}
        </View>

        {/* 내 색상 */}
        <Text style={styles.header}>{t('myColorHeader')}</Text>
        <View style={[styles.group, styles.padded]}>
          <ColorRow
            value={me?.color_hex ?? ''}
            onChange={changeColor}
            taken={members.filter((m) => m.id !== userId).map((m) => m.color_hex)}
          />
        </View>
        <Text style={styles.footer}>{t('myColorFooter')}</Text>

        {/* D-day */}
        <Text style={styles.header}>{t('dday')}</Text>
        <View style={styles.group}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{t('useDday')}</Text>
            <Switch value={space.dday_enabled} onValueChange={toggleDday} disabled={saving} />
          </View>
          {space.dday_enabled && (
            <>
              <View style={styles.separator} />
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{t('ddayDate')}</Text>
                <DateTimePicker
                  value={anniversary}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'compact' : 'default'}
                  maximumDate={new Date()}
                  locale={lang === 'ko' ? 'ko-KR' : 'en-US'}
                  onChange={onChangeAnniversary}
                />
              </View>
              <View style={styles.separator} />
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{t('todayIs')}</Text>
                <Text style={[styles.rowValue, styles.bold]}>D+{getDdayCount(anniversary)}</Text>
              </View>
            </>
          )}
        </View>
        <Text style={styles.footer}>{space.dday_enabled ? t('ddayFooter') : t('ddayOffFooter')}</Text>

        {/* 초대 */}
        <Text style={styles.header}>{t('invite')}</Text>
        <View style={styles.group}>
          <Pressable onPress={copyCode} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={styles.rowLabel}>{t('inviteCode')}</Text>
            <View style={styles.rowRight}>
              <Text style={[styles.rowValue, styles.code]}>{space.invite_code}</Text>
              <Ionicons name="copy-outline" size={18} color={IOS.blue} />
            </View>
          </Pressable>
          <View style={styles.separator} />
          <Pressable
            onPress={() => shareInviteCode(space.invite_code)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Text style={[styles.rowLabel, styles.linkText]}>{t('shareVia')}</Text>
            <Ionicons name="share-outline" size={20} color={IOS.blue} />
          </Pressable>
        </View>
        <Text style={styles.footer}>{t('tapToCopyCode')}</Text>

        <View style={[styles.group, styles.leaveGroup]}>
          <Pressable onPress={leave} style={({ pressed }) => [styles.leaveRow, pressed && styles.pressed]}>
            <Text style={styles.leaveText}>{t('leaveCalendar')}</Text>
          </Pressable>
        </View>
      </ScrollView>
      {toast}
    </SafeAreaView>
  );
}

function NavBar({ title, onBack, backLabel, busy }: { title: string; onBack: () => void; backLabel: string; busy?: boolean }) {
  return (
    <View style={styles.navBar}>
      <Pressable onPress={onBack} hitSlop={12} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
        <Ionicons name="chevron-back" size={26} color={IOS.red} />
        <Text style={styles.backText} numberOfLines={1}>
          {backLabel}
        </Text>
      </Pressable>
      <Text style={styles.navTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.navRight}>{busy && <ActivityIndicator size="small" />}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navBar: { height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  back: { flexDirection: 'row', alignItems: 'center', width: 110 },
  backText: { fontSize: 17, color: IOS.red, marginLeft: -2, flexShrink: 1 },
  navTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: IOS.label },
  navRight: { width: 110, alignItems: 'flex-end', paddingRight: 8 },
  content: { padding: 16, paddingBottom: 48 },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  footer: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 6, marginLeft: 4 },
  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  padded: { padding: 12 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 16 },
  row: {
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, marginLeft: 12 },
  rowLabel: { fontSize: 16, color: IOS.label },
  rowValue: { fontSize: 15, color: IOS.secondaryLabel, flexShrink: 1 },
  bold: { fontWeight: '700', color: IOS.label },
  dot: { width: 12, height: 12, borderRadius: 6 },
  code: { fontWeight: '700', letterSpacing: 2, color: IOS.blue },
  linkText: { color: IOS.blue },
  pressed: { opacity: 0.6 },
  leaveGroup: { marginTop: 32 },
  leaveRow: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  leaveText: { fontSize: 16, color: IOS.red, fontWeight: '600' },
});
