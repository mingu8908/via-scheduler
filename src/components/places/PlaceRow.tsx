import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IOS } from '../../lib/colors';
import { useI18n } from '../../providers/LanguageProvider';
import type { Member, Place, PlaceList } from '../../types/database';
import { listIcon, listName, shortArea } from './placeUtils';

interface Props {
  place: Place;
  list: PlaceList | undefined;
  members: Member[];
  first?: boolean;
  onPress: (place: Place) => void;
}

/** 장소 한 줄: 리스트 아이콘 + 이름 + (종류 · 동네 · 저장한 사람) + 가 봤어요 */
export function PlaceRow({ place, list, members, first, onPress }: Props) {
  const { t } = useI18n();
  const color = list?.color_hex ?? IOS.secondaryLabel;
  const by = members.find((m) => m.id === place.created_by);
  const meta = [place.category || listName(list, t), shortArea(place.address)].filter(Boolean).join(' · ');

  return (
    <Pressable onPress={() => onPress(place)} style={({ pressed }) => [styles.row, !first && styles.divider, pressed && styles.pressed]}>
      <View style={[styles.icon, { backgroundColor: color }]}>
        <Ionicons name={listIcon(list?.kind ?? 'custom')} size={18} color="#fff" />
      </View>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {place.name}
        </Text>
        <View style={styles.metaRow}>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
          {by && (
            <View style={[styles.by, { backgroundColor: by.color_hex }]}>
              <Text style={styles.byText}>{(by.nickname || '?').slice(0, 1).toUpperCase()}</Text>
            </View>
          )}
        </View>
      </View>
      {place.visited ? (
        <View style={[styles.tag, styles.tagVisited]}>
          <Text style={[styles.tagText, styles.tagTextVisited]}>{list?.kind === 'bucket' ? t('achieved') : t('beenThere')}</Text>
        </View>
      ) : (
        <View style={styles.tag}>
          <Text style={styles.tagText}>{list?.kind === 'bucket' ? t('wantToDo') : t('wantToGo')}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: IOS.separator },
  pressed: { opacity: 0.6 },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '600', color: IOS.label },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  meta: { fontSize: 12, color: IOS.secondaryLabel, flexShrink: 1 },
  by: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  byText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  tag: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: IOS.groupedBackground },
  tagText: { fontSize: 11, fontWeight: '700', color: IOS.secondaryLabel },
  tagVisited: { backgroundColor: '#E3F7E8' },
  tagTextVisited: { color: '#248A3D' },
});
