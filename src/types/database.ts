export type OwnerType = 'me' | 'partner' | 'both';

export type SpaceKind = 'couple' | 'group';

/** 캘린더 하나 (DB 테이블 이름은 spaces) */
export interface Space {
  id: string;
  invite_code: string;
  /** D-day 기준 날짜 'YYYY-MM-DD' */
  anniversary_date: string | null;
  created_at: string;
  /** 캘린더 이름. 커플 캘린더는 비어 있으면 두 사람 이름으로 표시 */
  name: string | null;
  kind: SpaceKind;
  dday_enabled: boolean;
  created_by: string | null;
}

/** 캘린더 멤버십 (누가 어떤 캘린더에 있는지 + 그 캘린더에서의 내 색상) */
export interface SpaceMemberRow {
  space_id: string;
  user_id: string;
  color_hex: string;
  joined_at: string;
}

/** 화면에서 쓰는 멤버: 프로필 + 이 캘린더에서의 색상 (color_hex 는 캘린더별 색상) */
export interface Member extends Profile {
  color_hex: string;
  joined_at: string;
}

export interface Profile {
  id: string;
  space_id: string | null;
  nickname: string | null;
  color_hex: string | null;
  expo_push_token: string | null;
  /** IANA 시간대 (예: 'America/New_York'). 앱이 열릴 때 자동으로 저장 */
  time_zone?: string | null;
}

export interface CalendarEvent {
  id: string;
  space_id: string;
  creator_id: string;
  title: string;
  description: string | null;
  location: string | null;
  start_time: string; // ISO timestamptz
  end_time: string; // ISO timestamptz
  is_all_day: boolean;
  owner_type: OwnerType;
  color_hex: string | null;
  remind_minutes_before: number | null;
  /** 반복: 매일/매주/매달. null 이면 반복 없음 */
  recurrence: Recurrence | null;
  /** 반복 마지막 날 'YYYY-MM-DD' (포함). null 이면 끝없음 */
  recurrence_until: string | null;
  /** 반복 중 삭제한 날짜들 'YYYY-MM-DD' */
  excluded_dates: string[] | null;
  /** 그룹 캘린더: 이 일정에 참여하는 사람들. null 이면 모두 (커플 캘린더는 owner_type 사용) */
  participant_ids: string[] | null;
  /** (앱 전용) 반복 일정을 펼친 한 회차일 때 원본 일정 id */
  series_id?: string;
  /** (앱 전용) 펼친 회차의 날짜 'YYYY-MM-DD' */
  occurrence_key?: string;
}

export type Recurrence = 'daily' | 'weekly' | 'monthly';

export type NewCalendarEvent = Omit<CalendarEvent, 'id' | 'series_id' | 'occurrence_key'>;

/** 할 일. space_id 가 null 이면 '나만 보기' */
export interface Todo {
  id: string;
  space_id: string | null;
  creator_id: string;
  title: string;
  note: string | null;
  /** 'YYYY-MM-DD'. 있으면 그날 캘린더에 표시 */
  due_date: string | null;
  /** 할 일 주인 (체크할 수 있는 사람). 예전 데이터는 null 일 수 있음 = 만든 사람 */
  assignee_id: string | null;
  done: boolean;
  done_at: string | null;
  done_by: string | null;
  created_at: string;
}

export interface EventComment {
  id: string;
  event_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

/** 하루 한 장: 캘린더마다, 사람마다, 하루에 한 장 */
export interface DailyPhoto {
  id: string;
  space_id: string;
  user_id: string;
  /** 'YYYY-MM-DD', 올린 사람이 있는 곳 기준 */
  local_date: string;
  caption: string | null;
  /** Storage 'daily-photos' 버킷 안의 경로 */
  photo_path: string;
  /** 작은 썸네일 경로 (예전 사진은 null → 원본 사용) */
  thumb_path: string | null;
  width: number | null;
  height: number | null;
  /** 올릴 때 있던 곳의 시간대 */
  time_zone: string | null;
  created_at: string;
  updated_at: string;
}

/** 장소 리스트: food(맛집), bucket(버킷리스트)는 캘린더마다 기본으로 하나씩 */
export type PlaceListKind = 'food' | 'bucket' | 'custom';

export interface PlaceList {
  id: string;
  space_id: string;
  kind: PlaceListKind;
  /** 직접 만든 리스트 이름 (기본 리스트는 null → 앱 언어로 표시) */
  name: string | null;
  color_hex: string;
  created_by: string | null;
  created_at: string;
}

export interface Place {
  id: string;
  space_id: string;
  list_id: string;
  name: string;
  address: string | null;
  category: string | null;
  /** 좌표 (버킷리스트는 없을 수 있음) */
  lat: number | null;
  lng: number | null;
  /** 검색으로 저장한 곳의 Google 장소 id */
  external_id: string | null;
  memo: string | null;
  created_by: string;
  visited: boolean;
  visited_on: string | null;
  visit_note: string | null;
  visited_by: string | null;
  created_at: string;
  updated_at: string;
}
