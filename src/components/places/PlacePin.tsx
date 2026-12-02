import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import type { PlaceListKind } from '../../types/database';
import { listIcon, VISITED_COLOR } from './placeUtils';

interface Props {
  kind: PlaceListKind;
  color: string;
  visited?: boolean;
  /** 고른 핀은 크게 */
  big?: boolean;
}

/** 지도 핀: 리스트 색 물방울 + 아이콘, 가 본 곳은 초록 점 */
export function PlacePin({ kind, color, visited, big }: Props) {
  const size = big ? 42 : 30;
  return (
    <View style={{ width: size + 8, height: size + 10, alignItems: 'center' }}>
      <View
        style={[
          styles.drop,
          { width: size, height: size, borderRadius: size / 2, borderBottomLeftRadius: 3, backgroundColor: color },
        ]}
      >
        <View style={styles.unrotate}>
          <Ionicons name={listIcon(kind)} size={big ? 20 : 15} color="#fff" />
        </View>
      </View>
      {visited && <View style={[styles.visited, big && styles.visitedBig]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  drop: {
    transform: [{ rotate: '-45deg' }],
    borderWidth: 2.5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  unrotate: { transform: [{ rotate: '45deg' }] },
  visited: {
    position: 'absolute',
    right: 0,
    top: -2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: VISITED_COLOR,
    borderWidth: 2,
    borderColor: '#fff',
  },
  visitedBig: { right: -1, top: -3, width: 14, height: 14, borderRadius: 7 },
});
