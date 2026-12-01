import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { DailyPhoto } from '../types/database';
import { supabase } from './supabase';
import { deviceTimeZone } from './timeZones';

/** Storage 버킷 이름 (SQL 의 daily-photos 와 같아야 함) */
export const DAILY_BUCKET = 'daily-photos';
/** 올리기 전에 긴 변을 이 크기로 줄임 (용량 절약) */
const MAX_SIDE = 1600;
/** 사진 주소(서명된 URL) 유효 시간 */
const SIGNED_URL_SECONDS = 60 * 60;

export interface PickedPhoto {
  uri: string;
  width: number;
  height: number;
}

export type PickResult = { photo: PickedPhoto } | { denied: true } | null;

/** 카메라나 앨범에서 사진 한 장 고르기. 취소하면 null */
export async function pickPhoto(source: 'camera' | 'library'): Promise<PickResult> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { denied: true };
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted && perm.accessPrivileges !== 'limited') return { denied: true };
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;
  const a = result.assets[0];
  return { photo: { uri: a.uri, width: a.width, height: a.height } };
}

/** 사진 크기를 줄이고 JPEG(base64)로 */
async function prepareJpeg(photo: PickedPhoto): Promise<{ base64: string; width: number; height: number }> {
  const ctx = ImageManipulator.manipulate(photo.uri);
  if (Math.max(photo.width, photo.height) > MAX_SIDE) {
    ctx.resize(photo.width >= photo.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error('Could not read the photo');
  return { base64: saved.base64, width: saved.width, height: saved.height };
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** base64 → 바이트 (React Native 에서 Storage 업로드용) */
function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]);
    const b = B64.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : -1;
    const d = i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : -1;
    bytes[p++] = (a << 2) | (b >> 4);
    if (c >= 0) bytes[p++] = ((b & 15) << 4) | (c >> 2);
    if (c >= 0 && d >= 0) bytes[p++] = ((c & 3) << 6) | d;
  }
  return bytes.subarray(0, p);
}

interface SaveInput {
  spaceId: string;
  userId: string;
  /** 'YYYY-MM-DD' (내가 있는 곳 기준 오늘) */
  date: string;
  /** 이미 올린 그날 사진 (바꾸기) */
  existing: DailyPhoto | null;
  /** 새로 고른 사진 (없으면 설명만 바꿈) */
  photo: PickedPhoto | null;
  caption: string;
}

/** 오늘의 사진 올리기 / 바꾸기 */
export async function saveDailyPhoto({ spaceId, userId, date, existing, photo, caption }: SaveInput): Promise<DailyPhoto> {
  let path = existing?.photo_path ?? null;
  let width = existing?.width ?? null;
  let height = existing?.height ?? null;
  let uploaded: string | null = null;

  if (photo) {
    const jpeg = await prepareJpeg(photo);
    const name = `${date}-${Math.random().toString(36).slice(2, 10)}.jpg`;
    uploaded = `${spaceId}/${userId}/${name}`;
    const { error } = await supabase.storage
      .from(DAILY_BUCKET)
      .upload(uploaded, base64ToBytes(jpeg.base64), { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;
    path = uploaded;
    width = jpeg.width;
    height = jpeg.height;
  }
  if (!path) throw new Error('No photo');

  const fields = {
    caption: caption.trim() || null,
    photo_path: path,
    width,
    height,
    time_zone: deviceTimeZone(),
  };
  const query = existing
    ? supabase
        .from('daily_photos')
        .update({ ...fields, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
    : supabase.from('daily_photos').insert({ ...fields, space_id: spaceId, user_id: userId, local_date: date });
  const { data, error } = await query.select('*').single();
  if (error) {
    // 방금 올린 파일은 지움
    if (uploaded) void supabase.storage.from(DAILY_BUCKET).remove([uploaded]);
    throw error;
  }
  // 사진을 바꿨으면 예전 파일 지움
  if (uploaded && existing?.photo_path) void supabase.storage.from(DAILY_BUCKET).remove([existing.photo_path]);
  return data as DailyPhoto;
}

/** 사진 삭제 (글 + 파일) */
export async function deleteDailyPhoto(photo: DailyPhoto): Promise<void> {
  const { error } = await supabase.from('daily_photos').delete().eq('id', photo.id);
  if (error) throw error;
  void supabase.storage.from(DAILY_BUCKET).remove([photo.photo_path]);
}

// ---------- 사진 주소 (비공개 버킷이라 서명된 URL 사용) ----------

const urlCache = new Map<string, { url: string; expires: number }>();
let pending = new Map<string, ((url: string | null) => void)[]>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** 캐시에 있는 주소 (곧 만료되면 없음) */
export function cachedPhotoUrl(path: string): string | null {
  const hit = urlCache.get(path);
  return hit && hit.expires > Date.now() + 60_000 ? hit.url : null;
}

/** 사진 주소 받기. 짧은 시간 안의 요청은 한 번에 모아서 요청 (달력에 사진이 많아도 요청 1번) */
export function getPhotoUrl(path: string): Promise<string | null> {
  const cached = cachedPhotoUrl(path);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const list = pending.get(path) ?? [];
    list.push(resolve);
    pending.set(path, list);
    if (!flushTimer) flushTimer = setTimeout(flush, 30);
  });
}

async function flush() {
  const batch = pending;
  pending = new Map();
  flushTimer = null;
  const paths = [...batch.keys()];
  const { data, error } = await supabase.storage.from(DAILY_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) console.warn('[daily] could not get photo urls:', error.message);
  const expires = Date.now() + SIGNED_URL_SECONDS * 1000;
  for (const path of paths) {
    const url = data?.find((d) => d.path === path)?.signedUrl ?? null;
    if (url) urlCache.set(path, { url, expires });
    for (const resolve of batch.get(path) ?? []) resolve(url);
  }
}
