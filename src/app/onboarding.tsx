import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IOS, PROFILE_COLORS } from '../lib/colors';
import { getDdayCount, toDateKey } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';

type Mode = 'create' | 'join';

interface CreatedSpace {
  space_id: string;
  invite_code: string;
}

export default function OnboardingScreen() {
  const { refreshProfile, signOut, session } = useAuth();

  const [nickname, setNickname] = useState('');
  const [color, setColor] = useState<string>(PROFILE_COLORS[0]);
  const [mode, setMode] = useState<Mode>('create');
  const [anniversary, setAnniversary] = useState<Date>(new Date());
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<CreatedSpace | null>(null);

  const validateProfile = (): boolean => {
    if (!nickname.trim()) {
      Alert.alert('닉네임을 입력해 주세요');
      return false;
    }
    if (nickname.trim().length > 12) {
      Alert.alert('닉네임은 12자 이하로 입력해 주세요');
      return false;
    }
    return true;
  };

  const handleCreate = async () => {
    if (!validateProfile()) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('create_couple_space', {
        p_nickname: nickname.trim(),
        p_color_hex: color,
        p_anniversary_date: toDateKey(anniversary),
      });
      if (error) throw error;
      const row = (Array.isArray(data) ? data[0] : data) as CreatedSpace | undefined;
      if (!row?.invite_code) throw new Error('초대 코드를 받지 못했어요.');
      // 여기서는 refreshProfile 을 호출하지 않습니다.
      // (호출하면 _layout 이 즉시 메인으로 보내서 초대 코드를 볼 수 없음)
      setCreated(row);
    } catch (e) {
      Alert.alert('공간 만들기 실패', translateRpcError(e));
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (!validateProfile()) return;
    const code = inviteCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      Alert.alert('초대 코드는 6자리 영문 대문자/숫자예요');
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.rpc('join_couple_space', {
        p_invite_code: code,
        p_nickname: nickname.trim(),
        p_color_hex: color,
      });
      if (error) throw error;
      // space_id 가 채워지면 _layout 이 메인 캘린더로 이동시킵니다.
      await refreshProfile();
    } catch (e) {
      Alert.alert('참여 실패', translateRpcError(e));
    } finally {
      setLoading(false);
    }
  };

  const handleStart = async () => {
    setLoading(true);
    await refreshProfile();
    setLoading(false);
  };

  const handleShareCode = async () => {
    if (!created) return;
    await Share.share({
      message: `via 에서 우리 커플 캘린더에 들어와 줘! 초대 코드: ${created.invite_code}`,
    });
  };

  const onChangeAnniversary = (_: DateTimePickerEvent, date?: Date) => {
    if (date) setAnniversary(date);
  };

  // ---------- 공간 생성 완료 화면 ----------
  if (created) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.doneContainer}>
          <Text style={styles.doneEmoji}>🎉</Text>
          <Text style={styles.doneTitle}>커플 공간이 만들어졌어요</Text>
          <Text style={styles.doneDesc}>상대방에게 아래 초대 코드를 알려 주세요.</Text>

          <View style={styles.codeBox}>
            {created.invite_code.split('').map((ch, i) => (
              <View key={`${ch}-${i}`} style={styles.codeCell}>
                <Text style={styles.codeChar}>{ch}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.ddayPreview}>
            오늘은 D+{getDdayCount(anniversary)} 💕
          </Text>

          <Pressable style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]} onPress={handleShareCode}>
            <Text style={styles.secondaryButtonText}>초대 코드 공유하기</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.primaryButton, styles.fullWidth, (pressed || loading) && styles.pressed]}
            onPress={handleStart}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>캘린더 시작하기</Text>}
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ---------- 입력 화면 ----------
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.largeTitle}>우리 공간 연결하기</Text>
          <Text style={styles.caption}>{session?.user.email}</Text>

          {/* 프로필 */}
          <Text style={styles.sectionHeader}>내 프로필</Text>
          <View style={styles.card}>
            <TextInput
              style={styles.input}
              placeholder="닉네임 (예: 밍구)"
              placeholderTextColor={IOS.secondaryLabel}
              value={nickname}
              onChangeText={setNickname}
              maxLength={12}
            />
            <Text style={styles.label}>내 색상</Text>
            <View style={styles.colorRow}>
              {PROFILE_COLORS.map((c) => {
                const selected = c === color;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setColor(c)}
                    style={[styles.colorDotOuter, selected && { borderColor: c }]}
                    accessibilityLabel={`색상 ${c}`}
                  >
                    <View style={[styles.colorDot, { backgroundColor: c }]} />
                  </Pressable>
                );
              })}
            </View>
            <View style={[styles.previewChip, { backgroundColor: `${color}2E`, borderLeftColor: color }]}>
              <Text style={[styles.previewText, { color }]}>{nickname.trim() || '나'}의 일정은 이렇게 보여요</Text>
            </View>
          </View>

          {/* 모드 선택 */}
          <View style={styles.segment}>
            {(['create', 'join'] as Mode[]).map((m) => (
              <Pressable
                key={m}
                onPress={() => setMode(m)}
                style={[styles.segmentItem, mode === m && styles.segmentItemActive]}
              >
                <Text style={[styles.segmentText, mode === m && styles.segmentTextActive]}>
                  {m === 'create' ? '새 공간 만들기' : '초대 코드로 참여'}
                </Text>
              </Pressable>
            ))}
          </View>

          {mode === 'create' ? (
            <View style={styles.card}>
              <Text style={styles.label}>처음 만난 날 (디데이 기준)</Text>
              <View style={styles.pickerRow}>
                <DateTimePicker
                  value={anniversary}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'compact' : 'default'}
                  maximumDate={new Date()}
                  onChange={onChangeAnniversary}
                  locale="ko-KR"
                />
                <Text style={styles.ddayBadge}>D+{getDdayCount(anniversary)}</Text>
              </View>
              <Pressable
                style={({ pressed }) => [styles.primaryButton, (pressed || loading) && styles.pressed]}
                onPress={handleCreate}
                disabled={loading}
              >
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>공간 만들고 코드 받기</Text>}
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.label}>상대방에게 받은 6자리 코드</Text>
              <TextInput
                style={[styles.input, styles.codeInput]}
                placeholder="ABC123"
                placeholderTextColor={IOS.secondaryLabel}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={6}
                value={inviteCode}
                onChangeText={(t) => setInviteCode(t.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
              />
              <Pressable
                style={({ pressed }) => [styles.primaryButton, (pressed || loading) && styles.pressed]}
                onPress={handleJoin}
                disabled={loading}
              >
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>참여하기</Text>}
              </Pressable>
            </View>
          )}

          <Pressable onPress={signOut} style={styles.signOut}>
            <Text style={styles.signOutText}>다른 계정으로 로그인</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function translateRpcError(e: unknown): string {
  const msg =
    typeof e === 'object' && e !== null && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (msg.includes('INVALID_INVITE_CODE')) return '존재하지 않는 초대 코드예요.';
  if (msg.includes('SPACE_FULL')) return '이미 두 사람이 연결된 공간이에요.';
  if (msg.includes('ALREADY_IN_SPACE')) return '이미 커플 공간에 연결되어 있어요. 앱을 다시 열어 주세요.';
  if (msg.includes('NOT_AUTHENTICATED')) return '로그인이 만료됐어요. 다시 로그인해 주세요.';
  if (msg.includes('Could not find the function')) {
    return 'Supabase 에 create_couple_space / join_couple_space 함수가 없어요. supabase/migrations 의 SQL 을 먼저 실행해 주세요.';
  }
  return msg;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  flex: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 48 },
  largeTitle: { fontSize: 30, fontWeight: '800', color: IOS.label, letterSpacing: -0.5, marginTop: 12 },
  caption: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 4 },
  sectionHeader: {
    fontSize: 13,
    color: IOS.secondaryLabel,
    marginTop: 28,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: { backgroundColor: IOS.background, borderRadius: 14, padding: 16, gap: 12 },
  input: {
    height: 46,
    borderRadius: 10,
    backgroundColor: IOS.groupedBackground,
    paddingHorizontal: 14,
    fontSize: 16,
    color: IOS.label,
  },
  codeInput: { fontSize: 22, letterSpacing: 8, textAlign: 'center', fontWeight: '700' },
  label: { fontSize: 14, color: IOS.secondaryLabel },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  colorDotOuter: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: { width: 28, height: 28, borderRadius: 14 },
  previewChip: { borderLeftWidth: 4, borderRadius: 6, paddingVertical: 8, paddingHorizontal: 10 },
  previewText: { fontSize: 14, fontWeight: '600' },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#E3E3E8',
    borderRadius: 9,
    padding: 2,
    marginTop: 28,
    marginBottom: 12,
  },
  segmentItem: { flex: 1, paddingVertical: 8, borderRadius: 7, alignItems: 'center' },
  segmentItemActive: {
    backgroundColor: IOS.background,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentText: { fontSize: 14, color: IOS.label, fontWeight: '500' },
  segmentTextActive: { fontWeight: '700' },
  pickerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ddayBadge: { fontSize: 17, fontWeight: '700', color: '#FF2D55' },
  primaryButton: {
    height: 50,
    borderRadius: 12,
    backgroundColor: IOS.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
  pressed: { opacity: 0.7 },
  primaryButtonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  secondaryButton: {
    height: 50,
    alignSelf: 'stretch',
    borderRadius: 12,
    backgroundColor: '#E5F0FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  secondaryButtonText: { color: IOS.blue, fontSize: 17, fontWeight: '600' },
  signOut: { alignItems: 'center', marginTop: 28 },
  signOutText: { color: IOS.secondaryLabel, fontSize: 14 },
  doneContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  doneEmoji: { fontSize: 56 },
  doneTitle: { fontSize: 24, fontWeight: '800', color: IOS.label, marginTop: 12 },
  doneDesc: { fontSize: 15, color: IOS.secondaryLabel, marginTop: 8 },
  codeBox: { flexDirection: 'row', gap: 8, marginTop: 28, marginBottom: 16 },
  codeCell: {
    width: 46,
    height: 58,
    borderRadius: 10,
    backgroundColor: IOS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeChar: { fontSize: 28, fontWeight: '800', color: IOS.label },
  ddayPreview: { fontSize: 16, color: '#FF2D55', fontWeight: '600', marginBottom: 32 },
});
