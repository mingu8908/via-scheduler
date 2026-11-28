import { StyleSheet, View } from 'react-native';

/** 앱 아이콘(A · 타임블록 V)과 같은 로고를 이미지 없이 View 로 그립니다. 크기를 키워도 깨지지 않아요. */
export const VIA_BLUE = '#3B82F6';
export const VIA_ROSE = '#F43F5E';

interface Props {
  /** 로고 전체(정사각형) 한 변 길이 */
  size?: number;
}

export function ViaLogo({ size = 32 }: Props) {
  // 아이콘 SVG(1024 기준) 비율을 그대로 옮김: 블록 184×600, 모서리 64, 중심 (392,506)/(632,506), 24도 기울기
  const scale = size / 1024;
  const blockW = 184 * scale;
  const blockH = 600 * scale;
  const radius = 64 * scale;

  const block = (cx: number, deg: number, color: string, opacity: number) => ({
    position: 'absolute' as const,
    width: blockW,
    height: blockH,
    borderRadius: radius,
    backgroundColor: color,
    opacity,
    left: cx * scale - blockW / 2,
    top: 506 * scale - blockH / 2,
    transform: [{ rotate: `${deg}deg` }],
  });

  return (
    <View style={[styles.box, { width: size, height: size }]} accessibilityLabel="via">
      <View style={block(392, -24, VIA_BLUE, 1)} />
      <View style={block(632, 24, VIA_ROSE, 0.82)} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'relative' },
});
