import { Ionicons } from '@expo/vector-icons';
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, Text } from 'react-native';

import { spaceDisplayName, type SpaceInfo } from '../../hooks/useSpaces';
import { IOS } from '../../lib/colors';
import { useI18n } from '../../providers/LanguageProvider';
import { MemberAvatars } from '../spaces/MemberAvatars';

interface Props {
  spaces: SpaceInfo[];
  current: SpaceInfo;
  onChange: (spaceId: string) => void;
}

/** 지금 보고 있는 캘린더 + 눌러서 바꾸기 (하루 한 장, 장소 탭에서 사용) */
export function SpacePill({ spaces, current, onChange }: Props) {
  const { t } = useI18n();
  const names = spaces.map((s) => spaceDisplayName(s, t('calendar')));

  const choose = () => {
    if (spaces.length < 2) return;
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: t('chooseCalendar'), options: [...names, t('cancel')], cancelButtonIndex: names.length },
        (i) => i < spaces.length && onChange(spaces[i].space.id),
      );
    } else {
      Alert.alert(t('chooseCalendar'), undefined, [
        ...spaces.map((s, i) => ({ text: names[i], onPress: () => onChange(s.space.id) })),
        { text: t('cancel'), style: 'cancel' as const },
      ]);
    }
  };

  return (
    <Pressable onPress={choose} style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
      <MemberAvatars people={current.members.map((m) => ({ id: m.id, name: m.nickname || '?', color: m.color_hex }))} size={22} />
      <Text style={styles.name} numberOfLines={1}>
        {spaceDisplayName(current, t('calendar'))}
      </Text>
      {spaces.length > 1 && <Ionicons name="chevron-down" size={14} color={IOS.secondaryLabel} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: IOS.background,
    borderRadius: 16,
    paddingLeft: 5,
    paddingRight: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  name: { fontSize: 14, fontWeight: '600', color: IOS.label, flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
