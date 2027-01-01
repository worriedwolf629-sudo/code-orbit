import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense, lazy } from 'react';
import {
  ArrowLeft,
  Star,
  MoreVertical,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Pencil,
  Eye,
  EyeOff,
  Save,
  Trash2,
  Download,
  Share2,
  CopyPlus,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  XCircle,
  MinusCircle,
  MessageSquare
} from 'lucide-react';
import { SUPPORTED_LANGUAGES, getLanguageLabel } from '../utils/syntaxHighlight';
import { normalizeLanguage } from '../utils/languageDetect';
import { checkSnippetSize, validateOrRepairSnippet } from '../utils/schema';
import { copyToClipboard } from '../utils/clipboard';
import { getThemeMeta } from '../utils/codeOrbitTheme';
import { useReadingPrefs } from '../utils/readingPrefs';
import { useAppTheme } from '../utils/appTheme';
import { CHATGPT_ACTIONS, openInChatGpt } from '../utils/chatgptLink';
import { applyRecallResult, getSnippetRecallCounts } from '../utils/recallStats';
import { CodeSurface, formatDisplayLanguage } from './CodeBlock';
import ReadingSettingsSheet from './ReadingSettingsSheet';
import CodeEditor from './CodeEditor';
import DarkSelect from './DarkSelect';
import { extractFullNoteTextFromDoc } from '../utils/noteSchema';
import { plainTextToTiptapNodes } from '../utils/notePaste';
import '../notes.css';

const RichNoteEditor = lazy(() => import('./notes/NoteEditor'));

function buildSnippetVirtualNote(snippet) {
  let contentJson = snippet?.notes_json;
  if (!contentJson || typeof contentJson !== 'object' || contentJson.type !== 'doc') {
    const rawText = String(snippet?.notes || '').trim();
    const nodes = rawText ? plainTextToTiptapNodes(rawText) : [];
    contentJson = {
      type: 'doc',
      content: nodes.length ? nodes : [{ type: 'paragraph' }]
    };
  }
  return {
    id: `snippet-${snippet.id}`,
    title: snippet.title || 'Snippet Notes',
    contentJson,
    is_starred: Boolean(snippet.is_starred),
    is_pinned: false,
    updated_at: snippet.updated_at || new Date().toISOString()
  };
}

function hasSnippetNotes(snippet) {
  if (snippet?.notes && snippet.notes.trim().length > 0) return true;
  const content = snippet?.notes_json?.content;
  if (!Array.isArray(content) || content.length === 0) return false;
  return content.some((node) => {
    if (!node) return false;
    if (node.type !== 'paragraph') return true;
    return Array.isArray(node.content) && node.content.length > 0;
  });
}

function isRichNotesDoc(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.content)) return false;
  for (const node of doc.content) {
    if (!node) continue;
    if (node.type !== 'paragraph') return true;
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        if (!child) continue;
        if (child.type !== 'text' && child.type !== 'hardBreak') return true;
        if (Array.isArray(child.marks) && child.marks.length > 0) return true;
      }
    }
  }
  return false;
}

function formatLastReviewed(iso) {
  if (!iso) return 'Not reviewed yet';
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  } catch {
    return 'Recently';
  }
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return String(iso);
  }
}

export default function CodeDetailModal({
  snippet,
  subject,
  onClose,
  onUpdateSnippet,
  onDeleteSnippet,
  onDuplicateSnippet,
  onShowToast
}) {
  const { prefs, updatePref, resetPrefs } = useReadingPrefs();
  const { resolved: appTheme } = useAppTheme();

  const [activeTab, setActiveTab] = useState('code'); // 'code' | 'notes' | 'details'
  const [notesStartMode, setNotesStartMode] = useState('read'); // 'read' | 'edit'
  const [notesSyncRev, setNotesSyncRev] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [isCodeHidden, setIsCodeHidden] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manualLangOverride, setManualLangOverride] = useState(true);
  const [detectedBadge, setDetectedBadge] = useState('');

  // Edit form state
  const [editTitle, setEditTitle] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editLanguage, setEditLanguage] = useState('java');
  const [editNotes, setEditNotes] = useState('');
  const [editSerial, setEditSerial] = useState(1);
  const [editChapter, setEditChapter] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editTimeComplexity, setEditTimeComplexity] = useState('');
  const [editSpaceComplexity, setEditSpaceComplexity] = useState('');
  const [editCommonMistake, setEditCommonMistake] = useState('');

  // Refs for scroll preservation across tabs & focus mode, plus outside menu click
  const mainScrollRef = useRef(null);
  const codeHorizRef = useRef(null);
  const focusHorizRef = useRef(null);
  const menuRef = useRef(null);
  const tabScrollPosRef = useRef({ code: 0, notes: 0, details: 0 });
  const savedFocusScrollRef = useRef({ top: 0, left: 0 });

  useEffect(() => {
    if (snippet) {
      setEditTitle(snippet.title || '');
      setEditCode(snippet.code || '');
      setEditLanguage(normalizeLanguage(snippet.language || 'java'));
      setEditNotes(snippet.notes || '');
      setEditSerial(snippet.serialNumber || 1);
      setEditChapter(snippet.chapter || '');
      setEditTags(Array.isArray(snippet.tags) ? snippet.tags.join(', ') : '');
      setEditTimeComplexity(snippet.time_complexity || '');
      setEditSpaceComplexity(snippet.space_complexity || '');
      setEditCommonMistake(snippet.common_mistake || '');
      setActiveTab('code');
      setNotesStartMode('read');
      setIsEditing(false);
      setIsCodeHidden(false);
      setIsFocusMode(false);
      setIsSettingsOpen(false);
      setIsMenuOpen(false);
      setShowDeleteConfirm(false);
      setManualLangOverride(true);
      setDetectedBadge('');
      tabScrollPosRef.current = { code: 0, notes: 0, details: 0 };
    }
  }, [snippet?.id]);

  // Close overflow menu on outside tap
  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [isMenuOpen]);

  // Back / Escape order: Settings -> Menu -> Focus mode -> Edit -> Close snippet
  useEffect(() => {
    const handleKey = (e) => {
      if (e.key !== 'Escape') return;
      if (isSettingsOpen) {
        setIsSettingsOpen(false);
      } else if (isMenuOpen) {
        setIsMenuOpen(false);
      } else if (isFocusMode) {
        exitFocusMode();
      } else if (isEditing) {
        setIsEditing(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  const normLang = normalizeLanguage(snippet?.language || 'java');
  const langDisplay = formatDisplayLanguage(normLang);
  const effectiveTheme =
    appTheme === 'light' && prefs.theme === 'codeorbit-dark' ? 'github-light' : prefs.theme;
  const themeMeta = getThemeMeta(effectiveTheme);
  const lineCount = useMemo(() => (snippet?.code || '').split('\n').length, [snippet?.code]);

  // Build single crisp metadata row without truncating or mutating stored data
  const metaLine = useMemo(() => {
    if (!snippet) return '';
    const parts = [];
    if (snippet.time_complexity) parts.push(`Time ${snippet.time_complexity}`);
    if (snippet.space_complexity) parts.push(`Space ${snippet.space_complexity}`);
    if (parts.length === 0) {
      parts.push(langDisplay);
      parts.push(`${lineCount} ${lineCount === 1 ? 'line' : 'lines'}`);
    }
    return parts.join(' · ');
  }, [snippet, langDisplay, lineCount]);

  const snippetVirtualNote = useMemo(
    () => (snippet ? buildSnippetVirtualNote(snippet) : null),
    [snippet]
  );

  const handleSaveRichSnippetNote = useCallback(
    async (updatedNote) => {
      if (!snippet) return;
      const docJson = updatedNote.contentJson;
      const fullText = extractFullNoteTextFromDoc(docJson);
      const updated = validateOrRepairSnippet(
        {
          ...snippet,
          notes: fullText,
          notes_json: docJson,
          updated_at: new Date().toISOString()
        },
        snippet.subjectId
      );
      setEditNotes(fullText);
      await onUpdateSnippet(updated, { silent: true });
    },
    [snippet, onUpdateSnippet]
  );

  if (!snippet) return null;

  const editSizeCheck = checkSnippetSize(editCode);
  const paddedSerial = String(snippet.serialNumber || 1).padStart(2, '0');

  const handleCopy = async () => {
    // Always copies the complete original plain-text source code (no line numbers or HTML)
    const res = await copyToClipboard(snippet.code || '');
    if (res.success) {
      setCopied(true);
      onShowToast?.('Copied code');
      setTimeout(() => setCopied(false), 1500);
    } else {
      onShowToast?.('Copy failed, select manually');
    }
  };

  const handleToggleStar = () => {
    const updated = {
      ...snippet,
      is_starred: !snippet.is_starred,
      updated_at: new Date().toISOString()
    };
    onUpdateSnippet(updated);
    onShowToast?.(updated.is_starred ? 'Bookmarked' : 'Bookmark removed');
  };

  const handleOpenEdit = () => {
    setIsMenuOpen(false);
    setManualLangOverride(false);
    setIsEditing(true);
  };

  const handleShare = async () => {
    setIsMenuOpen(false);
    const shareText = `${snippet.title}\n\n${snippet.code || ''}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: snippet.title, text: shareText });
        return;
      } catch {
        // User cancelled or share unavailable — fall through to copy
      }
    }
    const res = await copyToClipboard(shareText);
    onShowToast?.(res.success ? 'Copied snippet for sharing' : 'Share unavailable');
  };

  const handleDuplicate = () => {
    setIsMenuOpen(false);
    if (!onDuplicateSnippet) {
      onShowToast?.('Duplicate unavailable');
      return;
    }
    const now = new Date().toISOString();
    const copy = validateOrRepairSnippet(
      {
        ...snippet,
        id: `snip-${Date.now()}`,
        title: `${snippet.title} (Copy)`,
        serialNumber: (snippet.serialNumber || 1) + 1,
        created_at: now,
        updated_at: now
      },
      snippet.subjectId
    );
    onDuplicateSnippet(copy);
    onShowToast?.('Snippet duplicated');
  };

  const handleDownloadFile = () => {
    setIsMenuOpen(false);
    const extMap = {
      c: 'c', cpp: 'cpp', java: 'java', python: 'py',
      javascript: 'js', jsx: 'jsx', typescript: 'ts', tsx: 'tsx',
      sql: 'sql', html: 'html', css: 'css', json: 'json',
      bash: 'sh', go: 'go', rust: 'rs', kotlin: 'kt',
      csharp: 'cs', php: 'php', ruby: 'rb', xml: 'xml',
      yaml: 'yml', markdown: 'md', plaintext: 'txt'
    };
    const ext = extMap[normLang] || 'txt';
    const safeName = (snippet.title || 'snippet').toLowerCase().replace(/[^a-z0-9]/gi, '_') || 'snippet';
    const filename = `${safeName}.${ext}`;

    const blob = new Blob([snippet.code || ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast?.(`Downloaded ${filename}`);
  };

  const handleLanguageDetected = (detected) => {
    if (!manualLangOverride && detected && detected !== editLanguage) {
      setEditLanguage(detected);
      setDetectedBadge(`Auto: ${getLanguageLabel(detected)}`);
      onShowToast?.(`Auto-detected ${getLanguageLabel(detected)}`);
    }
  };

  const handleSave = () => {
    if (!editTitle.trim()) {
      onShowToast?.('Title is required');
      return;
    }
    if (!editCode.trim()) {
      onShowToast?.('Code is required');
      return;
    }
    if (!editSizeCheck.ok && !window.confirm(`${editSizeCheck.warning}\n\nSave anyway?`)) {
      return;
    }

    const parsedTags = editTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const hasRich = isRichNotesDoc(snippet.notes_json);
    const notesChanged = !hasRich && editNotes.trim() !== (snippet.notes || '').trim();

    const updated = validateOrRepairSnippet(
      {
        ...snippet,
        title: editTitle.trim(),
        code: editCode,
        language: normalizeLanguage(editLanguage),
        notes: hasRich ? snippet.notes || '' : editNotes.trim(),
        notes_json: hasRich ? snippet.notes_json : notesChanged ? null : snippet.notes_json || null,
        chapter: editChapter.trim(),
        serialNumber: parseInt(editSerial, 10) || snippet.serialNumber,
        tags: parsedTags,
        time_complexity: editTimeComplexity.trim(),
        space_complexity: editSpaceComplexity.trim(),
        common_mistake: editCommonMistake.trim(),
        updated_at: new Date().toISOString()
      },
      snippet.subjectId
    );
    onUpdateSnippet(updated);
    if (!hasRich && notesChanged) {
      setNotesSyncRev((r) => r + 1);
    }
    setIsEditing(false);
    setDetectedBadge('');
    onShowToast?.('Saved');
  };

  const handleRecallResult = (result) => {
    const updated = applyRecallResult(snippet, result);
    onUpdateSnippet(updated);
    onShowToast?.(
      result === 'knew'
        ? 'Marked as Remembered'
        : result === 'partial'
        ? 'Marked as Partial'
        : 'Marked as Forgot'
    );
  };

  const handleTabSwitch = (nextTab) => {
    if (nextTab === activeTab) return;
    if (nextTab !== 'notes') setNotesStartMode('read');
    if (mainScrollRef.current) {
      tabScrollPosRef.current[activeTab] = mainScrollRef.current.scrollTop;
    }
    setActiveTab(nextTab);
    requestAnimationFrame(() => {
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = tabScrollPosRef.current[nextTab] || 0;
      }
    });
  };

  const enterFocusMode = () => {
    savedFocusScrollRef.current = {
      top: mainScrollRef.current?.scrollTop || 0,
      left: codeHorizRef.current?.scrollLeft || 0
    };
    setIsFocusMode(true);
    requestAnimationFrame(() => {
      if (focusHorizRef.current) {
        focusHorizRef.current.scrollTop = savedFocusScrollRef.current.top;
        focusHorizRef.current.scrollLeft = savedFocusScrollRef.current.left;
      }
    });
  };

  const exitFocusMode = () => {
    const top = focusHorizRef.current?.scrollTop ?? savedFocusScrollRef.current.top;
    const left = focusHorizRef.current?.scrollLeft ?? savedFocusScrollRef.current.left;
    setIsFocusMode(false);
    requestAnimationFrame(() => {
      if (mainScrollRef.current) mainScrollRef.current.scrollTop = top;
      if (codeHorizRef.current) codeHorizRef.current.scrollLeft = left;
    });
  };

  const handleTestRecallClick = () => {
    if (activeTab !== 'code') {
      handleTabSwitch('code');
      setIsCodeHidden(true);
      return;
    }
    setIsCodeHidden((prev) => !prev);
  };

  const editInputStyle = {
    width: '100%',
    minHeight: '44px',
    padding: '10px 12px',
    background: 'var(--bg-surface)',
    border: '1px solid var(--border)',
    borderRadius: '10px',
    color: 'var(--text-primary)',
    fontSize: '14px'
  };

  const editLabelStyle = {
    display: 'block',
    fontSize: '11.5px',
    fontWeight: 600,
    color: 'var(--text-dim)',
    marginBottom: '6px',
    textTransform: 'uppercase',
    letterSpacing: '0.04em'
  };

  // Dedicated Distraction-Free Focus Mode
  if (isFocusMode) {
    return (
      <div
        className="cv-focus-root modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={`${snippet.title} fullscreen`}
        style={{ backgroundColor: themeMeta.bg }}
      >
        <div
          className="cv-toolbar cv-focus-toolbar"
          style={{
            backgroundColor: themeMeta.headerBg,
            borderBottomColor: themeMeta.border
          }}
        >
          <div className="cv-focus-left">
            <button
              type="button"
              className="cv-icon-btn"
              onClick={exitFocusMode}
              aria-label="Exit fullscreen"
              title="Exit fullscreen"
            >
              <Minimize2 size={18} />
            </button>
            <span className="cv-toolbar-lang">{langDisplay}</span>
          </div>

          <div className="cv-toolbar-actions">
            <button
              type="button"
              className="cv-aa-btn"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Reading settings"
              title="Reading settings"
            >
              Aa
            </button>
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

        <CodeSurface
          code={snippet.code || ''}
          language={normLang}
          prefs={prefs}
          scrollRef={focusHorizRef}
          className="cv-focus-scroll"
        />

        <ReadingSettingsSheet
          open={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          prefs={prefs}
          updatePref={updatePref}
          resetPrefs={resetPrefs}
        />
      </div>
    );
  }

  return (
    <div
      className="cv-root modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={snippet.title || 'Code snippet'}
    >
      {/* Minimal Top Navigation Bar */}
      <header className="cv-topnav">
        <div className="cv-topnav-inner">
          {isEditing ? (
            <>
              <button
                type="button"
                className="cv-nav-back"
                onClick={() => setIsEditing(false)}
                aria-label="Cancel editing"
              >
                <ArrowLeft size={21} />
                <span>Cancel</span>
              </button>

              <button type="button" className="cv-save-btn" onClick={handleSave}>
                <Save size={15} />
                <span>Save</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="cv-nav-back"
                onClick={onClose}
                aria-label={`Back to ${subject?.name || 'list'}`}
              >
                <ArrowLeft size={21} />
                <span className="cv-breadcrumb">
                  <span className="cv-breadcrumb-subject">{subject?.name || 'Vault'}</span>
                  <span className="cv-breadcrumb-slash"> / </span>
                  <span className="cv-breadcrumb-serial">{paddedSerial}</span>
                </span>
              </button>

              <div className="cv-nav-right">
                <button
                  type="button"
                  className={`cv-nav-icon${snippet.is_starred ? ' is-starred' : ''}`}
                  onClick={handleToggleStar}
                  aria-label={snippet.is_starred ? 'Remove bookmark' : 'Bookmark snippet'}
                  title={snippet.is_starred ? 'Remove bookmark' : 'Bookmark'}
                >
                  <Star size={20} fill={snippet.is_starred ? '#FFB52E' : 'none'} />
                </button>

                <div ref={menuRef} className="cv-menu-wrap">
                  <button
                    type="button"
                    className="cv-nav-icon"
                    onClick={() => setIsMenuOpen((prev) => !prev)}
                    aria-label="More actions"
                    aria-expanded={isMenuOpen}
                    aria-haspopup="menu"
                  >
                    <MoreVertical size={20} />
                  </button>

                  {isMenuOpen && (
                    <div className="cv-menu" role="menu">
                      <button type="button" role="menuitem" className="cv-menu-item" onClick={handleOpenEdit}>
                        <Pencil size={15} />
                        <span>Edit</span>
                      </button>
                      <button type="button" role="menuitem" className="cv-menu-item" onClick={handleShare}>
                        <Share2 size={15} />
                        <span>Share</span>
                      </button>
                      <button type="button" role="menuitem" className="cv-menu-item" onClick={handleDuplicate}>
                        <CopyPlus size={15} />
                        <span>Duplicate</span>
                      </button>
                      <button type="button" role="menuitem" className="cv-menu-item" onClick={handleDownloadFile}>
                        <Download size={15} />
                        <span>Export file</span>
                      </button>
                      <div className="cv-menu-divider" />
                      <div
                        style={{
                          padding: '4px 12px 2px',
                          fontSize: '10.5px',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          color: '#797D86'
                        }}
                      >
                        Ask ChatGPT
                      </div>
                      {CHATGPT_ACTIONS.map((action) => (
                        <button
                          key={action.id}
                          type="button"
                          role="menuitem"
                          className="cv-menu-item"
                          onClick={() => {
                            setIsMenuOpen(false);
                            openInChatGpt(snippet, action.id, onShowToast);
                          }}
                        >
                          <MessageSquare size={15} color="var(--accent)" />
                          <span>{action.label}</span>
                        </button>
                      ))}
                      <div className="cv-menu-divider" />
                      <button
                        type="button"
                        role="menuitem"
                        className="cv-menu-item is-danger"
                        onClick={() => {
                          setIsMenuOpen(false);
                          setShowDeleteConfirm(true);
                        }}
                      >
                        <Trash2 size={15} />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Edit Mode (preserves full live CodeMirror 6 editing + auto-detect) */}
      {isEditing ? (
        <main className="cv-scroll">
          <div className="cv-edit-body">
            <div>
              <label style={editLabelStyle}>Title</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Binary Search"
                style={{ ...editInputStyle, fontWeight: 600 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 96px', gap: '10px' }}>
              <div>
                <label style={editLabelStyle}>
                  Language{' '}
                  {detectedBadge && (
                    <span style={{ color: 'var(--accent)', textTransform: 'none', fontWeight: 500 }}>
                      · {detectedBadge}
                    </span>
                  )}
                </label>
                <DarkSelect
                  ariaLabel="Language"
                  value={editLanguage}
                  onChange={(val) => {
                    setEditLanguage(val);
                    setManualLangOverride(true);
                    setDetectedBadge('');
                  }}
                  options={SUPPORTED_LANGUAGES.map((l) => ({ value: l.id, label: l.name }))}
                />
              </div>
              <div>
                <label style={editLabelStyle}>Serial #</label>
                <input
                  type="number"
                  min="1"
                  value={editSerial}
                  onChange={(e) => setEditSerial(e.target.value)}
                  style={{ ...editInputStyle, fontFamily: 'var(--font-mono)' }}
                />
              </div>
            </div>

            {((Array.isArray(subject?.chapters) && subject.chapters.length > 0) || editChapter) && (
              <div>
                <label style={editLabelStyle}>Chapter</label>
                <DarkSelect
                  ariaLabel="Chapter"
                  value={editChapter}
                  onChange={(val) => setEditChapter(val)}
                  options={[
                    { value: '', label: 'None (General)' },
                    ...Array.from(
                      new Set([...(Array.isArray(subject?.chapters) ? subject.chapters : []), ...(editChapter ? [editChapter] : [])])
                    )
                      .filter(Boolean)
                      .map((ch) => ({ value: ch, label: ch }))
                  ]}
                />
              </div>
            )}

            <div>
              <label style={editLabelStyle}>Code</label>
              <CodeEditor
                value={editCode}
                onChange={setEditCode}
                language={editLanguage}
                onDetectLanguage={handleLanguageDetected}
                onPasteCleaned={() => onShowToast?.('Cleaned ChatGPT formatting')}
                placeholder="// Paste or write your code here..."
                minHeight="300px"
                maxHeight="540px"
              />
              {editSizeCheck.warning && (
                <div className="cv-size-warn">
                  <AlertTriangle size={14} />
                  <span>{editSizeCheck.warning}</span>
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={editLabelStyle}>Time complexity</label>
                <input
                  type="text"
                  value={editTimeComplexity}
                  onChange={(e) => setEditTimeComplexity(e.target.value)}
                  placeholder="O(log n)"
                  style={{ ...editInputStyle, fontFamily: 'var(--font-mono)' }}
                />
              </div>
              <div>
                <label style={editLabelStyle}>Space complexity</label>
                <input
                  type="text"
                  value={editSpaceComplexity}
                  onChange={(e) => setEditSpaceComplexity(e.target.value)}
                  placeholder="O(1)"
                  style={{ ...editInputStyle, fontFamily: 'var(--font-mono)' }}
                />
              </div>
            </div>

            <div>
              <label style={editLabelStyle}>Tags (comma-separated)</label>
              <input
                type="text"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                placeholder="Searching, Arrays"
                style={editInputStyle}
              />
            </div>

            <div>
              <label style={editLabelStyle}>Common exam trap</label>
              <textarea
                rows={2}
                value={editCommonMistake}
                onChange={(e) => setEditCommonMistake(e.target.value)}
                placeholder="e.g. Overflow in (low + high) / 2"
                style={{ ...editInputStyle, resize: 'vertical' }}
              />
            </div>

            <div>
              <label style={editLabelStyle}>Notes / explanation</label>
              {isRichNotesDoc(snippet.notes_json) ? (
                <div
                  style={{
                    ...editInputStyle,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap'
                  }}
                >
                  <span style={{ fontSize: '13px', color: 'var(--text-body)' }}>
                    Rich notes saved (highlights, formatting, tables &amp; diagrams preserved).
                  </span>
                  <button
                    type="button"
                    className="cv-text-link"
                    style={{ padding: 0, minHeight: '32px' }}
                    onClick={() => {
                      setNotesStartMode('edit');
                      setIsEditing(false);
                      handleTabSwitch('notes');
                    }}
                  >
                    Edit rich notes
                  </button>
                </div>
              ) : (
                <textarea
                  rows={4}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Algorithm explanation, edge cases, key takeaways..."
                  style={{ ...editInputStyle, resize: 'vertical' }}
                />
              )}
            </div>
          </div>
        </main>
      ) : (
        <>
          {/* Delete confirmation banner */}
          {showDeleteConfirm && (
            <div className="cv-delete-banner">
              <div className="cv-delete-msg">
                <AlertCircle size={16} color="#E06C75" />
                <span>Move this snippet to Trash?</span>
              </div>
              <div className="cv-delete-actions">
                <button
                  type="button"
                  className="cv-delete-cancel"
                  onClick={() => setShowDeleteConfirm(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="cv-delete-confirm"
                  onClick={() => {
                    onDeleteSnippet(snippet.id);
                    onClose();
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          )}

          {/* Main scrollable body (native 1:1 scroll — zero flickering collapse) */}
          <main ref={mainScrollRef} className="cv-scroll">
            <div className="cv-hero-inner">
              <h1 className="cv-title">{snippet.title}</h1>
              <p className="cv-meta">{metaLine}</p>
            </div>

            <div className="cv-tabs-sticky">
              <div className="cv-tabs" role="tablist" aria-label="Snippet views">
                {[
                  { id: 'code', label: 'Code' },
                  { id: 'notes', label: 'Notes' },
                  { id: 'details', label: 'Details' }
                ].map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`cv-tab${isActive ? ' is-active' : ''}`}
                      onClick={() => handleTabSwitch(tab.id)}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {activeTab === 'code' && (
              <div className="cv-code-tab">
                {/* Compact 44px edge-to-edge Code Toolbar */}
                <div
                  className="cv-toolbar"
                  style={{
                    backgroundColor: themeMeta.headerBg,
                    borderBottomColor: themeMeta.border
                  }}
                >
                  <span className="cv-toolbar-lang">{langDisplay}</span>

                  <div className="cv-toolbar-actions">
                    <button
                      type="button"
                      className="cv-aa-btn"
                      onClick={() => setIsSettingsOpen(true)}
                      aria-label="Reading settings"
                      title="Reading settings"
                    >
                      Aa
                    </button>
                    <button
                      type="button"
                      className="cv-icon-btn"
                      onClick={enterFocusMode}
                      aria-label="Fullscreen focus mode"
                      title="Focus mode"
                    >
                      <Maximize2 size={18} />
                    </button>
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

                {/* Code Surface or Active Recall State */}
                {isCodeHidden ? (
                  <div className="cv-recall-mask cv-recall-fullscreen-pane">
                    <EyeOff size={28} color="var(--accent)" />
                    <p className="cv-recall-title">Code hidden for recall</p>
                    <p className="cv-recall-sub">
                      Walk through the logic, edge cases, and complexity before revealing.
                    </p>
                    <button
                      type="button"
                      className="cv-recall-btn"
                      onClick={() => setIsCodeHidden(false)}
                    >
                      <Eye size={16} /> Reveal code
                    </button>

                    <div className="cv-recall-score-row">
                      <button
                        type="button"
                        className={`cv-score-btn is-missed${snippet.recall_score === 'missed' ? ' is-selected' : ''}`}
                        onClick={() => handleRecallResult('missed')}
                      >
                        <XCircle size={14} /> Forgot
                      </button>
                      <button
                        type="button"
                        className={`cv-score-btn is-partial${snippet.recall_score === 'partial' ? ' is-selected' : ''}`}
                        onClick={() => handleRecallResult('partial')}
                      >
                        <MinusCircle size={14} /> Partial
                      </button>
                      <button
                        type="button"
                        className={`cv-score-btn is-knew${snippet.recall_score === 'knew' ? ' is-selected' : ''}`}
                        onClick={() => handleRecallResult('knew')}
                      >
                        <CheckCircle2 size={14} /> Knew
                      </button>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexWrap: 'wrap',
                        gap: '6px',
                        marginTop: '14px'
                      }}
                    >
                      <span
                        style={{
                          fontSize: '11.5px',
                          color: '#797D86',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          marginRight: '2px'
                        }}
                      >
                        <MessageSquare size={12} color="var(--accent)" /> Ask ChatGPT:
                      </span>
                      {CHATGPT_ACTIONS.map((action) => (
                        <button
                          key={action.id}
                          type="button"
                          onClick={() => openInChatGpt(snippet, action.id, onShowToast)}
                          style={{
                            height: '32px',
                            padding: '0 11px',
                            borderRadius: '8px',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-primary)',
                            fontSize: '12px',
                            fontWeight: 500
                          }}
                        >
                          {action.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    <CodeSurface
                      code={snippet.code || ''}
                      language={normLang}
                      prefs={prefs}
                      scrollRef={codeHorizRef}
                      padBottom={!snippet.notes && !snippet.common_mistake}
                    />
                    {(hasSnippetNotes(snippet) || snippet.common_mistake) && (
                      <div
                        className="cv-pane"
                        style={{
                          paddingTop: '14px',
                          borderTop: '1px solid var(--border)'
                        }}
                      >
                        {hasSnippetNotes(snippet) && snippetVirtualNote && (
                          <section className="cv-note-section">
                            <Suspense fallback={<p className="cv-note-text">{snippet.notes}</p>}>
                              <RichNoteEditor
                                key={`code-${snippet.id}-${notesSyncRev}`}
                                embedded
                                embeddedTitle="Explanation & Notes"
                                note={snippetVirtualNote}
                                subjectName={subject?.name || ''}
                                chapterName={snippet.chapter || ''}
                                initialMode="read"
                                onSaveNote={handleSaveRichSnippetNote}
                                onShowToast={onShowToast}
                              />
                            </Suspense>
                          </section>
                        )}
                        {snippet.common_mistake && (
                          <section className="cv-trap-box">
                            <AlertTriangle size={16} color="#FF6B6B" style={{ flexShrink: 0, marginTop: '2px' }} />
                            <div>
                              <strong className="cv-trap-label">Common Exam Trap</strong>
                              <p className="cv-trap-text">{snippet.common_mistake}</p>
                            </div>
                          </section>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {activeTab === 'notes' && (
              <div className="cv-pane">
                <section className="cv-note-section">
                  {snippetVirtualNote && (
                    <Suspense fallback={<p className="cv-note-text">{snippet.notes || 'Loading Notes…'}</p>}>
                      <RichNoteEditor
                        key={`notes-${snippet.id}-${notesStartMode}-${notesSyncRev}`}
                        embedded
                        embeddedTitle="Explanation & Notes"
                        note={snippetVirtualNote}
                        subjectName={subject?.name || ''}
                        chapterName={snippet.chapter || ''}
                        initialMode={hasSnippetNotes(snippet) ? notesStartMode : 'edit'}
                        onSaveNote={handleSaveRichSnippetNote}
                        onShowToast={onShowToast}
                      />
                    </Suspense>
                  )}
                </section>

                {snippet.common_mistake && (
                  <section className="cv-trap-box">
                    <AlertTriangle size={16} color="#E06C75" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <strong className="cv-trap-label">Common Exam Trap</strong>
                      <p className="cv-trap-text">{snippet.common_mistake}</p>
                    </div>
                  </section>
                )}

                <section className="cv-note-section cv-recall-card">
                  <div className="cv-recall-card-meta">
                    <h2 className="cv-section-heading">Recall Check</h2>
                    <span className="cv-meta-muted">
                      Last reviewed: {formatLastReviewed(snippet.last_reviewed)}
                    </span>
                  </div>
                  <div className="cv-recall-score-row">
                    <button
                      type="button"
                      className={`cv-score-btn is-missed${snippet.recall_score === 'missed' ? ' is-selected' : ''}`}
                      onClick={() => handleRecallResult('missed')}
                    >
                      <XCircle size={14} /> Forgot
                    </button>
                    <button
                      type="button"
                      className={`cv-score-btn is-partial${snippet.recall_score === 'partial' ? ' is-selected' : ''}`}
                      onClick={() => handleRecallResult('partial')}
                    >
                      <MinusCircle size={14} /> Partial
                    </button>
                    <button
                      type="button"
                      className={`cv-score-btn is-knew${snippet.recall_score === 'knew' ? ' is-selected' : ''}`}
                      onClick={() => handleRecallResult('knew')}
                    >
                      <CheckCircle2 size={14} /> Knew
                    </button>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'details' && (
              <div className="cv-pane">
                <dl className="cv-details-list">
                  <div className="cv-detail-row">
                    <dt>Subject</dt>
                    <dd>{subject?.name || '—'}</dd>
                  </div>
                  {snippet.chapter && (
                    <div className="cv-detail-row">
                      <dt>Chapter</dt>
                      <dd>{snippet.chapter}</dd>
                    </div>
                  )}
                  <div className="cv-detail-row">
                    <dt>Serial number</dt>
                    <dd className="is-mono">#{paddedSerial}</dd>
                  </div>
                  <div className="cv-detail-row">
                    <dt>Language</dt>
                    <dd>{langDisplay}</dd>
                  </div>
                  <div className="cv-detail-row">
                    <dt>Line count</dt>
                    <dd className="is-mono">{lineCount}</dd>
                  </div>
                  <div className="cv-detail-row">
                    <dt>Time complexity</dt>
                    <dd className="is-mono">{snippet.time_complexity || '—'}</dd>
                  </div>
                  <div className="cv-detail-row">
                    <dt>Space complexity</dt>
                    <dd className="is-mono">{snippet.space_complexity || '—'}</dd>
                  </div>
                  <div className="cv-detail-row">
                    <dt>Topic tags</dt>
                    <dd>
                      {Array.isArray(snippet.tags) && snippet.tags.length > 0
                        ? snippet.tags.join(', ')
                        : '—'}
                    </dd>
                  </div>
                  <div className="cv-detail-row">
                    <dt>Revision stats</dt>
                    <dd>
                      {(() => {
                        const c = getSnippetRecallCounts(snippet);
                        return `${c.totalAttempts} attempts · ${c.remembered} knew · ${c.partial} partial · ${c.forgot} forgot`;
                      })()}
                    </dd>
                  </div>
                  <div className="cv-detail-row">
                    <dt>Last reviewed</dt>
                    <dd>{formatLastReviewed(snippet.last_reviewed)}</dd>
                  </div>
                  {(snippet.created_at || snippet.createdAt) && (
                    <div className="cv-detail-row">
                      <dt>Created</dt>
                      <dd>{formatDate(snippet.created_at || snippet.createdAt)}</dd>
                    </div>
                  )}
                  {snippet.updated_at && (
                    <div className="cv-detail-row">
                      <dt>Modified</dt>
                      <dd>{formatDate(snippet.updated_at)}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
          </main>

          {/* Fixed Bottom Action Bar */}
          <footer className="cv-bottom-bar">
            <div className="cv-bottom-inner">
              <button
                type="button"
                className="cv-btn-edit"
                onClick={handleOpenEdit}
              >
                <Pencil size={16} />
                <span>Edit</span>
              </button>

              <button
                type="button"
                className="cv-btn-recall"
                onClick={handleTestRecallClick}
              >
                {activeTab === 'code' && isCodeHidden ? (
                  <>
                    <Eye size={17} />
                    <span>Reveal code</span>
                  </>
                ) : (
                  <>
                    <EyeOff size={17} />
                    <span>Test recall</span>
                  </>
                )}
              </button>
            </div>
          </footer>

          <ReadingSettingsSheet
            open={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            prefs={prefs}
            updatePref={updatePref}
            resetPrefs={resetPrefs}
          />
        </>
      )}
    </div>
  );
}
