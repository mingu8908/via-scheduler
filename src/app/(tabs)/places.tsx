import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SpacePill } from '../../components/daily/SpacePill';
import { PlaceModal, type PlaceFormValues } from '../../components/places/PlaceModal';
import { PlacePin } from '../../components/places/PlacePin';
import { PlaceRow } from '../../components/places/PlaceRow';
import { hasCoords, LIST_COLORS, listIcon, listName, VISITED_COLOR } from '../../components/places/placeUtils';
import { useChosenSpace } from '../../hooks/useChosenSpace';
import { usePlaces } from '../../hooks/usePlaces';
import { IOS } from '../../lib/colors';
import { toDateKey } from '../../lib/dates';
import { myLocation } from '../../lib/placeSearch';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';

type Filter = 'all' | 'visited' | string;

/** 장소 탭: 지도 + 리스트별 보기 + 저장한 곳 목록 */
export default function PlacesScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { session } = useAuth();
  const { current, spaces, choose } = useChosenSpace('via.placesSpace');
  const spaceId = current?.space.id ?? null;
  const { lists, places, addPlace, addList, updatePlace } = usePlaces(spaceId);
  const [filter, setFilter] = useState<Filter>('all');
  const [near, setNear] = useState<{ lat: number; lng: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const mapRef = useRef<MapView>(null);

  // 이미 허락했으면 내 위치 (묻지는 않음)
  useEffect(() => {
    myLocation(false).then(setNear);
  }, []);

  // 캘린더를 바꾸면 전체 보기로
  useEffect(() => setFilter('all'), [spaceId]);

  const shown = useMemo(
    () =>
      places.filter((p) => (filter === 'all' ? true : filter === 'visited' ? p.visited : p.list_id === filter)),
    [places, filter],
  );
  const onMap = shown.filter(hasCoords);
  const listOf = (id: string) => lists.find((l) => l.id === id);

  // 보이는 핀이 모두 들어오게 지도 맞추기
  const fitKey = onMap.map((p) => p.id).join(',');
  useEffect(() => {
    if (!mapReady) return;
    if (onMap.length > 0) {
      mapRef.current?.fitToCoordinates(
        onMap.map((p) => ({ latitude: p.lat as number, longitude: p.lng as number })),
        { edgePadding: { top: 50, right: 40, bottom: 30, left: 40 }, animated: true },
      );
    } else if (near) {
      mapRef.current?.animateToRegion({ latitude: near.lat, longitude: near.lng, latitudeDelta: 0.06, longitudeDelta: 0.06 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, fitKey, near]);

  const locateMe = async () => {
    const at = await myLocation(true);
    if (!at) {
      Alert.alert(t('locationDenied'));
      return;
    }
    setNear(at);
    mapRef.current?.animateToRegion({ latitude: at.lat, longitude: at.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 });
  };

  const newList = () => {
    if (Platform.OS !== 'ios') return;
    Alert.prompt(t('newListPrompt'), undefined, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('add'),
        onPress: async (value?: string) => {
          const n = (value ?? '').trim().slice(0, 20);
          if (!n) return;
          const used = new Set(lists.map((l) => l.color_hex));
          const c = LIST_COLORS.find((x) => !used.has(x)) ?? LIST_COLORS[lists.length % LIST_COLORS.length];
          try {
            await addList(n, c);
          } catch (e) {
            Alert.alert(t('couldNotSaveChanges'), e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);
  };

  const save = async ({ visited, visit_note, ...input }: PlaceFormValues) => {
    const created = await addPlace(input);
    if (visited) {
      await updatePlace(created.id, {
        visited: true,
        visited_on: toDateKey(new Date()),
        visited_by: session?.user.id ?? null,
        visit_note,
      });
    }
  };

  if (!current || !spaceId) return <SafeAreaView style={styles.safe} edges={['top']} />;

  const filters: { key: Filter; label: string; color?: string }[] = [
    { key: 'all', label: t('allPlacesCount', { n: places.length }) },
    ...lists.map((l) => ({
      key: l.id,
      label: `${listName(l, t)} ${places.filter((p) => p.list_id === l.id).length}`,
      color: l.color_hex,
    })),
    { key: 'visited', label: t('visitedFilter'), color: VISITED_COLOR },
  ];
  // 지금 고른 리스트가 기본 리스트 (새 장소의 기본값)
  const defaultListId = filter !== 'all' && filter !== 'visited' ? filter : lists[0]?.id ?? null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.titleRow}>
          <Text style={styles.largeTitle}>{t('placesTitle')}</Text>
          <Pressable onPress={() => setAdding(true)} style={styles.plus} accessibilityLabel={t('addPlace')}>
            <Ionicons name="add" size={26} color="#fff" />
          </Pressable>
        </View>
        <View style={styles.pillRow}>
          <SpacePill spaces={spaces} current={current} onChange={choose} />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters} contentContainerStyle={styles.filtersInner}>
          {filters.map((f) => {
            const on = filter === f.key;
            return (
              <Pressable key={f.key} onPress={() => setFilter(f.key)} style={[styles.filter, on && styles.filterOn]}>
                {f.color && <View style={[styles.dot, { backgroundColor: f.color }]} />}
                <Text style={[styles.filterText, on && styles.filterTextOn]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.mapBox}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={{ latitude: 39.5, longitude: -98.35, latitudeDelta: 40, longitudeDelta: 40 }}
            onMapReady={() => setMapReady(true)}
            showsUserLocation
          >
            {onMap.map((p) => {
              const l = listOf(p.list_id);
              return (
                <Marker
                  key={p.id}
                  coordinate={{ latitude: p.lat as number, longitude: p.lng as number }}
                  anchor={{ x: 0.5, y: 1 }}
                  onPress={() => router.push({ pathname: '/place/[id]', params: { id: p.id, spaceId } })}
                >
                  <PlacePin kind={l?.kind ?? 'custom'} color={l?.color_hex ?? IOS.secondaryLabel} visited={p.visited} />
                </Marker>
              );
            })}
          </MapView>
          <Pressable onPress={locateMe} style={({ pressed }) => [styles.locate, pressed && styles.pressed]}>
            <Ionicons name="navigate" size={18} color={IOS.blue} />
          </Pressable>
        </View>

        <View style={styles.card}>
          {shown.map((p, i) => (
            <PlaceRow
              key={p.id}
              place={p}
              list={listOf(p.list_id)}
              members={current.members}
              first={i === 0}
              onPress={(x) => router.push({ pathname: '/place/[id]', params: { id: x.id, spaceId } })}
            />
          ))}
          {shown.length === 0 && <Text style={styles.empty}>{t('noPlaces')}</Text>}
        </View>

        <Text style={styles.header}>{t('listsHeader')}</Text>
        <View style={styles.card}>
          {lists.map((l, i) => {
            const inList = places.filter((p) => p.list_id === l.id);
            const done = inList.filter((p) => p.visited).length;
            return (
              <Pressable
                key={l.id}
                onPress={() => router.push({ pathname: '/place-list/[listId]', params: { listId: l.id, spaceId } })}
                style={({ pressed }) => [styles.listRow, i > 0 && styles.divider, pressed && styles.pressed]}
              >
                <View style={[styles.listIcon, { backgroundColor: l.color_hex }]}>
                  <Ionicons name={listIcon(l.kind)} size={15} color="#fff" />
                </View>
                <Text style={styles.listName}>{listName(l, t)}</Text>
                <Text style={styles.listCount}>
                  {l.kind === 'bucket'
                    ? t('bucketProgress', { done, n: inList.length })
                    : t('listProgress', { done, n: inList.length })}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={IOS.secondaryLabel} />
              </Pressable>
            );
          })}
          {Platform.OS === 'ios' && (
            <Pressable onPress={newList} style={({ pressed }) => [styles.listRow, styles.divider, pressed && styles.pressed]}>
              <Ionicons name="add" size={22} color={IOS.blue} />
              <Text style={[styles.listName, { color: IOS.blue }]}>{t('newList')}</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      <PlaceModal
        visible={adding}
        place={null}
        lists={lists}
        defaultListId={defaultListId}
        near={near}
        onClose={() => setAdding(false)}
        onSave={save}
        onAddList={addList}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: IOS.groupedBackground },
  content: { padding: 16, paddingBottom: 48 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  largeTitle: { fontSize: 32, fontWeight: '800', color: IOS.label, letterSpacing: -0.5 },
  plus: { width: 36, height: 36, borderRadius: 18, backgroundColor: IOS.red, alignItems: 'center', justifyContent: 'center' },
  pillRow: { marginTop: 8 },
  filters: { marginTop: 12, marginHorizontal: -16 },
  filtersInner: { paddingHorizontal: 16, gap: 8 },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: IOS.background,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterOn: { backgroundColor: IOS.label },
  filterText: { fontSize: 14, fontWeight: '600', color: IOS.label },
  filterTextOn: { color: '#fff' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  mapBox: { height: 280, borderRadius: 14, overflow: 'hidden', marginTop: 12, backgroundColor: '#E5E5EA' },
  locate: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: IOS.background,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  card: { backgroundColor: IOS.background, borderRadius: 14, overflow: 'hidden', marginTop: 12 },
  empty: { fontSize: 14, color: IOS.secondaryLabel, paddingHorizontal: 16, paddingVertical: 14 },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 22, marginLeft: 4 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 48 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: IOS.separator },
  listIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  listName: { flex: 1, fontSize: 16, color: IOS.label },
  listCount: { fontSize: 13, color: IOS.secondaryLabel },
  pressed: { opacity: 0.6 },
});
