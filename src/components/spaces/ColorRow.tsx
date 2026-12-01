import { Pressable, StyleSheet, View } from 'react-native';

import { PROFILE_COLORS } from '../../lib/colors';

interface Props {
  value: string;
  onChange: (color: string) => void;
  /** 이미 다른 멤버가 쓰는 색 (흐리게 표시, 고를 수는 있음) */
  taken?: string[];
}

/** 색상 동그라미 한 줄 */
export function ColorRow({ value, onChange, taken = [] }: Props) {
  return (
    <View style={styles.row}>
      {PROFILE_COLORS.map((c) => {
        const selected = c.toLowerCase() === value.toLowerCase();
        const used = !selected && taken.some((x) => x.toLowerCase() === c.toLowerCase());
        return (
          <Pressable
            key={c}
            onPress={() => onChange(c)}
            style={[styles.outer, selected && { borderColor: c }]}
            accessibilityLabel={`Color ${c}`}
          >
            <View style={[styles.dot, { backgroundColor: c }, used && styles.used]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** 다른 멤버가 안 쓰는 첫 색 (모두 쓰면 첫 색) */
export function firstFreeColor(taken: string[], preferred?: string | null): string {
  const lower = taken.map((x) => x.toLowerCase());
  if (preferred && !lower.includes(preferred.toLowerCase())) return preferred;
  return PROFILE_COLORS.find((c) => !lower.includes(c.toLowerCase())) ?? PROFILE_COLORS[0];
}

const styles = StyleSheet.create({
  // 8색이 한 줄에 들어가도록 간격을 나눠 가짐
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  outer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 26, height: 26, borderRadius: 13 },
  used: { opacity: 0.35 },
});
