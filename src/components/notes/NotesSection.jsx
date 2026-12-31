import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  Plus,
  BookOpen,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Star,
  Pin,
  MoreVertical,
  ArrowUp,
  ArrowDown,
  Edit3,
  Copy,
  FolderInput,
  Trash2,
  X,
  FileText
} from 'lucide-react';
import {
  getAllNoteSubjects,
  getAllNoteChapters,
  getAllNotes,
  putNoteSubject,
  putNoteChapter,
  putNote,
  softDeleteNoteSubjectCascade,
  softDeleteNoteChapterCascade,
  softDeleteNote
} from '../../utils/db';
import {
  EMPTY_NOTE_DOC,
  makeNoteId,
  formatRelativeTime
} from '../../utils/noteSchema';
import { subscribeNotesDataChanges } from '../../utils/notesSync';
import { triggerSync } from '../../utils/syncEngine';
import NoteEditor from './NoteEditor';
import DarkSelect from '../DarkSelect';
import ContextMenu, { useLongPressMenu } from '../ContextMenu';

const SUBJECT_COLORS = ['#D9FF80', '#61AFEF', '#C678DD', '#56B6C2', '#E5C07B', '#FF6B6B', '#98C379'];

function NoteRowCard({ note, subLabel, onOpen, onToggleStar, onOpenMenu }) {
  const press = useLongPressMenu((pos) => onOpenMenu(pos, note));

  return (
    <div
      className="notes-row"
      onClick={() => {
        if (press.consumeLongPressClick()) return;
        onOpen(note, 'read');
      }}
      onContextMenu={press.onContextMenu}
      onTouchStart={press.onTouchStart}
      onTouchMove={press.onTouchMove}
      onTouchEnd={press.onTouchEnd}
      onTouchCancel={press.onTouchCancel}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(note, 'read');
        }
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {note.is_pinned && <Pin size={12} color="var(--accent)" style={{ flexShrink: 0 }} />}
          <span className="notes-row-title">{note.title}</span>
        </div>
        {note.plainPreview && (
          <div style={{ fontSize: '12.5px', color: 'var(--text-body)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {note.plainPreview}
          </div>
        )}
        <div className="notes-row-meta">
          {subLabel && <span>{subLabel}</span>}
          {subLabel && <span>·</span>}
          <span>{formatRelativeTime(note.updated_at)}</span>
        </div>
      </div>

      <button
        type="button"
        className="notes-icon-btn"
        aria-label={note.is_starred ? 'Unstar note' : 'Star note'}
        onClick={(e) => {
          e.stopPropagation();
          onToggleStar(note);
        }}
      >
        <Star
          size={17}
          color={note.is_starred ? 'var(--bookmark)' : 'var(--text-dim)'}
          fill={note.is_starred ? 'var(--bookmark)' : 'none'}
        />
      </button>

      <button
        type="button"
        className="notes-icon-btn"
        aria-label="Note options"
        onClick={(e) => {
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          onOpenMenu({ x: rect.left, y: rect.bottom + 4 }, note);
        }}
      >
        <MoreVertical size={17} />
      </button>
    </div>
  );
}

export default function NotesSection({
  codeSubjects = [],
  onTrashChanged,
  onShowToast
}) {
  const [subjects, setSubjects] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);

  // Navigation: home -> subject -> chapter, plus activeNote overlay
  const [activeSubjectId, setActiveSubjectId] = useState(null);
  const [activeChapterId, setActiveChapterId] = useState(null);
  const [expandedChapters, setExpandedChapters] = useState({});
  const [activeNoteState, setActiveNoteState] = useState(null); // { note, initialMode }

  // Search
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Dialogs
  const [subjectDialog, setSubjectDialog] = useState(null); // { mode: 'create'|'rename', subject? }
  const [subjectNameInput, setSubjectNameInput] = useState('');
  const [subjectColorInput, setSubjectColorInput] = useState('#D9FF80');
  const [linkedCodeId, setLinkedCodeId] = useState('');

  const [chapterDialog, setChapterDialog] = useState(null); // { mode: 'create'|'rename', subjectId, chapter? }
  const [chapterNameInput, setChapterNameInput] = useState('');

  const [renameNoteDialog, setRenameNoteDialog] = useState(null);
  const [renameNoteInput, setRenameNoteInput] = useState('');

  const [moveNoteDialog, setMoveNoteDialog] = useState(null);
  const [moveTargetSubId, setMoveTargetSubId] = useState('');
  const [moveTargetChId, setMoveTargetChId] = useState('');

  const [ctxMenu, setCtxMenu] = useState(null);

  const loadNotesData = useCallback(async () => {
    try {
      const [subs, chs, ns] = await Promise.all([
        getAllNoteSubjects(),
        getAllNoteChapters(),
        getAllNotes()
      ]);
      setSubjects(subs);
      setChapters(chs);
      setNotes(ns);
    } catch (err) {
      console.error('Failed to load notes:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotesData();
    const unsub = subscribeNotesDataChanges(loadNotesData);
    return unsub;
  }, [loadNotesData]);

  // Keep active subject/chapter valid if deleted externally via sync
  useEffect(() => {
    if (activeSubjectId && !subjects.some((s) => s.id === activeSubjectId)) {
      setActiveSubjectId(null);
      setActiveChapterId(null);
    }
    if (activeChapterId && !chapters.some((c) => c.id === activeChapterId)) {
      setActiveChapterId(null);
    }
  }, [subjects, chapters, activeSubjectId, activeChapterId]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === activeSubjectId) || null,
    [subjects, activeSubjectId]
  );

  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === activeChapterId) || null,
    [chapters, activeChapterId]
  );

  const pinnedNotes = useMemo(
    () =>
      notes
        .filter((n) => n.is_pinned)
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()),
    [notes]
  );

  const recentNotes = useMemo(
    () =>
      notes
        .slice()
        .sort(
          (a, b) =>
            new Date(b.last_opened_at || b.updated_at).getTime() -
            new Date(a.last_opened_at || a.updated_at).getTime()
        )
        .slice(0, 6),
    [notes]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return notes.filter((n) => {
      if (activeChapterId && n.chapterId !== activeChapterId) return false;
      if (!activeChapterId && activeSubjectId && n.subjectId !== activeSubjectId) return false;
      return (
        (n.title || '').toLowerCase().includes(q) ||
        (n.plainPreview || '').toLowerCase().includes(q) ||
        (Array.isArray(n.tags) && n.tags.some((t) => t.toLowerCase().includes(q)))
      );
    });
  }, [notes, searchQuery, activeSubjectId, activeChapterId]);

  const getSubName = (id) => subjects.find((s) => s.id === id)?.name || 'Notes';
  const getChName = (id) => chapters.find((c) => c.id === id)?.name || 'General';

  // ---- Subject CRUD ----
  const openCreateSubject = () => {
    setSubjectNameInput('');
    setSubjectColorInput(SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length]);
    setLinkedCodeId('');
    setSubjectDialog({ mode: 'create' });
  };

  const openRenameSubject = (sub) => {
    setSubjectNameInput(sub.name);
    setSubjectColorInput(sub.color || '#D9FF80');
    setLinkedCodeId(sub.linkedCodeSubjectId || '');
    setSubjectDialog({ mode: 'rename', subject: sub });
  };

  const handleSubmitSubject = async (e) => {
    e.preventDefault();
    const name = subjectNameInput.trim();
    if (!name) return;
    const now = new Date().toISOString();
    if (subjectDialog.mode === 'create') {
      const sub = {
        id: makeNoteId('nsub'),
        name,
        description: '',
        color: subjectColorInput,
        linkedCodeSubjectId: linkedCodeId || null,
        sortOrder: subjects.length,
        created_at: now,
        updated_at: now,
        deleted_at: null
      };
      await putNoteSubject(sub, true);
      onShowToast?.(`Added "${name}"`);
    } else {
      const updated = {
        ...subjectDialog.subject,
        name,
        color: subjectColorInput,
        linkedCodeSubjectId: linkedCodeId || null,
        updated_at: now
      };
      await putNoteSubject(updated, true);
      onShowToast?.('Subject renamed');
    }
    setSubjectDialog(null);
    await loadNotesData();
    triggerSync();
  };

  const handleDeleteSubject = async (sub) => {
    const count = notes.filter((n) => n.subjectId === sub.id).length;
    const msg =
      count > 0
        ? `Move "${sub.name}" and its ${count} ${count === 1 ? 'note' : 'notes'} to Trash?`
        : `Delete subject "${sub.name}"?`;
    if (!window.confirm(msg)) return;
    await softDeleteNoteSubjectCascade(sub.id);
    if (activeSubjectId === sub.id) {
      setActiveSubjectId(null);
      setActiveChapterId(null);
    }
    await loadNotesData();
    onTrashChanged?.();
    onShowToast?.('Moved to Trash');
    triggerSync();
  };

  // ---- Chapter CRUD ----
  const openCreateChapter = (subjectId) => {
    setChapterNameInput('');
    setChapterDialog({ mode: 'create', subjectId });
  };

  const openRenameChapter = (ch) => {
    setChapterNameInput(ch.name);
    setChapterDialog({ mode: 'rename', subjectId: ch.subjectId, chapter: ch });
  };

  const handleSubmitChapter = async (e) => {
    e.preventDefault();
    const name = chapterNameInput.trim();
    if (!name) return;
    const now = new Date().toISOString();
    if (chapterDialog.mode === 'create') {
      const subChs = chapters.filter((c) => c.subjectId === chapterDialog.subjectId);
      const ch = {
        id: makeNoteId('nch'),
        subjectId: chapterDialog.subjectId,
        name,
        sortOrder: subChs.length,
        created_at: now,
        updated_at: now,
        deleted_at: null
      };
      await putNoteChapter(ch, true);
      setExpandedChapters((prev) => ({ ...prev, [ch.id]: true }));
      onShowToast?.(`Added "${name}"`);
    } else {
      await putNoteChapter({ ...chapterDialog.chapter, name, updated_at: now }, true);
      onShowToast?.('Chapter renamed');
    }
    setChapterDialog(null);
    await loadNotesData();
    triggerSync();
  };

  const handleMoveChapter = async (ch, dir) => {
    const list = chapters
      .filter((c) => c.subjectId === ch.subjectId)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const idx = list.findIndex((c) => c.id === ch.id);
    const tgt = idx + dir;
    if (idx === -1 || tgt < 0 || tgt >= list.length) return;
    const now = new Date().toISOString();
    const reordered = list.slice();
    const [item] = reordered.splice(idx, 1);
    reordered.splice(tgt, 0, item);
    for (let i = 0; i < reordered.length; i += 1) {
      if (reordered[i].sortOrder !== i) {
        await putNoteChapter({ ...reordered[i], sortOrder: i, updated_at: now }, true);
      }
    }
    await loadNotesData();
    triggerSync();
  };

  const handleDeleteChapter = async (ch) => {
    const count = notes.filter((n) => n.chapterId === ch.id).length;
    if (!window.confirm(`Move "${ch.name}"${count ? ` and its ${count} notes` : ''} to Trash?`)) {
      return;
    }
    await softDeleteNoteChapterCascade(ch.id);
    if (activeChapterId === ch.id) setActiveChapterId(null);
    await loadNotesData();
    onTrashChanged?.();
    onShowToast?.('Chapter moved to Trash');
    triggerSync();
  };

  // ---- Note CRUD ----
  const handleCreateNote = async (subjectId, chapterId) => {
    const now = new Date().toISOString();
    const chNotes = notes.filter((n) => n.chapterId === chapterId);
    const newNote = {
      id: makeNoteId('note'),
      subjectId,
      chapterId,
      title: 'Untitled Note',
      contentJson: { ...EMPTY_NOTE_DOC },
      plainPreview: '',
      tags: [],
      sortOrder: chNotes.length,
      is_pinned: false,
      is_starred: false,
      last_opened_at: now,
      created_at: now,
      updated_at: now,
      deleted_at: null
    };
    await putNote(newNote, true);
    await loadNotesData();
    setActiveNoteState({ note: newNote, initialMode: 'edit' });
    triggerSync();
  };

  const handleOpenNote = async (note, initialMode = 'read') => {
    const opened = { ...note, last_opened_at: new Date().toISOString() };
    await putNote(opened, false);
    setActiveNoteState({ note: opened, initialMode });
    loadNotesData();
  };

  const handleSaveNote = useCallback(async (updatedNote) => {
    await putNote(updatedNote, true);
    setActiveNoteState((prev) => (prev?.note?.id === updatedNote.id ? { ...prev, note: updatedNote } : prev));
    await loadNotesData();
    triggerSync();
  }, [loadNotesData]);

  const handleToggleStar = async (note) => {
    const upd = { ...note, is_starred: !note.is_starred, updated_at: new Date().toISOString() };
    await putNote(upd, true);
    if (activeNoteState?.note?.id === note.id) {
      setActiveNoteState((prev) => ({ ...prev, note: upd }));
    }
    await loadNotesData();
    triggerSync();
  };

  const handleTogglePin = async (note) => {
    const upd = { ...note, is_pinned: !note.is_pinned, updated_at: new Date().toISOString() };
    await putNote(upd, true);
    if (activeNoteState?.note?.id === note.id) {
      setActiveNoteState((prev) => ({ ...prev, note: upd }));
    }
    await loadNotesData();
    onShowToast?.(upd.is_pinned ? 'Note pinned' : 'Note unpinned');
    triggerSync();
  };

  const handleDuplicateNote = async (note) => {
    const now = new Date().toISOString();
    const copy = {
      ...note,
      id: makeNoteId('note'),
      title: `${note.title} (Copy)`,
      sortOrder: (note.sortOrder || 0) + 1,
      created_at: now,
      updated_at: now,
      deleted_at: null
    };
    await putNote(copy, true);
    await loadNotesData();
    onShowToast?.('Note duplicated');
    triggerSync();
  };

  const handleMoveNoteOrder = async (note, dir) => {
    const list = notes
      .filter((n) => n.chapterId === note.chapterId)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.title.localeCompare(b.title));
    const idx = list.findIndex((n) => n.id === note.id);
    const tgt = idx + dir;
    if (idx === -1 || tgt < 0 || tgt >= list.length) return;
    const now = new Date().toISOString();
    const reordered = list.slice();
    const [item] = reordered.splice(idx, 1);
    reordered.splice(tgt, 0, item);
    for (let i = 0; i < reordered.length; i += 1) {
      await putNote({ ...reordered[i], sortOrder: i, updated_at: now }, true);
    }
    await loadNotesData();
    triggerSync();
  };

  const handleDeleteNote = async (noteId) => {
    await softDeleteNote(noteId);
    if (activeNoteState?.note?.id === noteId) setActiveNoteState(null);
    await loadNotesData();
    onTrashChanged?.();
    onShowToast?.('Moved to Trash (recoverable)');
    triggerSync();
  };

  const openMoveNote = (note) => {
    setMoveNoteDialog(note);
    setMoveTargetSubId(note.subjectId);
    setMoveTargetChId(note.chapterId);
  };

  const handleConfirmMoveNote = async (e) => {
    e.preventDefault();
    if (!moveNoteDialog || !moveTargetSubId || !moveTargetChId) return;
    await putNote(
      {
        ...moveNoteDialog,
        subjectId: moveTargetSubId,
        chapterId: moveTargetChId,
        updated_at: new Date().toISOString()
      },
      true
    );
    setMoveNoteDialog(null);
    await loadNotesData();
    onShowToast?.('Note moved');
    triggerSync();
  };

  const handleConfirmRenameNote = async (e) => {
    e.preventDefault();
    const title = renameNoteInput.trim();
    if (!renameNoteDialog || !title) return;
    await putNote(
      { ...renameNoteDialog, title, updated_at: new Date().toISOString() },
      true
    );
    setRenameNoteDialog(null);
    await loadNotesData();
    onShowToast?.('Note renamed');
    triggerSync();
  };

  const openNoteContextMenu = (pos, note) => {
    setCtxMenu({
      x: pos.x,
      y: pos.y,
      title: note.title,
      items: [
        { label: 'Rename', icon: Edit3, onClick: () => { setRenameNoteInput(note.title); setRenameNoteDialog(note); } },
        { label: note.is_pinned ? 'Unpin' : 'Pin to top', icon: Pin, onClick: () => handleTogglePin(note) },
        { label: note.is_starred ? 'Unstar' : 'Star for exam', icon: Star, onClick: () => handleToggleStar(note) },
        { label: 'Move up', icon: ArrowUp, onClick: () => handleMoveNoteOrder(note, -1) },
        { label: 'Move down', icon: ArrowDown, onClick: () => handleMoveNoteOrder(note, 1) },
        { label: 'Move to chapter…', icon: FolderInput, onClick: () => openMoveNote(note) },
        { label: 'Duplicate', icon: Copy, onClick: () => handleDuplicateNote(note) },
        {
          label: 'Delete (Trash)',
          icon: Trash2,
          danger: true,
          onClick: () => {
            if (window.confirm(`Move "${note.title}" to Trash?`)) handleDeleteNote(note.id);
          }
        }
      ]
    });
  };

  const openSubjectContextMenu = (pos, sub) => {
    setCtxMenu({
      x: pos.x,
      y: pos.y,
      title: sub.name,
      items: [
        { label: 'Rename subject', icon: Edit3, onClick: () => openRenameSubject(sub) },
        { label: 'Delete (Trash)', icon: Trash2, danger: true, onClick: () => handleDeleteSubject(sub) }
      ]
    });
  };

  const openChapterContextMenu = (pos, ch) => {
    setCtxMenu({
      x: pos.x,
      y: pos.y,
      title: ch.name,
      items: [
        { label: 'Add note', icon: Plus, onClick: () => handleCreateNote(ch.subjectId, ch.id) },
        { label: 'Rename chapter', icon: Edit3, onClick: () => openRenameChapter(ch) },
        { label: 'Move up', icon: ArrowUp, onClick: () => handleMoveChapter(ch, -1) },
        { label: 'Move down', icon: ArrowDown, onClick: () => handleMoveChapter(ch, 1) },
        { label: 'Delete (Trash)', icon: Trash2, danger: true, onClick: () => handleDeleteChapter(ch) }
      ]
    });
  };

  // Render full-screen Note Reader/Editor when a note is open
  if (activeNoteState) {
    const n = activeNoteState.note;
    return (
      <NoteEditor
        note={n}
        subjectName={getSubName(n.subjectId)}
        chapterName={getChName(n.chapterId)}
        initialMode={activeNoteState.initialMode}
        onBack={() => {
          setActiveNoteState(null);
          loadNotesData();
        }}
        onSaveNote={handleSaveNote}
        onToggleStar={handleToggleStar}
        onTogglePin={handleTogglePin}
        onDuplicateNote={handleDuplicateNote}
        onDeleteNote={handleDeleteNote}
        onShowToast={onShowToast}
      />
    );
  }

  // ---- VIEW: SEARCH RESULTS ----
  const renderSearchBar = () =>
    searchOpen ? (
      <div className="notes-search-bar">
        <Search size={17} color="var(--text-dim)" />
        <input
          type="text"
          autoFocus
          placeholder={
            activeChapter
              ? `Search in ${activeChapter.name}…`
              : activeSubject
              ? `Search in ${activeSubject.name}…`
              : 'Search all notes…'
          }
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <button
          type="button"
          className="notes-icon-btn"
          style={{ minWidth: '34px', minHeight: '34px' }}
          onClick={() => {
            setSearchQuery('');
            setSearchOpen(false);
          }}
          aria-label="Close search"
        >
          <X size={16} />
        </button>
      </div>
    ) : null;

  // ---- VIEW 3: CHAPTER PAGE ----
  if (activeSubject && activeChapter) {
    const chNotes = notes
      .filter((n) => n.chapterId === activeChapter.id)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

    const visibleNotes = searchQuery.trim() ? searchResults : chNotes;

    return (
      <div className="notes-shell">
        <div className="notes-section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 }}>
            <button
              type="button"
              className="notes-icon-btn"
              onClick={() => {
                setActiveChapterId(null);
                setSearchQuery('');
              }}
              aria-label="Back to subject"
            >
              <ArrowLeft size={20} />
            </button>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{activeSubject.name}</div>
              <h2 className="notes-page-title" style={{ fontSize: '20px' }}>{activeChapter.name}</h2>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              className="notes-icon-btn"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search chapter notes"
            >
              <Search size={19} />
            </button>
            <button
              type="button"
              className="notes-primary-btn"
              onClick={() => handleCreateNote(activeSubject.id, activeChapter.id)}
            >
              <Plus size={16} />
              <span>Add Note</span>
            </button>
          </div>
        </div>

        {renderSearchBar()}

        {visibleNotes.length === 0 ? (
          <div className="notes-empty">
            <FileText size={28} color="var(--text-dim)" />
            <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
              {searchQuery.trim() ? 'No matching notes' : 'No notes in this chapter yet'}
            </div>
            <div style={{ fontSize: '13px', maxWidth: '300px' }}>
              Create a note and paste explanations, diagrams, equations, or code directly from ChatGPT.
            </div>
            {!searchQuery.trim() && (
              <button
                type="button"
                className="notes-primary-btn"
                onClick={() => handleCreateNote(activeSubject.id, activeChapter.id)}
              >
                <Plus size={16} /> New Note
              </button>
            )}
          </div>
        ) : (
          <div className="notes-list-group">
            {visibleNotes.map((n) => (
              <NoteRowCard
                key={n.id}
                note={n}
                subLabel={n.is_starred ? 'Starred' : ''}
                onOpen={handleOpenNote}
                onToggleStar={handleToggleStar}
                onOpenMenu={openNoteContextMenu}
              />
            ))}
          </div>
        )}

        <ContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />
        {renderDialogs()}
      </div>
    );
  }

  // ---- VIEW 2: SUBJECT PAGE ----
  if (activeSubject) {
    const subChapters = chapters
      .filter((c) => c.subjectId === activeSubject.id)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));

    return (
      <div className="notes-shell">
        <div className="notes-section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 }}>
            <button
              type="button"
              className="notes-icon-btn"
              onClick={() => {
                setActiveSubjectId(null);
                setSearchQuery('');
              }}
              aria-label="Back to Notes"
            >
              <ArrowLeft size={20} />
            </button>
            <h2 className="notes-page-title" style={{ fontSize: '21px' }}>{activeSubject.name}</h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              className="notes-icon-btn"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search notes"
            >
              <Search size={19} />
            </button>
            <button
              type="button"
              className="notes-primary-btn"
              onClick={() => openCreateChapter(activeSubject.id)}
            >
              <Plus size={16} />
              <span>Chapter</span>
            </button>
          </div>
        </div>

        {renderSearchBar()}

        {searchQuery.trim() ? (
          searchResults.length === 0 ? (
            <div className="notes-empty">No matching notes in {activeSubject.name}.</div>
          ) : (
            <div className="notes-list-group">
              {searchResults.map((n) => (
                <NoteRowCard
                  key={n.id}
                  note={n}
                  subLabel={getChName(n.chapterId)}
                  onOpen={handleOpenNote}
                  onToggleStar={handleToggleStar}
                  onOpenMenu={openNoteContextMenu}
                />
              ))}
            </div>
          )
        ) : subChapters.length === 0 ? (
          <div className="notes-empty">
            <BookOpen size={28} color="var(--text-dim)" />
            <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
              No chapters yet
            </div>
            <div style={{ fontSize: '13px', maxWidth: '300px' }}>
              Organize {activeSubject.name} into chapters, then add rich notes inside each chapter.
            </div>
            <button
              type="button"
              className="notes-primary-btn"
              onClick={() => openCreateChapter(activeSubject.id)}
            >
              <Plus size={16} /> Add Chapter
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {subChapters.map((ch) => {
              const chNotes = notes
                .filter((n) => n.chapterId === ch.id)
                .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
              const isOpen = expandedChapters[ch.id] !== false;

              return (
                <div key={ch.id} className="notes-chapter-card">
                  <div className="notes-chapter-head">
                    <button
                      type="button"
                      className="notes-icon-btn"
                      style={{ minWidth: '36px', minHeight: '36px' }}
                      onClick={() =>
                        setExpandedChapters((prev) => ({ ...prev, [ch.id]: !isOpen }))
                      }
                      aria-label={isOpen ? 'Collapse chapter' : 'Expand chapter'}
                    >
                      {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    </button>

                    <div
                      style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                      onClick={() => setActiveChapterId(ch.id)}
                    >
                      <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ch.name}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                        {chNotes.length} {chNotes.length === 1 ? 'note' : 'notes'}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="notes-icon-btn"
                      title="Add note in chapter"
                      aria-label={`Add note in ${ch.name}`}
                      onClick={() => handleCreateNote(activeSubject.id, ch.id)}
                    >
                      <Plus size={18} color="var(--accent)" />
                    </button>
                    <button
                      type="button"
                      className="notes-icon-btn"
                      aria-label="Chapter options"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        openChapterContextMenu({ x: rect.left, y: rect.bottom + 4 }, ch);
                      }}
                    >
                      <MoreVertical size={17} />
                    </button>
                  </div>

                  {isOpen && chNotes.length > 0 && (
                    <div className="notes-chapter-body">
                      {chNotes.map((n) => (
                        <NoteRowCard
                          key={n.id}
                          note={n}
                          subLabel=""
                          onOpen={handleOpenNote}
                          onToggleStar={handleToggleStar}
                          onOpenMenu={openNoteContextMenu}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <ContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />
        {renderDialogs()}
      </div>
    );
  }

  // ---- VIEW 1: NOTES HOME ----
  function renderDialogs() {
    const moveChapters = chapters.filter((c) => c.subjectId === moveTargetSubId);

    return (
      <>
        {subjectDialog && (
          <div className="notes-sheet-backdrop" onClick={() => setSubjectDialog(null)}>
            <form
              className="notes-sheet-card"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSubmitSubject}
            >
              <div className="notes-sheet-head">
                <span>{subjectDialog.mode === 'create' ? 'New Subject' : 'Rename Subject'}</span>
                <button type="button" className="notes-icon-btn" onClick={() => setSubjectDialog(null)}>
                  <X size={18} />
                </button>
              </div>
              <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <input
                  type="text"
                  autoFocus
                  required
                  placeholder="e.g. Computer Organization and Architecture"
                  value={subjectNameInput}
                  onChange={(e) => setSubjectNameInput(e.target.value)}
                  style={{
                    width: '100%',
                    background: 'var(--bg-base)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '11px 12px',
                    color: 'var(--text-primary)',
                    fontSize: '14.5px',
                    outline: 'none'
                  }}
                />
                {codeSubjects.length > 0 && subjectDialog.mode === 'create' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                      Optional: link or reuse an existing Code subject
                    </span>
                    <DarkSelect
                      ariaLabel="Reuse code subject"
                      value={linkedCodeId}
                      onChange={(val) => {
                        setLinkedCodeId(val);
                        const match = codeSubjects.find((cs) => cs.id === val);
                        if (match && !subjectNameInput.trim()) {
                          setSubjectNameInput(match.name);
                          if (match.color) setSubjectColorInput(match.color);
                        }
                      }}
                      options={[
                        { value: '', label: 'Standalone theory subject' },
                        ...codeSubjects.map((cs) => ({ value: cs.id, label: cs.name }))
                      ]}
                    />
                  </div>
                )}
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  {SUBJECT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSubjectColorInput(c)}
                      aria-label={`Color ${c}`}
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '50%',
                        background: c,
                        border: subjectColorInput === c ? '2px solid var(--text-primary)' : '2px solid transparent'
                      }}
                    />
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '4px' }}>
                  <button type="button" className="notes-ghost-btn" onClick={() => setSubjectDialog(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="notes-primary-btn">
                    {subjectDialog.mode === 'create' ? 'Create Subject' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {chapterDialog && (
          <div className="notes-sheet-backdrop" onClick={() => setChapterDialog(null)}>
            <form
              className="notes-sheet-card"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSubmitChapter}
            >
              <div className="notes-sheet-head">
                <span>{chapterDialog.mode === 'create' ? 'New Chapter' : 'Rename Chapter'}</span>
                <button type="button" className="notes-icon-btn" onClick={() => setChapterDialog(null)}>
                  <X size={18} />
                </button>
              </div>
              <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <input
                  type="text"
                  autoFocus
                  required
                  placeholder="e.g. Chapter 5 - Pipelining"
                  value={chapterNameInput}
                  onChange={(e) => setChapterNameInput(e.target.value)}
                  style={{
                    width: '100%',
                    background: 'var(--bg-base)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '11px 12px',
                    color: 'var(--text-primary)',
                    fontSize: '14.5px',
                    outline: 'none'
                  }}
                />
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                  <button type="button" className="notes-ghost-btn" onClick={() => setChapterDialog(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="notes-primary-btn">
                    {chapterDialog.mode === 'create' ? 'Create Chapter' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {renameNoteDialog && (
          <div className="notes-sheet-backdrop" onClick={() => setRenameNoteDialog(null)}>
            <form
              className="notes-sheet-card"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmRenameNote}
            >
              <div className="notes-sheet-head">
                <span>Rename Note</span>
                <button type="button" className="notes-icon-btn" onClick={() => setRenameNoteDialog(null)}>
                  <X size={18} />
                </button>
              </div>
              <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <input
                  type="text"
                  autoFocus
                  required
                  value={renameNoteInput}
                  onChange={(e) => setRenameNoteInput(e.target.value)}
                  style={{
                    width: '100%',
                    background: 'var(--bg-base)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '11px 12px',
                    color: 'var(--text-primary)',
                    fontSize: '14.5px',
                    outline: 'none'
                  }}
                />
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                  <button type="button" className="notes-ghost-btn" onClick={() => setRenameNoteDialog(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="notes-primary-btn">Save</button>
                </div>
              </div>
            </form>
          </div>
        )}

        {moveNoteDialog && (
          <div className="notes-sheet-backdrop" onClick={() => setMoveNoteDialog(null)}>
            <form
              className="notes-sheet-card"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmMoveNote}
            >
              <div className="notes-sheet-head">
                <span>Move Note</span>
                <button type="button" className="notes-icon-btn" onClick={() => setMoveNoteDialog(null)}>
                  <X size={18} />
                </button>
              </div>
              <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <DarkSelect
                  ariaLabel="Destination subject"
                  value={moveTargetSubId}
                  onChange={(val) => {
                    setMoveTargetSubId(val);
                    const firstCh = chapters.find((c) => c.subjectId === val);
                    setMoveTargetChId(firstCh?.id || '');
                  }}
                  options={subjects.map((s) => ({ value: s.id, label: s.name }))}
                />
                <DarkSelect
                  ariaLabel="Destination chapter"
                  value={moveTargetChId}
                  onChange={setMoveTargetChId}
                  options={moveChapters.map((c) => ({ value: c.id, label: c.name }))}
                />
                {moveChapters.length === 0 && (
                  <div style={{ fontSize: '12.5px', color: 'var(--warning)' }}>
                    That subject has no chapters yet. Create a chapter first.
                  </div>
                )}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                  <button type="button" className="notes-ghost-btn" onClick={() => setMoveNoteDialog(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="notes-primary-btn" disabled={!moveTargetChId}>
                    Move Note
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="notes-shell">
      <div className="notes-section-head">
        <div>
          <h2 className="notes-page-title">Notes</h2>
          <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--text-body)' }}>
            Personal academic vault — paste directly from ChatGPT.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            className="notes-icon-btn"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search notes"
          >
            <Search size={19} />
          </button>
          <button type="button" className="notes-primary-btn" onClick={openCreateSubject}>
            <Plus size={16} />
            <span>Subject</span>
          </button>
        </div>
      </div>

      {renderSearchBar()}

      {searchQuery.trim() ? (
        searchResults.length === 0 ? (
          <div className="notes-empty">No notes matching &ldquo;{searchQuery}&rdquo;.</div>
        ) : (
          <div className="notes-list-group">
            {searchResults.map((n) => (
              <NoteRowCard
                key={n.id}
                note={n}
                subLabel={`${getSubName(n.subjectId)} · ${getChName(n.chapterId)}`}
                onOpen={handleOpenNote}
                onToggleStar={handleToggleStar}
                onOpenMenu={openNoteContextMenu}
              />
            ))}
          </div>
        )
      ) : loading ? (
        <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-dim)' }}>
          Loading notes…
        </div>
      ) : (
        <>
          {/* Pinned Notes */}
          {pinnedNotes.length > 0 && (
            <section>
              <h3 className="notes-sub-label">Pinned</h3>
              <div className="notes-list-group">
                {pinnedNotes.map((n) => (
                  <NoteRowCard
                    key={n.id}
                    note={n}
                    subLabel={`${getSubName(n.subjectId)} · ${getChName(n.chapterId)}`}
                    onOpen={handleOpenNote}
                    onToggleStar={handleToggleStar}
                    onOpenMenu={openNoteContextMenu}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Recently Opened */}
          {recentNotes.length > 0 && (
            <section>
              <h3 className="notes-sub-label">Recently Opened</h3>
              <div className="notes-list-group">
                {recentNotes.map((n) => (
                  <NoteRowCard
                    key={n.id}
                    note={n}
                    subLabel={`${getSubName(n.subjectId)} · ${getChName(n.chapterId)}`}
                    onOpen={handleOpenNote}
                    onToggleStar={handleToggleStar}
                    onOpenMenu={openNoteContextMenu}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Subjects */}
          <section>
            <h3 className="notes-sub-label">Subjects</h3>
            {subjects.length === 0 ? (
              <div className="notes-empty">
                <BookOpen size={30} color="var(--accent)" />
                <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Create your first subject
                </div>
                <div style={{ fontSize: '13px', maxWidth: '320px' }}>
                  Store theory notes, ChatGPT explanations, diagrams, equations, tables, and code offline.
                </div>
                <button type="button" className="notes-primary-btn" onClick={openCreateSubject}>
                  <Plus size={16} /> Add Subject
                </button>
              </div>
            ) : (
              <div className="notes-list-group">
                {subjects.map((sub) => {
                  const chCount = chapters.filter((c) => c.subjectId === sub.id).length;
                  const nCount = notes.filter((n) => n.subjectId === sub.id).length;
                  return (
                    <div
                      key={sub.id}
                      className="notes-row"
                      onClick={() => setActiveSubjectId(sub.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveSubjectId(sub.id);
                        }
                      }}
                    >
                      <span
                        style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          background: sub.color || 'var(--accent)',
                          flexShrink: 0
                        }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="notes-row-title">{sub.name}</div>
                        <div className="notes-row-meta">
                          <span>{chCount} {chCount === 1 ? 'chapter' : 'chapters'}</span>
                          <span>·</span>
                          <span>{nCount} {nCount === 1 ? 'note' : 'notes'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="notes-icon-btn"
                        aria-label={`${sub.name} options`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openSubjectContextMenu({ x: rect.left, y: rect.bottom + 4 }, sub);
                        }}
                      >
                        <MoreVertical size={17} />
                      </button>
                      <ChevronRight size={17} color="var(--text-dim)" />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <ContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />
      {renderDialogs()}
    </div>
  );
}
