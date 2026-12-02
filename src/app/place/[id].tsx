import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaceModal, type PlaceFormValues } from '../../components/places/PlaceModal';
import { PlacePin } from '../../components/places/PlacePin';
import { hasCoords, listName, openDirections, VISITED_COLOR } from '../../components/places/placeUtils';
import { usePlaces } from '../../hooks/usePlaces';
import { useSpace } from '../../hooks/useSpaces';
import { IOS } from '../../lib/colors';
import { formatMonthDayWeekday, fromDateKey, toDateKey } from '../../lib/dates';
import { useI18n } from '../../providers/LanguageProvider';

/** 장소 보기: 지도 + 길찾기 / 일정 만들기 / 가 봤어요 + 메모와 다녀온 기록 */
export default function PlaceScreen() {
  const { id, spaceId } = useLocalSearchParams<{ id: string; spaceId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const info = useSpace(spaceId);
  const { lists, places, loaded, updatePlace, setVisited, deletePlace, addList } = usePlaces(spaceId ?? null);
  const [editing, setEditing] = useState(false);

  const place = places.find((p) => p.id === id);
  const list = lists.find((l) => l.id === place?.list_id);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/places');
  };

  if (!place || !info) {
    return (
      <SafeAreaView style={styles.safe}>
        <Pressable onPress={goBack} style={styles.plainBack} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={IOS.red} />
          <Text style={styles.backText}>{t('placesTitle')}</Text>
        </Pressable>
        {loaded && <Text style={styles.gone}>{t('placeNotFound')}</Text>}
      </SafeAreaView>
    );
  }

  const isBucket = list?.kind === 'bucket';
  const color = list?.color_hex ?? IOS.secondaryLabel;
  const visitedBy = info.members.find((m) => m.id === place.visited_by);
  const addedBy = info.members.find((m) => m.id === place.created_by);

  const fail = (e: unknown) => Alert.alert(t('couldNotSavePlace'), e instanceof Error ? e.message : String(e));

  const moveList = () => {
    const others = lists.filter((l) => l.id !== place.list_id);
    if (others.length === 0) return;
    const names = others.map((l) => listName(l, t));
    const go = (i: number) => i < others.length && updatePlace(place.id, { list_id: others[i].id }).catch(fail);
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: t('moveToList'), options: [...names, t('cancel')], cancelButtonIndex: names.length },
        go,
      );
    } else {
      Alert.alert(t('moveToList'), undefined, [
        ...names.map((n, i) => ({ text: n, onPress: () => go(i) })),
        { text: t('cancel'), style: 'cancel' as const },
      ]);
    }
  };

  // 이 장소로 일정 만들기: 그 캘린더로 가서 제목과 장소를 채운 일정 입력창 열기
  const makeEvent = () =>
    router.push({
      pathname: '/calendar/[spaceId]',
      params: { spaceId: place.space_id, newTitle: place.name, newLocation: place.address ?? place.name },
    });

  const confirmDelete = () =>
    Alert.alert(t('deletePlaceQ'), undefined, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePlace(place.id);
            goBack();
          } catch (e) {
            Alert.alert(t('couldNotDelete'), e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);

  const save = ({ visited, visit_note, ...input }: PlaceFormValues) =>
    updatePlace(place.id, {
      ...input,
      visited,
      visit_note,
      visited_on: visited ? (place.visited_on ?? toDateKey(new Date())) : null,
      visited_by: visited ? (place.visited_by ?? info.me?.id ?? null) : null,
    }).then(() => undefined);

  const coords = hasCoords(place) ? { latitude: place.lat as number, longitude: place.lng as number } : null;

  return (
    <View style={styles.safe}>
      {coords ? (
        <View style={styles.mapBox}>
          <MapView
            style={StyleSheet.absoluteFill}
            initialRegion={{ ...coords, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
            showsUserLocation
          >
            <Marker coordinate={coords} anchor={{ x: 0.5, y: 1 }}>
              <PlacePin kind={list?.kind ?? 'custom'} color={color} visited={place.visited} big />
            </Marker>
          </MapView>
          <Pressable onPress={goBack} style={[styles.floatBack, { top: insets.top + 6 }]} hitSlop={8}>
            <Ionicons name="chevron-back" size={22} color={IOS.red} />
          </Pressable>
        </View>
      ) : (
        <View style={{ paddingTop: insets.top }}>
          <Pressable onPress={goBack} style={styles.plainBack} hitSlop={12}>
            <Ionicons name="chevron-back" size={26} color={IOS.red} />
            <Text style={styles.backText}>{t('placesTitle')}</Text>
          </Pressable>
        </View>
      )}

      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent}>
        <View style={styles.titleRow}>
          <View style={styles.flex}>
            <Text style={styles.name}>{place.name}</Text>
            {!!(place.category || place.address) && (
              <Text style={styles.sub}>{[place.category, place.address].filter(Boolean).join(' · ')}</Text>
            )}
          </View>
          <Pressable onPress={moveList} style={[styles.tag, { backgroundColor: `${color}22` }]} hitSlop={6}>
            <Text style={[styles.tagText, { color }]}>{listName(list, t)}</Text>
            <Ionicons name="chevron-down" size={11} color={color} />
          </Pressable>
        </View>

        <View style={styles.actions}>
          {coords || place.address ? (
            <Pressable onPress={() => openDirections(place)} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
              <Ionicons name="navigate-outline" size={22} color={IOS.blue} />
              <Text style={styles.actionText}>{t('directions')}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={makeEvent} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <Ionicons name="calendar-outline" size={22} color={IOS.blue} />
            <Text style={styles.actionText}>{t('makeEventShort')}</Text>
          </Pressable>
          <Pressable
            onPress={() => setVisited(place, !place.visited).catch(fail)}
            style={({ pressed }) => [styles.action, place.visited && styles.actionOn, pressed && styles.pressed]}
          >
            <Ionicons name={place.visited ? 'checkmark-circle' : 'checkmark'} size={22} color={place.visited ? '#248A3D' : IOS.blue} />
            <Text style={[styles.actionText, place.visited && styles.actionTextOn]}>
              {isBucket ? t('achieved') : t('beenThere')}
            </Text>
          </Pressable>
        </View>

        <View style={styles.sectionRow}>
          <Text style={styles.section}>{t('memoHeader')}</Text>
          <Pressable onPress={() => setEditing(true)} hitSlop={8}>
            <Text style={styles.edit}>{t('edit')}</Text>
          </Pressable>
        </View>
        <View style={styles.byRow}>
          {addedBy && <Dot color={addedBy.color_hex} label={addedBy.nickname || '?'} />}
          <Text style={[styles.body, !place.memo && styles.muted]}>{place.memo || t('noMemo')}</Text>
        </View>

        {place.visited && (
          <>
            <Text style={[styles.section, styles.sectionGap]}>{isBucket ? t('achievedHeader') : t('visitHeader')}</Text>
            <View style={styles.visitCard}>
              <View style={[styles.visitMark, { backgroundColor: VISITED_COLOR }]}>
                <Ionicons name="checkmark" size={16} color="#fff" />
              </View>
              <View style={styles.flex}>
                <Text style={styles.visitDate}>
                  {place.visited_on ? formatMonthDayWeekday(fromDateKey(place.visited_on)) : ''}
                  {visitedBy ? ` · ${visitedBy.nickname || '?'}` : ''}
                </Text>
                {!!place.visit_note && <Text style={styles.body}>{place.visit_note}</Text>}
              </View>
            </View>
          </>
        )}

        <Pressable onPress={confirmDelete} style={({ pressed }) => [styles.deleteRow, pressed && styles.pressed]}>
          <Text style={styles.deleteText}>{t('deletePlace')}</Text>
        </Pressable>
      </ScrollView>

      <PlaceModal
        visible={editing}
        place={place}
        lists={lists}
        defaultListId={place.list_id}
        near={coords ? { lat: coords.latitude, lng: coords.longitude } : null}
        onClose={() => setEditing(false)}
        onSave={save}
        onAddList={addList}
      />
    </View>
  );
}

function Dot({ color, label }: { color: string; label: string }) {
  return (
    <View style={[styles.avatar, { backgroundColor: color }]}>
      <Text style={styles.avatarText}>{label.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.background },
  flex: { flex: 1 },
  mapBox: { height: 300, backgroundColor: '#E5E5EA' },
  floatBack: {
    position: 'absolute',
    left: 14,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: IOS.background,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  plainBack: { flexDirection: 'row', alignItems: 'center', height: 44, paddingLeft: 8 },
  backText: { fontSize: 17, color: IOS.red, marginLeft: -2 },
  gone: { fontSize: 15, color: IOS.secondaryLabel, textAlign: 'center', marginTop: 40 },
  sheet: { flex: 1 },
  sheetContent: { padding: 16, paddingBottom: 48 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  name: { fontSize: 24, fontWeight: '800', color: IOS.label },
  sub: { fontSize: 14, color: IOS.secondaryLabel, marginTop: 3 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4, marginTop: 5 },
  tagText: { fontSize: 12, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  action: { flex: 1, backgroundColor: IOS.groupedBackground, borderRadius: 12, paddingVertical: 10, alignItems: 'center', gap: 4 },
  actionOn: { backgroundColor: '#E3F7E8' },
  actionText: { fontSize: 12, fontWeight: '600', color: IOS.blue },
  actionTextOn: { color: '#248A3D' },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 },
  section: { fontSize: 13, color: IOS.secondaryLabel },
  sectionGap: { marginTop: 22 },
  edit: { fontSize: 15, color: IOS.blue },
  byRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 8 },
  avatar: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  avatarText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  body: { flex: 1, fontSize: 15, lineHeight: 21, color: IOS.label },
  muted: { color: IOS.secondaryLabel },
  visitCard: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 8 },
  visitMark: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  visitDate: { fontSize: 15, fontWeight: '600', color: IOS.label, marginBottom: 2 },
  deleteRow: { marginTop: 32, minHeight: 48, borderRadius: 12, backgroundColor: IOS.groupedBackground, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 17, color: IOS.red, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
