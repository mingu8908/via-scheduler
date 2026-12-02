import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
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
import MapView, { Marker, type MapPressEvent } from 'react-native-maps';

import { IOS } from '../../lib/colors';
import { addressAt, searchPlaces, type PlaceResult } from '../../lib/placeSearch';
import { useI18n } from '../../providers/LanguageProvider';
import type { Place, PlaceList } from '../../types/database';
import type { PlaceInput } from '../../hooks/usePlaces';
import { PlacePin } from './PlacePin';
import { LIST_COLORS, listName } from './placeUtils';

export interface PlaceFormValues extends PlaceInput {
  visited: boolean;
  visit_note: string | null;
}

interface Props {
  visible: boolean;
  /** 고칠 장소 (없으면 새로 추가) */
  place: Place | null;
  lists: PlaceList[];
  /** 새 장소의 기본 리스트 */
  defaultListId: string | null;
  /** 검색할 때 가까운 곳 먼저 + 지도 처음 위치 */
  near: { lat: number; lng: number } | null;
  onClose: () => void;
  onSave: (values: PlaceFormValues) => Promise<void>;
  onAddList: (name: string, colorHex: string) => Promise<PlaceList>;
}

/** 장소 추가/수정: 검색 → 리스트 → 메모 → 가 봤어요 */
export function PlaceModal({ visible, place, lists, defaultListId, near, onClose, onSave, onAddList }: Props) {
  const { t } = useI18n();
  const isEdit = !!place;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [addressOnly, setAddressOnly] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [externalId, setExternalId] = useState<string | null>(null);
  const [listId, setListId] = useState<string | null>(null);
  const [memo, setMemo] = useState('');
  const [visited, setVisited] = useState(false);
  const [visitNote, setVisitNote] = useState('');
  const [saving, setSaving] = useState(false);
  const mapRef = useRef<MapView>(null);

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setResults(null);
    setAddressOnly(false);
    setName(place?.name ?? '');
    setAddress(place?.address ?? null);
    setCategory(place?.category ?? null);
    setCoords(place && place.lat !== null && place.lng !== null ? { lat: place.lat, lng: place.lng } : null);
    setExternalId(place?.external_id ?? null);
    setListId(place?.list_id ?? defaultListId ?? lists[0]?.id ?? null);
    setMemo(place?.memo ?? '');
    setVisited(place?.visited ?? false);
    setVisitNote(place?.visit_note ?? '');
    setSaving(false);
    // lists 는 열릴 때의 값만 사용
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, place, defaultListId]);

  // 위치가 바뀌면 지도를 그곳으로
  useEffect(() => {
    if (coords) mapRef.current?.animateToRegion({ latitude: coords.lat, longitude: coords.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 300);
  }, [coords]);

  const list = lists.find((l) => l.id === listId);
  const color = list?.color_hex ?? IOS.secondaryLabel;

  const runSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    const out = await searchPlaces(query, coords ?? near);
    setResults(out.results);
    setAddressOnly(out.source === 'address');
    setSearching(false);
  };

  const choose = (r: PlaceResult) => {
    setName(r.name);
    setAddress(r.address);
    setCategory(r.category);
    setCoords({ lat: r.lat, lng: r.lng });
    setExternalId(r.externalId);
    setResults(null);
    setQuery('');
  };

  // 지도를 눌러 위치 직접 정하기
  const onMapPress = async (e: MapPressEvent) => {
    const { latitude, longitude } = e.nativeEvent.coordinate;
    setCoords({ lat: latitude, lng: longitude });
    setExternalId(null);
    setAddress(await addressAt(latitude, longitude));
  };

  const newList = () => {
    const create = async (value?: string) => {
      const n = (value ?? '').trim().slice(0, 20);
      if (!n) return;
      try {
        const used = new Set(lists.map((l) => l.color_hex));
        const c = LIST_COLORS.find((x) => !used.has(x)) ?? LIST_COLORS[lists.length % LIST_COLORS.length];
        const created = await onAddList(n, c);
        setListId(created.id);
      } catch (e) {
        Alert.alert(t('couldNotSaveChanges'), e instanceof Error ? e.message : String(e));
      }
    };
    if (Platform.OS === 'ios') {
      Alert.prompt(t('newListPrompt'), undefined, [
        { text: t('cancel'), style: 'cancel' },
        { text: t('add'), onPress: create },
      ]);
    } else {
      Alert.alert(t('newListPrompt'));
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert(t('enterPlaceName'));
      return;
    }
    if (!listId) return;
    if (!coords && list?.kind !== 'bucket') {
      Alert.alert(t('choosePlaceLocation'));
      return;
    }
    setSaving(true);
    try {
      await onSave({
        list_id: listId,
        name: name.trim(),
        address,
        category,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        external_id: externalId,
        memo: memo.trim() || null,
        visited,
        visit_note: visited ? visitNote.trim() || null : null,
      });
      onClose();
    } catch (e) {
      Alert.alert(t('couldNotSavePlace'), e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  // 위치를 모르면 미국 전체 (지도를 눌러 고를 수 있게)
  const region = coords ?? near ?? { lat: 39.5, lng: -98.35 };
  const delta = coords ? 0.01 : near ? 0.06 : 40;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <View style={styles.navBar}>
            <Pressable onPress={onClose} hitSlop={10} disabled={saving}>
              <Text style={styles.navCancel}>{t('cancel')}</Text>
            </Pressable>
            <Text style={styles.navTitle}>{isEdit ? t('editPlace') : t('addPlace')}</Text>
            <Pressable onPress={handleSave} hitSlop={10} disabled={saving}>
              {saving ? <ActivityIndicator /> : <Text style={styles.navDone}>{t('save')}</Text>}
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.search}>
              <Ionicons name="search" size={17} color={IOS.secondaryLabel} />
              <TextInput
                style={styles.searchInput}
                placeholder={t('searchPlacePlaceholder')}
                placeholderTextColor={IOS.secondaryLabel}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={runSearch}
                returnKeyType="search"
                autoFocus={!isEdit}
                autoCorrect={false}
              />
              {searching && <ActivityIndicator size="small" />}
            </View>
            {addressOnly && <Text style={styles.footer}>{t('searchAddressOnly')}</Text>}
            {results && (
              <View style={[styles.group, styles.results]}>
                {results.length === 0 && <Text style={styles.empty}>{t('noSearchResults')}</Text>}
                {results.map((r, i) => (
                  <Pressable
                    key={`${r.externalId ?? ''}${r.lat},${r.lng}`}
                    onPress={() => choose(r)}
                    style={({ pressed }) => [styles.resultRow, i > 0 && styles.divider, pressed && styles.pressed]}
                  >
                    <Text style={styles.resultName} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <Text style={styles.resultAddr} numberOfLines={1}>
                      {[r.category, r.address].filter(Boolean).join(' · ')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

            <Text style={styles.header}>{t('placeHeader')}</Text>
            <View style={styles.group}>
              <TextInput
                style={styles.textRow}
                placeholder={t('placeNamePlaceholder')}
                placeholderTextColor={IOS.secondaryLabel}
                value={name}
                onChangeText={setName}
                maxLength={100}
              />
              <MapView
                  ref={mapRef}
                  style={styles.map}
                  initialRegion={{ latitude: region.lat, longitude: region.lng, latitudeDelta: delta, longitudeDelta: delta }}
                  onPress={onMapPress}
                  showsUserLocation
                >
                  {coords && (
                    <Marker coordinate={{ latitude: coords.lat, longitude: coords.lng }} anchor={{ x: 0.5, y: 1 }}>
                      <PlacePin kind={list?.kind ?? 'custom'} color={color} visited={visited} big />
                    </Marker>
                  )}
                </MapView>
              {!!address && (
                <Text style={styles.address} numberOfLines={2}>
                  {address}
                </Text>
              )}
            </View>
            <Text style={styles.footer}>
              {list?.kind === 'bucket' && !coords ? t('bucketNoPlaceFooter') : t('tapMapFooter')}
            </Text>

            <Text style={styles.header}>{t('whichList')}</Text>
            <View style={styles.chipWrap}>
              {lists.map((l) => {
                const selected = l.id === listId;
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => setListId(l.id)}
                    style={[
                      styles.chip,
                      { borderColor: selected ? l.color_hex : 'transparent' },
                      selected && { backgroundColor: `${l.color_hex}22` },
                    ]}
                  >
                    <View style={[styles.dot, { backgroundColor: l.color_hex }]} />
                    <Text style={[styles.chipText, selected && { color: l.color_hex, fontWeight: '700' }]}>{listName(l, t)}</Text>
                  </Pressable>
                );
              })}
              {Platform.OS === 'ios' && (
                <Pressable onPress={newList} style={styles.chip}>
                  <Text style={[styles.chipText, { color: IOS.blue }]}>{t('newListChip')}</Text>
                </Pressable>
              )}
            </View>

            <Text style={styles.header}>{t('memoHeader')}</Text>
            <View style={styles.group}>
              <TextInput
                style={[styles.textRow, styles.multi]}
                placeholder={t('placeMemoPlaceholder')}
                placeholderTextColor={IOS.secondaryLabel}
                value={memo}
                onChangeText={setMemo}
                multiline
                maxLength={300}
              />
            </View>

            <View style={[styles.group, styles.visitedGroup]}>
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{list?.kind === 'bucket' ? t('achieved') : t('beenThere')}</Text>
                <Switch value={visited} onValueChange={setVisited} />
              </View>
              {visited && (
                <>
                  <View style={styles.separator} />
                  <TextInput
                    style={styles.textRow}
                    placeholder={t('visitNotePlaceholder')}
                    placeholderTextColor={IOS.secondaryLabel}
                    value={visitNote}
                    onChangeText={setVisitNote}
                    maxLength={100}
                  />
                </>
              )}
            </View>
            <Text style={styles.footer}>{t('placeSharedFooter')}</Text>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: { flex: 1, backgroundColor: IOS.groupedBackground },
  navBar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  navCancel: { fontSize: 17, color: IOS.red },
  navTitle: { fontSize: 17, fontWeight: '600', color: IOS.label },
  navDone: { fontSize: 17, fontWeight: '700', color: IOS.red },
  content: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 48 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E3E3E8',
    borderRadius: 10,
    height: 40,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 17, color: IOS.label, padding: 0 },
  results: { marginTop: 10 },
  resultRow: { paddingHorizontal: 16, paddingVertical: 10 },
  resultName: { fontSize: 16, fontWeight: '600', color: IOS.label },
  resultAddr: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 2 },
  empty: { fontSize: 14, color: IOS.secondaryLabel, padding: 16 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: IOS.separator },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 22, marginBottom: 8, marginLeft: 4 },
  footer: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 6, marginLeft: 4, lineHeight: 17 },
  group: { backgroundColor: IOS.background, borderRadius: 12, overflow: 'hidden' },
  textRow: { minHeight: 46, paddingHorizontal: 16, fontSize: 17, color: IOS.label },
  multi: { minHeight: 70, paddingTop: 12, fontSize: 15, textAlignVertical: 'top' },
  map: { height: 170 },
  address: { fontSize: 13, color: IOS.secondaryLabel, paddingHorizontal: 16, paddingVertical: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 14,
    backgroundColor: IOS.background,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  chipText: { fontSize: 15, color: IOS.label },
  dot: { width: 9, height: 9, borderRadius: 5 },
  visitedGroup: { marginTop: 24 },
  row: { minHeight: 50, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLabel: { fontSize: 17, color: IOS.label },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: IOS.separator, marginLeft: 16 },
  pressed: { opacity: 0.6 },
});
