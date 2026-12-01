import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSpaces } from '../../hooks/useSpaces';
import { IOS } from '../../lib/colors';
import type { LangPref } from '../../lib/i18n';
import { ensureReminderPermission, getReminderPermission, syncReminders, type ReminderPermission } from '../../lib/reminders';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';

/** 앱 전체 설정 (캘린더별 설정은 각 캘린더의 ⋯ > 캘린더 설정) */
export default function SettingsScreen() {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const { spaces, reload } = useSpaces();
  const { t, pref, setPref } = useI18n();
  const langOptions: { value: LangPref; label: string }[] = [
    { value: 'system', label: t('langSystem') },
    { value: 'en', label: t('langEnglish') },
    { value: 'ko', label: t('langKorean') },
  ];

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
    if (status === 'granted' && session && spaces.length > 0) {
      await syncReminders(
        spaces.map((s) => s.space.id),
        session.user.id,
      );
    }
  };

  const reminderValue =
    reminderPermission === 'granted'
      ? t('remindersOn')
      : reminderPermission === 'denied'
        ? t('remindersOff')
        : t('remindersTurnOn');

  const editName = () => {
    if (Platform.OS !== 'ios' || !session) return;
    Alert.prompt(
      t('yourNamePrompt'),
      undefined,
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('save'),
          onPress: async (value?: string) => {
            const name = (value ?? '').trim();
            if (!name) {
              Alert.alert(t('enterNickname'));
              return;
            }
            if (name.length > 12) {
              Alert.alert(t('nicknameTooLong'));
              return;
            }
            const { error } = await supabase.from('profiles').update({ nickname: name }).eq('id', session.user.id);
            if (error) {
              Alert.alert(t('couldNotSaveChanges'), error.message);
              return;
            }
            await Promise.all([refreshProfile(), reload()]);
          },
        },
      ],
      'plain-text',
      profile?.nickname ?? '',
    );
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

        <Text style={styles.header}>{t('profileHeader')}</Text>
        <View style={styles.group}>
          <Pressable onPress={editName} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={styles.rowLabel}>{t('nameRow')}</Text>
            <View style={styles.rowRight}>
              <Text style={styles.rowValue} numberOfLines={1}>
                {profile?.nickname || t('notSet')}
              </Text>
              {Platform.OS === 'ios' && (
                <Ionicons name="chevron-forward" size={16} color={IOS.secondaryLabel} style={styles.chevron} />
              )}
            </View>
          </Pressable>
          <View style={styles.separator} />
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{t('email')}</Text>
            <Text style={styles.rowValue} numberOfLines={1}>
              {session?.user.email ?? ''}
            </Text>
          </View>
        </View>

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
                <Ionicons name="chevron-forward" size={16} color={IOS.secondaryLabel} style={styles.chevron} />
              )}
            </View>
          </Pressable>
        </View>
        <Text style={styles.footer}>{t('remindersFooter')}</Text>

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

        <View style={[styles.group, styles.signOutGroup]}>
          <Pressable onPress={confirmSignOut} style={({ pressed }) => [styles.signOutRow, pressed && styles.pressed]}>
            <Text style={styles.signOutText}>{t('signOut')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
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
  rowRight: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, marginLeft: 12 },
  rowLabel: { fontSize: 16, color: IOS.label },
  rowValue: { fontSize: 15, color: IOS.secondaryLabel, flexShrink: 1 },
  chevron: { marginLeft: 6 },
  linkText: { color: IOS.blue },
  pressed: { opacity: 0.6 },
  signOutGroup: { marginTop: 32 },
  signOutRow: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  signOutText: { fontSize: 16, color: IOS.red, fontWeight: '600' },
});
