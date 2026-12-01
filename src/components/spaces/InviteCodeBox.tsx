import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IOS } from '../../lib/colors';

/** 6칸짜리 큰 초대 코드 (누르면 복사) */
export function InviteCodeBox({ code, onPress }: { code: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.box, pressed && styles.pressed]}>
      {code.split('').map((ch, i) => (
        <View key={`${ch}-${i}`} style={styles.cell}>
          <Text style={styles.char}>{ch}</Text>
        </View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: 8 },
  pressed: { opacity: 0.7 },
  cell: {
    width: 46,
    height: 58,
    borderRadius: 10,
    backgroundColor: IOS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  char: { fontSize: 28, fontWeight: '800', color: IOS.label },
});
