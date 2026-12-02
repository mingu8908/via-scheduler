import * as Location from 'expo-location';

import { getLang } from './i18n';
import { supabase } from './supabase';

export interface PlaceResult {
  /** Google 장소 id (주소 검색 결과는 null) */
  externalId: string | null;
  name: string;
  address: string | null;
  category: string | null;
  lat: number;
  lng: number;
}

export interface SearchOutcome {
  results: PlaceResult[];
  /** 'google': 가게 이름 검색, 'address': Google 검색을 못 써서 주소로만 찾음 */
  source: 'google' | 'address';
}

/**
 * 장소 검색
 * 1) Supabase 서버 함수 place-search (Google 장소 검색, 키는 서버에만 있음)
 * 2) 함수가 아직 없거나 실패하면 폰의 주소 검색(Apple)으로 대신 찾음
 */
export async function searchPlaces(query: string, near: { lat: number; lng: number } | null): Promise<SearchOutcome> {
  const q = query.trim();
  if (!q) return { results: [], source: 'google' };
  try {
    const { data, error } = await supabase.functions.invoke('place-search', {
      body: { query: q, lat: near?.lat ?? null, lng: near?.lng ?? null, language: getLang() },
    });
    if (!error && data && Array.isArray((data as { results?: unknown }).results)) {
      return { results: (data as { results: PlaceResult[] }).results, source: 'google' };
    }
  } catch {
    // 아래에서 주소 검색으로
  }
  return { results: await searchByAddress(q), source: 'address' };
}

async function searchByAddress(q: string): Promise<PlaceResult[]> {
  try {
    const found = (await Location.geocodeAsync(q)).slice(0, 5);
    return await Promise.all(
      found.map(async (g) => ({
        externalId: null,
        name: q,
        address: await addressAt(g.latitude, g.longitude),
        category: null,
        lat: g.latitude,
        lng: g.longitude,
      })),
    );
  } catch {
    return [];
  }
}

/** 좌표 → 주소 한 줄 (지도에서 핀을 옮겼을 때) */
export async function addressAt(lat: number, lng: number): Promise<string | null> {
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    if (!a) return null;
    const street = [a.streetNumber, a.street].filter(Boolean).join(' ');
    return [street || a.name, a.city ?? a.subregion, a.region, a.country].filter(Boolean).join(', ') || null;
  } catch {
    return null;
  }
}

/** 지금 내 위치 (허락을 안 하면 null) */
export async function myLocation(ask: boolean): Promise<{ lat: number; lng: number } | null> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && ask && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const last = await Location.getLastKnownPositionAsync();
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return null;
  }
}
