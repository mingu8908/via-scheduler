import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlaceModal, type PlaceFormValues } from '../../components/places/PlaceModal';
import { hasCoords, listName, shortArea, VISITED_COLOR } from '../../components/places/placeUtils';
import { usePlaces } from '../../hooks/usePlaces';
import { spaceDisplayName, useSpace } from '../../hooks/useSpaces';
import { IOS } from '../../lib/colors';
import { formatMonthDayWeekday, fromDateKey, toDateKey } from '../../lib/dates';
import { myLocation } from '../../lib/placeSearch';
import { useAuth } from '../../providers/AuthProvider';
import { useI18n } from '../../providers/LanguageProvider';
import type { Place } from '../../types/database';

/** 리스트 하나 (특히 버킷리스트): 체크리스트 + 진행률 */
export default function PlaceListScreen() {
  const { listId, spaceId } = useLocalSearchParams<{ listId: string; spaceId: string }>();
  const router = useRouter();
  const { t } = useI18n();
  const { session } = useAuth();
  const info = useSpace(spaceId);
  const { lists, places, addPlace, updatePlace, setVisited, deleteList, addList } = usePlaces(spaceId ?? null);
  const [adding, setAdding] = useState(false);
  const [near, setNear] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    myLocation(false).then(setNear);
  }, []);

  const list = lists.find((l) => l.id === listId);
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/places');
  };
  if (!list || !info) {
    return (
      <SafeAreaView style={styles.safe}>
        <Pressable onPress={goBack} style={styles.back} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={IOS.red} />
          <Text style={styles.backText}>{t('placesTitle')}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const isBucket = list.kind === 'bucket';
  const inList = places.filter((p) => p.list_id === list.id);
  const open = inList.filter((p) => !p.visited);
  const done = inList
    .filter((p) => p.visited)
    .sort((a, b) => (b.visited_on ?? '').localeCompare(a.visited_on ?? ''));
  const ratio = inList.length ? done.length / inList.length : 0;
  const fail = (e: unknown) => Alert.alert(t('couldNotSavePlace'), e instanceof Error ? e.message : String(e));

  const openPlace = (p: Place) => router.push({ pathname: '/place/[id]', params: { id: p.id, spaceId: p.space_id } });

  const menu = () => {
    if (list.kind !== 'custom') return;
    const remove = () =>
      Alert.alert(t('deleteListQ'), t('deleteListDesc'), [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('delete'),
          style: 'destructive',
          onPress: () =>
            deleteList(list.id)
              .then(goBack)
              .catch((e: unknown) => Alert.alert(t('couldNotDelete'), e instanceof Error ? e.message : String(e))),
        },
      ]);
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [t('deleteList'), t('cancel')], destructiveButtonIndex: 0, cancelButtonIndex: 1 },
        (i) => i === 0 && remove(),
      );
    } else remove();
  };

  const save = async ({ visited, visit_note, ...input }: PlaceFormValues) => {
    const created = await addPlace(input);
    if (visited) {
      await updatePlace(created.id, { visited: true, visited_on: toDateKey(new Date()), visited_by: session?.user.id ?? null, visit_note });
    }
  };

  const row = (p: Place, i: number) => (
    <Pressable key={p.id} onPress={() => openPlace(p)} style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && styles.pressed]}>
      <Pressable onPress={() => setVisited(p, !p.visited).catch(fail)} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: p.visited }}>
        <View style={[styles.box, p.visited && styles.boxOn]}>
          {p.visited && <Ionicons name="checkmark" size={15} color="#fff" />}
        </View>
      </Pressable>
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={2}>
          {p.name}
        </Text>
        <View style={styles.metaRow}>
          {p.visited && p.visited_on ? (
            <Text style={styles.meta}>{formatMonthDayWeekday(fromDateKey(p.visited_on))}</Text>
          ) : null}
          {hasCoords(p) || p.address ? (
            <>
              {p.visited && p.visited_on ? <Text style={styles.meta}> · </Text> : null}
              <Ionicons name="location-outline" size={12} color={IOS.secondaryLabel} />
              <Text style={styles.meta} numberOfLines={1}>
                {shortArea(p.address) ?? p.name}
              </Text>
            </>
          ) : !p.visited ? (
            <Text style={styles.meta}>{t('noPlaceYet')}</Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.navBar}>
        <Pressable onPress={goBack} style={styles.back} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={IOS.red} />
          <Text style={styles.backText}>{t('placesTitle')}</Text>
        </Pressable>
        <View style={styles.navRight}>
          {list.kind === 'custom' && (
            <Pressable onPress={menu} hitSlop={10}>
              <Ionicons name="ellipsis-horizontal-circle" size={26} color={IOS.red} />
            </Pressable>
          )}
          <Pressable onPress={() => setAdding(true)} hitSlop={10} accessibilityLabel={t('addPlace')}>
            <Ionicons name="add" size={28} color={IOS.red} />
          </Pressable>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{listName(list, t)}</Text>
        <Text style={styles.sub}>
          {spaceDisplayName(info, t('calendar'))} ·{' '}
          {isBucket ? t('bucketProgress', { done: done.length, n: inList.length }) : t('listProgress', { done: done.length, n: inList.length })}
        </Text>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${Math.round(ratio * 100)}%`, backgroundColor: list.color_hex }]} />
        </View>

        <Text style={styles.header}>{isBucket ? t('bucketTodoHeader') : t('wantToGoHeader')}</Text>
        <View style={styles.card}>
          {open.map(row)}
          {open.length === 0 && <Text style={styles.empty}>{t('noPlaces')}</Text>}
        </View>

        {done.length > 0 && (
          <>
            <Text style={styles.header}>{isBucket ? t('achievedHeader') : t('visitedHeader')}</Text>
            <View style={styles.card}>{done.map(row)}</View>
          </>
        )}
        {isBucket && <Text style={styles.footer}>{t('bucketFooter')}</Text>}
      </ScrollView>

      <PlaceModal
        visible={adding}
        place={null}
        lists={lists}
        defaultListId={list.id}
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
  flex: { flex: 1, minWidth: 0 },
  navBar: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 8, paddingRight: 16 },
  navRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  back: { flexDirection: 'row', alignItems: 'center', height: 44 },
  backText: { fontSize: 17, color: IOS.red, marginLeft: -2 },
  content: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 32, fontWeight: '800', color: IOS.label, letterSpacing: -0.5 },
  sub: { fontSize: 14, color: IOS.secondaryLabel, marginTop: 6 },
  bar: { height: 6, borderRadius: 3, backgroundColor: '#E5E5EA', overflow: 'hidden', marginTop: 10 },
  barFill: { height: '100%' },
  header: { fontSize: 13, color: IOS.secondaryLabel, marginTop: 22, marginBottom: 8, marginLeft: 4 },
  footer: { fontSize: 12, color: IOS.secondaryLabel, marginTop: 8, marginLeft: 4, lineHeight: 17 },
  card: { backgroundColor: IOS.background, borderRadius: 14, overflow: 'hidden' },
  empty: { fontSize: 14, color: IOS.secondaryLabel, paddingHorizontal: 16, paddingVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: IOS.separator },
  box: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#C7C7CC', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: VISITED_COLOR, borderColor: VISITED_COLOR },
  name: { fontSize: 16, color: IOS.label },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
  meta: { fontSize: 12, color: IOS.secondaryLabel, flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
