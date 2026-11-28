import * as Clipboard from 'expo-clipboard';
import { Share } from 'react-native';

/** 초대 코드를 클립보드에 복사 */
export async function copyInviteCode(code: string): Promise<void> {
  await Clipboard.setStringAsync(code);
}

/**
 * iOS 공유 시트 열기 (카카오톡, 메시지, 인스타 DM 등 설치된 앱이 모두 나와요)
 * 받는 사람이 바로 따라 할 수 있게 안내 문구를 같이 보냅니다.
 */
export async function shareInviteCode(code: string): Promise<void> {
  await Share.share({
    message: `Join me on via 💙💗\nOpen the app, tap "Join with Code", and enter: ${code}`,
  });
}
