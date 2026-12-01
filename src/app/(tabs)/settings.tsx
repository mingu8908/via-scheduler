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
import { useAuth } from '../../providers/AuthProvider';

export default function SettingsScreen() {
  const { session, signOut } = useAuth();
  const { space, me, partner, reload } = useCouple();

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
      Alert.alert('Could not update anniversary', error.message);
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
    reminderPermission === 'granted' ? 'On' : reminderPermission === 'denied' ? 'Off · Open Settings' : 'Turn On';

  const copyCode = async () => {
    if (!space) return;
    await copyInviteCode(space.invite_code);
    showToast('Invite code copied');
  };

  const shareCode = () => {
    if (space) shareInviteCode(space.invite_code);
  };

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'You can sign in with a different account.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => signOut() },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.largeTitle}>Settings</Text>

        <Text style={styles.header}>COUPLE</Text>
        <View style={styles.group}>
          <Row label={me?.nickname || 'Me'} value={session?.user.email ?? ''} dot={me?.color_hex || DEFAULT_MY_COLOR} />
          <View style={styles.separator} />
          <Row
            label={partner?.nickname || 'Partner'}
            value={partner ? 'Connected' : 'Share your invite code'}
            dot={partner?.color_hex || DEFAULT_PARTNER_COLOR}
          />
        </View>

        <Text style={styles.header}>D-DAY</Text>
        <View style={styles.group}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Anniversary</Text>
            <View style={styles.rowRight}>
              {savingDate && <ActivityIndicator size="small" style={styles.spinner} />}
              <DateTimePicker
                value={anniversary}
                mode="date"
                display={Platform.OS === 'ios' ? 'compact' : 'default'}
                maximumDate={new Date()}
                locale="en-US"
                onChange={onChangeAnniversary}
              />
            </View>
          </View>
          <View style={styles.separator} />
          <Row label="Today is" value={`D+${getDdayCount(anniversary)}`} valueStyle={styles.dday} />
        </View>
        <Text style={styles.footer}>Changing this updates the D-day for both of you.</Text>

        <Text style={styles.header}>NOTIFICATIONS</Text>
        <View style={styles.group}>
          <Pressable
            onPress={onPressReminders}
            disabled={reminderPermission === 'granted'}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Text style={styles.rowLabel}>Event Reminders</Text>
            <View style={styles.rowRight}>
              <Text style={[styles.rowValue, reminderPermission !== 'granted' && styles.linkText]}>{reminderValue}</Text>
              {reminderPermission !== 'granted' && (
                <Ionicons name="chevron-forward" size={16} color={IOS.secondaryLabel} style={styles.copyIcon} />
              )}
            </View>
          </Pressable>
        </View>
        <Text style={styles.footer}>
          You get alerts for your events and Together events, based on each event's Alert setting.{' '}
          {partner?.nickname || 'Your partner'}'s own events don't alert you.
        </Text>

        <Text style={styles.header}>INVITE</Text>
        <View style={styles.group}>
          <Pressable onPress={copyCode} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={styles.rowLabel}>Invite Code</Text>
            <View style={styles.rowRight}>
              <Text style={[styles.rowValue, styles.code]}>{space?.invite_code ?? '-'}</Text>
              <Ionicons name="copy-outline" size={18} color={IOS.blue} style={styles.copyIcon} />
            </View>
          </Pressable>
          <View style={styles.separator} />
          <Pressable onPress={shareCode} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={[styles.rowLabel, styles.linkText]}>Share via KakaoTalk, Messages…</Text>
            <Ionicons name="share-outline" size={20} color={IOS.blue} />
          </Pressable>
        </View>
        <Text style={styles.footer}>Tap the code to copy it.</Text>

        <View style={[styles.group, styles.signOutGroup]}>
          <Pressable onPress={confirmSignOut} style={({ pressed }) => [styles.signOutRow, pressed && styles.pressed]}>
            <Text style={styles.signOutText}>Sign Out</Text>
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
