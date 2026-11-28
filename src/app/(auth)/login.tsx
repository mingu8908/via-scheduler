import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IOS } from '../../lib/colors';
import { supabase } from '../../lib/supabase';

type Mode = 'signIn' | 'signUp';

export default function LoginScreen() {
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [loading, setLoading] = useState(false);

  const isSignUp = mode === 'signUp';

  const validate = (): string | null => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return '올바른 이메일 주소를 입력해 주세요.';
    if (password.length < 6) return '비밀번호는 6자 이상이어야 해요.';
    if (isSignUp && password !== passwordConfirm) return '비밀번호가 서로 달라요.';
    return null;
  };

  const handleSubmit = async () => {
    const message = validate();
    if (message) {
      Alert.alert('확인해 주세요', message);
      return;
    }

    setLoading(true);
    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        // 이메일 인증이 켜져 있으면 session 이 null 로 옵니다.
        if (!data.session) {
          Alert.alert('메일을 확인해 주세요', '가입 확인 메일을 보냈어요. 인증 후 로그인해 주세요.');
          setMode('signIn');
        }
        // session 이 있으면 _layout.tsx 가 자동으로 온보딩으로 이동시킵니다.
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert(isSignUp ? '회원가입 실패' : '로그인 실패', translateAuthError(msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.hero}>
          <Text style={styles.logo}>💞</Text>
          <Text style={styles.title}>via</Text>
          <Text style={styles.subtitle}>우리 둘만의 하루를 한눈에</Text>
        </View>

        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder="이메일"
            placeholderTextColor={IOS.secondaryLabel}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            value={email}
            onChangeText={setEmail}
            returnKeyType="next"
          />
          <TextInput
            style={styles.input}
            placeholder="비밀번호 (6자 이상)"
            placeholderTextColor={IOS.secondaryLabel}
            secureTextEntry
            textContentType={isSignUp ? 'newPassword' : 'password'}
            autoComplete={isSignUp ? 'new-password' : 'password'}
            value={password}
            onChangeText={setPassword}
            returnKeyType={isSignUp ? 'next' : 'done'}
            onSubmitEditing={isSignUp ? undefined : handleSubmit}
          />
          {isSignUp && (
            <TextInput
              style={styles.input}
              placeholder="비밀번호 확인"
              placeholderTextColor={IOS.secondaryLabel}
              secureTextEntry
              textContentType="newPassword"
              value={passwordConfirm}
              onChangeText={setPasswordConfirm}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
            />
          )}

          <Pressable
            style={({ pressed }) => [styles.primaryButton, (pressed || loading) && styles.pressed]}
            onPress={handleSubmit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>{isSignUp ? '회원가입' : '로그인'}</Text>
            )}
          </Pressable>

          <Pressable
            style={styles.switchButton}
            onPress={() => {
              setMode(isSignUp ? 'signIn' : 'signUp');
              setPasswordConfirm('');
            }}
          >
            <Text style={styles.switchText}>
              {isSignUp ? '이미 계정이 있어요 · ' : '처음이신가요? · '}
              <Text style={styles.switchTextStrong}>{isSignUp ? '로그인' : '회원가입'}</Text>
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function translateAuthError(message: string): string {
  if (message.includes('Invalid login credentials')) return '이메일 또는 비밀번호가 올바르지 않아요.';
  if (message.includes('User already registered')) return '이미 가입된 이메일이에요.';
  if (message.includes('Email not confirmed')) return '이메일 인증을 먼저 완료해 주세요.';
  return message;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.background },
  container: { flex: 1, paddingHorizontal: 24, justifyContent: 'center' },
  hero: { alignItems: 'center', marginBottom: 40 },
  logo: { fontSize: 48 },
  title: { fontSize: 34, fontWeight: '800', color: IOS.label, marginTop: 8, letterSpacing: -0.5 },
  subtitle: { fontSize: 15, color: IOS.secondaryLabel, marginTop: 6 },
  form: { gap: 12 },
  input: {
    height: 50,
    borderRadius: 12,
    backgroundColor: IOS.groupedBackground,
    paddingHorizontal: 16,
    fontSize: 16,
    color: IOS.label,
  },
  primaryButton: {
    height: 50,
    borderRadius: 12,
    backgroundColor: IOS.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  pressed: { opacity: 0.7 },
  primaryButtonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  switchButton: { alignItems: 'center', paddingVertical: 12 },
  switchText: { fontSize: 14, color: IOS.secondaryLabel },
  switchTextStrong: { color: IOS.blue, fontWeight: '600' },
});
