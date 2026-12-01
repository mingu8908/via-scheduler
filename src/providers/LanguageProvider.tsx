import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { setCurrentLang, systemLang, translate, type Lang, type LangPref, type MessageKey } from '../lib/i18n';

const STORAGE_KEY = 'via.language';

interface I18nValue {
  /** 실제로 쓰는 언어 */
  lang: Lang;
  /** 설정에서 고른 값 ('system' 이면 폰 언어) */
  pref: LangPref;
  setPref: (pref: LangPref) => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<LangPref>('system');

  // 저장해 둔 언어 설정 불러오기
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v === 'en' || v === 'ko' || v === 'system') setPrefState(v);
      })
      .catch(() => {});
  }, []);

  const lang: Lang = pref === 'system' ? systemLang() : pref;
  // 컴포넌트 밖 함수(날짜 포맷, 알림 문구)도 같은 언어를 쓰도록 렌더 중에 바로 반영
  setCurrentLang(lang);

  const setPref = useCallback((next: LangPref) => {
    setPrefState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);

  const value = useMemo<I18nValue>(
    () => ({ lang, pref, setPref, t: (key, params) => translate(lang, key, params) }),
    [lang, pref, setPref],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside LanguageProvider.');
  return ctx;
}
