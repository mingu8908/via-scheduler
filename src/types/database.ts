export type OwnerType = 'me' | 'partner' | 'both';

export interface Space {
  id: string;
  invite_code: string;
  anniversary_date: string | null; // 'YYYY-MM-DD'
  created_at: string;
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
}

export type NewCalendarEvent = Omit<CalendarEvent, 'id'>;

export interface EventComment {
  id: string;
  event_id: string;
  user_id: string;
  content: string;
  created_at: string;
}
