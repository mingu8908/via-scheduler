import { getLang, t } from './i18n';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
const KO_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

/** 달력 요일 머리글 (S M T … / 일 월 화 …) */
export function weekdayLabels(): readonly string[] {
  return getLang() === 'ko' ? KO_WEEKDAYS : WEEKDAY_LABELS;
}

/** 'Mon' / '월' */
export function weekdayShort(day: number): string {
  return getLang() === 'ko' ? KO_WEEKDAYS[day] : WEEKDAY_SHORT[day];
}

/** 'December' / '12월' */
export function monthName(month: number): string {
  return getLang() === 'ko' ? `${month + 1}월` : MONTH_NAMES[month];
}

/** 시/분 → '3:30 PM' / '오후 3:30' */
export function formatClock(hour: number, minute: number): string {
  const period = hour < 12 ? t('am') : t('pm');
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const hm = `${hour12}:${String(minute).padStart(2, '0')}`;
  return getLang() === 'ko' ? `${period} ${hm}` : `${hm} ${period}`;
}

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  // 31일 → 30일까지만 있는 달 등 말일 보정
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

/** 일요일 시작 주 */
export function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

/** 두 날짜 사이의 '달력상' 일 수 차이 (서머타임 영향 제거) */
export function differenceInCalendarDays(later: Date, earlier: Date): number {
  const a = Date.UTC(later.getFullYear(), later.getMonth(), later.getDate());
  const b = Date.UTC(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
  return Math.round((a - b) / DAY_MS);
}

/** 이번 주 7일 */
export function getWeekDays(date: Date): Date[] {
  const start = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** 월간 달력 6주(42칸) */
export function getMonthGrid(date: Date): Date[] {
  const start = startOfWeek(startOfMonth(date));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** 'YYYY-MM-DD' (로컬 기준) */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 'YYYY-MM-DD' → 로컬 자정 Date (new Date('YYYY-MM-DD')는 UTC로 해석되므로 사용 금지) */
export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function minutesSinceStartOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/** 9:05 AM / 오전 9:05 */
export function formatTime(date: Date): string {
  return formatClock(date.getHours(), date.getMinutes());
}

/** 현재 시각 표시줄용 '3:30' (오전/오후 없이) */
export function formatTimeShort(date: Date): string {
  const h = date.getHours() % 12 === 0 ? 12 : date.getHours() % 12;
  return `${h}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** 타임라인 눈금용: 12 AM / 9 AM / Noon / 3 PM (한국어: 오전 9시 / 정오 / 오후 3시) */
export function formatHourLabel(hour: number): string {
  if (hour === 12) return t('noon');
  const period = hour < 12 || hour === 24 ? t('am') : t('pm');
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return getLang() === 'ko' ? `${period} ${hour12}시` : `${hour12} ${period}`;
}

/** November 2026 / 2026년 11월 */
export function formatYearMonth(date: Date): string {
  if (getLang() === 'ko') return `${date.getFullYear()}년 ${date.getMonth() + 1}월`;
  return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}

/** Sat, Nov 28 / 11월 28일 (토) */
export function formatMonthDayWeekday(date: Date): string {
  if (getLang() === 'ko') return `${date.getMonth() + 1}월 ${date.getDate()}일 (${KO_WEEKDAYS[date.getDay()]})`;
  return `${WEEKDAY_SHORT[date.getDay()]}, ${MONTH_NAMES[date.getMonth()].slice(0, 3)} ${date.getDate()}`;
}

/** Oct 13, 2025 / 2025년 10월 13일 */
export function formatLongDate(date: Date): string {
  if (getLang() === 'ko') return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
  return `${MONTH_NAMES[date.getMonth()].slice(0, 3)} ${date.getDate()}, ${date.getFullYear()}`;
}

/** Nov 28 / 11월 28일 */
function formatMonthDay(date: Date): string {
  if (getLang() === 'ko') return `${date.getMonth() + 1}월 ${date.getDate()}일`;
  return `${MONTH_NAMES[date.getMonth()].slice(0, 3)} ${date.getDate()}`;
}

/** 사귄 첫날을 D+1 로 세는 한국식 디데이 */
export function getDdayCount(anniversary: Date, today: Date = new Date()): number {
  return differenceInCalendarDays(today, anniversary) + 1;
}

/** 15분 단위로 반올림 */
export function roundToQuarterHour(date: Date): Date {
  const d = new Date(date);
  const minutes = d.getMinutes();
  const rounded = Math.round(minutes / 15) * 15;
  d.setMinutes(rounded, 0, 0);
  return d;
}

/** 시간대 [aStart,aEnd) 와 [bStart,bEnd) 가 겹치는지 */
export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** 댓글 시간 표시: Just now / 5m ago / 3h ago / Yesterday 3:20 PM / Nov 28, 3:20 PM */
export function formatRelative(date: Date, now: Date = new Date()): string {
  const diffMin = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (diffMin < 1) return t('justNow');
  if (diffMin < 60) return t('minAgo', { n: diffMin });
  if (isSameDay(date, now)) return t('hoursAgo', { n: Math.floor(diffMin / 60) });
  if (isSameDay(date, addDays(now, -1))) return t('yesterdayAt', { time: formatTime(date) });
  return getLang() === 'ko' ? `${formatMonthDay(date)} ${formatTime(date)}` : `${formatMonthDay(date)}, ${formatTime(date)}`;
}
