import type { SpaceInfo } from '../../hooks/useSpaces';
import { formatTime, toDateKey } from '../../lib/dates';
import { dateKeyInZone, formatTimeInZone, zoneCityName } from '../../lib/timeZones';
import type { DailyPhoto, Member } from '../../types/database';

/** 멤버 순서: 나 먼저, 나머지는 들어온 순 (커플이면 왼쪽 나, 오른쪽 상대) */
export function orderedMembers(info: SpaceInfo): Member[] {
  const me = info.me;
  return me ? [me, ...info.members.filter((m) => m.id !== me.id)] : info.members;
}

/** 그 사람이 있는 곳 기준 오늘 'YYYY-MM-DD' (시간대를 모르면 내 기준) */
export function todayKeyFor(member: Member | null, isMe: boolean, now: Date = new Date()): string {
  if (!isMe && member?.time_zone) return dateKeyInZone(now, member.time_zone) ?? toDateKey(now);
  return toDateKey(now);
}

/** 올린 시간 '8:12 AM' + 올린 곳 'New York' (올린 사람 시간대 기준) */
export function postedTimeLabel(photo: DailyPhoto): { time: string; place: string | null } {
  const at = new Date(photo.created_at);
  if (photo.time_zone) {
    return { time: formatTimeInZone(at, photo.time_zone) ?? formatTime(at), place: zoneCityName(photo.time_zone) };
  }
  return { time: formatTime(at), place: null };
}

/** 사진 비율 (너무 길거나 넓지 않게) */
export function photoAspect(photo: DailyPhoto, min = 0.75, max = 1.6): number {
  const r = photo.width && photo.height ? photo.width / photo.height : 1;
  return Math.max(min, Math.min(max, r));
}
