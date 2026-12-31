import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import { CODE_PALETTE, codeOrbitShikiTheme } from './codeOrbitTheme';
import { normalizeLanguage } from './languageDetect';

const LANG_LOADERS = {
  c: () => import('@shikijs/langs/c'),
  cpp: () => import('@shikijs/langs/cpp'),
  java: () => import('@shikijs/langs/java'),
  python: () => import('@shikijs/langs/python'),
  javascript: () => import('@shikijs/langs/javascript'),
  jsx: () => import('@shikijs/langs/jsx'),
  typescript: () => import('@shikijs/langs/typescript'),
  tsx: () => import('@shikijs/langs/tsx'),
  sql: () => import('@shikijs/langs/sql'),
  html: () => import('@shikijs/langs/html'),
  css: () => import('@shikijs/langs/css'),
  json: () => import('@shikijs/langs/json'),
  bash: () => import('@shikijs/langs/bash'),
  go: () => import('@shikijs/langs/go'),
  rust: () => import('@shikijs/langs/rust'),
  kotlin: () => import('@shikijs/langs/kotlin'),
  csharp: () => import('@shikijs/langs/csharp'),
  php: () => import('@shikijs/langs/php'),
  ruby: () => import('@shikijs/langs/ruby'),
  xml: () => import('@shikijs/langs/xml'),
  yaml: () => import('@shikijs/langs/yaml'),
  markdown: () => import('@shikijs/langs/markdown')
};

const THEME_LOADERS = {
  'github-light': () => import('@shikijs/themes/github-light'),
  'github-dark': () => import('@shikijs/themes/github-dark'),
  'one-dark-pro': () => import('@shikijs/themes/one-dark-pro'),
  dracula: () => import('@shikijs/themes/dracula'),
  'tokyo-night': () => import('@shikijs/themes/tokyo-night'),
  'catppuccin-mocha': () => import('@shikijs/themes/catppuccin-mocha')
};

const MAX_CACHE_ENTRIES = 200;
const tokenCache = new Map();
let highlighterPromise = null;
const loadedLangs = new Set();
const loadedThemes = new Set(['codeorbit-dark']);
const loadingLangPromises = new Map();
const loadingThemePromises = new Map();

function buildPlainTokens(code) {
  const safeCode = typeof code === 'string' ? code : String(code || '');
  return safeCode.split('\n').map((line) => [
    {
      content: line,
      color: CODE_PALETTE.foreground,
      fontStyle: 0
    }
  ]);
}

function resolveThemeName(themeId) {
  if (!themeId || themeId === 'codeorbit-dark') return 'codeorbit-dark';
  return THEME_LOADERS[themeId] ? themeId : 'codeorbit-dark';
}

function getCacheKey(theme, lang, code) {
  return `${theme}::${lang}::${code}`;
}

function touchCache(key, value) {
  if (tokenCache.has(key)) tokenCache.delete(key);
  tokenCache.set(key, value);
  if (tokenCache.size > MAX_CACHE_ENTRIES) {
    tokenCache.delete(tokenCache.keys().next().value);
  }
}

async function getHighlighter() {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      themes: [codeOrbitShikiTheme],
      langs: [],
      engine: createJavaScriptRegexEngine({ forgiving: true })
    });
  }
  return highlighterPromise;
}

async function ensureLanguageLoaded(highlighter, lang) {
  if (lang === 'plaintext' || loadedLangs.has(lang)) return lang;
  const loader = LANG_LOADERS[lang];
  if (!loader) return 'plaintext';

  if (!loadingLangPromises.has(lang)) {
    const promise = loader()
      .then((mod) => highlighter.loadLanguage(mod.default ?? mod))
      .then(() => loadedLangs.add(lang))
      .finally(() => loadingLangPromises.delete(lang));
    loadingLangPromises.set(lang, promise);
  }
  await loadingLangPromises.get(lang);
  return lang;
}

async function ensureThemeLoaded(highlighter, themeId) {
  const resolved = resolveThemeName(themeId);
  if (loadedThemes.has(resolved)) return resolved;
  const loader = THEME_LOADERS[resolved];
  if (!loader) return 'codeorbit-dark';

  if (!loadingThemePromises.has(resolved)) {
    const promise = loader()
      .then((mod) => highlighter.loadTheme(mod.default ?? mod))
      .then(() => loadedThemes.add(resolved))
      .finally(() => loadingThemePromises.delete(resolved));
    loadingThemePromises.set(resolved, promise);
  }
  await loadingThemePromises.get(resolved);
  return resolved;
}

export function getCachedTokens(code, language = 'plaintext', themeId = 'codeorbit-dark') {
  const safeCode = typeof code === 'string' ? code : String(code || '');
  const lang = normalizeLanguage(language);
  const theme = resolveThemeName(themeId);
  if (lang === 'plaintext' || !safeCode) {
    return buildPlainTokens(safeCode);
  }
  const key = getCacheKey(theme, lang, safeCode);
  const hit = tokenCache.get(key);
  if (hit) {
    touchCache(key, hit);
    return hit;
  }
  return null;
}

export async function highlightToTokens(code, language = 'plaintext', themeId = 'codeorbit-dark') {
  const safeCode = typeof code === 'string' ? code : String(code || '');
  const lang = normalizeLanguage(language);
  const theme = resolveThemeName(themeId);

  if (lang === 'plaintext' || !safeCode) {
    return { lang: 'plaintext', theme, lines: buildPlainTokens(safeCode), cached: true };
  }

  const key = getCacheKey(theme, lang, safeCode);
  const existing = tokenCache.get(key);
  if (existing) {
    touchCache(key, existing);
    return { lang, theme, lines: existing, cached: true };
  }

  try {
    const highlighter = await getHighlighter();
    const [resolvedLang, resolvedTheme] = await Promise.all([
      ensureLanguageLoaded(highlighter, lang),
      ensureThemeLoaded(highlighter, theme)
    ]);
    if (resolvedLang === 'plaintext') {
      return { lang: 'plaintext', theme: resolvedTheme, lines: buildPlainTokens(safeCode), cached: false };
    }

    const result = highlighter.codeToTokens(safeCode, {
      lang: resolvedLang,
      theme: resolvedTheme
    });

    const lines = result.tokens.map((lineTokens) =>
      lineTokens.map((t) => ({
        content: t.content,
        color: t.color || CODE_PALETTE.foreground,
        fontStyle: t.fontStyle || 0
      }))
    );

    touchCache(key, lines);
    return { lang: resolvedLang, theme: resolvedTheme, lines, cached: false };
  } catch (err) {
    console.warn('Shiki highlight failed, falling back to plain text:', err);
    return { lang: 'plaintext', theme: 'codeorbit-dark', lines: buildPlainTokens(safeCode), cached: false };
  }
}

export function clearHighlightCache() {
  tokenCache.clear();
}

export function getHighlightCacheStats() {
  return {
    size: tokenCache.size,
    loadedLanguages: Array.from(loadedLangs),
    loadedThemes: Array.from(loadedThemes)
  };
}
