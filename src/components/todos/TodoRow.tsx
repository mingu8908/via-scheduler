import { Ionicons } from '@expo/vector-icons';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { SpaceInfo } from '../../hooks/useSpaces';
import { spaceDisplayName } from '../../hooks/useSpaces';
import { todoOwnerId, useTodos } from '../../hooks/useTodos';
import { IOS } from '../../lib/colors';
import { differenceInCalendarDays, formatMonthDayWeekday, fromDateKey, startOfDay } from '../../lib/dates';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { Todo } from '../../types/database';

/** 할 일 D-day: 오늘 = D-Day, 남은 날 = D-3, 지난 날 = D+2 */
export function todoDday(due: string): { text: string; diff: number } {
  const diff = differenceInCalendarDays(fromDateKey(due), startOfDay(new Date()));
  return { text: diff === 0 ? 'D-Day' : diff > 0 ? `D-${diff}` : `D+${-diff}`, diff };
}

/** 할 일 색 = 주인의 그 캘린더 색 (나만 보기면 회색) */
export function todoColor(todo: Todo, spaces: SpaceInfo[]): string {
  if (!todo.space_id) return IOS.secondaryLabel;
  const info = spaces.find((s) => s.space.id === todo.space_id);
  const owner = info?.members.find((m) => m.id === todoOwnerId(todo));
  return owner?.color_hex ?? info?.me?.color_hex ?? IOS.secondaryLabel;
}

interface Props {
  todo: Todo;
  spaces: SpaceInfo[];
  /** 캘린더 화면 안: 날짜/캘린더 이름 없이 한 줄로 */
  compact?: boolean;
  /** 맨 위 줄이면 구분선 없음 */
  first?: boolean;
  onPress: (todo: Todo) => void;
}

/**
 * 체크박스 + 제목 + (날짜 · 캘린더 · 부탁한 사람) + D-day.
 * 체크는 주인만. 다른 사람 할 일은 주인 색으로 읽기 전용 표시
 */
export function TodoRow({ todo, spaces, compact, first, onPress }: Props) {
  const { t } = useI18n();
  const { session } = useAuth();
  const { setDone } = useTodos();
  const me = session?.user.id;
  const info = todo.space_id ? spaces.find((s) => s.space.id === todo.space_id) : null;
  const ownerId = todoOwnerId(todo);
  const isMine = ownerId === me;
  const owner = info?.members.find((m) => m.id === ownerId);
  const ownerName = owner?.nickname || '?';
  const color = todoColor(todo, spaces);
  const dday = todo.due_date && !todo.done ? todoDday(todo.due_date) : null;

  const toggle = () =>
    setDone(todo.id, !todo.done).catch((e: unknown) =>
      Alert.alert(t('couldNotSaveTodo'), e instanceof Error ? e.message : String(e)),
    );

  const meta = [
    todo.due_date ? formatMonthDayWeekday(fromDateKey(todo.due_date)) : t('noDate'),
    info ? spaceDisplayName(info, t('calendar')) : t('onlyMe'),
    !isMine ? t('todoForName', { name: ownerName }) : null,
  ].filter(Boolean);

  const box = (
    <View
      style={[
        compact ? styles.boxSmall : styles.box,
        !isMine && { borderColor: color, borderStyle: 'dashed' },
        todo.done && (isMine ? styles.boxDone : { backgroundColor: color, borderColor: color, borderStyle: 'solid' }),
      ]}
    >
      {todo.done && <Ionicons name="checkmark" size={compact ? 12 : 15} color="#fff" />}
    </View>
  );

  return (
    <Pressable
      onPress={() => onPress(todo)}
      style={({ pressed }) => [compact ? styles.rowCompact : styles.row, !first && !compact && styles.divider, pressed && styles.pressed]}
    >
      {isMine ? (
        <Pressable onPress={toggle} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: todo.done }}>
          {box}
        </Pressable>
      ) : (
        box
      )}
      <View style={styles.textBox}>
        <Text style={[compact ? styles.titleCompact : styles.title, todo.done && styles.titleDone]} numberOfLines={compact ? 1 : 2}>
          {todo.title}
          {compact && !isMine ? <Text style={[styles.ownerInline, { color }]}>  {ownerName}</Text> : null}
        </Text>
        {!compact && (
          <Text style={[styles.meta, todo.done && styles.titleDone]} numberOfLines={1}>
            {meta.join(' · ')}
          </Text>
        )}
      </View>
      {!compact && dday && (
        <View style={[styles.badge, dday.diff < 0 ? styles.badgeOverdue : dday.diff === 0 ? styles.badgeToday : styles.badgeLater]}>
          <Text
            style={[
              styles.badgeText,
              dday.diff < 0 ? styles.badgeTextOverdue : dday.diff === 0 ? styles.badgeTextToday : styles.badgeTextLater,
            ]}
          >
            {dday.text}
          </Text>
        </View>
      )}
      {!compact && !dday && !todo.done && <View style={[styles.dot, { backgroundColor: color }]} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11, gap: 12 },
  rowCompact: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, gap: 8 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: IOS.separator },
  pressed: { opacity: 0.6 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#C7C7CC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxSmall: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#C7C7CC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxDone: { backgroundColor: '#34C759', borderColor: '#34C759' },
  textBox: { flex: 1 },
  title: { fontSize: 16, color: IOS.label },
  titleCompact: { fontSize: 14, fontWeight: '600', color: IOS.label },
  titleDone: { color: IOS.secondaryLabel, textDecorationLine: 'line-through', fontWeight: '400' },
  ownerInline: { fontSize: 12, fontWeight: '600' },
  meta: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 2 },
  badge: { minWidth: 48, paddingHorizontal: 8, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badgeOverdue: { backgroundColor: '#FFE5E3' },
  badgeToday: { backgroundColor: '#E5F0FF' },
  badgeLater: { backgroundColor: IOS.groupedBackground },
  badgeText: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  badgeTextOverdue: { color: IOS.red },
  badgeTextToday: { color: IOS.blue },
  badgeTextLater: { color: IOS.secondaryLabel },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
