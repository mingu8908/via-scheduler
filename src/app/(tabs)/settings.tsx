import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCouple } from '../../hooks/useCouple';
import { DEFAULT_MY_COLOR, DEFAULT_PARTNER_COLOR, IOS } from '../../lib/colors';
import { fromDateKey, getDdayCount } from '../../lib/dates';
import { useAuth } from '../../providers/AuthProvider';

export default function SettingsScreen() {
  const { session, signOut } = useAuth();
  const { space, me, partner } = useCouple();

  const anniversary = space?.anniversary_date ? fromDateKey(space.anniversary_date) : null;

  const shareCode = async () => {
    if (!space) return;
    await Share.share({ message: `via 초대 코드: ${space.invite_code}` });
  };

  const confirmSignOut = () => {
    Alert.alert('로그아웃할까요?', undefined, [
      { text: '취소', style: 'cancel' },
      { text: '로그아웃', style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.largeTitle}>설정</Text>

        <Text style={styles.header}>우리</Text>
        <View style={styles.group}>
          <Row
            label={me?.nickname || '나'}
            value={session?.user.email ?? ''}
            dot={me?.color_hex || DEFAULT_MY_COLOR}
          />
          <View style={styles.separator} />
          <Row
            label={partner?.nickname || '상대방'}
            value={partner ? '연결됨' : '초대 코드를 공유해 주세요'}
            dot={partner?.color_hex || DEFAULT_PARTNER_COLOR}
          />
          <View style={styles.separator} />
          <Row
            label="처음 만난 날"
            value={anniversary ? `${space?.anniversary_date} · D+${getDdayCount(anniversary)}` : '-'}
          />
        </View>

        <Text style={styles.header}>초대</Text>
        <View style={styles.group}>
          <Pressable onPress={shareCode}>
            <Row label="초대 코드" value={space?.invite_code ?? '-'} valueStyle={styles.code} />
          </Pressable>
        </View>

        <View style={[styles.group, styles.signOutGroup]}>
          <Pressable onPress={confirmSignOut} style={styles.signOutRow}>
            <Text style={styles.signOutText}>로그아웃</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  label,
  value,
  dot,
  valueStyle,
}: {
  label: string;
  value: string;
  dot?: string;
  valueStyle?: object;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLeft}>
        {dot && <View style={[styles.dot, { backgroundColor: dot }]} />}
        <Text style={styles.rowLabel}>{label}</Text>
      </View>
      <Text style={[styles.rowValue, valueStyle]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  content: { padding: 16, paddingBottom: 48 },
  largeTitle: { fontSize: 32, fontWeight: '800', color: IOS.label, marginTop: 8, letterSpacing: -0.5 },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 16 },
  row: {
    minHeight: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  rowLabel: { fontSize: 16, color: IOS.label },
  rowValue: { fontSize: 15, color: IOS.secondaryLabel, flexShrink: 1, marginLeft: 12 },
  code: { fontWeight: '700', letterSpacing: 2, color: IOS.blue },
  signOutGroup: { marginTop: 32 },
  signOutRow: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  signOutText: { fontSize: 16, color: IOS.red, fontWeight: '600' },
});
