import React, { useEffect, useRef } from 'react';
import { EditorState, Compartment, Prec } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  placeholder as cmPlaceholder
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  HighlightStyle,
  syntaxHighlighting,
  bracketMatching,
  indentOnInput
} from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { CODE_PALETTE } from '../utils/codeOrbitTheme';
import { detectLanguage, normalizeLanguage } from '../utils/languageDetect';
import { cleanPastedContent } from '../utils/clipboardClean';
import { getFontStack, useReadingPrefs } from '../utils/readingPrefs';
import { useAppTheme } from '../utils/appTheme';

const codeOrbitEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: CODE_PALETTE.background,
      color: '#EDEDED',
      fontFamily: 'var(--editor-font-family, ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace)',
      fontSize: 'var(--editor-font-size, 12px)',
      fontWeight: '400',
      lineHeight: '20px',
      letterSpacing: 'normal',
      fontFeatureSettings: 'normal',
      fontSynthesisWeight: 'none',
      fontVariationSettings: '"opsz" 12',
      WebkitFontSmoothing: 'antialiased',
      textSizeAdjust: '100%',
      borderRadius: '10px',
      border: `1px solid ${CODE_PALETTE.border}`,
      overflow: 'hidden'
    },
    '&.cm-focused': {
      outline: 'none',
      borderColor: 'var(--accent)'
    },
    '.cm-scroller': {
      fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
      fontSize: '12px',
      fontWeight: '400',
      lineHeight: '20px',
      overflow: 'auto',
      scrollbarWidth: 'thin',
      minHeight: 'var(--editor-min-height, 260px)',
      maxHeight: 'var(--editor-max-height, 460px)'
    },
    '.cm-content': {
      padding: '10px 20px 12px 20px',
      margin: '0',
      caretColor: '#EDEDED',
      tabSize: 'var(--editor-tab-size, 4)',
      letterSpacing: 'normal',
      fontFeatureSettings: 'normal',
      fontSynthesisWeight: 'none',
      fontVariationSettings: '"opsz" 12'
    },
    '.cm-line': {
      padding: '0',
      lineHeight: '20px'
    },
    '.cm-gutters': {
      backgroundColor: CODE_PALETTE.background,
      color: CODE_PALETTE.lineNumbers,
      borderRight: `1px solid ${CODE_PALETTE.border}`,
      minWidth: '38px',
      userSelect: 'none'
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 8px 0 6px',
      color: CODE_PALETTE.lineNumbers,
      fontSize: '12px',
      lineHeight: '20px'
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.03)'
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
      color: '#ABB2BF'
    },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
      backgroundColor: `${CODE_PALETTE.selection} !important`
    },
    '.cm-cursor': {
      borderLeftColor: '#E6EDF3',
      borderLeftWidth: '2px'
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(86, 182, 194, 0.2)',
      color: CODE_PALETTE.foreground,
      outline: `1px solid ${CODE_PALETTE.operators}`
    },
    '.cm-placeholder': {
      color: CODE_PALETTE.comments,
      fontStyle: 'italic'
    }
  },
  { dark: true }
);

const codeOrbitHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier, t.moduleKeyword, t.definitionKeyword], color: CODE_PALETTE.keywords },
  { tag: [t.typeName, t.standard(t.typeName)], color: CODE_PALETTE.types },
  { tag: [t.className, t.namespace], color: CODE_PALETTE.classes },
  { tag: [t.string, t.special(t.string), t.docString], color: CODE_PALETTE.strings },
  { tag: [t.number, t.integer, t.float, t.bool, t.null, t.atom, t.constant(t.name)], color: CODE_PALETTE.numbers },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: CODE_PALETTE.functions },
  { tag: [t.variableName, t.propertyName, t.definition(t.variableName)], color: CODE_PALETTE.variables },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: CODE_PALETTE.comments, fontStyle: 'italic' },
  { tag: [t.operator, t.compareOperator, t.arithmeticOperator, t.logicOperator, t.bitwiseOperator], color: CODE_PALETTE.operators },
  { tag: [t.processingInstruction, t.meta], color: CODE_PALETTE.preprocessor },
  { tag: [t.bracket, t.brace, t.squareBracket, t.paren, t.punctuation, t.separator], color: CODE_PALETTE.brackets },
  { tag: [t.self, t.tagName, t.standard(t.variableName)], color: CODE_PALETTE.standardObjects },
  { tag: [t.attributeName], color: CODE_PALETTE.numbers },
  { tag: [t.escape], color: CODE_PALETTE.types },
  { tag: [t.heading], color: CODE_PALETTE.classes }
]);

const codeOrbitLightHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier, t.moduleKeyword, t.definitionKeyword], color: '#CF222E' },
  { tag: [t.typeName, t.standard(t.typeName)], color: '#0550AE' },
  { tag: [t.className, t.namespace], color: '#953800' },
  { tag: [t.string, t.special(t.string), t.docString], color: '#0A3069' },
  { tag: [t.number, t.integer, t.float, t.bool, t.null, t.atom, t.constant(t.name)], color: '#0550AE' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: '#8250DF' },
  { tag: [t.variableName, t.propertyName, t.definition(t.variableName)], color: '#1F2328' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: '#6E7781', fontStyle: 'italic' },
  { tag: [t.operator, t.compareOperator, t.arithmeticOperator, t.logicOperator, t.bitwiseOperator], color: '#CF222E' },
  { tag: [t.processingInstruction, t.meta], color: '#CF222E' },
  { tag: [t.bracket, t.brace, t.squareBracket, t.paren, t.punctuation, t.separator], color: '#1F2328' },
  { tag: [t.self, t.tagName, t.standard(t.variableName)], color: '#116329' },
  { tag: [t.attributeName], color: '#0550AE' },
  { tag: [t.escape], color: '#0550AE' },
  { tag: [t.heading], color: '#0550AE' }
]);

async function loadLanguageExtension(language) {
  const lang = normalizeLanguage(language);
  try {
    switch (lang) {
      case 'c':
      case 'cpp': {
        const mod = await import('@codemirror/lang-cpp');
        return mod.cpp();
      }
      case 'java': {
        const mod = await import('@codemirror/lang-java');
        return mod.java();
      }
      case 'python': {
        const mod = await import('@codemirror/lang-python');
        return mod.python();
      }
      case 'javascript': {
        const mod = await import('@codemirror/lang-javascript');
        return mod.javascript();
      }
      case 'jsx': {
        const mod = await import('@codemirror/lang-javascript');
        return mod.javascript({ jsx: true });
      }
      case 'typescript': {
        const mod = await import('@codemirror/lang-javascript');
        return mod.javascript({ typescript: true });
      }
      case 'tsx': {
        const mod = await import('@codemirror/lang-javascript');
        return mod.javascript({ typescript: true, jsx: true });
      }
      case 'sql': {
        const mod = await import('@codemirror/lang-sql');
        return mod.sql();
      }
      case 'html': {
        const mod = await import('@codemirror/lang-html');
        return mod.html();
      }
      case 'css': {
        const mod = await import('@codemirror/lang-css');
        return mod.css();
      }
      case 'json': {
        const mod = await import('@codemirror/lang-json');
        return mod.json();
      }
      case 'xml': {
        const mod = await import('@codemirror/lang-xml');
        return mod.xml();
      }
      case 'markdown': {
        const mod = await import('@codemirror/lang-markdown');
        return mod.markdown();
      }
      default:
        return [];
    }
  } catch (err) {
    console.warn('CodeMirror language load fallback:', err);
    return [];
  }
}

/**
 * Real-time syntax-highlighted CodeMirror 6 editor using the exact CodeOrbit dark palette.
 * Lazy-loads language grammars locally and auto-detects language on paste.
 */
export default function CodeEditor({
  value = '',
  onChange,
  language = 'java',
  onDetectLanguage = null,
  onPasteCleaned = null,
  placeholder = '// Paste or write your code here...',
  minHeight = '240px',
  maxHeight = '440px',
  wordWrap
}) {
  const { prefs } = useReadingPrefs();
  const { resolved: appTheme } = useAppTheme();
  const effectiveWrap = wordWrap !== undefined ? wordWrap : prefs.wordWrap;
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const langCompartmentRef = useRef(new Compartment());
  const wrapCompartmentRef = useRef(new Compartment());
  const highlightCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onDetectRef = useRef(onDetectLanguage);
  const onPasteCleanedRef = useRef(onPasteCleaned);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onDetectRef.current = onDetectLanguage;
  }, [onDetectLanguage]);

  useEffect(() => {
    onPasteCleanedRef.current = onPasteCleaned;
  }, [onPasteCleaned]);

  // Mount CodeMirror once
  useEffect(() => {
    if (!hostRef.current) return undefined;

    const langCompartment = langCompartmentRef.current;
    const wrapCompartment = wrapCompartmentRef.current;
    const highlightCompartment = highlightCompartmentRef.current;

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        indentOnInput(),
        bracketMatching(),
        cmPlaceholder(placeholder),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        codeOrbitEditorTheme,
        highlightCompartment.of(
          syntaxHighlighting(appTheme === 'light' ? codeOrbitLightHighlightStyle : codeOrbitHighlightStyle)
        ),
        wrapCompartment.of(effectiveWrap ? EditorView.lineWrapping : []),
        langCompartment.of([]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current?.(update.state.doc.toString());
          }
        }),
        Prec.highest(
          EditorView.domEventHandlers({
            paste(event, view) {
              const raw = event.clipboardData?.getData('text/plain');
              if (!raw) return false;
              const cleaned = cleanPastedContent(raw, { mode: 'code' });
              const textToInsert = cleaned.changed ? cleaned.text : raw;

              if (onDetectRef.current) {
                const langHint = cleaned.fencedLanguage
                  ? normalizeLanguage(cleaned.fencedLanguage)
                  : textToInsert.trim().length >= 8
                  ? detectLanguage(textToInsert)
                  : 'plaintext';
                if (langHint && langHint !== 'plaintext') {
                  onDetectRef.current(langHint);
                }
              }

              if (cleaned.changed) {
                event.preventDefault();
                view.dispatch(view.state.replaceSelection(cleaned.text));
                onPasteCleanedRef.current?.(cleaned.reasons);
                return true;
              }
              return false;
            }
          })
        ),
        EditorView.clipboardInputFilter.of((rawText) => {
          const cleaned = cleanPastedContent(rawText, { mode: 'code' });
          if (cleaned.changed) {
            setTimeout(() => onPasteCleanedRef.current?.(cleaned.reasons), 0);
            return cleaned.text;
          }
          return rawText;
        })
      ]
    });

    const view = new EditorView({
      state,
      parent: hostRef.current
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconfigure language grammar lazily when language changes
  useEffect(() => {
    let active = true;
    loadLanguageExtension(language).then((ext) => {
      if (!active || !viewRef.current) return;
      viewRef.current.dispatch({
        effects: langCompartmentRef.current.reconfigure(ext)
      });
    });
    return () => {
      active = false;
    };
  }, [language]);

  // Reconfigure word wrap cleanly
  useEffect(() => {
    if (!viewRef.current) return;
    viewRef.current.dispatch({
      effects: wrapCompartmentRef.current.reconfigure(effectiveWrap ? EditorView.lineWrapping : [])
    });
  }, [effectiveWrap]);

  // Reconfigure syntax colors when switching Dark / Light app theme
  useEffect(() => {
    if (!viewRef.current) return;
    viewRef.current.dispatch({
      effects: highlightCompartmentRef.current.reconfigure(
        syntaxHighlighting(appTheme === 'light' ? codeOrbitLightHighlightStyle : codeOrbitHighlightStyle)
      )
    });
  }, [appTheme]);

  // Sync external value updates (e.g. Paste button or reset)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value }
      });
    }
  }, [value]);

  return (
    <div
      ref={hostRef}
      className="codeorbit-editor-host"
      style={{
        '--editor-min-height': minHeight,
        '--editor-max-height': maxHeight,
        '--editor-font-family': getFontStack(prefs.fontFamily),
        '--editor-font-size': `${prefs.fontSize}px`,
        '--editor-tab-size': prefs.tabWidth
      }}
    />
  );
}
