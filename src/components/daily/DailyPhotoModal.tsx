import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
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

import { IOS } from '../../lib/colors';
import { deleteDailyPhoto, pickPhoto, saveDailyPhoto, type PickedPhoto } from '../../lib/dailyPhotos';
import { getDailyReminderPref, setDailyReminderPref, syncDailyReminders, type DailyReminderPref } from '../../lib/dailyReminder';
import { ensureReminderPermission } from '../../lib/reminders';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { DailyPhoto } from '../../types/database';
import { PhotoImage } from './PhotoImage';

const CAPTION_MAX = 100;

interface Props {
  visible: boolean;
  spaceId: string;
  /** 'YYYY-MM-DD' 내가 있는 곳 기준 오늘 */
  date: string;
  /** 오늘 이미 올린 사진 (바꾸기) */
  existing: DailyPhoto | null;
  onClose: () => void;
  onSaved: (photo: DailyPhoto) => void;
  /** 사진을 지웠을 때 (지운 사진 id) */
  onDeleted?: (id: string) => void;
}

/** 오늘의 한 장 올리기 / 바꾸기 + 매일 알림 설정 */
export function DailyPhotoModal({ visible, spaceId, date, existing, onClose, onSaved, onDeleted }: Props) {
  const { t, lang } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [picked, setPicked] = useState<PickedPhoto | null>(null);
  const [caption, setCaption] = useState('');
  const [saving, setSaving] = useState(false);
  const [reminder, setReminder] = useState<DailyReminderPref | null>(null);

  useEffect(() => {
    if (!visible) return;
    setPicked(null);
    setCaption(existing?.caption ?? '');
    setSaving(false);
    getDailyReminderPref().then(setReminder);
  }, [visible, existing]);

  const choose = async (source: 'camera' | 'library') => {
    const result = await pickPhoto(source);
    if (!result) return;
    if ('denied' in result) {
      Alert.alert(source === 'camera' ? t('cameraAccessDenied') : t('photoAccessDenied'), undefined, [
        { text: t('cancel'), style: 'cancel' },
        { text: t('openSettings'), onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    setPicked(result.photo);
  };

  const askSource = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [t('takePhoto'), t('chooseFromLibrary'), t('cancel')], cancelButtonIndex: 2 },
        (i) => (i === 0 ? choose('camera') : i === 1 ? choose('library') : undefined),
      );
    } else {
      Alert.alert(t('changePhoto'), undefined, [
        { text: t('takePhoto'), onPress: () => choose('camera') },
        { text: t('chooseFromLibrary'), onPress: () => choose('library') },
        { text: t('cancel'), style: 'cancel' },
      ]);
    }
  };

  const handleSave = async () => {
    if (!userId) return;
    if (!picked && !existing) {
      Alert.alert(t('choosePhotoFirst'));
      return;
    }
    setSaving(true);
    try {
      const saved = await saveDailyPhoto({ spaceId, userId, date, existing, photo: picked, caption });
      onSaved(saved);
      void syncDailyReminders(userId); // 오늘 알림은 이제 필요 없음
      onClose();
    } catch (e) {
      Alert.alert(t('couldNotPostPhoto'), e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () => {
    if (!existing) return;
    Alert.alert(t('deletePhotoQ'), undefined, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          try {
            await deleteDailyPhoto(existing);
            onDeleted?.(existing.id);
            void syncDailyReminders(userId); // 오늘 알림 다시 예약
            onClose();
          } catch (e) {
            Alert.alert(t('couldNotDelete'), e instanceof Error ? e.message : String(e));
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  const updateReminder = async (next: DailyReminderPref) => {
    if (next.enabled && !reminder?.enabled) {
      const status = await ensureReminderPermission();
      if (status !== 'granted') {
        Alert.alert(t('notificationsAreOff'), undefined, [
          { text: t('cancel'), style: 'cancel' },
          { text: t('openSettings'), onPress: () => Linking.openSettings() },
        ]);
        return;
      }
    }
    setReminder(next);
    await setDailyReminderPref(next);
    void syncDailyReminders(userId);
  };

  const reminderTime = reminder ? new Date(2000, 0, 1, reminder.hour, reminder.minute) : new Date();
  const aspect = picked ? picked.width / picked.height : existing?.width && existing.height ? existing.width / existing.height : 1;
  const previewStyle = [styles.preview, { aspectRatio: Math.max(0.75, Math.min(aspect, 1.5)) }];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <View style={styles.navBar}>
            <Pressable onPress={onClose} hitSlop={10} disabled={saving}>
              <Text style={styles.navCancel}>{t('cancel')}</Text>
            </Pressable>
            <Text style={styles.navTitle}>{t('todaysPhoto')}</Text>
            <Pressable onPress={handleSave} hitSlop={10} disabled={saving}>
              {saving ? <ActivityIndicator /> : <Text style={styles.navDone}>{existing ? t('save') : t('postPhoto')}</Text>}
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {picked || existing ? (
              <View>
                {picked ? (
                  <Image source={{ uri: picked.uri }} style={previewStyle} resizeMode="cover" />
                ) : (
                  <PhotoImage path={existing!.photo_path} style={previewStyle} />
                )}
                <Pressable onPress={askSource} style={({ pressed }) => [styles.changeBtn, pressed && styles.pressed]}>
                  <Text style={styles.changeText}>{t('changePhoto')}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.pickRow}>
                <Pressable onPress={() => choose('camera')} style={({ pressed }) => [styles.pickBtn, pressed && styles.pressed]}>
                  <Ionicons name="camera-outline" size={30} color={IOS.blue} />
                  <Text style={styles.pickText}>{t('takePhoto')}</Text>
                </Pressable>
                <Pressable onPress={() => choose('library')} style={({ pressed }) => [styles.pickBtn, pressed && styles.pressed]}>
                  <Ionicons name="images-outline" size={30} color={IOS.blue} />
                  <Text style={styles.pickText}>{t('chooseFromLibrary')}</Text>
                </Pressable>
              </View>
            )}

            <View style={[styles.group, styles.captionGroup]}>
              <TextInput
                style={styles.caption}
                placeholder={t('captionPlaceholder')}
                placeholderTextColor={IOS.secondaryLabel}
                value={caption}
                onChangeText={setCaption}
                maxLength={CAPTION_MAX}
                multiline
              />
              <Text style={styles.counter}>
                {caption.length}/{CAPTION_MAX}
              </Text>
            </View>
            <Text style={styles.footer}>{t('dailyFooter')}</Text>

            {reminder && (
              <>
                <Text style={styles.header}>{t('dailyReminderHeader')}</Text>
                <View style={styles.group}>
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>{t('dailyReminderRow')}</Text>
                    <Switch value={reminder.enabled} onValueChange={(v) => updateReminder({ ...reminder, enabled: v })} />
                  </View>
                  {reminder.enabled && (
                    <>
                      <View style={styles.separator} />
                      <View style={styles.row}>
                        <Text style={styles.rowLabel}>{t('timeRow')}</Text>
                        <DateTimePicker
                          value={reminderTime}
                          mode="time"
                          display={Platform.OS === 'ios' ? 'compact' : 'default'}
                          locale={lang === 'ko' ? 'ko-KR' : 'en-US'}
                          minuteInterval={5}
                          onChange={(_: DateTimePickerEvent, d?: Date) =>
                            d && updateReminder({ ...reminder, hour: d.getHours(), minute: d.getMinutes() })
                          }
                        />
                      </View>
                    </>
                  )}
                </View>
                <Text style={styles.footer}>{t('dailyReminderFooter')}</Text>
              </>
            )}

            {existing && (
              <Pressable
                onPress={confirmDelete}
                disabled={saving}
                style={({ pressed }) => [styles.group, styles.deleteRow, pressed && styles.pressed]}
              >
                <Text style={styles.deleteText}>{t('deletePhoto')}</Text>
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
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 48 },
  preview: { width: '100%', borderRadius: 14 },
  changeBtn: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  changeText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  pickRow: { flexDirection: 'row', gap: 12 },
  pickBtn: {
    flex: 1,
    height: 150,
    borderRadius: 14,
    backgroundColor: IOS.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  pickText: { fontSize: 15, fontWeight: '600', color: IOS.blue },
  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  captionGroup: { marginTop: 14, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  caption: { minHeight: 48, fontSize: 16, color: IOS.label, textAlignVertical: 'top', padding: 0 },
  counter: { alignSelf: 'flex-end', fontSize: 12, color: IOS.secondaryLabel },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  footer: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 6, marginLeft: 4, lineHeight: 17 },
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
  deleteRow: { marginTop: 28, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 17, color: IOS.red, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
