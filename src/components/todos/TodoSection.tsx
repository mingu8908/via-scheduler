import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSpaces } from '../../hooks/useSpaces';
import { sortTodos, todoOwnerId, useTodos } from '../../hooks/useTodos';
import { IOS } from '../../lib/colors';
import { startOfDay } from '../../lib/dates';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { Todo } from '../../types/database';
import { TodoModal } from './TodoModal';
import { TodoRow } from './TodoRow';

/** 홈에 보여 줄 안 한 할 일 수 */
const HOME_LIMIT = 5;

/**
 * 지금 내 캘린더에 속한 할 일 (나간 캘린더 제외)을
 * 내 할 일(mine)과 내가 다른 사람에게 부탁한 일(requested)로 나눔
 */
export function useMyTodos(): { mine: Todo[]; requested: Todo[] } {
  const { todos } = useTodos();
  const { spaces } = useSpaces();
  const { session } = useAuth();
  const me = session?.user.id;
  return useMemo(() => {
    const ids = new Set(spaces.map((s) => s.space.id));
    const inMyCalendars = sortTodos(todos.filter((x) => !x.space_id || ids.has(x.space_id)));
    return {
      mine: inMyCalendars.filter((x) => todoOwnerId(x) === me),
      requested: inMyCalendars.filter((x) => x.creator_id === me && todoOwnerId(x) !== me),
    };
  }, [todos, spaces, me]);
}

/** '일정으로 만들기': 그 캘린더로 가서 일정 입력창을 할 일 제목으로 열기 */
export function useConvertTodo() {
  const router = useRouter();
  return (todo: Todo) => {
    if (!todo.space_id) return;
    router.push({ pathname: '/calendar/[spaceId]', params: { spaceId: todo.space_id, todo: todo.id } });
  };
}

/** 홈 할 일 목록: 내 할 일 중 안 한 것 최대 5개 + 오늘 완료한 것 */
export function TodoSection() {
  const { t } = useI18n();
  const router = useRouter();
  const { spaces } = useSpaces();
  const { mine: visible } = useMyTodos();
  const convert = useConvertTodo();
  const [editing, setEditing] = useState<Todo | null>(null);
  const [adding, setAdding] = useState(false);

  const todayStart = startOfDay(new Date()).getTime();
  const open = visible.filter((x) => !x.done);
  const doneToday = visible.filter((x) => x.done && x.done_at && new Date(x.done_at).getTime() >= todayStart);
  const shown = [...open.slice(0, HOME_LIMIT), ...doneToday];

  return (
    <>
      <View style={styles.headerRow}>
        <Text style={styles.header}>{t('todosHeader')}</Text>
        <Pressable onPress={() => router.push('/todos')} hitSlop={8}>
          <Text style={styles.seeAll}>
            {open.length > HOME_LIMIT ? t('seeAllCount', { n: open.length }) : t('seeAll')}
          </Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        {shown.map((todo, i) => (
          <TodoRow key={todo.id} todo={todo} spaces={spaces} first={i === 0} onPress={setEditing} />
        ))}
        {shown.length === 0 && <Text style={styles.empty}>{t('noTodos')}</Text>}
        <Pressable
          onPress={() => setAdding(true)}
          style={({ pressed }) => [styles.addRow, styles.divider, pressed && styles.pressed]}
        >
          <Ionicons name="add" size={22} color={IOS.blue} />
          <Text style={styles.addText}>{t('addTodo')}</Text>
        </Pressable>
      </View>

      <TodoModal
        visible={adding || !!editing}
        todo={editing}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        onConvert={(todo) => {
          setEditing(null);
          convert(todo);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 8,
    marginHorizontal: 4,
  },
  header: { fontSize: 13, color: IOS.secondaryLabel },
  seeAll: { fontSize: 13, color: IOS.blue, fontWeight: '600' },
  card: { backgroundColor: IOS.background, borderRadius: 14, overflow: 'hidden', marginBottom: 4 },
  empty: { fontSize: 14, color: IOS.secondaryLabel, paddingHorizontal: 16, paddingVertical: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: IOS.separator },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  addText: { fontSize: 16, color: IOS.blue },
  pressed: { opacity: 0.6 },
});
