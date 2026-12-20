import { useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'dark' | 'light';
export type FontSizePreference = 'normal' | 'large' | 'xlarge';

const THEME_KEY = 'riverscrap_theme';
const FONT_SIZE_KEY = 'riverscrap_font_size';

function resolveTheme(pref: ThemePreference): 'dark' | 'light' {
  if (pref === 'dark' || pref === 'light') return pref;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

export function usePreferences() {
  const [theme, setThemeState] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'dark';
  });

  const [fontSize, setFontSizeState] = useState<FontSizePreference>(() => {
    const saved = localStorage.getItem(FONT_SIZE_KEY);
    return saved === 'normal' || saved === 'large' || saved === 'xlarge' ? saved : 'normal';
  });

  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>(() => resolveTheme(theme));

  useEffect(() => {
    const apply = () => {
      const next = resolveTheme(theme);
      setResolvedTheme(next);
      document.documentElement.dataset.theme = next;
      const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.content = next === 'light' ? '#f8fafc' : '#0f172a';
      }
    };

    apply();

    if (theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: light)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.fontSize = fontSize;
  }, [fontSize]);

  const setTheme = (next: ThemePreference) => {
    setThemeState(next);
    localStorage.setItem(THEME_KEY, next);
  };

  const setFontSize = (next: FontSizePreference) => {
    setFontSizeState(next);
    localStorage.setItem(FONT_SIZE_KEY, next);
  };

  const cycleFontSize = () => {
    const order: FontSizePreference[] = ['normal', 'large', 'xlarge'];
    const idx = order.indexOf(fontSize);
    setFontSize(order[(idx + 1) % order.length]);
  };

  return {
    theme,
    resolvedTheme,
    setTheme,
    fontSize,
    setFontSize,
    cycleFontSize,
  };
}
