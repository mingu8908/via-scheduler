import type { CalendarEvent, Member, Profile, SpaceKind } from '../types/database';

/** 온보딩에서 고를 수 있는 색상 (iOS 시스템 컬러 계열) */
export const PROFILE_COLORS = [
  '#FF6B8B', // 핑크
  '#FF9F0A', // 오렌지
  '#FFD60A', // 옐로
  '#34C759', // 그린
  '#30B0C7', // 틸
  '#0A84FF', // 블루
  '#5E5CE6', // 인디고
  '#BF5AF2', // 퍼플
] as const;

export const DEFAULT_MY_COLOR = '#0A84FF';
export const DEFAULT_PARTNER_COLOR = '#FF6B8B';
export const BOTH_COLOR = '#BF5AF2';

export const IOS = {
  red: '#FF3B30',
  blue: '#007AFF',
  label: '#1C1C1E',
  secondaryLabel: '#8E8E93',
  separator: '#E5E5EA',
  groupedBackground: '#F2F2F7',
  background: '#FFFFFF',
} as const;

/** '#RRGGBB' + 투명도 → 'rgba(...)' */
export function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return `rgba(142,142,147,${alpha})`;
  return `rgba(${r},${g},${b},${alpha})`;
}

/** 블록 위 글자색: 원색을 어둡게 */
export function darken(hex: string, amount = 0.35): string {
  const clean = hex.replace('#', '').slice(0, 6);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return IOS.label;
  const f = (v: number) =>
    Math.max(0, Math.round(v * (1 - amount)))
      .toString(16)
      .padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}

/**
 * 보는 사람 기준의 소유자.
 * DB 의 owner_type 은 "작성자(creator_id) 기준"으로 저장된다고 가정합니다.
 *   - 내가 'me' 로 만든 일정 → 나에게는 'mine', 상대에게는 'partner'
 *   - 상대가 'me' 로 만든 일정 → 나에게는 'partner'
 *   - 'both' → 둘 다
 */
export type ViewerOwner = 'mine' | 'partner' | 'both';

export function resolveViewerOwner(event: CalendarEvent, viewerId: string): ViewerOwner {
  if (event.owner_type === 'both') return 'both';
  const createdByMe = event.creator_id === viewerId;
  if (event.owner_type === 'me') return createdByMe ? 'mine' : 'partner';
  return createdByMe ? 'partner' : 'mine';
}

export interface EventPalette {
  owner: ViewerOwner;
  /** 왼쪽 굵은 바 색상 (both 일 때는 두 색) */
  barColors: string[];
  background: string;
  text: string;
}

/** 색상을 정하는 데 필요한 캘린더 정보 */
export interface PaletteContext {
  kind: SpaceKind;
  me: Profile | null;
  partner: Profile | null;
  /** 그룹 캘린더 멤버 (들어온 순) */
  members: Member[];
}

/** 그룹 일정에 참여하는 멤버들 (participant_ids 가 비어 있으면 모두) */
export function participantsOf(event: CalendarEvent, members: Member[]): Member[] {
  const ids = event.participant_ids;
  if (!ids || ids.length === 0) return members;
  return members.filter((m) => ids.includes(m.id));
}

/** 그룹 일정에 이 사람이 포함되는지 (participant_ids 가 비어 있으면 모두) */
export function includesUser(event: CalendarEvent, userId: string): boolean {
  const ids = event.participant_ids;
  return !ids || ids.length === 0 || ids.includes(userId);
}

/** 그룹 일정 줄무늬는 최대 4색 */
const MAX_STRIPES = 4;

export function getEventPalette(event: CalendarEvent, viewerId: string, ctx: PaletteContext): EventPalette {
  if (ctx.kind === 'group') return groupPalette(event, viewerId, ctx.members);
  const { me, partner } = ctx;
  const owner = resolveViewerOwner(event, viewerId);
  const myColor = me?.color_hex || DEFAULT_MY_COLOR;
  const partnerColor = partner?.color_hex || event.color_hex || DEFAULT_PARTNER_COLOR;

  if (owner === 'both') {
    return {
      owner,
      barColors: [myColor, partnerColor],
      background: withAlpha(BOTH_COLOR, 0.18),
      text: darken(BOTH_COLOR),
    };
  }
  const base = owner === 'mine' ? myColor : partnerColor;
  return {
    owner,
    barColors: [base],
    background: withAlpha(base, 0.18),
    text: darken(base),
  };
}

function groupPalette(event: CalendarEvent, viewerId: string, members: Member[]): EventPalette {
  const people = participantsOf(event, members);
  const colors = people.map((m) => m.color_hex).slice(0, MAX_STRIPES);
  const mine = includesUser(event, viewerId);
  const owner: ViewerOwner = !mine ? 'partner' : people.length === 1 ? 'mine' : 'both';
  if (colors.length === 0) colors.push(event.color_hex || BOTH_COLOR);
  // 한 사람이면 그 사람 색, 여러 명이면 공통 보라색 바탕 + 줄무늬
  const base = colors.length === 1 ? colors[0] : BOTH_COLOR;
  return { owner, barColors: colors, background: withAlpha(base, 0.18), text: darken(base) };
}

/** 그룹 일정 저장 시 color_hex 참고값: 한 사람이면 그 사람 색, 여러 명이면 공통색 */
export function colorForGroupEvent(participantIds: string[] | null, members: Member[]): string {
  if (!participantIds || participantIds.length !== 1) return BOTH_COLOR;
  return members.find((m) => m.id === participantIds[0])?.color_hex ?? BOTH_COLOR;
}

/** 저장 시 color_hex 컬럼에 넣을 값 (다른 클라이언트/위젯용 참고값) */
export function colorForNewEvent(
  ownerType: CalendarEvent['owner_type'],
  me: Profile | null,
  partner: Profile | null,
): string {
  if (ownerType === 'both') return BOTH_COLOR;
  if (ownerType === 'me') return me?.color_hex || DEFAULT_MY_COLOR;
  return partner?.color_hex || DEFAULT_PARTNER_COLOR;
}
