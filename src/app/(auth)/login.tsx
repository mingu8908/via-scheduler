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

import { ViaLogo } from '../../components/ViaLogo';
import { IOS } from '../../lib/colors';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../providers/LanguageProvider';
import type { MessageKey } from '../../lib/i18n';

type Mode = 'signIn' | 'signUp';

export default function LoginScreen() {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [loading, setLoading] = useState(false);

  const isSignUp = mode === 'signUp';

  const validate = (): string | null => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return t('invalidEmail');
    if (password.length < 6) return t('shortPassword');
    if (isSignUp && password !== passwordConfirm) return t('passwordMismatch');
    return null;
  };

  const handleSubmit = async () => {
    const message = validate();
    if (message) {
      Alert.alert(t('checkInput'), message);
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
          Alert.alert(t('checkEmail'), t('checkEmailDesc'));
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
      Alert.alert(isSignUp ? t('signUpFailed') : t('signInFailed'), authErrorKey(msg) ? t(authErrorKey(msg)!) : msg);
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
          <ViaLogo size={88} />
          <Text style={styles.title}>via</Text>
          <Text style={styles.subtitle}>{t('tagline')}</Text>
        </View>

        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder={t('email')}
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
            placeholder={t('passwordHint')}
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
              placeholder={t('confirmPassword')}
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
              <Text style={styles.primaryButtonText}>{isSignUp ? t('createAccount') : t('signIn')}</Text>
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
              {isSignUp ? t('haveAccount') : t('newHere')}
              <Text style={styles.switchTextStrong}>{isSignUp ? t('signIn') : t('createAccount')}</Text>
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function authErrorKey(message: string): MessageKey | null {
  if (message.includes('Invalid login credentials')) return 'errWrongPassword';
  if (message.includes('User already registered')) return 'errAlreadyRegistered';
  if (message.includes('Email not confirmed')) return 'errNotConfirmed';
  return null;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.background },
  container: { flex: 1, paddingHorizontal: 24, justifyContent: 'center' },
  hero: { alignItems: 'center', marginBottom: 40 },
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
