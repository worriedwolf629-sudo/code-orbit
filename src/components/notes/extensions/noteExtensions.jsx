import React, { useState, useEffect, useRef, createContext, useContext } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, NodeViewWrapper, NodeViewContent } from '@tiptap/react';
import CodeBlock from '@tiptap/extension-code-block';

export const NoteModeContext = createContext('read');
function useNoteEditable() {
  return useContext(NoteModeContext) === 'edit';
}
import katex from 'katex';
import DOMPurify from 'dompurify';
import {
  Copy,
  Check,
  WrapText,
  ImagePlus,
  Trash2,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  Lightbulb,
  AlertTriangle,
  Info,
  Bookmark,
  Code2,
  Eye,
  Maximize2
} from 'lucide-react';
import { highlightToTokens } from '../../../utils/shikiHighlighter';
import { normalizeLanguage } from '../../../utils/languageDetect';
import { getAttachmentObjectUrl } from '../../../utils/noteAttachments';
import { useAppTheme } from '../../../utils/appTheme';
import DarkSelect from '../../DarkSelect';

const NOTE_CODE_LANGUAGES = [
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
  { value: 'python', label: 'Python' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'sql', label: 'SQL' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'bash', label: 'Bash' },
  { value: 'json', label: 'JSON' },
  { value: 'plaintext', label: 'Plain text' }
];

function renderKatexSafe(latex, displayMode) {
  const src = String(latex || '').trim();
  if (!src) return { html: '', error: null };
  try {
    const html = katex.renderToString(src, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false
    });
    return { html, error: null };
  } catch (err) {
    return { html: '', error: err?.message || 'Invalid equation' };
  }
}

// ============================================================================
// 1. INLINE MATH ($...$ / \(...\))
// ============================================================================

function MathInlineView({ node, updateAttributes, editor }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(node.attrs.latex || '');
  const inputRef = useRef(null);
  const isEditable = useNoteEditable(editor);

  useEffect(() => {
    setDraft(node.attrs.latex || '');
  }, [node.attrs.latex]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const rendered = renderKatexSafe(editing ? draft : node.attrs.latex, false);

  const commit = () => {
    updateAttributes({ latex: draft.trim() });
    setEditing(false);
  };

  if (editing && isEditable) {
    return (
      <NodeViewWrapper as="span" className="note-math-inline-editor">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          placeholder="e.g. O(n \log n)"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.preventDefault();
              commit();
            }
          }}
          onBlur={commit}
          aria-label="Edit inline LaTeX equation"
        />
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      as="span"
      className={`note-math-inline${isEditable ? ' is-editable' : ''}`}
      onClick={() => {
        if (isEditable) setEditing(true);
      }}
      title={isEditable ? 'Click to edit equation' : node.attrs.latex}
      contentEditable={false}
    >
      {rendered.html ? (
        <span dangerouslySetInnerHTML={{ __html: rendered.html }} />
      ) : (
        <span className="note-math-fallback">{node.attrs.latex || 'equation'}</span>
      )}
    </NodeViewWrapper>
  );
}

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      latex: { default: '' }
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-math-inline]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ 'data-math-inline': HTMLAttributes.latex || '' }), HTMLAttributes.latex || ''];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathInlineView);
  }
});

// ============================================================================
// 2. DISPLAY MATH BLOCK ($$...$$ / \[...\])
// ============================================================================

function MathBlockView({ node, updateAttributes, editor, deleteNode }) {
  const isEditable = useNoteEditable(editor);
  const [editing, setEditing] = useState(!node.attrs.latex && isEditable);
  const [draft, setDraft] = useState(node.attrs.latex || '');

  useEffect(() => {
    setDraft(node.attrs.latex || '');
  }, [node.attrs.latex]);

  const rendered = renderKatexSafe(editing ? draft : node.attrs.latex, true);

  const commit = () => {
    updateAttributes({ latex: draft.trim() });
    setEditing(false);
  };

  return (
    <NodeViewWrapper className="note-math-block" contentEditable={false}>
      {editing && isEditable ? (
        <div className="note-math-block-edit">
          <div className="note-math-block-head">
            <span>LaTeX Equation</span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="note-mini-btn is-danger"
                onClick={() => deleteNode()}
                title="Delete equation"
              >
                <Trash2 size={13} />
              </button>
              <button type="button" className="note-mini-btn is-accent" onClick={commit}>
                Done
              </button>
            </div>
          </div>
          <textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. S = \frac{k \cdot n}{k + n - 1}"
            autoFocus
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                commit();
              }
            }}
          />
          <div className="note-math-preview">
            {rendered.html ? (
              <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
            ) : (
              <span className="note-math-fallback">{rendered.error || 'Equation preview'}</span>
            )}
          </div>
        </div>
      ) : (
        <div
          className={`note-math-display${isEditable ? ' is-editable' : ''}`}
          onClick={() => {
            if (isEditable) setEditing(true);
          }}
          title={isEditable ? 'Click to edit equation' : undefined}
        >
          {rendered.html ? (
            <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
          ) : (
            <code className="note-math-fallback">{node.attrs.latex || 'Empty equation'}</code>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      latex: { default: '' }
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-math-block]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-math-block': HTMLAttributes.latex || '' }), HTMLAttributes.latex || ''];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  }
});

// ============================================================================
// 3. NOTE IMAGE (IndexedDB Blob + resize + caption + tap-to-zoom lightbox)
// ============================================================================

function NoteImageView({ node, updateAttributes, editor, deleteNode, getPos }) {
  const { attachmentId, alt, caption, widthPercent = 100 } = node.attrs;
  const [objUrl, setObjUrl] = useState(null);
  const [missing, setMissing] = useState(false);
  const isEditable = useNoteEditable(editor);

  useEffect(() => {
    let alive = true;
    setMissing(false);
    if (!attachmentId) {
      setObjUrl(null);
      setMissing(true);
      return;
    }
    getAttachmentObjectUrl(attachmentId).then((url) => {
      if (!alive) return;
      if (url) {
        setObjUrl(url);
        setMissing(false);
      } else {
        setObjUrl(null);
        setMissing(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [attachmentId]);

  const handleZoom = () => {
    if (!objUrl) return;
    const handler = editor?.storage?.noteHandlers?.openLightbox;
    handler?.({ src: objUrl, caption: caption || alt || '' });
  };

  const handleReplace = () => {
    const handler = editor?.storage?.noteHandlers?.pickImageForPos;
    const pos = typeof getPos === 'function' ? getPos() : null;
    handler?.(pos, 'replace');
  };

  return (
    <NodeViewWrapper className="note-image-figure" contentEditable={false}>
      <div className="note-image-frame" style={{ width: `${Math.min(100, Math.max(35, widthPercent || 100))}%` }}>
        {objUrl ? (
          <div className="note-image-wrap">
            <img
              src={objUrl}
              alt={alt || caption || 'Note diagram'}
              onClick={handleZoom}
              loading="lazy"
            />
            {!isEditable && (
              <button
                type="button"
                className="note-image-zoom-btn"
                onClick={handleZoom}
                aria-label="Zoom image"
                title="View fullscreen"
              >
                <Maximize2 size={14} />
              </button>
            )}
          </div>
        ) : missing ? (
          <div className="note-image-missing">
            <ImagePlus size={20} color="var(--text-dim)" />
            <span>Image unavailable offline — sync or replace</span>
            {isEditable && (
              <button type="button" className="note-mini-btn is-accent" onClick={handleReplace}>
                Replace image
              </button>
            )}
          </div>
        ) : (
          <div className="note-image-missing">Loading image…</div>
        )}

        {isEditable && (
          <div className="note-image-toolbar">
            {[50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                className={`note-mini-btn${(widthPercent || 100) === pct ? ' is-active' : ''}`}
                onClick={() => updateAttributes({ widthPercent: pct })}
              >
                {pct}%
              </button>
            ))}
            <button type="button" className="note-mini-btn" onClick={handleReplace} title="Replace image">
              <RefreshCw size={12} />
            </button>
            <button type="button" className="note-mini-btn is-danger" onClick={() => deleteNode()} title="Delete image">
              <Trash2 size={12} />
            </button>
          </div>
        )}

        {isEditable ? (
          <input
            type="text"
            className="note-image-caption-input"
            value={caption || ''}
            placeholder="Add caption (optional)"
            onChange={(e) => updateAttributes({ caption: e.target.value })}
          />
        ) : caption ? (
          <figcaption className="note-image-caption">{caption}</figcaption>
        ) : null}
      </div>
    </NodeViewWrapper>
  );
}

export const NoteImage = Node.create({
  name: 'noteImage',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      attachmentId: { default: '' },
      alt: { default: '' },
      caption: { default: '' },
      widthPercent: { default: 100 }
    };
  },
  parseHTML() {
    return [{ tag: 'figure[data-note-image]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes({ 'data-note-image': HTMLAttributes.attachmentId || '' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(NoteImageView);
  }
});

// ============================================================================
// 4. DIAGRAM PLACEHOLDER (For unsupported ChatGPT canvas/SVG visuals)
// ============================================================================

function DiagramPlaceholderView({ node, editor, deleteNode, getPos }) {
  const isEditable = useNoteEditable(editor);
  const label = node.attrs.label || 'Insert diagram or paste image';

  const handleInsert = () => {
    const handler = editor?.storage?.noteHandlers?.pickImageForPos;
    const pos = typeof getPos === 'function' ? getPos() : null;
    handler?.(pos, 'replace');
  };

  const handlePaste = () => {
    const handler = editor?.storage?.noteHandlers?.pasteClipboardAtPos;
    const pos = typeof getPos === 'function' ? getPos() : null;
    handler?.(pos);
  };

  const selectSelf = (e) => {
    if (!isEditable || e.target?.closest?.('button')) return;
    const pos = typeof getPos === 'function' ? getPos() : null;
    if (typeof pos === 'number') {
      editor?.commands?.setNodeSelection(pos);
    }
  };

  return (
    <NodeViewWrapper
      className="note-diagram-placeholder"
      contentEditable={false}
      onClick={selectSelf}
    >
      <div className="note-diagram-ph-inner">
        <ImagePlus size={20} color="var(--accent)" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="note-diagram-ph-title">{label}</div>
          <div className="note-diagram-ph-sub">
            Could not copy this diagram automatically. Copy the image and click Paste image, or upload a file.
          </div>
        </div>
        {isEditable && (
          <div style={{ display: 'flex', gap: '6px', flexShrink: 0, flexWrap: 'wrap' }}>
            <button type="button" className="note-mini-btn is-accent" onClick={handlePaste}>
              Paste image
            </button>
            <button type="button" className="note-mini-btn" style={{ borderColor: 'var(--border-focus)', color: 'var(--text-primary)' }} onClick={handleInsert}>
              Upload
            </button>
            <button type="button" className="note-mini-btn is-danger" onClick={() => deleteNode()} title="Remove placeholder">
              <Trash2 size={13} />
            </button>
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}

export const DiagramPlaceholder = Node.create({
  name: 'diagramPlaceholder',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      label: { default: 'Insert diagram or paste screenshot' }
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-diagram-placeholder]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-diagram-placeholder': HTMLAttributes.label || '' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DiagramPlaceholderView);
  }
});

// ============================================================================
// 5. MERMAID DIAGRAM BLOCK (Lazy-loaded, securityLevel: 'strict')
// ============================================================================

let mermaidModPromise = null;
let mermaidLastTheme = null;
async function getMermaid(appTheme = 'dark') {
  if (!mermaidModPromise) {
    mermaidModPromise = import('mermaid').then((mod) => mod.default || mod);
  }
  const m = await mermaidModPromise;
  const target = appTheme === 'light' ? 'light' : 'dark';
  if (mermaidLastTheme !== target) {
    m.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: target === 'light' ? 'default' : 'dark',
      themeVariables:
        target === 'light'
          ? {
              background: '#FFFFFF',
              primaryColor: '#F2F4F7',
              primaryBorderColor: '#94A3B8',
              primaryTextColor: '#1F2328',
              lineColor: '#4A4D55',
              secondaryColor: '#F6F6F4',
              tertiaryColor: '#FFFFFF',
              fontFamily: 'Geist Sans, system-ui, sans-serif'
            }
          : {
              background: '#191B20',
              primaryColor: '#202227',
              primaryBorderColor: '#3A3D45',
              primaryTextColor: '#EDEDED',
              lineColor: '#A1A1AA',
              secondaryColor: '#191B20',
              tertiaryColor: '#0D0E12',
              fontFamily: 'Geist Sans, system-ui, sans-serif'
            }
    });
    mermaidLastTheme = target;
  }
  return m;
}

let mermaidSeq = 1;

function MermaidBlockView({ node, updateAttributes, editor, deleteNode }) {
  const isEditable = useNoteEditable(editor);
  const { resolved: appTheme } = useAppTheme();
  const [mode, setMode] = useState(node.attrs.source?.trim() ? 'preview' : 'source');
  const [svg, setSvg] = useState('');
  const [err, setErr] = useState('');
  const [draft, setDraft] = useState(node.attrs.source || '');

  useEffect(() => {
    setDraft(node.attrs.source || '');
  }, [node.attrs.source]);

  useEffect(() => {
    let alive = true;
    const src = (mode === 'preview' ? node.attrs.source : draft || '').trim();
    if (!src) {
      setSvg('');
      setErr('');
      return;
    }
    if (mode !== 'preview') return;
    getMermaid(appTheme)
      .then((mermaid) => mermaid.render(`co-mmd-${mermaidSeq++}`, src))
      .then(({ svg: rawSvg }) => {
        if (!alive) return;
        const safeSvg = DOMPurify.sanitize(rawSvg, {
          USE_PROFILES: { svg: true, svgFilters: true },
          FORBID_TAGS: ['script', 'foreignObject'],
          FORBID_ATTR: ['onerror', 'onload', 'onclick']
        });
        setSvg(safeSvg);
        setErr('');
      })
      .catch((e) => {
        if (!alive) return;
        setSvg('');
        setErr(e?.message || 'Could not render Mermaid diagram');
      });
    return () => {
      alive = false;
    };
  }, [node.attrs.source, mode, draft, appTheme]);

  return (
    <NodeViewWrapper className="note-mermaid-block" contentEditable={false}>
      <div className="note-block-bar">
        <span className="note-block-label">Mermaid Diagram</span>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          <button
            type="button"
            className={`note-mini-btn${mode === 'preview' ? ' is-active' : ''}`}
            onClick={() => {
              if (mode === 'source' && isEditable) updateAttributes({ source: draft });
              setMode('preview');
            }}
          >
            <Eye size={12} /> Preview
          </button>
          <button
            type="button"
            className={`note-mini-btn${mode === 'source' ? ' is-active' : ''}`}
            onClick={() => setMode('source')}
          >
            <Code2 size={12} /> Source
          </button>
          {isEditable && (
            <button type="button" className="note-mini-btn is-danger" onClick={() => deleteNode()} title="Delete diagram">
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {mode === 'source' ? (
        <textarea
          className="note-mermaid-source"
          rows={Math.max(4, (draft.split('\n').length || 4) + 1)}
          value={draft}
          readOnly={!isEditable}
          placeholder={'flowchart LR\n  Fetch --> Decode --> Execute'}
          onChange={(e) => {
            setDraft(e.target.value);
            if (isEditable) updateAttributes({ source: e.target.value });
          }}
        />
      ) : svg ? (
        <div className="note-mermaid-svg" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className="note-mermaid-err">{err || 'No diagram source yet.'}</div>
      )}
    </NodeViewWrapper>
  );
}

export const MermaidBlock = Node.create({
  name: 'mermaidBlock',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      source: { default: 'flowchart LR\n  A[Fetch] --> B[Decode] --> C[Execute]' }
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-mermaid-block]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-mermaid-block': HTMLAttributes.source || '' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MermaidBlockView);
  }
});

// ============================================================================
// 6. CALLOUT BOX (Remember / Note / Tip / Warning)
// ============================================================================

const CALLOUT_META = {
  remember: { Icon: Bookmark, defaultTitle: 'Remember' },
  tip: { Icon: Lightbulb, defaultTitle: 'Tip' },
  warning: { Icon: AlertTriangle, defaultTitle: 'Warning' },
  note: { Icon: Info, defaultTitle: 'Note' }
};

function CalloutView({ node, updateAttributes, editor, deleteNode }) {
  const variant = node.attrs.variant || 'remember';
  const meta = CALLOUT_META[variant] || CALLOUT_META.remember;
  const Icon = meta.Icon;
  const isEditable = useNoteEditable(editor);

  return (
    <NodeViewWrapper className={`note-callout is-${variant}`}>
      <div className="note-callout-head" contentEditable={false}>
        <Icon size={15} />
        {isEditable ? (
          <input
            type="text"
            className="note-callout-title-input"
            value={node.attrs.title || meta.defaultTitle}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            aria-label="Callout title"
          />
        ) : (
          <span>{node.attrs.title || meta.defaultTitle}</span>
        )}
        {isEditable && (
          <>
            <select
              className="note-callout-variant"
              value={variant}
              onChange={(e) => updateAttributes({ variant: e.target.value })}
              aria-label="Callout style"
            >
              <option value="remember">Remember</option>
              <option value="note">Note</option>
              <option value="tip">Tip</option>
              <option value="warning">Warning</option>
            </select>
            <button
              type="button"
              className="note-mini-btn is-danger"
              onClick={() => deleteNode()}
              title="Delete callout"
              aria-label="Delete callout"
            >
              <Trash2 size={13} />
            </button>
          </>
        )}
      </div>
      <NodeViewContent className="note-callout-body" />
    </NodeViewWrapper>
  );
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      variant: { default: 'remember' },
      title: { default: 'Remember' }
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': HTMLAttributes.variant || 'remember' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  }
});

// ============================================================================
// 7. COLLAPSIBLE TOGGLE SECTION
// ============================================================================

function ToggleSectionView({ node, updateAttributes, editor, deleteNode }) {
  const open = Boolean(node.attrs.open);
  const isEditable = useNoteEditable(editor);

  return (
    <NodeViewWrapper className={`note-toggle${open ? ' is-open' : ''}`}>
      <div className="note-toggle-head" contentEditable={false}>
        <button
          type="button"
          className="note-toggle-btn"
          onClick={() => updateAttributes({ open: !open })}
          aria-expanded={open}
          aria-label={open ? 'Collapse section' : 'Expand section'}
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {isEditable ? (
          <input
            type="text"
            className="note-toggle-title-input"
            value={node.attrs.title || ''}
            placeholder="Collapsible heading…"
            onChange={(e) => updateAttributes({ title: e.target.value })}
          />
        ) : (
          <button
            type="button"
            className="note-toggle-title-text"
            onClick={() => updateAttributes({ open: !open })}
          >
            {node.attrs.title || 'Details'}
          </button>
        )}
        {isEditable && (
          <button
            type="button"
            className="note-mini-btn is-danger"
            onClick={() => deleteNode()}
            title="Delete section"
            aria-label="Delete toggle section"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
      <div className="note-toggle-body" style={{ display: open ? 'block' : 'none' }}>
        <NodeViewContent />
      </div>
    </NodeViewWrapper>
  );
}

export const ToggleSection = Node.create({
  name: 'toggleSection',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      title: { default: 'Details' },
      open: { default: true }
    };
  },
  parseHTML() {
    return [{ tag: 'details[data-toggle-section]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['details', mergeAttributes(HTMLAttributes, { 'data-toggle-section': '' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ToggleSectionView);
  }
});

// ============================================================================
// 8. SYNTAX-HIGHLIGHTED CODE BLOCK (Reuses Shiki + ChatGPT monospace exact)
// ============================================================================

function NoteCodeBlockView({ node, updateAttributes, editor, deleteNode }) {
  const isEditable = useNoteEditable(editor);
  const { resolved: appTheme } = useAppTheme();
  const shikiTheme = appTheme === 'light' ? 'github-light' : 'codeorbit-dark';
  const lang = normalizeLanguage(node.attrs.language || 'plaintext');
  const codeText = node.textContent || '';
  const [wrap, setWrap] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lines, setLines] = useState(null);

  useEffect(() => {
    if (isEditable) return;
    let alive = true;
    highlightToTokens(codeText, lang, shikiTheme).then((res) => {
      if (alive) setLines(res.lines);
    });
    return () => {
      alive = false;
    };
  }, [codeText, lang, isEditable, shikiTheme]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const langOptions = NOTE_CODE_LANGUAGES;

  return (
    <NodeViewWrapper className="note-code-block">
      <div className="note-code-head" contentEditable={false}>
        {isEditable ? (
          <div style={{ minWidth: '115px' }}>
            <DarkSelect
              compact
              ariaLabel="Code block language"
              value={lang}
              onChange={(val) => updateAttributes({ language: val })}
              options={langOptions}
            />
          </div>
        ) : (
          <span className="note-code-lang">{lang}</span>
        )}
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          <button
            type="button"
            className={`note-mini-btn${wrap ? ' is-active' : ''}`}
            onClick={() => setWrap((w) => !w)}
            title="Toggle word wrap"
          >
            <WrapText size={13} />
          </button>
          <button type="button" className="note-mini-btn" onClick={handleCopy} title="Copy code">
            {copied ? <Check size={13} color="var(--accent)" /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {isEditable && (
            <button
              type="button"
              className="note-mini-btn is-danger"
              onClick={() => deleteNode()}
              title="Delete code block"
              aria-label="Delete code block"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      <pre
        className={`note-code-pre${wrap ? ' is-wrap' : ''}`}
        style={isEditable ? undefined : { display: 'none' }}
      >
        <NodeViewContent as="code" />
      </pre>
      {!isEditable && (
        <pre className={`note-code-pre${wrap ? ' is-wrap' : ''}`} contentEditable={false}>
          <code>
            {lines
              ? lines.map((lineTokens, li) => (
                  <span key={li} className="note-code-line">
                    {lineTokens.length > 0
                      ? lineTokens.map((tk, ti) => (
                          <span
                            key={ti}
                            style={{
                              color: tk.color,
                              fontStyle: (tk.fontStyle & 1) !== 0 ? 'italic' : 'normal'
                            }}
                          >
                            {tk.content}
                          </span>
                        ))
                      : ' '}
                  </span>
                ))
              : codeText.split('\n').map((ln, li) => (
                  <span key={li} className="note-code-line">
                    {ln || ' '}
                  </span>
                ))}
          </code>
        </pre>
      )}
    </NodeViewWrapper>
  );
}

export const NoteCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(NoteCodeBlockView);
  }
});
