import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AppLang, AppTheme } from '../i18n/translations';

interface AppSettingsContextValue {
  theme: AppTheme;
  isDark: boolean;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
  lang: AppLang;
  isFr: boolean;
  setLang: (next: AppLang) => void;
  toggleLang: () => void;
  compactLayout: boolean;
  setCompactLayout: (next: boolean) => void;
  soundAlerts: boolean;
  setSoundAlerts: (next: boolean) => void;
  tx: (ar: string, fr: string) => string;
}

const THEME_STORAGE_KEY = 'soukak_theme';
const LANG_STORAGE_KEY = 'soukak_lang';
const COMPACT_STORAGE_KEY = 'soukak_compact_layout';
const SOUND_ALERTS_STORAGE_KEY = 'soukak_sound_alerts';

const AppSettingsContext = createContext<AppSettingsContextValue | null>(null);

function getInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage failures
  }
  return 'light';
}

function getInitialLang(): AppLang {
  if (typeof window === 'undefined') return 'ar';
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'fr' || saved === 'ar') return saved;
  } catch {
    // ignore storage failures
  }
  return 'ar';
}

function getInitialBoolean(key: string, defaultValue: boolean): boolean {
  if (typeof window === 'undefined') return defaultValue;
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // ignore
  }
  return defaultValue;
}

export const AppSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<AppTheme>(getInitialTheme);
  const [lang, setLangState] = useState<AppLang>(getInitialLang);
  const [compactLayout, setCompactLayoutState] = useState<boolean>(() =>
    getInitialBoolean(COMPACT_STORAGE_KEY, false)
  );
  const [soundAlerts, setSoundAlertsState] = useState<boolean>(() =>
    getInitialBoolean(SOUND_ALERTS_STORAGE_KEY, true)
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0B1120' : '#0A2E6E');
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'fr' ? 'ltr' : 'rtl';
    document.title =
      lang === 'fr' ? 'Soukak - Marché Mauritanien' : 'سوقك - السوق الموريتاني';
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPACT_STORAGE_KEY, String(compactLayout));
    } catch {
      // ignore
    }
  }, [compactLayout]);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_ALERTS_STORAGE_KEY, String(soundAlerts));
    } catch {
      // ignore
    }
  }, [soundAlerts]);

  const setTheme = useCallback((next: AppTheme) => setThemeState(next), []);
  const toggleTheme = useCallback(
    () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    []
  );
  const setLang = useCallback((next: AppLang) => setLangState(next), []);
  const toggleLang = useCallback(
    () => setLangState((prev) => (prev === 'ar' ? 'fr' : 'ar')),
    []
  );
  const setCompactLayout = useCallback((next: boolean) => setCompactLayoutState(next), []);
  const setSoundAlerts = useCallback((next: boolean) => setSoundAlertsState(next), []);
  const tx = useCallback((ar: string, fr: string) => (lang === 'fr' ? fr : ar), [lang]);

  return (
    <AppSettingsContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        setTheme,
        toggleTheme,
        lang,
        isFr: lang === 'fr',
        setLang,
        toggleLang,
        compactLayout,
        setCompactLayout,
        soundAlerts,
        setSoundAlerts,
        tx,
      }}
    >
      {children}
    </AppSettingsContext.Provider>
  );
};

export function useAppSettings(): AppSettingsContextValue {
  const ctx = useContext(AppSettingsContext);
  if (!ctx) {
    throw new Error('useAppSettings must be used inside AppSettingsProvider');
  }
  return ctx;
}
