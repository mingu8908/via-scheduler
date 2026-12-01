import { formatClock, weekdayShort } from './dates';

/** 이 폰의 IANA 시간대 (예: 'America/New_York'). 알 수 없으면 null */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsInZone(date: Date, timeZone: string): ZonedParts | null {
  try {
    let fmt = formatterCache.get(timeZone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
      });
      formatterCache.set(timeZone, fmt);
    }
    const get = (type: string) => Number(fmt!.formatToParts(date).find((p) => p.type === type)?.value);
    const parts = { year: get('year'), month: get('month'), day: get('day'), hour: get('hour') % 24, minute: get('minute') };
    return Object.values(parts).every(Number.isFinite) ? parts : null;
  } catch {
    return null;
  }
}

/** 그 시간대 기준 날짜 'YYYY-MM-DD'. 시간대를 모르면 null */
export function dateKeyInZone(date: Date, timeZone: string): string | null {
  const p = partsInZone(date, timeZone);
  if (!p) return null;
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** 'America/New_York' → 'New York' */
export function zoneCityName(timeZone: string): string {
  const last = timeZone.split('/').pop() ?? timeZone;
  return last.replace(/_/g, ' ');
}

/** 해당 시간대의 UTC 대비 차이 (분). 예: 뉴욕 겨울 -300 */
export function zoneOffsetMinutes(timeZone: string, at: Date = new Date()): number | null {
  const p = partsInZone(at, timeZone);
  if (!p) return null;
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** 상대 시간대가 나와 다른지 (지금 기준 시차가 있는지) */
export function hasTimeDifference(myZone: string | null, theirZone: string | null, at: Date = new Date()): boolean {
  if (!myZone || !theirZone || myZone === theirZone) return false;
  const a = zoneOffsetMinutes(myZone, at);
  const b = zoneOffsetMinutes(theirZone, at);
  return a !== null && b !== null && a !== b;
}

/** '2 hr behind' / '14 hr ahead' / '30 min ahead' (상대가 나보다) */
export function zoneDiffLabel(myZone: string, theirZone: string, at: Date = new Date()): string | null {
  const a = zoneOffsetMinutes(myZone, at);
  const b = zoneOffsetMinutes(theirZone, at);
  if (a === null || b === null || a === b) return null;
  const diff = Math.abs(b - a);
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  const amount = h && m ? `${h} hr ${m} min` : h ? `${h} hr` : `${m} min`;
  return `${amount} ${b > a ? 'ahead' : 'behind'}`;
}

/** 그 시간대 기준 '9:05 PM' (dates.formatTime 과 같은 모양) */
export function formatTimeInZone(date: Date, timeZone: string): string | null {
  const p = partsInZone(date, timeZone);
  if (!p) return null;
  return formatClock(p.hour, p.minute);
}

/** 그 시간대 기준 요일 'Mon' */
export function weekdayInZone(date: Date, timeZone: string): string | null {
  const p = partsInZone(date, timeZone);
  if (!p) return null;
  return weekdayShort(new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay());
}

/** 그 시간대 기준 날짜가 내 폰 기준 날짜와 다른지 */
function differentDay(date: Date, timeZone: string): boolean {
  const p = partsInZone(date, timeZone);
  return !!p && (p.year !== date.getFullYear() || p.month !== date.getMonth() + 1 || p.day !== date.getDate());
}

/** 일정 시간을 상대 시간대로: '4:00 PM – 4:45 PM' / 날짜가 다르면 'Wed 4:00 AM – 4:45 AM' */
export function formatRangeInZone(start: Date, end: Date, timeZone: string): string | null {
  const s = formatTimeInZone(start, timeZone);
  const e = formatTimeInZone(end, timeZone);
  if (!s || !e) return null;
  const startDay = differentDay(start, timeZone) ? `${weekdayInZone(start, timeZone)} ` : '';
  const endDayDiffers = weekdayInZone(start, timeZone) !== weekdayInZone(end, timeZone);
  const endDay = endDayDiffers ? `${weekdayInZone(end, timeZone)} ` : '';
  return `${startDay}${s} – ${endDay}${e}`;
}
