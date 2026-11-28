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

import { DEFAULT_MY_COLOR, DEFAULT_PARTNER_COLOR, IOS } from '../../lib/colors';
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
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return 'Please enter a valid email address.';
    if (password.length < 6) return 'Password must be at least 6 characters.';
    if (isSignUp && password !== passwordConfirm) return 'Passwords do not match.';
    return null;
  };

  const handleSubmit = async () => {
    const message = validate();
    if (message) {
      Alert.alert('Check your input', message);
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
          Alert.alert('Check your email', 'We sent you a confirmation link. Please verify your email, then sign in.');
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
      Alert.alert(isSignUp ? 'Sign up failed' : 'Sign in failed', translateAuthError(msg));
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
          {/* 두 사람을 뜻하는 겹친 원 로고 (홈 배너 아바타와 같은 모티프) */}
          <View style={styles.logo}>
            <View style={[styles.logoCircle, { backgroundColor: DEFAULT_MY_COLOR }]} />
            <View style={[styles.logoCircle, styles.logoOverlap, { backgroundColor: DEFAULT_PARTNER_COLOR }]} />
          </View>
          <Text style={styles.title}>via</Text>
          <Text style={styles.subtitle}>Your days together, at a glance</Text>
        </View>

        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder="Email"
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
            placeholder="Password (6+ characters)"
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
              placeholder="Confirm password"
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
              <Text style={styles.primaryButtonText}>{isSignUp ? 'Create Account' : 'Sign In'}</Text>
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
              {isSignUp ? 'Already have an account? ' : 'New here? '}
              <Text style={styles.switchTextStrong}>{isSignUp ? 'Sign In' : 'Create Account'}</Text>
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function translateAuthError(message: string): string {
  if (message.includes('Invalid login credentials')) return 'Incorrect email or password.';
  if (message.includes('User already registered')) return 'This email is already registered.';
  if (message.includes('Email not confirmed')) return 'Please confirm your email first.';
  return message;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.background },
  container: { flex: 1, paddingHorizontal: 24, justifyContent: 'center' },
  hero: { alignItems: 'center', marginBottom: 40 },
  logo: { flexDirection: 'row' },
  logoCircle: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: IOS.background },
  logoOverlap: { marginLeft: -14 },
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
