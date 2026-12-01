import type { MessageKey } from './i18n';

/** 캘린더 만들기/참여 RPC 오류 → 보여 줄 문구 */
export function spaceErrorMessage(e: unknown, t: (key: MessageKey) => string): string {
  const msg =
    typeof e === 'object' && e !== null && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (msg.includes('INVALID_INVITE_CODE')) return t('errInvalidCode');
  if (msg.includes('SPACE_FULL')) return t('errCalendarFull');
  if (msg.includes('ALREADY_MEMBER')) return t('errAlreadyMember');
  if (msg.includes('NAME_REQUIRED')) return t('enterCalendarName');
  if (msg.includes('NOT_AUTHENTICATED')) return t('errSessionExpired');
  if (msg.includes('Could not find the function') || msg.includes('space_members')) return t('errServerNotUpdated');
  return msg;
}
