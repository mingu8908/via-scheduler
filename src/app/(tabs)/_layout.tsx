import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { IOS } from '../../lib/colors';
import { useI18n } from '../../providers/LanguageProvider';

export default function TabsLayout() {
  const { t } = useI18n();
  return (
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
          title: t('calendars'),
          tabBarIcon: ({ color, size }) => <Ionicons name="calendar" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="daily"
        options={{
          title: t('dailyTab'),
          tabBarIcon: ({ color, size }) => <Ionicons name="images-outline" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t('settings'),
          tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
