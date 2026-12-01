import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { IOS, withAlpha } from '../../lib/colors';

export interface AvatarPerson {
  id: string;
  name: string;
  color: string;
}

interface Props {
  people: AvatarPerson[];
  size?: number;
  /** 최대 몇 명까지 보여 줄지 (넘치면 +N) */
  max?: number;
  /** 빈 자리 하나 (상대를 기다리는 커플 캘린더) */
  showEmptySlot?: boolean;
  /** 아바타 테두리 색 (배경색과 맞추면 겹친 부분이 깔끔함) */
  ringColor?: string;
}

export function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : '?';
}

/** 겹쳐진 색상 동그라미 아바타 */
export function MemberAvatars({ people, size = 30, max = 4, showEmptySlot = false, ringColor = IOS.background }: Props) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  const circle = { width: size, height: size, borderRadius: size / 2, borderColor: ringColor };
  const overlap = { marginLeft: -Math.round(size * 0.3) };
  const font = { fontSize: Math.round(size * 0.43) };
  return (
    <View style={styles.row}>
      {shown.map((p, i) => (
        <View key={p.id} style={[styles.avatar, circle, { backgroundColor: p.color }, i > 0 && overlap]}>
          <Text style={[styles.text, font]}>{initialOf(p.name)}</Text>
        </View>
      ))}
      {extra > 0 && (
        <View style={[styles.avatar, circle, styles.extra, overlap]}>
          <Text style={[styles.extraText, font]}>+{extra}</Text>
        </View>
      )}
      {showEmptySlot && (
        <View style={[styles.avatar, circle, styles.empty, shown.length > 0 && overlap]}>
          <Ionicons name="add" size={Math.round(size * 0.6)} color={IOS.secondaryLabel} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: IOS.background },
  text: { color: '#fff', fontWeight: '700' },
  extra: { backgroundColor: '#E5E5EA' },
  extraText: { color: IOS.secondaryLabel, fontWeight: '700' },
  empty: { backgroundColor: withAlpha(IOS.secondaryLabel, 0.25) },
});
