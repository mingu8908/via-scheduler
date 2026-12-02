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

import { BOTH_COLOR, DEFAULT_MY_COLOR, DEFAULT_PARTNER_COLOR, IOS } from '../../lib/colors';
import { addDays, addMonths, startOfDay } from '../../lib/dates';
import type { MessageKey } from '../../lib/i18n';
import { RECURRENCE_OPTIONS } from '../../lib/recurrence';
import { useI18n } from '../../providers/LanguageProvider';
import type { Member, OwnerType, Profile, Recurrence, SpaceKind } from '../../types/database';

export interface EventFormValues {
  title: string;
  description: string | null;
  location: string | null;
  start: Date;
  end: Date;
  isAllDay: boolean;
  ownerType: OwnerType;
  remindMinutesBefore: number | null;
  recurrence: Recurrence | null;
  /** 반복 마지막 날 (포함). null 이면 끝없음 */
  recurrenceUntil: Date | null;
  /** 그룹 캘린더: 참여자. null 이면 모두 (커플 캘린더는 ownerType 사용) */
  participantIds: string[] | null;
}

interface Props {
  visible: boolean;
  initialStart: Date;
  /** 새 일정 제목 미리 채우기 (할 일 → 일정으로 만들기) */
  initialTitle?: string;
  /** 새 일정 장소 미리 채우기 (장소 → 일정 만들기) */
  initialLocation?: string;
  /** 수정 모드: 기존 값으로 채워서 열기 (ownerType 은 보는 사람 기준 'me'/'partner'/'both') */
  initialValues?: EventFormValues | null;
  /** 커플이면 나/상대/함께, 그룹이면 멤버 여러 명 선택 */
  kind: SpaceKind;
  me: Profile | null;
  partner: Profile | null;
  /** 그룹 캘린더 멤버 (들어온 순) */
  members: Member[];
  onClose: () => void;
  onSubmit: (values: EventFormValues) => Promise<void>;
}

const REMIND_OPTIONS: { labelKey: MessageKey; value: number | null }[] = [
  { labelKey: 'remindNone', value: null },
  { labelKey: 'remindAtTime', value: 0 },
  { labelKey: 'remind10', value: 10 },
  { labelKey: 'remind30', value: 30 },
  { labelKey: 'remind60', value: 60 },
];

const HOUR_MS = 60 * 60 * 1000;

export function AddEventModal({ visible, initialStart, initialTitle, initialLocation, initialValues, kind, me, partner, members, onClose, onSubmit }: Props) {
  const { t, lang } = useI18n();
  const pickerLocale = lang === 'ko' ? 'ko-KR' : 'en-US';
  const isEdit = !!initialValues;
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [memo, setMemo] = useState('');
  const [isAllDay, setIsAllDay] = useState(false);
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(new Date(initialStart.getTime() + HOUR_MS));
  const [ownerType, setOwnerType] = useState<OwnerType>('me');
  const [remind, setRemind] = useState<number | null>(10);
  const [recurrence, setRecurrence] = useState<Recurrence | null>(null);
  const [until, setUntil] = useState<Date | null>(null);
  const [participants, setParticipants] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);

  // 모달이 열릴 때마다 폼 초기화 (수정 모드면 기존 값으로)
  useEffect(() => {
    if (!visible) return;
    if (initialValues) {
      setTitle(initialValues.title);
      setLocation(initialValues.location ?? '');
      setMemo(initialValues.description ?? '');
      setIsAllDay(initialValues.isAllDay);
      setStart(initialValues.start);
      // 종일 일정의 end 는 다음날 00:00(배타적)으로 저장되므로, 화면에는 마지막 날로 보여줌
      setEnd(initialValues.isAllDay ? addDays(initialValues.end, -1) : initialValues.end);
      setOwnerType(initialValues.ownerType);
      setRemind(initialValues.remindMinutesBefore);
      setRecurrence(initialValues.recurrence);
      setUntil(initialValues.recurrenceUntil);
      setParticipants(initialValues.participantIds);
    } else {
      setTitle(initialTitle ?? '');
      setLocation(initialLocation ?? '');
      setMemo('');
      setIsAllDay(false);
      setStart(initialStart);
      setEnd(new Date(initialStart.getTime() + HOUR_MS));
      setOwnerType('me');
      setRemind(10);
      setRecurrence(null);
      setUntil(null);
      // 그룹 새 일정은 '나' 로 시작
      setParticipants(me ? [me.id] : null);
    }
    setSaving(false);
    // me 는 열릴 때의 값만 사용
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialStart, initialValues, initialTitle, initialLocation]);

  /** 그룹: 멤버 선택 토글. 마지막 한 명은 끌 수 없음 */
  const toggleParticipant = (id: string) => {
    setParticipants((prev) => {
      const current = prev ?? [];
      if (current.includes(id)) {
        const next = current.filter((x) => x !== id);
        return next.length > 0 ? next : current;
      }
      // 멤버 순서대로 유지
      const next = [...current, id];
      return members.map((m) => m.id).filter((x) => next.includes(x));
    });
  };

  const myName = me?.nickname || t('me');
  const partnerName = partner?.nickname || t('partner');
  const ownerOptions: { value: OwnerType; label: string; color: string }[] = [
    { value: 'me', label: myName, color: me?.color_hex || DEFAULT_MY_COLOR },
    { value: 'partner', label: partnerName, color: partner?.color_hex || DEFAULT_PARTNER_COLOR },
    { value: 'both', label: t('together'), color: BOTH_COLOR },
  ];

  const onChangeStart = (_: DateTimePickerEvent, date?: Date) => {
    if (!date) return;
    // 기존 길이를 유지하며 종료 시간도 같이 이동 (애플 캘린더와 동일)
    const duration = Math.max(end.getTime() - start.getTime(), isAllDay ? 0 : 15 * 60 * 1000);
    setStart(date);
    setEnd(new Date(date.getTime() + duration));
  };

  const onChangeEnd = (_: DateTimePickerEvent, date?: Date) => {
    if (date) setEnd(date);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert(t('enterTitle'));
      return;
    }

    let finalStart = start;
    let finalEnd = end;
    if (isAllDay) {
      // 종일: 시작일 00:00 ~ 종료일 다음날 00:00 (end 는 배타적)
      finalStart = startOfDay(start);
      finalEnd = addDays(startOfDay(end < start ? start : end), 1);
    } else if (end.getTime() <= start.getTime()) {
      Alert.alert(t('endAfterStart'));
      return;
    }
    if (recurrence && until && startOfDay(until).getTime() < startOfDay(start).getTime()) {
      Alert.alert(t('untilAfterStart'));
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: memo.trim() || null,
        location: location.trim() || null,
        start: finalStart,
        end: finalEnd,
        isAllDay,
        ownerType,
        remindMinutesBefore: remind,
        recurrence,
        recurrenceUntil: recurrence && until ? startOfDay(until) : null,
        participantIds: kind === 'group' ? participants : null,
      });
      onClose();
    } catch (e) {
      const msg = typeof e === 'object' && e !== null && 'message' in e ? String((e as { message: unknown }).message) : String(e);
      Alert.alert(t('couldNotSave'), msg);
    } finally {
      setSaving(false);
    }
  };

  const pickerMode = isAllDay ? 'date' : 'datetime';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          {/* 네비게이션 바 */}
          <View style={styles.navBar}>
            <Pressable onPress={onClose} hitSlop={10} disabled={saving}>
              <Text style={styles.navCancel}>{t('cancel')}</Text>
            </Pressable>
            <Text style={styles.navTitle}>{isEdit ? t('editEvent') : t('newEvent')}</Text>
            <Pressable onPress={handleSave} hitSlop={10} disabled={saving}>
              {saving ? <ActivityIndicator /> : <Text style={styles.navDone}>{isEdit ? t('save') : t('add')}</Text>}
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {/* 제목 / 장소 */}
            <View style={styles.group}>
              <TextInput
                style={styles.textRow}
                placeholder={t('title')}
                placeholderTextColor={IOS.secondaryLabel}
                value={title}
                onChangeText={setTitle}
                autoFocus={!isEdit}
                returnKeyType="next"
              />
              <View style={styles.separator} />
              <TextInput
                style={styles.textRow}
                placeholder={t('location')}
                placeholderTextColor={IOS.secondaryLabel}
                value={location}
                onChangeText={setLocation}
              />
            </View>

            {/* 시간 */}
            <View style={[styles.group, styles.timeGroup]}>
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{t('allDay')}</Text>
                <Switch value={isAllDay} onValueChange={setIsAllDay} />
              </View>
              <View style={styles.separator} />
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{t('starts')}</Text>
                <DateTimePicker
                  value={start}
                  mode={pickerMode}
                  display="compact"
                  minuteInterval={5}
                  locale={pickerLocale}
                  onChange={onChangeStart}
                />
              </View>
              <View style={styles.separator} />
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{t('ends')}</Text>
                <DateTimePicker
                  value={end}
                  mode={pickerMode}
                  display="compact"
                  minuteInterval={5}
                  minimumDate={isAllDay ? startOfDay(start) : start}
                  locale={pickerLocale}
                  onChange={onChangeEnd}
                />
              </View>
            </View>

            {/* 반복 */}
            <Text style={styles.groupHeader}>{t('repeatHeader')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.remindRow}>
              {RECURRENCE_OPTIONS.map((opt) => {
                const selected = recurrence === opt.value;
                return (
                  <Pressable
                    key={opt.labelKey}
                    onPress={() => setRecurrence(opt.value)}
                    style={[styles.remindChip, selected && styles.remindChipActive]}
                  >
                    <Text style={[styles.remindText, selected && styles.remindTextActive]}>{t(opt.labelKey)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {recurrence && (
              <View style={[styles.group, styles.untilGroup]}>
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>{t('endRepeat')}</Text>
                  <Switch
                    value={!!until}
                    onValueChange={(on) => setUntil(on ? addMonths(startOfDay(start), 3) : null)}
                  />
                </View>
                {until && (
                  <>
                    <View style={styles.separator} />
                    <View style={styles.row}>
                      <Text style={styles.rowLabel}>{t('lastDay')}</Text>
                      <DateTimePicker
                        value={until}
                        mode="date"
                        display="compact"
                        minimumDate={startOfDay(start)}
                        locale={pickerLocale}
                        onChange={(_: DateTimePickerEvent, d?: Date) => d && setUntil(d)}
                      />
                    </View>
                  </>
                )}
              </View>
            )}

            {/* 누구의 일정? (그룹: 여러 명 선택) */}
            {kind === 'group' ? (
              <>
                <Text style={styles.groupHeader}>{t('whoIsItFor')}</Text>
                <View style={styles.chipWrap}>
                  {members.map((m) => {
                    const selected = !!participants?.includes(m.id);
                    return (
                      <Pressable
                        key={m.id}
                        onPress={() => toggleParticipant(m.id)}
                        style={[
                          styles.memberChip,
                          { borderColor: selected ? m.color_hex : 'transparent' },
                          selected && { backgroundColor: `${m.color_hex}22` },
                        ]}
                      >
                        <View style={[styles.ownerDot, { backgroundColor: m.color_hex }]} />
                        <Text
                          style={[styles.ownerLabel, selected && { color: m.color_hex, fontWeight: '700' }]}
                          numberOfLines={1}
                        >
                          {m.nickname || '?'}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    onPress={() => setParticipants(null)}
                    style={[
                      styles.memberChip,
                      { borderColor: participants === null ? IOS.label : 'transparent' },
                    ]}
                  >
                    <Text style={[styles.ownerLabel, participants === null && styles.everyoneActive]}>
                      {t('everyone')}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.groupHeader}>{t('whoseEvent')}</Text>
                <View style={styles.ownerRow}>
                  {ownerOptions.map((opt) => {
                    const selected = ownerType === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => setOwnerType(opt.value)}
                        style={[
                          styles.ownerChip,
                          { borderColor: selected ? opt.color : 'transparent' },
                          selected && { backgroundColor: `${opt.color}22` },
                        ]}
                      >
                        {opt.value === 'both' ? (
                          <View style={styles.bothDots}>
                            <View style={[styles.ownerDot, { backgroundColor: ownerOptions[0].color }]} />
                            <View style={[styles.ownerDot, styles.overlapDot, { backgroundColor: ownerOptions[1].color }]} />
                          </View>
                        ) : (
                          <View style={[styles.ownerDot, { backgroundColor: opt.color }]} />
                        )}
                        <Text style={[styles.ownerLabel, selected && { color: opt.color, fontWeight: '700' }]} numberOfLines={1}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}

            {/* 알림 */}
            <Text style={styles.groupHeader}>{t('alertHeader')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.remindRow}>
              {REMIND_OPTIONS.map((opt) => {
                const selected = remind === opt.value;
                return (
                  <Pressable
                    key={opt.labelKey}
                    onPress={() => setRemind(opt.value)}
                    style={[styles.remindChip, selected && styles.remindChipActive]}
                  >
                    <Text style={[styles.remindText, selected && styles.remindTextActive]}>{t(opt.labelKey)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* 메모 */}
            <Text style={styles.groupHeader}>{t('notesHeader')}</Text>
            <View style={[styles.group, styles.groupAfterHeader]}>
              <TextInput
                style={[styles.textRow, styles.memo]}
                placeholder={t('addNotes')}
                placeholderTextColor={IOS.secondaryLabel}
                value={memo}
                onChangeText={setMemo}
                multiline
                textAlignVertical="top"
              />
            </View>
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
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  group: { backgroundColor: IOS.background, borderRadius: 12, marginTop: 20, overflow: 'hidden' },
  timeGroup: { marginTop: 28 },
  groupAfterHeader: { marginTop: 0 },
  untilGroup: { marginTop: 10 },
  groupHeader: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  textRow: { minHeight: 46, paddingHorizontal: 16, fontSize: 17, color: IOS.label },
  memo: { minHeight: 100, paddingTop: 12 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 16 },
  row: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLabel: { fontSize: 17, color: IOS.label },
  ownerRow: { flexDirection: 'row', gap: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    backgroundColor: IOS.background,
    paddingHorizontal: 12,
  },
  everyoneActive: { fontWeight: '700' },
  ownerChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: 12,
    borderWidth: 2,
    backgroundColor: IOS.background,
    paddingHorizontal: 8,
  },
  ownerDot: { width: 12, height: 12, borderRadius: 6 },
  bothDots: { flexDirection: 'row' },
  overlapDot: { marginLeft: -4, borderWidth: 1, borderColor: '#fff' },
  ownerLabel: { fontSize: 15, color: IOS.label, flexShrink: 1 },
  remindRow: { gap: 8 },
  remindChip: {
    paddingHorizontal: 14,
    height: 34,
    borderRadius: 17,
    backgroundColor: IOS.background,
    justifyContent: 'center',
  },
  remindChipActive: { backgroundColor: IOS.label },
  remindText: { fontSize: 14, color: IOS.label },
  remindTextActive: { color: '#fff', fontWeight: '600' },
});
