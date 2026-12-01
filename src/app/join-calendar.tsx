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
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ColorRow, firstFreeColor } from '../components/spaces/ColorRow';
import { useSpaces } from '../hooks/useSpaces';
import { IOS } from '../lib/colors';
import { spaceErrorMessage } from '../lib/spaceErrors';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import { useI18n } from '../providers/LanguageProvider';

/** 초대 코드로 캘린더 참여 */
export default function JoinCalendarScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const { reload } = useSpaces();
  const { t } = useI18n();

  const [code, setCode] = useState('');
  const [color, setColor] = useState(() => firstFreeColor([], profile?.color_hex));
  const [saving, setSaving] = useState(false);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const handleJoin = async () => {
    const clean = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      Alert.alert(t('codeFormat'));
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('join_space', { p_invite_code: clean, p_color_hex: color });
      if (error) throw error;
      const spaceId = String(data);
      await reload();
      if (router.canDismiss()) router.dismissAll();
      router.push({ pathname: '/calendar/[spaceId]', params: { spaceId } });
    } catch (e) {
      Alert.alert(t('couldNotJoin'), spaceErrorMessage(e, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.navBar}>
          <Pressable onPress={close} hitSlop={10} disabled={saving}>
            <Text style={styles.navCancel}>{t('cancel')}</Text>
          </Pressable>
          <Text style={styles.navTitle}>{t('joinCalendar')}</Text>
          <Pressable onPress={handleJoin} hitSlop={10} disabled={saving}>
            {saving ? <ActivityIndicator /> : <Text style={styles.navDone}>{t('join')}</Text>}
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.header}>{t('inviteCodeHeader')}</Text>
          <View style={styles.group}>
            <TextInput
              style={styles.codeInput}
              placeholder="ABC123"
              placeholderTextColor={IOS.secondaryLabel}
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              maxLength={6}
              value={code}
              onChangeText={(v) => setCode(v.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
            />
          </View>
          <Text style={styles.footer}>{t('joinFooter')}</Text>

          <Text style={styles.header}>{t('myColorHeader')}</Text>
          <View style={[styles.group, styles.padded]}>
            <ColorRow value={color} onChange={setColor} />
          </View>
          <Text style={styles.footer}>{t('myColorFooter')}</Text>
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
  codeInput: {
    height: 64,
    fontSize: 28,
    letterSpacing: 10,
    textAlign: 'center',
    fontWeight: '700',
    color: IOS.label,
  },
});
