import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useToast } from '../../components/Toast';
import { useCouple } from '../../hooks/useCouple';
import { copyInviteCode, shareInviteCode } from '../../lib/invite';
import { DEFAULT_MY_COLOR, DEFAULT_PARTNER_COLOR, IOS } from '../../lib/colors';
import { fromDateKey, getDdayCount, toDateKey } from '../../lib/dates';
import { ensureReminderPermission, getReminderPermission, syncReminders, type ReminderPermission } from '../../lib/reminders';
import { supabase } from '../../lib/supabase';
import type { LangPref } from '../../lib/i18n';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';

export default function SettingsScreen() {
  const { session, signOut } = useAuth();
  const { space, me, partner, reload } = useCouple();
  const { t, lang, pref, setPref } = useI18n();
  const langOptions: { value: LangPref; label: string }[] = [
    { value: 'system', label: t('langSystem') },
    { value: 'en', label: t('langEnglish') },
    { value: 'ko', label: t('langKorean') },
  ];

  const savedAnniversary = space?.anniversary_date ? fromDateKey(space.anniversary_date) : null;
  const [anniversary, setAnniversary] = useState<Date>(savedAnniversary ?? new Date());
  const [savingDate, setSavingDate] = useState(false);

  // 상대가 날짜를 바꾸면(Realtime) 화면 값도 따라가기
  useEffect(() => {
    if (space?.anniversary_date) setAnniversary(fromDateKey(space.anniversary_date));
  }, [space?.anniversary_date]);

  const saveAnniversary = async (date: Date) => {
    if (!space) return;
    const key = toDateKey(date);
    if (key === space.anniversary_date) return;
    setSavingDate(true);
    const { error } = await supabase.from('spaces').update({ anniversary_date: key }).eq('id', space.id);
    setSavingDate(false);
    if (error) {
      Alert.alert(t('couldNotUpdateAnniversary'), error.message);
      if (savedAnniversary) setAnniversary(savedAnniversary);
      return;
    }
    await reload();
  };

  const onChangeAnniversary = (event: DateTimePickerEvent, date?: Date) => {
    if (event.type === 'dismissed' || !date) return;
    setAnniversary(date);
    saveAnniversary(date);
  };

  const { toast, showToast } = useToast();

  // 알림 권한 상태 (설정 앱에서 바꾸고 돌아와도 갱신)
  const [reminderPermission, setReminderPermission] = useState<ReminderPermission | null>(null);
  useEffect(() => {
    const check = () => getReminderPermission().then(setReminderPermission);
    check();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => sub.remove();
  }, []);

  const onPressReminders = async () => {
    if (reminderPermission === 'granted') return;
    if (reminderPermission === 'denied') {
      Linking.openSettings();
      return;
    }
    const status = await ensureReminderPermission();
    setReminderPermission(status);
    if (status === 'granted' && space && session) await syncReminders(space.id, session.user.id);
  };

  const reminderValue =
    reminderPermission === 'granted'
      ? t('remindersOn')
      : reminderPermission === 'denied'
        ? t('remindersOff')
        : t('remindersTurnOn');

  const copyCode = async () => {
    if (!space) return;
    await copyInviteCode(space.invite_code);
    showToast(t('inviteCopied'));
  };

  const shareCode = () => {
    if (space) shareInviteCode(space.invite_code);
  };

  const confirmSignOut = () => {
    Alert.alert(t('signOutQ'), t('signOutDesc'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('signOut'), style: 'destructive', onPress: () => signOut() },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.largeTitle}>{t('settings')}</Text>

        <Text style={styles.header}>{t('couple')}</Text>
        <View style={styles.group}>
          <Row label={me?.nickname || t('me')} value={session?.user.email ?? ''} dot={me?.color_hex || DEFAULT_MY_COLOR} />
          <View style={styles.separator} />
          <Row
            label={partner?.nickname || t('partner')}
            value={partner ? t('connected') : t('shareYourInvite')}
            dot={partner?.color_hex || DEFAULT_PARTNER_COLOR}
          />
        </View>

        <Text style={styles.header}>{t('dday')}</Text>
        <View style={styles.group}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{t('anniversary')}</Text>
            <View style={styles.rowRight}>
              {savingDate && <ActivityIndicator size="small" style={styles.spinner} />}
              <DateTimePicker
                value={anniversary}
                mode="date"
                display={Platform.OS === 'ios' ? 'compact' : 'default'}
                maximumDate={new Date()}
                locale={lang === 'ko' ? 'ko-KR' : 'en-US'}
                onChange={onChangeAnniversary}
              />
            </View>
          </View>
          <View style={styles.separator} />
          <Row label={t('todayIs')} value={`D+${getDdayCount(anniversary)}`} valueStyle={styles.dday} />
        </View>
        <Text style={styles.footer}>{t('ddayFooter')}</Text>

        <Text style={styles.header}>{t('notifications')}</Text>
        <View style={styles.group}>
          <Pressable
            onPress={onPressReminders}
            disabled={reminderPermission === 'granted'}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Text style={styles.rowLabel}>{t('eventReminders')}</Text>
            <View style={styles.rowRight}>
              <Text style={[styles.rowValue, reminderPermission !== 'granted' && styles.linkText]}>{reminderValue}</Text>
              {reminderPermission !== 'granted' && (
                <Ionicons name="chevron-forward" size={16} color={IOS.secondaryLabel} style={styles.copyIcon} />
              )}
            </View>
          </Pressable>
        </View>
        <Text style={styles.footer}>{t('remindersFooter', { name: partner?.nickname || t('partner') })}</Text>

        <Text style={styles.header}>{t('language')}</Text>
        <View style={styles.group}>
          {langOptions.map((opt, i) => (
            <View key={opt.value}>
              {i > 0 && <View style={styles.separator} />}
              <Pressable onPress={() => setPref(opt.value)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <Text style={styles.rowLabel}>{opt.label}</Text>
                {pref === opt.value && <Ionicons name="checkmark" size={20} color={IOS.blue} />}
              </Pressable>
            </View>
          ))}
        </View>

        <Text style={styles.header}>{t('invite')}</Text>
        <View style={styles.group}>
          <Pressable onPress={copyCode} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={styles.rowLabel}>{t('inviteCode')}</Text>
            <View style={styles.rowRight}>
              <Text style={[styles.rowValue, styles.code]}>{space?.invite_code ?? '-'}</Text>
              <Ionicons name="copy-outline" size={18} color={IOS.blue} style={styles.copyIcon} />
            </View>
          </Pressable>
          <View style={styles.separator} />
          <Pressable onPress={shareCode} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={[styles.rowLabel, styles.linkText]}>{t('shareVia')}</Text>
            <Ionicons name="share-outline" size={20} color={IOS.blue} />
          </Pressable>
        </View>
        <Text style={styles.footer}>{t('tapToCopyCode')}</Text>

        <View style={[styles.group, styles.signOutGroup]}>
          <Pressable onPress={confirmSignOut} style={({ pressed }) => [styles.signOutRow, pressed && styles.pressed]}>
            <Text style={styles.signOutText}>{t('signOut')}</Text>
          </Pressable>
        </View>
      </ScrollView>
      {toast}
    </SafeAreaView>
  );
}

function Row({
  label,
  value,
  dot,
  valueStyle,
}: {
  label: string;
  value: string;
  dot?: string;
  valueStyle?: object;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLeft}>
        {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
        <Text style={styles.rowLabel}>{label}</Text>
      </View>
      <Text style={[styles.rowValue, valueStyle]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  content: { padding: 16, paddingBottom: 48 },
  largeTitle: { fontSize: 32, fontWeight: '800', color: IOS.label, marginTop: 8, letterSpacing: -0.5 },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  footer: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 6, marginLeft: 4 },
  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 16 },
  row: {
    minHeight: 50,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowRight: { flexDirection: 'row', alignItems: 'center' },
  spinner: { marginRight: 8 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  rowLabel: { fontSize: 16, color: IOS.label },
  rowValue: { fontSize: 15, color: IOS.secondaryLabel, flexShrink: 1, marginLeft: 12 },
  dday: { fontWeight: '700', color: IOS.label },
  code: { fontWeight: '700', letterSpacing: 2, color: IOS.blue },
  copyIcon: { marginLeft: 10 },
  linkText: { color: IOS.blue },
  pressed: { opacity: 0.6 },
  signOutGroup: { marginTop: 32 },
  signOutRow: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  signOutText: { fontSize: 16, color: IOS.red, fontWeight: '600' },
});
