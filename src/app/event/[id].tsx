import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddEventModal, type EventFormValues } from '../../components/events/AddEventModal';
import { useSpace } from '../../hooks/useSpaces';
import { useEventComments } from '../../hooks/useEventComments';
import {
  colorForGroupEvent,
  colorForNewEvent,
  DEFAULT_PARTNER_COLOR,
  getEventPalette,
  IOS,
  participantsOf,
  resolveViewerOwner,
} from '../../lib/colors';
import { addDays, formatLongDate, formatMonthDayWeekday, formatRelative, formatTime, fromDateKey, isSameDay, toDateKey } from '../../lib/dates';
import { EVENT_COLUMNS } from '../../lib/eventQueries';
import { t } from '../../lib/i18n';
import { occurrenceOf, repeatsKey } from '../../lib/recurrence';
import { fromDbEvent, toDbTimes } from '../../lib/allDay';
import { deviceTimeZone, formatRangeInZone, hasTimeDifference } from '../../lib/timeZones';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { CalendarEvent, EventComment, OwnerType } from '../../types/database';


function formatAlert(minutes: number | null, isAllDay = false): string {
  if (minutes === null) return t('alertNone');
  if (isAllDay) {
    // 종일 일정 알림은 당일 오전 9시 기준
    const at = new Date(2000, 0, 1, 9, 0);
    at.setMinutes(at.getMinutes() - minutes);
    return t('alertAllDay', { time: formatTime(at) });
  }
  if (minutes === 0) return t('alertAtTime');
  if (minutes === 60) return t('alertHour');
  if (minutes % 60 === 0) return t('alertHours', { n: minutes / 60 });
  return t('alertMinutes', { n: minutes });
}

function formatDuration(start: Date, end: Date): string {
  const mins = Math.round((end.getTime() - start.getTime()) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return t('durHM', { h, m });
  if (h) return t('durH', { h });
  return t('durM', { m });
}

/** owner_type 은 작성자 기준으로 저장 → 보는 사람이 작성자가 아니면 me/partner 를 뒤집어야 함 */
function flipOwner(owner: OwnerType): OwnerType {
  if (owner === 'me') return 'partner';
  if (owner === 'partner') return 'me';
  return 'both';
}

/** 일정 상세 페이지 (캘린더에서 일정 블록을 누르면 열림) */
export default function EventDetailScreen() {
  // occ: 반복 일정에서 누른 회차 날짜 'YYYY-MM-DD'
  const { id, occ } = useLocalSearchParams<{ id: string; occ?: string }>();
  const router = useRouter();
  useI18n(); // 언어가 바뀌면 다시 그리기
  const { session } = useAuth();
  const userId = session?.user.id ?? '';

  const [event, setEvent] = useState<CalendarEvent | null>(null);
  // 이 일정이 속한 캘린더의 멤버 (커플이면 나/상대)
  const info = useSpace(event?.space_id);
  const me = info?.me ?? null;
  const partner = info?.partner ?? null;
  const members = info?.members ?? [];
  const kind = info?.space.kind ?? 'couple';
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);

  const { comments, addComment, deleteComment } = useEventComments(id);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase.from('events').select(EVENT_COLUMNS).eq('id', id).maybeSingle();
    if (error) console.warn('[event] failed to load:', error.message);
    setEvent(data ? fromDbEvent(data as CalendarEvent) : null);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // 상대가 이 일정을 수정/삭제하면 바로 반영
  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`event:${id}:${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'events', filter: `id=eq.${id}` }, (p) =>
        setEvent(fromDbEvent(p.new as CalendarEvent)),
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'events' }, (p) => {
        if ((p.old as Partial<CalendarEvent>).id === id) setEvent(null);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  const deleteAll = async () => {
    if (!event) return;
    setDeleting(true);
    const { error } = await supabase.from('events').delete().eq('id', event.id);
    setDeleting(false);
    if (error) {
      Alert.alert(t('couldNotDelete'), error.message);
      return;
    }
    router.back();
  };

  /** 반복 일정에서 이 회차만 삭제 (excluded_dates 에 날짜 추가) */
  const deleteThisOnly = async () => {
    if (!event || !occ) return;
    setDeleting(true);
    const excluded = Array.from(new Set([...(event.excluded_dates ?? []), occ]));
    const { error } = await supabase.from('events').update({ excluded_dates: excluded }).eq('id', event.id);
    setDeleting(false);
    if (error) {
      Alert.alert(t('couldNotDelete'), error.message);
      return;
    }
    router.back();
  };

  const confirmDelete = () => {
    if (!event) return;
    if (event.recurrence && occ) {
      Alert.alert(t('repeatingEventQ'), t('deleteEventDesc'), [
        { text: t('deleteThisOnly'), style: 'destructive', onPress: deleteThisOnly },
        { text: t('deleteAll'), style: 'destructive', onPress: deleteAll },
        { text: t('cancel'), style: 'cancel' },
      ]);
      return;
    }
    Alert.alert(t('deleteEventQ'), t('deleteEventDesc'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('deleteEvent'), style: 'destructive', onPress: deleteAll },
    ]);
  };

  // ---------- 수정 ----------
  const createdByMe = event?.creator_id === userId;

  const editValues: EventFormValues | null = event
    ? {
        title: event.title,
        description: event.description,
        location: event.location,
        start: new Date(event.start_time),
        end: new Date(event.end_time),
        isAllDay: event.is_all_day,
        // 폼은 "보는 사람 기준"으로 보여줌
        ownerType: (() => {
          const v = resolveViewerOwner(event, userId);
          return v === 'mine' ? 'me' : v === 'partner' ? 'partner' : 'both';
        })(),
        remindMinutesBefore: event.remind_minutes_before,
        recurrence: event.recurrence,
        recurrenceUntil: event.recurrence_until ? fromDateKey(event.recurrence_until) : null,
        participantIds: event.participant_ids && event.participant_ids.length > 0 ? event.participant_ids : null,
      }
    : null;

  const handleSaveEdit = async (v: EventFormValues) => {
    if (!event) return;
    // 저장은 다시 "작성자 기준"으로 변환 (그룹 캘린더는 참여자로 저장)
    const isGroup = kind === 'group';
    const ownerForCreator = isGroup ? 'both' : createdByMe ? v.ownerType : flipOwner(v.ownerType);
    const creatorProfile = createdByMe ? me : partner;
    const otherProfile = createdByMe ? partner : me;
    const { data, error } = await supabase
      .from('events')
      .update({
        title: v.title,
        description: v.description,
        location: v.location,
        ...toDbTimes(v.start, v.end, v.isAllDay),
        is_all_day: v.isAllDay,
        owner_type: ownerForCreator,
        color_hex: isGroup
          ? colorForGroupEvent(v.participantIds, members)
          : colorForNewEvent(ownerForCreator, creatorProfile, otherProfile),
        participant_ids: isGroup ? v.participantIds : null,
        remind_minutes_before: v.remindMinutesBefore,
        recurrence: v.recurrence,
        recurrence_until: v.recurrenceUntil ? toDateKey(v.recurrenceUntil) : null,
      })
      .eq('id', event.id)
      .select(EVENT_COLUMNS)
      .single();
    if (error) throw error;
    setEvent(fromDbEvent(data as CalendarEvent));
  };

  // ---------- 댓글 ----------
  const sendComment = async () => {
    const text = draft.trim();
    if (!text || !userId) return;
    setSending(true);
    try {
      await addComment(userId, text);
      setDraft('');
    } catch (e) {
      Alert.alert(t('couldNotPostComment'), e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  const onLongPressComment = (c: EventComment) => {
    if (c.user_id !== userId) return; // 내 댓글만 삭제 가능
    const doDelete = async () => {
      try {
        await deleteComment(c.id);
      } catch (e) {
        Alert.alert(t('couldNotDeleteComment'), e instanceof Error ? e.message : String(e));
      }
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [t('deleteComment'), t('cancel')], destructiveButtonIndex: 0, cancelButtonIndex: 1 },
        (i) => {
          if (i === 0) doDelete();
        },
      );
    } else {
      Alert.alert(t('deleteCommentQ'), undefined, [
        { text: t('cancel'), style: 'cancel' },
        { text: t('delete'), style: 'destructive', onPress: doDelete },
      ]);
    }
  };

  // 기본 헤더 대신 직접 만든 상단 바 사용 (상태바와 겹치지 않도록 SafeArea 위쪽 여백 포함)
  const header = (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={26} color={IOS.red} />
          <Text style={styles.backText}>{t('back')}</Text>
        </Pressable>
        {event && (
          <Pressable onPress={() => setEditing(true)} hitSlop={12} style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.editText}>{t('edit')}</Text>
          </Pressable>
        )}
      </View>
    </>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {header}
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      </SafeAreaView>
    );
  }

  if (!event) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {header}
        <View style={styles.center}>
          <Ionicons name="calendar-outline" size={40} color={IOS.secondaryLabel} />
          <Text style={styles.emptyText}>{t('eventNotFound')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const palette = getEventPalette(event, userId, { kind, me, partner, members });
  const nameOf = (id: string) => members.find((m) => m.id === id)?.nickname || t('partner');
  // 반복 일정이면 누른 회차의 날짜로 보여 줌 (수정은 반복 전체에 적용)
  const shown = occurrenceOf(event, occ);
  const start = new Date(shown.start_time);
  const end = new Date(shown.end_time);
  const ownerLabel =
    kind === 'group'
      ? event.participant_ids && event.participant_ids.length > 0
        ? participantsOf(event, members)
            .map((m) => m.nickname || '?')
            .join(', ')
        : t('everyone')
      : palette.owner === 'both'
        ? t('together')
        : palette.owner === 'mine'
          ? me?.nickname || t('me')
          : partner?.nickname || t('partner');
  const creatorName = createdByMe ? me?.nickname || t('you') : nameOf(event.creator_id);

  // 종일 일정의 end 는 다음날 00:00 (배타적) 이므로 하루 빼서 표시
  const allDayLastDay = addDays(end, -1);
  const dateLine = event.is_all_day
    ? isSameDay(start, allDayLastDay)
      ? formatMonthDayWeekday(start)
      : `${formatMonthDayWeekday(start)} – ${formatMonthDayWeekday(allDayLastDay)}`
    : isSameDay(start, end)
      ? formatMonthDayWeekday(start)
      : `${formatMonthDayWeekday(start)} – ${formatMonthDayWeekday(end)}`;
  const timeLine = event.is_all_day
    ? t('allDayLong')
    : `${formatTime(start)} – ${formatTime(end)}  ·  ${formatDuration(start, end)}`;

  // 시차가 있으면 다른 사람 현지 기준 시간도 같이 (종일 일정은 날짜라서 제외)
  // 커플: 상대, 그룹: 이 일정에 참여하는 다른 사람들 (같은 시간대는 한 줄로, 최대 2줄)
  const myZone = deviceTimeZone();
  const others = (kind === 'group' ? participantsOf(event, members) : partner ? [partner] : []).filter(
    (m) => m.id !== userId && !!m.time_zone && hasTimeDifference(myZone, m.time_zone ?? null, start),
  );
  const byZone = new Map<string, string[]>();
  for (const m of others) byZone.set(m.time_zone!, [...(byZone.get(m.time_zone!) ?? []), m.nickname || '?']);
  const partnerTimeLine = event.is_all_day
    ? undefined
    : Array.from(byZone.entries())
        .slice(0, 2)
        .map(([zone, names]) => {
          const range = formatRangeInZone(start, end, zone);
          return range ? t('partnerTime', { name: names.join(', '), range }) : null;
        })
        .filter(Boolean)
        .join('\n') || undefined;

  const authorOf = (c: EventComment) => {
    const m = members.find((x) => x.id === c.user_id);
    return {
      name: m?.nickname || (c.user_id === userId ? t('me') : t('partner')),
      color: m?.color_hex || DEFAULT_PARTNER_COLOR,
    };
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {header}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* 제목 + 누구의 일정 */}
          <View style={styles.titleRow}>
            <View style={styles.titleBar}>
              {palette.barColors.map((c, i) => (
                <View key={`${c}-${i}`} style={[styles.titleBarPart, { backgroundColor: c }]} />
              ))}
            </View>
            <View style={styles.titleTextBox}>
              <Text style={styles.title}>{event.title}</Text>
              <View style={[styles.ownerChip, { backgroundColor: palette.background }]}>
                <Text style={[styles.ownerChipText, { color: palette.text }]}>{ownerLabel}</Text>
              </View>
            </View>
          </View>

          {/* 날짜/시간 */}
          <View style={styles.group}>
            <InfoRow icon="calendar-outline" label={dateLine} sub={timeLine} note={partnerTimeLine} />
            {!!event.location && (
              <>
                <View style={styles.separator} />
                <InfoRow icon="location-outline" label={event.location} />
              </>
            )}
            <View style={styles.separator} />
            <InfoRow icon="notifications-outline" label={t('alert')} value={formatAlert(event.remind_minutes_before, event.is_all_day)} />
            {event.recurrence && (
              <>
                <View style={styles.separator} />
                <InfoRow
                  icon="repeat-outline"
                  label={t(repeatsKey(event.recurrence))}
                  sub={
                    event.recurrence_until
                      ? t('untilDate', { date: formatLongDate(fromDateKey(event.recurrence_until)) })
                      : t('noEndDate')
                  }
                />
              </>
            )}
          </View>

          {/* 메모 */}
          {!!event.description && (
            <>
              <Text style={styles.groupHeader}>{t('notesHeader')}</Text>
              <View style={[styles.group, styles.groupAfterHeader]}>
                <Text style={styles.notes}>{event.description}</Text>
              </View>
            </>
          )}

          <Text style={styles.meta}>{t('addedBy', { name: creatorName })}</Text>

          {/* 댓글 */}
          <Text style={styles.groupHeader}>
            {t('comments')}{comments.length > 0 ? ` · ${comments.length}` : ''}
          </Text>
          <View style={[styles.group, styles.groupAfterHeader]}>
            {comments.length === 0 ? (
              <Text style={styles.noComments}>{t('noComments')}</Text>
            ) : (
              comments.map((c, i) => {
                const author = authorOf(c);
                return (
                  <View key={c.id}>
                    {i > 0 && <View style={styles.commentSeparator} />}
                    <Pressable
                      onLongPress={() => onLongPressComment(c)}
                      delayLongPress={350}
                      style={({ pressed }) => [styles.comment, pressed && c.user_id === userId && styles.commentPressed]}
                    >
                      <View style={[styles.commentAvatar, { backgroundColor: author.color }]}>
                        <Text style={styles.commentAvatarText}>{Array.from(author.name)[0]?.toUpperCase()}</Text>
                      </View>
                      <View style={styles.commentBody}>
                        <View style={styles.commentHead}>
                          <Text style={styles.commentAuthor}>{author.name}</Text>
                          <Text style={styles.commentTime}>{formatRelative(new Date(c.created_at))}</Text>
                        </View>
                        <Text style={styles.commentText}>{c.content}</Text>
                      </View>
                    </Pressable>
                  </View>
                );
              })
            )}
          </View>
          {comments.some((c) => c.user_id === userId) && (
            <Text style={styles.footerHint}>{t('holdToDelete')}</Text>
          )}

          <Pressable
            onPress={confirmDelete}
            disabled={deleting}
            style={({ pressed }) => [styles.group, styles.deleteRow, (pressed || deleting) && styles.pressed]}
          >
            {deleting ? <ActivityIndicator /> : <Text style={styles.deleteText}>{t('deleteEvent')}</Text>}
          </Pressable>
        </ScrollView>

        {/* 댓글 입력창 (하단 고정) */}
        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            placeholder={t('addComment')}
            placeholderTextColor={IOS.secondaryLabel}
            value={draft}
            onChangeText={setDraft}
            multiline
            maxLength={500}
          />
          <Pressable
            onPress={sendComment}
            disabled={!draft.trim() || sending}
            hitSlop={8}
            accessibilityLabel={t('sendComment')}
            style={({ pressed }) => pressed && styles.pressed}
          >
            {sending ? (
              <ActivityIndicator style={styles.sendSpinner} />
            ) : (
              <Ionicons name="arrow-up-circle" size={34} color={draft.trim() ? IOS.blue : IOS.separator} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <AddEventModal
        visible={editing}
        initialStart={start}
        initialValues={editing ? editValues : null}
        kind={kind}
        me={me}
        partner={partner}
        members={members}
        onClose={() => setEditing(false)}
        onSubmit={handleSaveEdit}
      />
    </SafeAreaView>
  );
}

function InfoRow({
  icon,
  label,
  sub,
  note,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub?: string;
  /** 보조 설명 한 줄 (예: 상대 현지 시간) */
  note?: string;
  value?: ReactNode;
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={22} color={IOS.secondaryLabel} />
      </View>
      <View style={styles.infoTextBox}>
        <Text style={styles.infoLabel}>{label}</Text>
        {!!sub && <Text style={styles.infoSub}>{sub}</Text>}
        {!!note && <Text style={styles.infoNote}>{note}</Text>}
      </View>
      {value !== undefined && <Text style={styles.infoValue}>{value}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  infoNote: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 4, fontWeight: '500' },
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: IOS.groupedBackground },
  emptyText: { fontSize: 16, color: IOS.secondaryLabel },
  navBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 8,
    paddingRight: 16,
  },
  backButton: { flexDirection: 'row', alignItems: 'center' },
  backText: { fontSize: 17, color: IOS.red, marginLeft: -2 },
  editText: { fontSize: 17, color: IOS.red, fontWeight: '600' },
  content: { padding: 16, paddingBottom: 32 },

  titleRow: { flexDirection: 'row', marginTop: 4, marginBottom: 20 },
  titleBar: { width: 6, borderRadius: 3, overflow: 'hidden', marginRight: 12 },
  titleBarPart: { flex: 1 },
  titleTextBox: { flex: 1, alignItems: 'flex-start' },
  title: { fontSize: 28, fontWeight: '800', color: IOS.label, letterSpacing: -0.4 },
  ownerChip: { marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  ownerChipText: { fontSize: 13, fontWeight: '700' },

  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  groupHeader: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  groupAfterHeader: { marginTop: 0 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 50 },

  infoRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, minHeight: 52 },
  infoIcon: { width: 34, alignItems: 'flex-start' },
  infoTextBox: { flex: 1 },
  infoLabel: { fontSize: 17, color: IOS.label },
  infoSub: { fontSize: 15, color: IOS.secondaryLabel, marginTop: 2 },
  infoValue: { fontSize: 16, color: IOS.secondaryLabel, marginLeft: 8 },

  notes: { fontSize: 16, lineHeight: 23, color: IOS.label, padding: 16 },
  meta: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 12, marginLeft: 4 },

  noComments: { fontSize: 15, color: IOS.secondaryLabel, padding: 16 },
  comment: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12 },
  commentPressed: { backgroundColor: IOS.groupedBackground },
  commentSeparator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 58 },
  commentAvatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  commentAvatarText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  commentBody: { flex: 1 },
  commentHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  commentAuthor: { fontSize: 15, fontWeight: '700', color: IOS.label },
  commentTime: { fontSize: 12, color: IOS.secondaryLabel, marginLeft: 8 },
  commentText: { fontSize: 15, lineHeight: 21, color: IOS.label, marginTop: 2 },
  footerHint: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 6, marginLeft: 4 },

  deleteRow: { marginTop: 28, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 17, color: IOS.red, fontWeight: '600' },
  pressed: { opacity: 0.6 },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: IOS.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: IOS.separator,
  },
  input: {
    flex: 1,
    minHeight: 36,
    maxHeight: 110,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#C7C7CC',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 8,
    fontSize: 16,
    color: IOS.label,
    backgroundColor: IOS.background,
  },
  sendSpinner: { width: 34, height: 34 },
});
