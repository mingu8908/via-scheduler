import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { CoupleProvider } from '../../hooks/useCouple';
import { IOS } from '../../lib/colors';

export default function TabsLayout() {
  return (
    <CoupleProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: IOS.red,
          tabBarInactiveTintColor: IOS.secondaryLabel,
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Calendar',
            tabBarIcon: ({ color, size }) => <Ionicons name="calendar" color={color} size={size} />,
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Settings',
            tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" color={color} size={size} />,
          }}
        />
      </Tabs>
    </CoupleProvider>
  );
}
