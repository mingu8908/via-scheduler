import { Ionicons } from '@expo/vector-icons';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { SpaceInfo } from '../../hooks/useSpaces';
import { spaceDisplayName } from '../../hooks/useSpaces';
import { useTodos } from '../../hooks/useTodos';
import { IOS } from '../../lib/colors';
import { addDays, formatMonthDayWeekday, fromDateKey, startOfDay, toDateKey } from '../../lib/dates';
import { useI18n } from '../../providers/LanguageProvider';
import type { Todo } from '../../types/database';

/** 'Today' / 'Tomorrow' / '12월 4일 (금)' + 지난 날짜인지 */
export function useDueLabel() {
  const { t } = useI18n();
  return (due: string | null): { text: string; overdue: boolean } => {
    if (!due) return { text: t('noDate'), overdue: false };
    const today = toDateKey(startOfDay(new Date()));
    if (due === today) return { text: t('today'), overdue: false };
    if (due === toDateKey(addDays(startOfDay(new Date()), 1))) return { text: t('tomorrow'), overdue: false };
    return { text: formatMonthDayWeekday(fromDateKey(due)), overdue: due < today };
  };
}

/** 할 일이 속한 캘린더 색 (나만 보기면 내 첫 캘린더 색 대신 회색) */
export function todoColor(todo: Todo, spaces: SpaceInfo[]): string {
  if (!todo.space_id) return IOS.secondaryLabel;
  const info = spaces.find((s) => s.space.id === todo.space_id);
  const assignee = todo.assignee_id ? info?.members.find((m) => m.id === todo.assignee_id) : null;
  return assignee?.color_hex ?? info?.me?.color_hex ?? IOS.secondaryLabel;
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

/** 체크박스 + 제목 + (날짜 · 캘린더 · 담당) */
export function TodoRow({ todo, spaces, compact, first, onPress }: Props) {
  const { t } = useI18n();
  const { setDone } = useTodos();
  const dueLabel = useDueLabel();
  const info = todo.space_id ? spaces.find((s) => s.space.id === todo.space_id) : null;
  const assignee = todo.assignee_id ? info?.members.find((m) => m.id === todo.assignee_id) : null;
  const due = dueLabel(todo.due_date);

  const toggle = () =>
    setDone(todo.id, !todo.done).catch((e: unknown) =>
      Alert.alert(t('couldNotSaveTodo'), e instanceof Error ? e.message : String(e)),
    );

  const meta = [
    info ? spaceDisplayName(info, t('calendar')) : t('onlyMe'),
    assignee ? assignee.nickname || '?' : null,
  ].filter(Boolean);

  return (
    <Pressable
      onPress={() => onPress(todo)}
      style={({ pressed }) => [compact ? styles.rowCompact : styles.row, !first && !compact && styles.divider, pressed && styles.pressed]}
    >
      <Pressable onPress={toggle} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: todo.done }}>
        <View style={[compact ? styles.boxSmall : styles.box, todo.done && styles.boxDone]}>
          {todo.done && <Ionicons name="checkmark" size={compact ? 12 : 15} color="#fff" />}
        </View>
      </Pressable>
      <View style={styles.textBox}>
        <Text style={[compact ? styles.titleCompact : styles.title, todo.done && styles.titleDone]} numberOfLines={compact ? 1 : 2}>
          {todo.title}
          {compact && assignee ? <Text style={styles.assigneeInline}>  {assignee.nickname}</Text> : null}
        </Text>
        {!compact && (
          <Text style={[styles.meta, todo.done && styles.titleDone]} numberOfLines={1}>
            <Text style={due.overdue && !todo.done ? styles.overdue : undefined}>{due.text}</Text>
            {meta.map((m) => ` · ${m}`).join('')}
          </Text>
        )}
      </View>
      {!compact && !todo.done && <View style={[styles.dot, { backgroundColor: todoColor(todo, spaces) }]} />}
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
  assigneeInline: { fontSize: 12, fontWeight: '400', color: IOS.secondaryLabel },
  meta: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 2 },
  overdue: { color: IOS.red },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
