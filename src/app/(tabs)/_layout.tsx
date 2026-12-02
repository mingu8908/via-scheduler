import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { useDailyNotice } from '../../hooks/useDailyNotice';
import { IOS } from '../../lib/colors';
import { useI18n } from '../../providers/LanguageProvider';

export default function TabsLayout() {
  const { t } = useI18n();
  const { unseen } = useDailyNotice();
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
        name="places"
        options={{
          title: t('placesTab'),
          tabBarIcon: ({ color, size }) => <Ionicons name="map-outline" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="daily"
        options={{
          title: t('dailyTab'),
          tabBarBadge: unseen > 0 ? unseen : undefined,
          tabBarBadgeStyle: { backgroundColor: IOS.red, fontSize: 11 },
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
