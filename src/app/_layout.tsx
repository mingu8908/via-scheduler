import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CoupleProvider } from '../hooks/useCouple';
import { useReminderSync } from '../hooks/useReminderSync';
import { IOS } from '../lib/colors';
import { AuthProvider, useAuth } from '../providers/AuthProvider';
import { LanguageProvider } from '../providers/LanguageProvider';

function RootNavigator() {
  const { session, profile, initializing } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (initializing) return;

    const first = segments[0] as string | undefined;
    const inAuthGroup = first === '(auth)';
    const inOnboarding = first === 'onboarding';

    if (!session) {
      // 1) 세션 없음 → 로그인
      if (!inAuthGroup) router.replace('/(auth)/login');
    } else if (!profile?.space_id) {
      // 2) 세션은 있지만 커플 공간 미연결 → 온보딩
      if (!inOnboarding) router.replace('/onboarding');
    } else if (inAuthGroup || inOnboarding || first === undefined) {
      // 3) 둘 다 있음 → 메인 캘린더
      router.replace('/(tabs)');
    }
  }, [initializing, session, profile?.space_id, segments, router]);

  // 일정 알림 예약 + 알림 탭 처리 (메인 화면에 들어온 뒤에만 이동)
  const first = segments[0] as string | undefined;
  const inMainApp = !!session && !!profile?.space_id && (first === '(tabs)' || first === 'event');
  useReminderSync(!initializing && inMainApp);

  return (
    <View style={styles.flex}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="event/[id]" />
      </Stack>
      {initializing && (
        <View style={styles.splash}>
          <ActivityIndicator size="large" />
        </View>
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
      <AuthProvider>
        {/* 커플 정보는 캘린더 탭과 일정 상세 페이지가 같이 쓰므로 루트에서 한 번만 불러옴 */}
        <CoupleProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </CoupleProvider>
      </AuthProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  splash: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: IOS.background,
  },
});
