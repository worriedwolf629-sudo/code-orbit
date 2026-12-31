import React, { useEffect, useState, useMemo } from 'react';
import { Copy, Check, Eye, EyeOff, Maximize2, Minimize2 } from 'lucide-react';
import { CODE_PALETTE, getThemeMeta } from '../utils/codeOrbitTheme';
import { getLanguageLabel } from '../utils/syntaxHighlight';
import { normalizeLanguage } from '../utils/languageDetect';
import { getCachedTokens, highlightToTokens } from '../utils/shikiHighlighter';
import { copyToClipboard } from '../utils/clipboard';
import { getFontStack, useReadingPrefs } from '../utils/readingPrefs';
import { useAppTheme } from '../utils/appTheme';

function formatDisplayLanguage(langId) {
  const map = {
    c: 'C',
    cpp: 'C++',
    java: 'Java',
    python: 'Python',
    javascript: 'JavaScript',
    jsx: 'JSX',
    typescript: 'TypeScript',
    tsx: 'TSX',
    sql: 'SQL',
    html: 'HTML',
    css: 'CSS',
    json: 'JSON',
    bash: 'Bash',
    go: 'Go',
    rust: 'Rust',
    kotlin: 'Kotlin',
    csharp: 'C#',
    php: 'PHP',
    ruby: 'Ruby',
    xml: 'XML',
    yaml: 'YAML',
    markdown: 'Markdown',
    plaintext: 'Plain Text'
  };
  return map[langId] || getLanguageLabel(langId);
}

function renderTokenSpan(token, idx, italicComments) {
  const color = token.color || CODE_PALETTE.foreground;
  const upper = color.toUpperCase();
  const isItalic =
    italicComments &&
    ((token.fontStyle & 1) === 1 || upper === CODE_PALETTE.comments.toUpperCase());

  return (
    <span
      key={idx}
      style={{
        color,
        fontStyle: isItalic ? 'italic' : 'normal'
      }}
    >
      {token.content}
    </span>
  );
}

/**
 * Safe inline Shiki code highlight for search previews.
 * Renders pure React JSX (never dangerouslySetInnerHTML).
 */
export function InlineCodeHighlight({ code = '', language = 'plaintext' }) {
  const { prefs } = useReadingPrefs();
  const { resolved: appTheme } = useAppTheme();
  const effectiveTheme = appTheme === 'light' && prefs.theme === 'codeorbit-dark' ? 'github-light' : prefs.theme;
  const safeCode = String(code || '');
  const lang = normalizeLanguage(language);
  const [lines, setLines] = useState(() => getCachedTokens(safeCode, lang, effectiveTheme));

  useEffect(() => {
    let active = true;
    const hit = getCachedTokens(safeCode, lang, effectiveTheme);
    if (hit) {
      setLines(hit);
      return undefined;
    }
    highlightToTokens(safeCode, lang, effectiveTheme).then((res) => {
      if (active) setLines(res.lines);
    });
    return () => {
      active = false;
    };
  }, [safeCode, lang, effectiveTheme]);

  if (!lines || lines.length === 0) {
    return <span>{safeCode}</span>;
  }

  return (
    <span>
      {lines.map((lineTokens, li) => (
        <React.Fragment key={li}>
          {li > 0 ? ' ' : null}
          {lineTokens.map((t, ti) => renderTokenSpan(t, ti, prefs.italicComments))}
        </React.Fragment>
      ))}
    </span>
  );
}

/**
 * Edge-to-edge syntax-highlighted code surface using Shiki tokens and readingPrefs.
 * Renders pure React JSX with sticky non-selectable line numbers that remain visible
 * during horizontal scrolling and are never included when copying text.
 */
export function CodeSurface({
  code = '',
  language = 'plaintext',
  prefs,
  scrollRef = null,
  className = '',
  padBottom = false
}) {
  const { resolved: appTheme } = useAppTheme();
  const effectiveTheme = appTheme === 'light' && prefs.theme === 'codeorbit-dark' ? 'github-light' : prefs.theme;
  const safeCode = typeof code === 'string' ? code : String(code || '');
  const canonicalLang = normalizeLanguage(language);
  const themeMeta = getThemeMeta(effectiveTheme);
  const [activeLine, setActiveLine] = useState(null);

  const currentKey = `${effectiveTheme}::${canonicalLang}::${safeCode}`;
  const [tokenized, setTokenized] = useState(() => ({
    key: currentKey,
    lines: getCachedTokens(safeCode, canonicalLang, effectiveTheme)
  }));

  useEffect(() => {
    let active = true;
    const cached = getCachedTokens(safeCode, canonicalLang, effectiveTheme);
    if (cached) {
      setTokenized({ key: currentKey, lines: cached });
      return undefined;
    }

    highlightToTokens(safeCode, canonicalLang, effectiveTheme).then((res) => {
      if (active) {
        setTokenized({ key: currentKey, lines: res.lines });
      }
    });

    return () => {
      active = false;
    };
  }, [safeCode, canonicalLang, effectiveTheme, currentKey]);

  const lines = useMemo(() => {
    if (tokenized.key === currentKey && tokenized.lines) {
      return tokenized.lines;
    }
    return safeCode.split('\n').map((line) => [
      { content: line, color: themeMeta.isLight ? '#1F2328' : CODE_PALETTE.foreground, fontStyle: 0 }
    ]);
  }, [tokenized, currentKey, safeCode, themeMeta.isLight]);

  const gutterWidthCh = useMemo(() => Math.max(2, String(lines.length).length), [lines.length]);
  const lineHeightPx = prefs.fontSize === 12 ? 20 : Math.round(prefs.fontSize * 1.65);

  return (
    <div
      ref={scrollRef}
      className={`cv-code-scroll${prefs.wordWrap ? ' is-wrap' : ' is-nowrap'}${padBottom ? ' has-bottom-pad' : ''} ${className}`}
      style={{
        backgroundColor: themeMeta.bg,
        '--cv-theme-bg': themeMeta.bg,
        '--cv-code-font': getFontStack(prefs.fontFamily),
        '--cv-code-size': `${prefs.fontSize}px`,
        '--cv-line-height': `${lineHeightPx}px`,
        '--cv-tab-size': prefs.tabWidth,
        '--cv-gutter-ch': `${gutterWidthCh}ch`
      }}
    >
      <div className="cv-code-inner">
        {lines.map((lineTokens, lineIdx) => {
          const isCurrent = prefs.highlightCurrentLine && activeLine === lineIdx;
          return (
            <div
              key={lineIdx}
              className={`cv-code-line${prefs.showLineNumbers ? ' has-gutter' : ''}${isCurrent ? ' is-current' : ''}`}
              onClick={prefs.highlightCurrentLine ? () => setActiveLine(lineIdx) : undefined}
            >
              {prefs.showLineNumbers && (
                <span className="cv-gutter-num" aria-hidden="true">
                  {lineIdx + 1}
                </span>
              )}
              <span className="cv-line-code">
                {lineTokens.length === 0 || (lineTokens.length === 1 && lineTokens[0].content === '')
                  ? '\u200B'
                  : lineTokens.map((token, tIdx) => renderTokenSpan(token, tIdx, prefs.italicComments))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Compact card-style Shiki code block used inside RevisionView.
 * Shares the exact same theme, typography, and reading preferences as CodeDetailModal.
 */
export default function CodeBlock({
  code = '',
  language = 'plaintext',
  title = '',
  onShowToast,
  isHidden = false,
  onToggleHidden = null,
  showRecallOverlay = false
}) {
  const { prefs } = useReadingPrefs();
  const { resolved: appTheme } = useAppTheme();
  const effectiveTheme = appTheme === 'light' && prefs.theme === 'codeorbit-dark' ? 'github-light' : prefs.theme;
  const safeCode = typeof code === 'string' ? code : String(code || '');
  const canonicalLang = normalizeLanguage(language);
  const themeMeta = getThemeMeta(effectiveTheme);
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isFullscreen]);

  const handleCopy = async () => {
    const res = await copyToClipboard(safeCode);
    if (res.success) {
      setCopied(true);
      onShowToast?.('Copied code');
      setTimeout(() => setCopied(false), 1500);
    } else {
      onShowToast?.('Copy failed, select manually');
    }
  };

  return (
    <div
      className={`codeorbit-block${isFullscreen ? ' codeorbit-block-fullscreen modal-overlay' : ''}`}
      style={{
        backgroundColor: themeMeta.bg,
        borderColor: themeMeta.border
      }}
    >
      <div
        className="cv-toolbar"
        style={{
          backgroundColor: themeMeta.headerBg,
          borderBottomColor: themeMeta.border
        }}
      >
        <span className="cv-toolbar-lang">
          {formatDisplayLanguage(canonicalLang)}
          {isFullscreen && title ? ` · ${title}` : ''}
        </span>

        <div className="cv-toolbar-actions">
          {onToggleHidden && (
            <button
              type="button"
              className="cv-icon-btn"
              onClick={onToggleHidden}
              aria-label={isHidden ? 'Reveal code' : 'Hide code'}
              title={isHidden ? 'Reveal code' : 'Hide code'}
            >
              {isHidden ? <Eye size={18} /> : <EyeOff size={18} />}
            </button>
          )}
          {!isHidden && (
            <button
              type="button"
              className="cv-icon-btn"
              onClick={() => setIsFullscreen((prev) => !prev)}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen reading mode'}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          )}
          <button
            type="button"
            className={`cv-icon-btn${copied ? ' is-copied' : ''}`}
            onClick={handleCopy}
            aria-label="Copy code"
            title="Copy code"
          >
            {copied ? <Check size={18} /> : <Copy size={18} />}
          </button>
        </div>
      </div>

      {isHidden && showRecallOverlay ? (
        <div className="cv-recall-mask">
          <EyeOff size={26} color="var(--cv-accent)" />
          <p className="cv-recall-title">Code hidden for recall</p>
          <p className="cv-recall-sub">Recall the steps and complexity before revealing.</p>
          <button type="button" className="cv-recall-btn" onClick={onToggleHidden}>
            <Eye size={16} /> Reveal code
          </button>
        </div>
      ) : (
        <CodeSurface
          code={safeCode}
          language={canonicalLang}
          prefs={prefs}
          className={isFullscreen ? 'is-fullscreen-fill' : ''}
        />
      )}
    </div>
  );
}

export { formatDisplayLanguage };
