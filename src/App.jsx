import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import './App.css';
import Navbar from './components/Navbar';
import GlobalSearchBar from './components/GlobalSearchBar';
import SerialListView from './components/SerialListView';
import RevisionView from './components/RevisionView';
import SettingsView from './components/SettingsView';

const NotesSection = lazy(() => import('./components/notes/NotesSection'));
import CodeDetailModal from './components/CodeDetailModal';
import NewSnippetModal from './components/NewSnippetModal';
import SubjectModal from './components/SubjectModal';
import BackupModal from './components/BackupModal';
import PhoneConnectModal from './components/PhoneConnectModal';
import TrashModal from './components/TrashModal';
import Toast from './components/Toast';
import { INITIAL_SUBJECTS, INITIAL_SNIPPETS } from './data/initialData';
import {
  getAllSubjects,
  getAllSnippets,
  getTrashSnippets,
  getTrashNotes,
  putSubject,
  putSnippet,
  softDeleteSnippet,
  softDeleteSubject,
  bulkPutSubjects,
  bulkPutSnippets,
  seedIfEmpty
} from './utils/db';
import {
  initSyncEngine,
  triggerSync,
  refreshLocalSyncConnection,
  getActiveSyncMode,
  subscribeSyncStatus,
  subscribeDataChanges
} from './utils/syncEngine';
import { recordChangeAndCheckAutoBackup } from './utils/backupService';
import { cleanPastedContent } from './utils/clipboardClean';

export default function App() {
  const [subjects, setSubjects] = useState([]);
  const [snippets, setSnippets] = useState([]);
  const [trashCount, setTrashCount] = useState(0);
  const [activeSubjectId, setActiveSubjectId] = useState('sub-dsa');
  const handleSelectSubjectTab = (subId) => {
    setActiveSubjectId(subId);
  };
  const [syncStatus, setSyncStatus] = useState('offline');

  // Views: 'list' (Serial Wise List), 'notes' (Academic Notes Vault), 'revision' (Recall), or 'settings'
  const [activeView, setActiveView] = useState('list');

  // Modals
  const [selectedSnippet, setSelectedSnippet] = useState(null);
  const [isNewSnippetModalOpen, setIsNewSnippetModalOpen] = useState(false);
  const [newSnippetDefaultChapter, setNewSnippetDefaultChapter] = useState('');
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isPhoneModalOpen, setIsPhoneModalOpen] = useState(false);
  const [isTrashModalOpen, setIsTrashModalOpen] = useState(false);

  // Toast
  const [toastMessage, setToastMessage] = useState('');

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage('');
    }, 2800);
  };

  // Load vault data from local IndexedDB
  const reloadFromLocalDB = useCallback(async () => {
    try {
      const [localSubs, localSnips, trashSnips, trashNs] = await Promise.all([
        getAllSubjects(),
        getAllSnippets(),
        getTrashSnippets(),
        getTrashNotes()
      ]);
      setSubjects(localSubs);
      setSnippets(localSnips);
      setTrashCount(trashSnips.length + trashNs.length);
    } catch (err) {
      console.error('Failed to load local DB:', err);
    }
  }, []);

  // 1. Initial Load: Seed DB if empty, initialize sync engine, check auth
  useEffect(() => {
    let isMounted = true;

    async function initialize() {
      // Seed default samples if IndexedDB is brand new
      await seedIfEmpty(INITIAL_SUBJECTS, INITIAL_SNIPPETS);
      if (!isMounted) return;

      await reloadFromLocalDB();

      // Initialize local LAN / USB sync engine
      initSyncEngine();
    }

    initialize();

    // Subscribe to sync status updates
    const unsubStatus = subscribeSyncStatus((status) => {
      if (isMounted) setSyncStatus(status);
    });

    // Subscribe to external data changes (e.g. from cloud realtime sync)
    const unsubData = subscribeDataChanges(() => {
      if (isMounted) reloadFromLocalDB();
    });

    return () => {
      isMounted = false;
      unsubStatus();
      unsubData();
    };
  }, [reloadFromLocalDB]);

  // Global ChatGPT LaTeX & invisible-character paste cleaner for text inputs/textareas
  useEffect(() => {
    const handleGlobalPaste = (e) => {
      const el = e.target;
      if (!el || el.closest?.('.cm-editor')) return;
      if (el.getAttribute?.('data-raw-paste') === 'true') return;
      const tag = (el.tagName || '').toLowerCase();
      if (tag !== 'input' && tag !== 'textarea') return;
      if (tag === 'input') {
        const type = (el.type || 'text').toLowerCase();
        if (type === 'password' || type === 'email' || type === 'url' || type === 'number') return;
      }
      const raw = e.clipboardData?.getData('text/plain');
      if (!raw) return;
      const cleaned = cleanPastedContent(raw, { mode: 'prose' });
      if (!cleaned.changed) return;

      e.preventDefault();
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      let insertText = cleaned.text;
      if (tag === 'input') {
        insertText = insertText.replace(/\n+/g, ' ');
      }
      const nextValue = el.value.slice(0, start) + insertText + el.value.slice(end);
      const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(el, nextValue);
      } else {
        el.value = nextValue;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      const nextCaret = start + insertText.length;
      try {
        el.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // ignore selection errors on unsupported input types
      }
      showToast('Cleaned ChatGPT formatting');
    };
    document.addEventListener('paste', handleGlobalPaste);
    return () => document.removeEventListener('paste', handleGlobalPaste);
  }, []);

  // Ensure active subject always points to a valid subject
  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.id === activeSubjectId)) {
      setActiveSubjectId(subjects[0].id);
    }
  }, [subjects, activeSubjectId]);

  const activeSubject =
    subjects.find((s) => s.id === activeSubjectId) ||
    subjects[0] || {
      id: 'sub-default',
      name: 'General',
      color: '#2dd4bf'
    };

  const currentSubjectSnippets = snippets.filter((s) => s.subjectId === activeSubject.id);

  // Snippet Handlers (Offline-First: write locally immediately, sync in background)
  const handleCreateSnippet = async (newSnippet) => {
    try {
      await putSnippet(newSnippet, true);
      await reloadFromLocalDB();
      recordChangeAndCheckAutoBackup();
      showToast(`Saved "${newSnippet.title}"`);
      if (newSnippet.subjectId !== activeSubjectId) {
        setActiveSubjectId(newSnippet.subjectId);
      }
      triggerSync();
    } catch (err) {
      alert(`Save error: ${err.message}`);
    }
  };

  const handleUpdateSnippet = async (updatedSnippet, opts = {}) => {
    try {
      await putSnippet(updatedSnippet, true);
      await reloadFromLocalDB();
      recordChangeAndCheckAutoBackup();
      setSelectedSnippet(updatedSnippet);
      if (!opts?.silent) showToast('Updated');
      triggerSync();
    } catch (err) {
      alert(`Update error: ${err.message}`);
    }
  };

  const handleDeleteSnippet = async (snippetId) => {
    try {
      // Soft delete: moves to Trash so data is never permanently lost accidentally
      await softDeleteSnippet(snippetId);
      await reloadFromLocalDB();
      recordChangeAndCheckAutoBackup();
      showToast('Moved to Trash (recoverable)');
      if (selectedSnippet && selectedSnippet.id === snippetId) {
        setSelectedSnippet(null);
      }
      triggerSync();
    } catch (err) {
      alert(`Delete error: ${err.message}`);
    }
  };

  const handleMoveSnippet = async (snippetId, direction, chapterScope = null) => {
    const scopePool =
      chapterScope === null
        ? currentSubjectSnippets
        : currentSubjectSnippets.filter(
            (s) => (s.chapter || '').trim().toLowerCase() === chapterScope.trim().toLowerCase()
          );
    const list = scopePool
      .slice()
      .sort((a, b) => (a.serialNumber || 0) - (b.serialNumber || 0));
    const currentIndex = list.findIndex((s) => s.id === snippetId);
    if (currentIndex === -1) return;

    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    const current = { ...list[currentIndex] };
    const target = { ...list[targetIndex] };
    const now = new Date().toISOString();

    let curSerial = current.serialNumber;
    let tgtSerial = target.serialNumber;
    if (curSerial === tgtSerial) {
      curSerial = currentIndex + 1;
      tgtSerial = targetIndex + 1;
    }
    current.serialNumber = tgtSerial;
    current.updated_at = now;
    target.serialNumber = curSerial;
    target.updated_at = now;

    await Promise.all([putSnippet(current, true), putSnippet(target, true)]);
    await reloadFromLocalDB();
    recordChangeAndCheckAutoBackup();
    showToast(`Reordered #${current.serialNumber}`);
    triggerSync();
  };

  const handleCreateChapter = async (subjectId, chapterName) => {
    const trimmed = String(chapterName || '').trim();
    if (!trimmed) return;
    const sub = subjects.find((s) => s.id === subjectId);
    if (!sub) return;
    const existing = Array.isArray(sub.chapters) ? sub.chapters : [];
    if (existing.some((c) => c.trim().toLowerCase() === trimmed.toLowerCase())) {
      showToast(`"${trimmed}" already exists`);
      return;
    }
    const updated = {
      ...sub,
      chapters: [...existing, trimmed],
      updated_at: new Date().toISOString()
    };
    await putSubject(updated, true);
    await reloadFromLocalDB();
    recordChangeAndCheckAutoBackup();
    showToast(`Added "${trimmed}"`);
    triggerSync();
  };

  const handleDeleteChapter = async (subjectId, chapterName) => {
    const sub = subjects.find((s) => s.id === subjectId);
    if (!sub) return;
    const targetKey = chapterName.trim().toLowerCase();
    const now = new Date().toISOString();
    const updatedSub = {
      ...sub,
      chapters: (Array.isArray(sub.chapters) ? sub.chapters : []).filter(
        (c) => c.trim().toLowerCase() !== targetKey
      ),
      updated_at: now
    };
    await putSubject(updatedSub, true);

    const affected = snippets.filter(
      (s) => s.subjectId === subjectId && (s.chapter || '').trim().toLowerCase() === targetKey
    );
    for (const snip of affected) {
      await putSnippet({ ...snip, chapter: '', updated_at: now }, true);
    }

    await reloadFromLocalDB();
    recordChangeAndCheckAutoBackup();
    showToast(`Removed "${chapterName}"`);
    triggerSync();
  };

  const handleRenameChapter = async (subjectId, oldName, newName) => {
    const trimmed = String(newName || '').trim();
    const oldTrimmed = String(oldName || '').trim();
    if (!trimmed || !oldTrimmed || trimmed === oldTrimmed) return;
    const sub = subjects.find((s) => s.id === subjectId);
    if (!sub) return;
    const oldKey = oldTrimmed.toLowerCase();
    const newKey = trimmed.toLowerCase();
    const existing = Array.isArray(sub.chapters) ? sub.chapters : [];

    // Block colliding with a different existing chapter name
    if (
      newKey !== oldKey &&
      existing.some((c) => c.trim().toLowerCase() === newKey)
    ) {
      showToast(`"${trimmed}" already exists`);
      return;
    }

    const now = new Date().toISOString();
    const hadInSubject = existing.some((c) => c.trim().toLowerCase() === oldKey);
    const nextChapters = hadInSubject
      ? existing.map((c) => (c.trim().toLowerCase() === oldKey ? trimmed : c))
      : [...existing, trimmed];

    await putSubject({ ...sub, chapters: nextChapters, updated_at: now }, true);

    const affected = snippets.filter(
      (s) => s.subjectId === subjectId && (s.chapter || '').trim().toLowerCase() === oldKey
    );
    for (const snip of affected) {
      await putSnippet({ ...snip, chapter: trimmed, updated_at: now }, true);
    }

    await reloadFromLocalDB();
    recordChangeAndCheckAutoBackup();
    showToast(`Renamed to "${trimmed}"`);
    triggerSync();
  };

  // Subject Handlers
  const handleCreateSubject = async (newSubject) => {
    try {
      await putSubject(newSubject, true);
      await reloadFromLocalDB();
      recordChangeAndCheckAutoBackup();
      setActiveSubjectId(newSubject.id);
      showToast(`Subject "${newSubject.name}" created`);
      triggerSync();
    } catch (err) {
      alert(`Error creating subject: ${err.message}`);
    }
  };

  const handleDeleteSubject = async (subjectId) => {
    try {
      await softDeleteSubject(subjectId);
      // Soft delete snippets under this subject
      const relatedSnippets = snippets.filter((s) => s.subjectId === subjectId);
      for (const snip of relatedSnippets) {
        await softDeleteSnippet(snip.id);
      }
      await reloadFromLocalDB();
      recordChangeAndCheckAutoBackup();
      showToast('Subject & snippets moved to Trash');
      triggerSync();
    } catch (err) {
      alert(`Error deleting subject: ${err.message}`);
    }
  };

  // Backup & Restore Handlers
  const handleImportData = async (newSubjects, newSnippets) => {
    try {
      await bulkPutSubjects(newSubjects);
      await bulkPutSnippets(newSnippets);
      await reloadFromLocalDB();
      showToast('Vault backup imported');
      if (newSubjects.length > 0) {
        setActiveSubjectId(newSubjects[0].id);
      }
      triggerSync();
    } catch (err) {
      alert(`Import failed: ${err.message}`);
    }
  };

  const handleResetToDefaults = async () => {
    try {
      await bulkPutSubjects(INITIAL_SUBJECTS);
      await bulkPutSnippets(INITIAL_SNIPPETS);
      await reloadFromLocalDB();
      setActiveSubjectId(INITIAL_SUBJECTS[0].id);
      showToast('Reset to default samples');
      triggerSync();
    } catch (err) {
      alert(`Reset error: ${err.message}`);
    }
  };

  const handleManualSync = async () => {
    const mode = getActiveSyncMode();
    if (mode === 'none') {
      setIsPhoneModalOpen(true);
      return;
    }
    const success = await triggerSync();
    if (success) {
      showToast('Synced with laptop vault');
      await reloadFromLocalDB();
    } else {
      showToast('Offline — changes saved locally');
    }
  };

  return (
    <div className="app-layout">
      {/* Navbar with simplified List / Graph / Recall / Settings nav */}
      <Navbar
        activeView={activeView}
        setActiveView={setActiveView}
        subjects={subjects}
        activeSubjectId={activeSubjectId}
        setActiveSubjectId={handleSelectSubjectTab}
        snippets={snippets}
        syncStatus={syncStatus}
        onManualSync={handleManualSync}
        onOpenSubjectModal={() => setIsSubjectModalOpen(true)}
        onDeleteSubject={handleDeleteSubject}
        onOpenNewSnippetModal={() => {
          setNewSnippetDefaultChapter('');
          setIsNewSnippetModalOpen(true);
        }}
        trashCount={trashCount}
      />

      {/* Main Content Area */}
      <main className="main-content">
        {/* Single unified search bar on List view */}
        {activeView === 'list' && (
          <GlobalSearchBar
            snippets={snippets}
            subjects={subjects}
            activeSubject={activeSubject}
            onSelectSnippet={(snip) => setSelectedSnippet(snip)}
            onSelectSubject={(subId) => setActiveSubjectId(subId)}
          />
        )}

        {/* Dynamic View: List, Graph, Revision, or Settings */}
        {activeView === 'list' ? (
          <SerialListView
            key={activeSubject.id}
            subject={activeSubject}
            snippets={currentSubjectSnippets}
            onSelectSnippet={(snip) => setSelectedSnippet(snip)}
            onAddNewSnippet={() => {
              setNewSnippetDefaultChapter('');
              setIsNewSnippetModalOpen(true);
            }}
            onAddSnippetInChapter={(chapterName) => {
              setNewSnippetDefaultChapter(chapterName);
              setIsNewSnippetModalOpen(true);
            }}
            onCreateChapter={handleCreateChapter}
            onRenameChapter={handleRenameChapter}
            onDeleteChapter={handleDeleteChapter}
            onMoveSnippet={handleMoveSnippet}
            onDeleteSnippet={handleDeleteSnippet}
            onShowToast={showToast}
            onUpdateSnippet={handleUpdateSnippet}
          />
        ) : activeView === 'revision' ? (
          <RevisionView
            subject={activeSubject}
            snippets={currentSubjectSnippets}
            allSubjects={subjects}
            allSnippets={snippets}
            onUpdateSnippet={handleUpdateSnippet}
            onSelectSnippet={(snip) => setSelectedSnippet(snip)}
            onShowToast={showToast}
          />
        ) : activeView === 'settings' ? (
          <SettingsView
            syncStatus={syncStatus}
            trashCount={trashCount}
            subjectsCount={subjects.length}
            snippetsCount={snippets.length}
            onManualSync={handleManualSync}
            onOpenPhoneModal={() => setIsPhoneModalOpen(true)}
            onOpenSubjectModal={() => setIsSubjectModalOpen(true)}
            onOpenBackupModal={() => setIsBackupModalOpen(true)}
            onOpenTrashModal={() => setIsTrashModalOpen(true)}
          />
        ) : (
          <Suspense
            fallback={
              <div style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--text-dim)', fontSize: '13.5px' }}>
                Loading Notes…
              </div>
            }
          >
            <NotesSection
              codeSubjects={subjects}
              onTrashChanged={reloadFromLocalDB}
              onShowToast={showToast}
            />
          </Suspense>
        )}
      </main>

      {/* Code Detail & Full Access Modal */}
      {selectedSnippet && (
        <CodeDetailModal
          snippet={selectedSnippet}
          subject={subjects.find((s) => s.id === selectedSnippet.subjectId) || activeSubject}
          onClose={() => setSelectedSnippet(null)}
          onUpdateSnippet={handleUpdateSnippet}
          onDeleteSnippet={handleDeleteSnippet}
          onDuplicateSnippet={handleCreateSnippet}
          onShowToast={showToast}
        />
      )}

      {/* New Snippet Modal */}
      {isNewSnippetModalOpen && (
        <NewSnippetModal
          subjects={subjects}
          activeSubjectId={activeSubjectId}
          initialChapter={newSnippetDefaultChapter}
          currentSnippetsCount={currentSubjectSnippets.length}
          onClose={() => {
            setIsNewSnippetModalOpen(false);
            setNewSnippetDefaultChapter('');
          }}
          onCreateSnippet={handleCreateSnippet}
          onShowToast={showToast}
        />
      )}

      {/* Subject Manager Modal */}
      {isSubjectModalOpen && (
        <SubjectModal
          onClose={() => setIsSubjectModalOpen(false)}
          onCreateSubject={handleCreateSubject}
          subjects={subjects}
          onDeleteSubject={handleDeleteSubject}
          onShowToast={showToast}
        />
      )}

      {/* Backup Modal */}
      {isBackupModalOpen && (
        <BackupModal
          onClose={() => setIsBackupModalOpen(false)}
          subjects={subjects}
          snippets={snippets}
          onImportData={handleImportData}
          onResetToDefaults={handleResetToDefaults}
          onShowToast={showToast}
        />
      )}

      {/* Phone / Laptop Local Sync Modal */}
      {isPhoneModalOpen && (
        <PhoneConnectModal
          syncStatus={syncStatus}
          onManualSync={handleManualSync}
          onSyncStateChanged={async () => {
            refreshLocalSyncConnection();
            await reloadFromLocalDB();
          }}
          onClose={() => setIsPhoneModalOpen(false)}
          onShowToast={showToast}
        />
      )}

      {/* Trash Modal (Soft Deletes / Recovery) */}
      {isTrashModalOpen && (
        <TrashModal
          subjects={subjects}
          onClose={() => setIsTrashModalOpen(false)}
          onSnippetRestored={async () => {
            await reloadFromLocalDB();
            triggerSync();
          }}
          onShowToast={showToast}
        />
      )}

      {/* Toast Notification */}
      <Toast message={toastMessage} />
    </div>
  );
}
