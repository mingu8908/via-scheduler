import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { spaceDisplayName, useSpaces } from '../../hooks/useSpaces';
import { todoOwnerId, useTodos } from '../../hooks/useTodos';
import { IOS } from '../../lib/colors';
import { fromDateKey, startOfDay, toDateKey } from '../../lib/dates';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { Todo } from '../../types/database';

interface Props {
  visible: boolean;
  /** 수정할 할 일 (없으면 새로 만들기) */
  todo: Todo | null;
  /** 새 할 일의 기본 캘린더 (null = 나만 보기, undefined = 첫 캘린더) */
  defaultSpaceId?: string | null;
  /** 새 할 일의 기본 날짜 (캘린더에서 열면 보고 있던 날짜) */
  defaultDate?: Date | null;
  onClose: () => void;
  /** '일정으로 만들기' (캘린더에 속한 할 일만) */
  onConvert?: (todo: Todo) => void;
}

/** 할 일 추가/수정: 제목, 메모, 캘린더(또는 나만 보기), 누구 할 일(주인), 날짜 */
export function TodoModal({ visible, todo, defaultSpaceId, defaultDate, onClose, onConvert }: Props) {
  const { t, lang } = useI18n();
  const { spaces } = useSpaces();
  const { session } = useAuth();
  const me = session?.user.id ?? null;
  const { addTodo, updateTodo, deleteTodo } = useTodos();
  const isEdit = !!todo;

  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [hasDate, setHasDate] = useState(false);
  const [date, setDate] = useState(() => startOfDay(new Date()));
  /** 주인 (체크할 수 있는 사람). 기본은 나 */
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // 열릴 때마다 초기화
  useEffect(() => {
    if (!visible) return;
    if (todo) {
      setTitle(todo.title);
      setNote(todo.note ?? '');
      setSpaceId(todo.space_id);
      setHasDate(!!todo.due_date);
      setDate(todo.due_date ? fromDateKey(todo.due_date) : startOfDay(new Date()));
      setOwnerId(todoOwnerId(todo));
    } else {
      setTitle('');
      setNote('');
      setSpaceId(defaultSpaceId === undefined ? (spaces[0]?.space.id ?? null) : defaultSpaceId);
      setHasDate(!!defaultDate);
      setDate(startOfDay(defaultDate ?? new Date()));
      setOwnerId(me);
    }
    setSaving(false);
    // spaces 는 열릴 때의 값만 사용
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, todo, defaultSpaceId, defaultDate]);

  const info = spaceId ? spaces.find((s) => s.space.id === spaceId) ?? null : null;
  // 캘린더를 바꿔 주인이 그 캘린더 멤버가 아니면 나로
  const owner = info?.members.find((m) => m.id === ownerId) ?? null;
  const effectiveOwnerId = info && owner ? owner.id : me;
  const ownerIsOther = !!owner && owner.id !== me;

  const chooseSpace = (id: string | null) => {
    setSpaceId(id);
    if (id === null) setOwnerId(me); // 나만 보기는 늘 내 할 일
  };

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert(t('enterTodoTitle'));
      return;
    }
    const input = {
      title: title.trim(),
      note: note.trim() || null,
      space_id: spaceId,
      due_date: hasDate ? toDateKey(date) : null,
      assignee_id: effectiveOwnerId,
    };
    setSaving(true);
    try {
      if (todo) await updateTodo(todo.id, input);
      else await addTodo(input);
      onClose();
    } catch (e) {
      Alert.alert(t('couldNotSaveTodo'), e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () => {
    if (!todo) return;
    Alert.alert(t('deleteTodoQ'), undefined, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTodo(todo.id);
            onClose();
          } catch (e) {
            Alert.alert(t('couldNotDelete'), e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);
  };

  const spaceOptions: { id: string | null; label: string }[] = [
    ...spaces.map((s) => ({ id: s.space.id, label: spaceDisplayName(s, t('calendar')) })),
    { id: null, label: t('onlyMe') },
  ];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <View style={styles.navBar}>
            <Pressable onPress={onClose} hitSlop={10} disabled={saving}>
              <Text style={styles.navCancel}>{t('cancel')}</Text>
            </Pressable>
            <Text style={styles.navTitle}>{isEdit ? t('editTodo') : t('newTodo')}</Text>
            <Pressable onPress={handleSave} hitSlop={10} disabled={saving}>
              {saving ? <ActivityIndicator /> : <Text style={styles.navDone}>{isEdit ? t('save') : t('add')}</Text>}
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.group}>
              <TextInput
                style={styles.textRow}
                placeholder={t('todoPlaceholder')}
                placeholderTextColor={IOS.secondaryLabel}
                value={title}
                onChangeText={setTitle}
                autoFocus={!isEdit}
                maxLength={100}
              />
              <View style={styles.separator} />
              <TextInput
                style={[styles.textRow, styles.note]}
                placeholder={t('notePlaceholder')}
                placeholderTextColor={IOS.secondaryLabel}
                value={note}
                onChangeText={setNote}
                multiline
              />
            </View>

            <Text style={styles.header}>{t('whereHeader')}</Text>
            <View style={styles.chipWrap}>
              {spaceOptions.map((opt) => {
                const selected = spaceId === opt.id;
                return (
                  <Pressable
                    key={opt.id ?? 'me'}
                    onPress={() => chooseSpace(opt.id)}
                    style={[styles.chip, selected && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]} numberOfLines={1}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {spaceId === null && <Text style={styles.footer}>{t('todoOnlyMeFooter')}</Text>}

            {info && (
              <>
                <Text style={styles.header}>{t('assigneeHeader')}</Text>
                <View style={styles.chipWrap}>
                  {info.members.map((m) => {
                    const selected = effectiveOwnerId === m.id;
                    return (
                      <Pressable
                        key={m.id}
                        onPress={() => setOwnerId(m.id)}
                        style={[
                          styles.chip,
                          styles.memberChip,
                          { borderColor: selected ? m.color_hex : 'transparent' },
                          selected && { backgroundColor: `${m.color_hex}22` },
                        ]}
                      >
                        <View style={[styles.dot, { backgroundColor: m.color_hex }]} />
                        <Text style={[styles.chipText, selected && { color: m.color_hex, fontWeight: '700' }]}>
                          {m.id === me ? t('meSuffix', { name: m.nickname || '?' }) : m.nickname || '?'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.footer}>
                  {ownerIsOther ? t('todoOtherFooter', { name: owner?.nickname || '?' }) : t('todoMineFooter')}
                </Text>
              </>
            )}

            <Text style={styles.header}>{t('dateHeader')}</Text>
            <View style={styles.group}>
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{t('setDate')}</Text>
                <Switch value={hasDate} onValueChange={setHasDate} />
              </View>
              {hasDate && (
                <>
                  <View style={styles.separator} />
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>{t('dateRow')}</Text>
                    <DateTimePicker
                      value={date}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'compact' : 'default'}
                      locale={lang === 'ko' ? 'ko-KR' : 'en-US'}
                      onChange={(_: DateTimePickerEvent, d?: Date) => d && setDate(startOfDay(d))}
                    />
                  </View>
                </>
              )}
            </View>

            {isEdit && todo && todo.space_id && onConvert && (
              <>
                <Pressable
                  onPress={() => onConvert(todo)}
                  style={({ pressed }) => [styles.group, styles.actionRow, styles.actionTop, pressed && styles.pressed]}
                >
                  <Text style={styles.actionText}>{t('makeEvent')}</Text>
                </Pressable>
                <Text style={styles.footer}>{t('makeEventFooter')}</Text>
              </>
            )}
            {isEdit && (
              <Pressable
                onPress={confirmDelete}
                style={({ pressed }) => [styles.group, styles.actionRow, styles.deleteTop, pressed && styles.pressed]}
              >
                <Text style={styles.deleteText}>{t('deleteTodo')}</Text>
              </Pressable>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: { flex: 1, backgroundColor: IOS.groupedBackground },
  navBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  navCancel: { fontSize: 17, color: IOS.red },
  navTitle: { fontSize: 17, fontWeight: '600', color: IOS.label },
  navDone: { fontSize: 17, fontWeight: '700', color: IOS.red },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 48 },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  footer: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 6, marginLeft: 4 },
  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  textRow: { minHeight: 46, paddingHorizontal: 16, fontSize: 17, color: IOS.label },
  note: { minHeight: 70, paddingTop: 12, fontSize: 15, textAlignVertical: 'top' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 16 },
  row: {
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLabel: { fontSize: 17, color: IOS.label },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 14,
    backgroundColor: IOS.background,
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
    maxWidth: '100%',
  },
  chipActive: { borderColor: IOS.blue, backgroundColor: '#E5F0FF' },
  chipText: { fontSize: 15, color: IOS.label },
  chipTextActive: { color: IOS.blue, fontWeight: '700' },
  memberChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  actionRow: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  actionTop: { marginTop: 28 },
  actionText: { fontSize: 17, color: IOS.blue, fontWeight: '600' },
  deleteTop: { marginTop: 20 },
  deleteText: { fontSize: 17, color: IOS.red, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
