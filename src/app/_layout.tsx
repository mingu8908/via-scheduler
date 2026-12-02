import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DailyNoticeProvider } from '../hooks/useDailyNotice';
import { useDailyReminderSync } from '../hooks/useDailyReminderSync';
import { useReminderSync } from '../hooks/useReminderSync';
import { SpacesProvider, useSpaces } from '../hooks/useSpaces';
import { TodosProvider } from '../hooks/useTodos';
import { IOS } from '../lib/colors';
import { AuthProvider, useAuth } from '../providers/AuthProvider';
import { LanguageProvider } from '../providers/LanguageProvider';

function RootNavigator() {
  const { session, initializing } = useAuth();
  const { spaces, loaded } = useSpaces();
  const segments = useSegments();
  const router = useRouter();
  const hasSpaces = spaces.length > 0;
  // 세션은 있는데 캘린더 목록을 아직 못 읽었으면 잠깐 기다림
  const waiting = initializing || (!!session && !loaded);

  useEffect(() => {
    if (waiting) return;

    const first = segments[0] as string | undefined;
    const inAuthGroup = first === '(auth)';
    const inOnboarding = first === 'onboarding';
    // 캘린더가 하나도 없을 때도 만들기/참여 화면은 열 수 있어야 함
    const inSpaceFlow = first === 'new-calendar' || first === 'join-calendar';

    if (!session) {
      // 1) 세션 없음 → 로그인
      if (!inAuthGroup) router.replace('/(auth)/login');
    } else if (!hasSpaces) {
      // 2) 캘린더가 하나도 없음 → 시작 화면 (이름 + 만들기/참여)
      if (!inOnboarding && !inSpaceFlow) router.replace('/onboarding');
    } else if (inAuthGroup || inOnboarding || first === undefined) {
      // 3) 캘린더가 있음 → 캘린더 목록
      router.replace('/(tabs)');
    }
  }, [waiting, session, hasSpaces, segments, router]);

  // 일정 알림 예약 + 알림 탭 처리 (메인 화면에 들어온 뒤에만 이동)
  const first = segments[0] as string | undefined;
  const inMainApp =
    !!session && hasSpaces && (first === '(tabs)' || first === 'event' || first === 'calendar' || first === 'calendar-settings' || first === 'todos' || first === 'daily' || first === 'place' || first === 'place-list');
  useReminderSync(!waiting && inMainApp);
  useDailyReminderSync(!waiting && inMainApp);

  return (
    <View style={styles.flex}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="calendar/[spaceId]" />
        <Stack.Screen name="calendar-settings/[spaceId]" />
        <Stack.Screen name="event/[id]" />
        <Stack.Screen name="new-calendar" options={{ presentation: 'modal' }} />
        <Stack.Screen name="join-calendar" options={{ presentation: 'modal' }} />
        <Stack.Screen name="todos" />
        <Stack.Screen name="daily/[spaceId]" />
        <Stack.Screen name="place/[id]" />
        <Stack.Screen name="place-list/[listId]" />
      </Stack>
      {waiting && (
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
        {/* 캘린더 목록과 멤버는 여러 화면이 같이 쓰므로 루트에서 한 번만 불러옴 */}
        <SpacesProvider>
          <TodosProvider>
          <DailyNoticeProvider>
            <StatusBar style="dark" />
            <RootNavigator />
          </DailyNoticeProvider>
          </TodosProvider>
        </SpacesProvider>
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
