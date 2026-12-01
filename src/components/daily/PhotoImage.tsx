import { useEffect, useState } from 'react';
import { Image, View, type ImageStyle, type StyleProp } from 'react-native';

import { cachedPhotoUrl, getPhotoUrl } from '../../lib/dailyPhotos';

interface Props {
  /** Storage 경로 */
  path: string;
  style?: StyleProp<ImageStyle>;
}

/** 하루 한 장 사진 (비공개 저장소라 서명된 주소를 받아서 표시) */
export function PhotoImage({ path, style }: Props) {
  const [url, setUrl] = useState<string | null>(() => cachedPhotoUrl(path));

  useEffect(() => {
    let alive = true;
    const cached = cachedPhotoUrl(path);
    if (cached) {
      setUrl(cached);
      return;
    }
    setUrl(null);
    getPhotoUrl(path).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [path]);

  if (!url) return <View style={[style, { backgroundColor: '#E5E5EA' }]} />;
  return <Image source={{ uri: url }} style={[style, { backgroundColor: '#E5E5EA' }]} resizeMode="cover" />;
}
