import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { useSpaces, type SpaceInfo } from './useSpaces';

/**
 * 탭에서 보고 있는 캘린더 (하루 한 장, 장소). 마지막으로 고른 것을 기억
 * @param storageKey AsyncStorage 키 (탭마다 따로)
 */
export function useChosenSpace(storageKey: string): {
  current: SpaceInfo | null;
  spaces: SpaceInfo[];
  choose: (spaceId: string) => void;
} {
  const { spaces } = useSpaces();
  const [chosenId, setChosenId] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(storageKey)
      .then((id) => id && setChosenId(id))
      .catch(() => undefined);
  }, [storageKey]);

  const choose = (spaceId: string) => {
    setChosenId(spaceId);
    AsyncStorage.setItem(storageKey, spaceId).catch(() => undefined);
  };

  // 고른 캘린더에서 나갔으면 첫 캘린더
  const current = spaces.find((s) => s.space.id === chosenId) ?? spaces[0] ?? null;
  return { current, spaces, choose };
}
