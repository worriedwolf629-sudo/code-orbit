import React, { useState, useEffect } from 'react';
import { X, Trash2, RotateCcw, FileText, Code2 } from 'lucide-react';
import {
  getTrashSnippets,
  restoreSnippet,
  permanentlyDeleteSnippet,
  getTrashNotes,
  restoreNote,
  permanentlyDeleteNote,
  getAllNoteSubjectsRaw
} from '../utils/db';

export default function TrashModal({ onClose, subjects, onSnippetRestored, onShowToast }) {
  const [trashList, setTrashList] = useState([]);
  const [noteTrashList, setNoteTrashList] = useState([]);
  const [noteSubjects, setNoteSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const loadTrash = async () => {
    setLoading(true);
    try {
      const [snips, notes, nSubs] = await Promise.all([
        getTrashSnippets(),
        getTrashNotes(),
        getAllNoteSubjectsRaw()
      ]);
      setTrashList(snips);
      setNoteTrashList(notes);
      setNoteSubjects(nSubs);
    } catch (err) {
      console.error('Failed to load trash:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTrash();
  }, []);

  const handleRestoreSnippet = async (snippet) => {
    try {
      await restoreSnippet(snippet.id);
      setTrashList((prev) => prev.filter((s) => s.id !== snippet.id));
      onSnippetRestored();
      onShowToast(`Restored "${snippet.title}"`);
    } catch (err) {
      alert(`Failed to restore: ${err.message}`);
    }
  };

  const handlePermanentDeleteSnippet = async (snippet) => {
    if (window.confirm(`Permanently delete "${snippet.title}"? This cannot be undone.`)) {
      try {
        await permanentlyDeleteSnippet(snippet.id);
        setTrashList((prev) => prev.filter((s) => s.id !== snippet.id));
        onSnippetRestored();
        onShowToast(`Permanently deleted "${snippet.title}"`);
      } catch (err) {
        alert(`Failed to delete: ${err.message}`);
      }
    }
  };

  const handleRestoreNote = async (note) => {
    try {
      await restoreNote(note.id);
      setNoteTrashList((prev) => prev.filter((n) => n.id !== note.id));
      onSnippetRestored();
      onShowToast(`Restored note "${note.title}"`);
    } catch (err) {
      alert(`Failed to restore note: ${err.message}`);
    }
  };

  const handlePermanentDeleteNote = async (note) => {
    if (window.confirm(`Permanently delete note "${note.title}" and its attachments? This cannot be undone.`)) {
      try {
        await permanentlyDeleteNote(note.id);
        setNoteTrashList((prev) => prev.filter((n) => n.id !== note.id));
        onSnippetRestored();
        onShowToast(`Permanently deleted "${note.title}"`);
      } catch (err) {
        alert(`Failed to delete note: ${err.message}`);
      }
    }
  };

  const getSubjectName = (subId) => subjects.find((s) => s.id === subId)?.name || 'Unknown';
  const getNoteSubjectName = (subId) => noteSubjects.find((s) => s.id === subId)?.name || 'Notes';
  const totalCount = trashList.length + noteTrashList.length;

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '560px',
          maxHeight: 'calc(100vh - 40px)',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: 'var(--radius-l)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-base)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Trash2 size={16} color="var(--danger)" />
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Trash ({totalCount})
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'transparent', color: 'var(--text-dim)', padding: '6px', borderRadius: 'var(--radius-s)' }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {loading ? (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-dim)', fontSize: '13px' }}>
              Loading trash…
            </div>
          ) : totalCount === 0 ? (
            <div style={{ padding: '36px 16px', textAlign: 'center', color: 'var(--text-dim)' }}>
              <Trash2 size={32} style={{ opacity: 0.3, marginBottom: '8px' }} />
              <p style={{ margin: 0, fontSize: '13px' }}>Trash is empty. Deleted snippets and notes will appear here.</p>
            </div>
          ) : (
            <>
              {noteTrashList.length > 0 && (
                <div style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-dim)', marginTop: '2px' }}>
                  Deleted Notes ({noteTrashList.length})
                </div>
              )}
              {noteTrashList.map((note) => (
                <div
                  key={note.id}
                  style={{
                    background: 'var(--bg-base)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-m)',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px'
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      <FileText size={13} color="var(--accent)" />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note.title}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: 'var(--text-dim)', marginTop: '3px' }}>
                      <span>{getNoteSubjectName(note.subjectId)}</span>
                      <span>·</span>
                      <span>Note</span>
                      <span>·</span>
                      <span>Deleted {note.deleted_at ? new Date(note.deleted_at).toLocaleDateString() : ''}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      onClick={() => handleRestoreNote(note)}
                      style={{
                        minHeight: '36px',
                        background: 'var(--bg-raised)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-s)',
                        padding: '6px 12px',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                        fontWeight: 500,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}
                    >
                      <RotateCcw size={13} color="var(--accent)" />
                      <span>Restore</span>
                    </button>
                    <button
                      onClick={() => handlePermanentDeleteNote(note)}
                      title="Delete permanently"
                      style={{
                        minHeight: '36px',
                        background: 'transparent',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-s)',
                        padding: '6px 10px',
                        color: 'var(--danger)'
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}

              {trashList.length > 0 && (
                <div style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-dim)', marginTop: noteTrashList.length ? '8px' : '2px' }}>
                  Deleted Code Snippets ({trashList.length})
                </div>
              )}
              {trashList.map((snip) => (
                <div
                  key={snip.id}
                  style={{
                    background: 'var(--bg-base)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-m)',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px'
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      <Code2 size={13} color="var(--text-dim)" />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{snip.title}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: 'var(--text-dim)', marginTop: '3px' }}>
                      <span>{getSubjectName(snip.subjectId)}</span>
                      <span>·</span>
                      <span style={{ textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>{snip.language}</span>
                      <span>·</span>
                      <span>Deleted {snip.deleted_at ? new Date(snip.deleted_at).toLocaleDateString() : ''}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      onClick={() => handleRestoreSnippet(snip)}
                      style={{
                        minHeight: '36px',
                        background: 'var(--bg-raised)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-s)',
                        padding: '6px 12px',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                        fontWeight: 500,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}
                    >
                      <RotateCcw size={13} color="var(--accent)" />
                      <span>Restore</span>
                    </button>
                    <button
                      onClick={() => handlePermanentDeleteSnippet(snip)}
                      title="Delete permanently"
                      style={{
                        minHeight: '36px',
                        background: 'transparent',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-s)',
                        padding: '6px 10px',
                        color: 'var(--danger)'
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
