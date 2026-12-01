import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ColorRow, firstFreeColor } from '../components/spaces/ColorRow';
import { InviteCodeBox } from '../components/spaces/InviteCodeBox';
import { useToast } from '../components/Toast';
import { useSpaces } from '../hooks/useSpaces';
import { IOS } from '../lib/colors';
import { getDdayCount, toDateKey } from '../lib/dates';
import { copyInviteCode, shareInviteCode } from '../lib/invite';
import { spaceErrorMessage } from '../lib/spaceErrors';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import { useI18n } from '../providers/LanguageProvider';
import type { SpaceKind } from '../types/database';

interface Created {
  space_id: string;
  invite_code: string;
}

/** 새 캘린더 만들기: 종류 → 이름 → 내 색상 → D-day → 초대 코드 */
export default function NewCalendarScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const { reload } = useSpaces();
  const { t, lang } = useI18n();
  const { toast, showToast } = useToast();

  const [kind, setKind] = useState<SpaceKind>('couple');
  const [name, setName] = useState('');
  const [color, setColor] = useState(() => firstFreeColor([], profile?.color_hex));
  const [ddayOn, setDdayOn] = useState(true);
  const [ddayDate, setDdayDate] = useState(() => new Date());
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  const chooseKind = (k: SpaceKind) => {
    setKind(k);
    // 커플은 기념일 D-day 가 기본, 그룹은 꺼진 상태가 기본
    setDdayOn(k === 'couple');
  };

  const handleCreate = async () => {
    if (kind === 'group' && !name.trim()) {
      Alert.alert(t('enterCalendarName'));
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('create_space', {
        p_kind: kind,
        p_name: name.trim() || null,
        p_color_hex: color,
        p_dday_enabled: ddayOn,
        p_anniversary_date: ddayOn ? toDateKey(ddayDate) : null,
      });
      if (error) throw error;
      const row = (Array.isArray(data) ? data[0] : data) as Created | undefined;
      if (!row?.invite_code) throw new Error(t('errNoInviteCode'));
      setCreated(row);
      await reload();
    } catch (e) {
      Alert.alert(t('couldNotCreateSpace'), spaceErrorMessage(e, t));
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const openCalendar = () => {
    if (!created) return;
    if (router.canDismiss()) router.dismissAll();
    router.push({ pathname: '/calendar/[spaceId]', params: { spaceId: created.space_id } });
  };

  // ---------- 다 만든 뒤: 초대 코드 ----------
  if (created) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.done}>
          <Ionicons name="checkmark-circle" size={56} color="#34C759" />
          <Text style={styles.doneTitle}>{t('calendarReady')}</Text>
          <Text style={styles.doneDesc}>{kind === 'couple' ? t('shareCodeWithPartner') : t('shareCodeWithMembers')}</Text>
          <View style={styles.codeWrap}>
            <InviteCodeBox
              code={created.invite_code}
              onPress={async () => {
                await copyInviteCode(created.invite_code);
                showToast(t('inviteCopied'));
              }}
            />
          </View>
          <Text style={styles.codeHint}>{t('tapCodeToCopy')}</Text>
          {ddayOn && <Text style={styles.ddayPreview}>{t('todayIsDday', { n: getDdayCount(ddayDate) })}</Text>}
          <View style={styles.buttonRow}>
            <Pressable
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              onPress={async () => {
                await copyInviteCode(created.invite_code);
                showToast(t('inviteCopied'));
              }}
            >
              <Text style={styles.secondaryButtonText}>{t('copyCode')}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              onPress={() => shareInviteCode(created.invite_code)}
            >
              <Text style={styles.secondaryButtonText}>{t('shareEllipsis')}</Text>
            </Pressable>
          </View>
          <Pressable style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]} onPress={openCalendar}>
            <Text style={styles.primaryButtonText}>{t('openCalendar')}</Text>
          </Pressable>
        </View>
        {toast}
      </SafeAreaView>
    );
  }

  // ---------- 입력 ----------
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.navBar}>
          <Pressable onPress={close} hitSlop={10} disabled={saving}>
            <Text style={styles.navCancel}>{t('cancel')}</Text>
          </Pressable>
          <Text style={styles.navTitle}>{t('newCalendar')}</Text>
          <Pressable onPress={handleCreate} hitSlop={10} disabled={saving}>
            {saving ? <ActivityIndicator /> : <Text style={styles.navDone}>{t('create')}</Text>}
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* 종류 */}
          <Text style={styles.header}>{t('calendarType')}</Text>
          <View style={styles.kindRow}>
            {(['couple', 'group'] as SpaceKind[]).map((k) => {
              const selected = kind === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => chooseKind(k)}
                  style={[styles.kindCard, selected && styles.kindCardActive]}
                >
                  <Ionicons
                    name={k === 'couple' ? 'people-outline' : 'people-circle-outline'}
                    size={26}
                    color={selected ? IOS.blue : IOS.secondaryLabel}
                  />
                  <Text style={[styles.kindTitle, selected && styles.kindTitleActive]}>
                    {k === 'couple' ? t('kindCouple') : t('kindGroup')}
                  </Text>
                  <Text style={styles.kindDesc}>{k === 'couple' ? t('kindCoupleDesc') : t('kindGroupDesc')}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* 이름 */}
          <Text style={styles.header}>{t('calendarNameHeader')}</Text>
          <View style={styles.group}>
            <TextInput
              style={styles.textRow}
              placeholder={kind === 'couple' ? t('namePlaceholderCouple') : t('namePlaceholderGroup')}
              placeholderTextColor={IOS.secondaryLabel}
              value={name}
              onChangeText={setName}
              maxLength={24}
            />
          </View>

          {/* 내 색상 */}
          <Text style={styles.header}>{t('myColorHeader')}</Text>
          <View style={[styles.group, styles.padded]}>
            <ColorRow value={color} onChange={setColor} />
          </View>
          <Text style={styles.footer}>{t('myColorFooter')}</Text>

          {/* D-day */}
          <Text style={styles.header}>{t('dday')}</Text>
          <View style={styles.group}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>{t('useDday')}</Text>
              <Switch value={ddayOn} onValueChange={setDdayOn} />
            </View>
            {ddayOn && (
              <>
                <View style={styles.separator} />
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>{t('ddayDate')}</Text>
                  <View style={styles.rowRight}>
                    <Text style={styles.ddayBadge}>D+{getDdayCount(ddayDate)}</Text>
                    <DateTimePicker
                      value={ddayDate}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'compact' : 'default'}
                      maximumDate={new Date()}
                      locale={lang === 'ko' ? 'ko-KR' : 'en-US'}
                      onChange={(_: DateTimePickerEvent, d?: Date) => d && setDdayDate(d)}
                    />
                  </View>
                </View>
              </>
            )}
          </View>
          <Text style={styles.footer}>{ddayOn ? t('ddayCreateFooter') : t('ddayOffFooter')}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  flex: { flex: 1 },
  navBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  navCancel: { fontSize: 17, color: IOS.red },
  navTitle: { fontSize: 17, fontWeight: '600', color: IOS.label },
  navDone: { fontSize: 17, fontWeight: '700', color: IOS.red },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  footer: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 6, marginLeft: 4 },
  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  padded: { padding: 12 },
  textRow: { minHeight: 46, paddingHorizontal: 16, fontSize: 17, color: IOS.label },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 16 },
  row: {
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { fontSize: 17, color: IOS.label },
  ddayBadge: { fontSize: 15, fontWeight: '700', color: IOS.label },
  kindRow: { flexDirection: 'row', gap: 10 },
  kindCard: {
    flex: 1,
    backgroundColor: IOS.background,
    borderRadius: 12,
    padding: 14,
    borderWidth: 2,
    borderColor: 'transparent',
    gap: 4,
  },
  kindCardActive: { borderColor: IOS.blue },
  kindTitle: { fontSize: 17, fontWeight: '700', color: IOS.label, marginTop: 4 },
  kindTitleActive: { color: IOS.blue },
  kindDesc: { fontSize: 13, color: IOS.secondaryLabel, lineHeight: 18 },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  doneTitle: { fontSize: 24, fontWeight: '800', color: IOS.label, marginTop: 12 },
  doneDesc: { fontSize: 15, color: IOS.secondaryLabel, marginTop: 8, textAlign: 'center' },
  codeWrap: { marginTop: 28 },
  codeHint: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 10, marginBottom: 16 },
  ddayPreview: { fontSize: 16, color: IOS.label, fontWeight: '600', marginBottom: 24 },
  buttonRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 8 },
  secondaryButton: {
    flex: 1,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#E5F0FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  secondaryButtonText: { color: IOS.blue, fontSize: 17, fontWeight: '600' },
  primaryButton: {
    height: 50,
    alignSelf: 'stretch',
    borderRadius: 12,
    backgroundColor: IOS.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
