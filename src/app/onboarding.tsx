import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IOS } from '../lib/colors';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import { useI18n } from '../providers/LanguageProvider';

/** 프로필 기본 닉네임 (DB 기본값). 이 값이면 아직 이름을 안 정한 것으로 봄 */
const DEFAULT_NICKNAMES = ['나', 'Me', ''];

/**
 * 캘린더가 하나도 없을 때 보이는 시작 화면
 * 이름을 정한 뒤 새 캘린더를 만들거나 초대 코드로 참여
 */
export default function OnboardingScreen() {
  const router = useRouter();
  const { session, profile, refreshProfile, signOut } = useAuth();
  const { t } = useI18n();

  const [nickname, setNickname] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = profile?.nickname ?? '';
    if (!DEFAULT_NICKNAMES.includes(saved)) setNickname(saved);
  }, [profile?.nickname]);

  const go = async (path: '/new-calendar' | '/join-calendar') => {
    const name = nickname.trim();
    if (!name) {
      Alert.alert(t('enterNickname'));
      return;
    }
    if (name.length > 12) {
      Alert.alert(t('nicknameTooLong'));
      return;
    }
    if (session && name !== profile?.nickname) {
      setBusy(true);
      const { error } = await supabase.from('profiles').update({ nickname: name }).eq('id', session.user.id);
      setBusy(false);
      if (error) {
        Alert.alert(t('couldNotSaveChanges'), error.message);
        return;
      }
      await refreshProfile();
    }
    router.push(path);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.largeTitle}>{t('welcome')}</Text>
          <Text style={styles.caption}>{session?.user.email}</Text>
          <Text style={styles.desc}>{t('welcomeDesc')}</Text>

          <Text style={styles.sectionHeader}>{t('yourName')}</Text>
          <View style={styles.group}>
            <TextInput
              style={styles.input}
              placeholder={t('nicknamePlaceholder')}
              placeholderTextColor={IOS.secondaryLabel}
              value={nickname}
              onChangeText={setNickname}
              maxLength={12}
            />
          </View>

          <Pressable
            style={({ pressed }) => [styles.primaryButton, (pressed || busy) && styles.pressed]}
            onPress={() => go('/new-calendar')}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="add" size={22} color="#fff" />
                <Text style={styles.primaryButtonText}>{t('createCalendar')}</Text>
              </>
            )}
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.secondaryButton, (pressed || busy) && styles.pressed]}
            onPress={() => go('/join-calendar')}
            disabled={busy}
          >
            <Ionicons name="enter-outline" size={20} color={IOS.blue} />
            <Text style={styles.secondaryButtonText}>{t('joinWithCode')}</Text>
          </Pressable>

          <Pressable onPress={signOut} style={styles.signOut}>
            <Text style={styles.signOutText}>{t('signInDifferent')}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  flex: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 48 },
  largeTitle: { fontSize: 30, fontWeight: '800', color: IOS.label, letterSpacing: -0.5, marginTop: 12 },
  caption: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 4 },
  desc: { fontSize: 15, color: IOS.label, marginTop: 16, lineHeight: 21 },
  sectionHeader: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 28, marginBottom: 8, marginLeft: 4 },
  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  input: { height: 48, paddingHorizontal: 16, fontSize: 17, color: IOS.label },
  primaryButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: IOS.blue,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    marginTop: 28,
  },
  primaryButtonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  secondaryButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: '#E5F0FF',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
  },
  secondaryButtonText: { color: IOS.blue, fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  signOut: { alignItems: 'center', marginTop: 28 },
  signOutText: { color: IOS.secondaryLabel, fontSize: 14 },
});
