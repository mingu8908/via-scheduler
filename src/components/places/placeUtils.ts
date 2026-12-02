import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Linking, Platform } from 'react-native';

import type { MessageKey } from '../../lib/i18n';
import type { Place, PlaceList, PlaceListKind } from '../../types/database';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** 새 리스트 색 (맛집 주황, 버킷리스트 보라와 겹치지 않게) */
export const LIST_COLORS = ['#34C759', '#0A84FF', '#FF2D55', '#AF52DE', '#5AC8FA', '#A2845E'];

/** 가 봤어요 초록 */
export const VISITED_COLOR = '#34C759';

export function listIcon(kind: PlaceListKind): IconName {
  return kind === 'food' ? 'restaurant' : kind === 'bucket' ? 'flag' : 'bookmark';
}

/** 리스트 이름 (기본 리스트는 앱 언어로) */
export function listName(list: PlaceList | undefined, t: (key: MessageKey) => string): string {
  if (!list) return '';
  if (list.kind === 'food') return t('listFood');
  if (list.kind === 'bucket') return t('listBucket');
  return list.name ?? '';
}

export function hasCoords(place: Pick<Place, 'lat' | 'lng'>): place is { lat: number; lng: number } {
  return typeof place.lat === 'number' && typeof place.lng === 'number';
}

/** 지도 앱으로 길찾기 (아이폰은 Apple 지도) */
export function openDirections(place: Place) {
  const q = encodeURIComponent(place.name);
  if (hasCoords(place)) {
    const ll = `${place.lat},${place.lng}`;
    const url =
      Platform.OS === 'ios'
        ? `http://maps.apple.com/?daddr=${ll}&q=${q}`
        : `https://www.google.com/maps/dir/?api=1&destination=${ll}`;
    Linking.openURL(url);
  } else if (place.address) {
    const a = encodeURIComponent(place.address);
    Linking.openURL(Platform.OS === 'ios' ? `http://maps.apple.com/?daddr=${a}` : `https://www.google.com/maps/dir/?api=1&destination=${a}`);
  }
}

/** 주소에서 짧은 동네/도시 이름 ('205 E Houston St, New York, NY 10002, USA' → 'New York') */
export function shortArea(address: string | null): string | null {
  if (!address) return null;
  const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 3) return parts[parts.length - 3];
  return parts[0] ?? null;
}
