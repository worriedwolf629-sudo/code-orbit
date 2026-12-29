import { useState, useCallback, useEffect } from 'react';

const PREFS_KEY = 'codeorbit_reader_prefs_v1';
const PREFS_EVENT = 'codeorbit:reader-prefs';

export const CODE_FONT_OPTIONS = [
  {
    id: 'system',
    name: 'System Monospace',
    stack: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace'
  },
  {
    id: 'jetbrains',
    name: 'JetBrains Mono',
    stack: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  },
  {
    id: 'fira',
    name: 'Fira Code',
    stack: '"Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  },
  {
    id: 'geist',
    name: 'Geist Mono',
    stack: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  }
];

export function getDefaultFontSize() {
  if (typeof window !== 'undefined' && window.innerWidth >= 768) {
    return 14;
  }
  return 12;
}

export function getDefaultPrefs() {
  return {
    fontSize: getDefaultFontSize(),
    fontFamily: 'system',
    theme: 'codeorbit-dark',
    showLineNumbers: true,
    wordWrap: false,
    highlightCurrentLine: false,
    italicComments: true,
    tabWidth: 4
  };
}

export function getFontStack(fontId) {
  return CODE_FONT_OPTIONS.find((f) => f.id === fontId)?.stack || CODE_FONT_OPTIONS[0].stack;
}

export function loadReadingPrefs() {
  const defaults = getDefaultPrefs();
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      fontSize:
        typeof parsed.fontSize === 'number' && parsed.fontSize >= 10 && parsed.fontSize <= 24
          ? Math.round(parsed.fontSize)
          : defaults.fontSize,
      fontFamily: CODE_FONT_OPTIONS.some((f) => f.id === parsed.fontFamily)
        ? parsed.fontFamily
        : defaults.fontFamily,
      theme: typeof parsed.theme === 'string' ? parsed.theme : defaults.theme,
      showLineNumbers:
        typeof parsed.showLineNumbers === 'boolean'
          ? parsed.showLineNumbers
          : defaults.showLineNumbers,
      wordWrap: typeof parsed.wordWrap === 'boolean' ? parsed.wordWrap : defaults.wordWrap,
      highlightCurrentLine:
        typeof parsed.highlightCurrentLine === 'boolean'
          ? parsed.highlightCurrentLine
          : defaults.highlightCurrentLine,
      italicComments:
        typeof parsed.italicComments === 'boolean'
          ? parsed.italicComments
          : defaults.italicComments,
      tabWidth: parsed.tabWidth === 2 || parsed.tabWidth === 4 ? parsed.tabWidth : defaults.tabWidth
    };
  } catch {
    return defaults;
  }
}

export function saveReadingPrefs(nextPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(nextPrefs));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: nextPrefs }));
    }
  } catch {
    // Ignore storage errors (private browsing / quota)
  }
}

export function useReadingPrefs() {
  const [prefs, setPrefs] = useState(() => loadReadingPrefs());

  useEffect(() => {
    const onSync = (e) => {
      if (e.detail) {
        setPrefs(e.detail);
      } else {
        setPrefs(loadReadingPrefs());
      }
    };
    window.addEventListener(PREFS_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(PREFS_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const updatePref = useCallback((key, value) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      saveReadingPrefs(next);
      return next;
    });
  }, []);

  const resetPrefs = useCallback(() => {
    const defaults = getDefaultPrefs();
    setPrefs(defaults);
    saveReadingPrefs(defaults);
  }, []);

  return { prefs, updatePref, resetPrefs };
}
