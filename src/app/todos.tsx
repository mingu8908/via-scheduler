import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TodoModal } from '../components/todos/TodoModal';
import { TodoRow } from '../components/todos/TodoRow';
import { useConvertTodo, useMyTodos } from '../components/todos/TodoSection';
import { useSpaces } from '../hooks/useSpaces';
import { IOS } from '../lib/colors';
import { useI18n } from '../providers/LanguageProvider';
import type { Todo } from '../types/database';

/** 할 일 전체: 내 할 일 + 다른 사람에게 부탁한 일 + 최근 3일 안에 완료한 것 */
export default function TodosScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const { spaces } = useSpaces();
  const { mine: visible, requested } = useMyTodos();
  const convert = useConvertTodo();
  const [editing, setEditing] = useState<Todo | null>(null);
  const [adding, setAdding] = useState(false);

  const open = visible.filter((x) => !x.done);
  const done = visible.filter((x) => x.done);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.navBar}>
        <Pressable onPress={goBack} hitSlop={12} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={26} color={IOS.red} />
          <Text style={styles.backText}>{t('calendars')}</Text>
        </Pressable>
        <Pressable onPress={() => setAdding(true)} hitSlop={10} accessibilityLabel={t('addTodo')}>
          <Ionicons name="add" size={28} color={IOS.red} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.largeTitle}>{t('todos')}</Text>
        <Text style={styles.count}>{open.length === 1 ? t('oneTodo') : t('todosCount', { n: open.length })}</Text>
        <View style={styles.card}>
          {open.map((todo, i) => (
            <TodoRow key={todo.id} todo={todo} spaces={spaces} first={i === 0} onPress={setEditing} />
          ))}
          {open.length === 0 && <Text style={styles.empty}>{t('noTodos')}</Text>}
        </View>

        {requested.length > 0 && (
          <>
            <Text style={styles.header}>{t('requestedHeader')}</Text>
            <View style={styles.card}>
              {requested.map((todo, i) => (
                <TodoRow key={todo.id} todo={todo} spaces={spaces} first={i === 0} onPress={setEditing} />
              ))}
            </View>
          </>
        )}

        {done.length > 0 && (
          <>
            <Text style={styles.header}>{t('completedHeader')}</Text>
            <View style={styles.card}>
              {done.map((todo, i) => (
                <TodoRow key={todo.id} todo={todo} spaces={spaces} first={i === 0} onPress={setEditing} />
              ))}
            </View>
          </>
        )}
      </ScrollView>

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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  navBar: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 8, paddingRight: 16 },
  back: { flexDirection: 'row', alignItems: 'center' },
  backText: { fontSize: 17, color: IOS.red, marginLeft: -2 },
  pressed: { opacity: 0.6 },
  content: { padding: 16, paddingBottom: 48 },
  largeTitle: { fontSize: 32, fontWeight: '800', color: IOS.label, letterSpacing: -0.5 },
  count: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 14, marginBottom: 8, marginLeft: 4 },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: IOS.background, borderRadius: 14, overflow: 'hidden' },
  empty: { fontSize: 14, color: IOS.secondaryLabel, paddingHorizontal: 16, paddingVertical: 14 },
});
