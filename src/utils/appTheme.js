import { useState, useEffect, useCallback } from 'react';

const THEME_KEY = 'codeorbit_app_theme_v1';
const THEME_EVENT = 'codeorbit:app-theme';

export const APP_THEME_OPTIONS = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'system', label: 'System' }
];

export function getSavedAppTheme() {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'dark' || val === 'light' || val === 'system') return val;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

export function resolveAppTheme(mode = getSavedAppTheme()) {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function getResolvedAppTheme() {
  return resolveAppTheme(getSavedAppTheme());
}

export function applyAppTheme(mode = getSavedAppTheme()) {
  const resolved = resolveAppTheme(mode);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolved === 'light' ? '#FFFFFF' : '#0D0E12');
    }
  }
  if (typeof window !== 'undefined') {
    // Notify Android native shell to flip status/navigation bars cleanly
    try {
      window.AndroidTheme?.setLightBars?.(resolved === 'light');
    } catch {
      // ignore
    }
    // Notify GNOME GTK4 / WebKitGTK desktop shell to flip window color scheme
    try {
      window.webkit?.messageHandlers?.codeorbitTheme?.postMessage?.(resolved);
    } catch {
      // ignore
    }
  }
  return resolved;
}

export function setAppTheme(mode) {
  const next = mode === 'light' || mode === 'system' ? mode : 'dark';
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // ignore
  }
  const resolved = applyAppTheme(next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { mode: next, resolved } }));
  }
  return { mode: next, resolved };
}

let initialized = false;
export function initAppTheme() {
  const mode = getSavedAppTheme();
  applyAppTheme(mode);
  if (initialized || typeof window === 'undefined' || !window.matchMedia) return;
  initialized = true;
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const onSystemChange = () => {
    const currentMode = getSavedAppTheme();
    if (currentMode === 'system') {
      const resolved = applyAppTheme('system');
      window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { mode: 'system', resolved } }));
    }
  };
  mq.addEventListener?.('change', onSystemChange);
}

export function useAppTheme() {
  const [state, setState] = useState(() => {
    const mode = getSavedAppTheme();
    return { mode, resolved: resolveAppTheme(mode) };
  });

  useEffect(() => {
    const onTheme = (e) => {
      if (e.detail?.resolved) {
        setState(e.detail);
      } else {
        const mode = getSavedAppTheme();
        setState({ mode, resolved: resolveAppTheme(mode) });
      }
    };
    window.addEventListener(THEME_EVENT, onTheme);
    window.addEventListener('storage', onTheme);
    return () => {
      window.removeEventListener(THEME_EVENT, onTheme);
      window.removeEventListener('storage', onTheme);
    };
  }, []);

  const updateTheme = useCallback((nextMode) => {
    setState(setAppTheme(nextMode));
  }, []);

  return { mode: state.mode, resolved: state.resolved, setTheme: updateTheme };
}
