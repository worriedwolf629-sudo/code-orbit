import { openDB } from 'idb';

const DB_NAME = 'codeorbit_vault_db';
const DB_VERSION = 2;

let dbPromise = null;

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // v1 stores (preserved untouched)
        if (!db.objectStoreNames.contains('subjects')) {
          const subjectStore = db.createObjectStore('subjects', { keyPath: 'id' });
          subjectStore.createIndex('updated_at', 'updated_at');
          subjectStore.createIndex('deleted_at', 'deleted_at');
        }

        if (!db.objectStoreNames.contains('snippets')) {
          const snippetStore = db.createObjectStore('snippets', { keyPath: 'id' });
          snippetStore.createIndex('subjectId', 'subjectId');
          snippetStore.createIndex('updated_at', 'updated_at');
          snippetStore.createIndex('deleted_at', 'deleted_at');
        }

        if (!db.objectStoreNames.contains('sync_queue')) {
          const queueStore = db.createObjectStore('sync_queue', {
            keyPath: 'id',
            autoIncrement: true
          });
          queueStore.createIndex('created_at', 'created_at');
        }

        if (!db.objectStoreNames.contains('metadata')) {
          db.createObjectStore('metadata', { keyPath: 'key' });
        }

        // v2 stores: Academic Notes Vault (independent of coding snippets)
        if (!db.objectStoreNames.contains('note_subjects')) {
          const ns = db.createObjectStore('note_subjects', { keyPath: 'id' });
          ns.createIndex('updated_at', 'updated_at');
          ns.createIndex('deleted_at', 'deleted_at');
        }

        if (!db.objectStoreNames.contains('note_chapters')) {
          const nc = db.createObjectStore('note_chapters', { keyPath: 'id' });
          nc.createIndex('subjectId', 'subjectId');
          nc.createIndex('updated_at', 'updated_at');
          nc.createIndex('deleted_at', 'deleted_at');
        }

        if (!db.objectStoreNames.contains('notes')) {
          const nt = db.createObjectStore('notes', { keyPath: 'id' });
          nt.createIndex('subjectId', 'subjectId');
          nt.createIndex('chapterId', 'chapterId');
          nt.createIndex('updated_at', 'updated_at');
          nt.createIndex('deleted_at', 'deleted_at');
        }

        if (!db.objectStoreNames.contains('note_attachments')) {
          const na = db.createObjectStore('note_attachments', { keyPath: 'id' });
          na.createIndex('noteId', 'noteId');
          na.createIndex('updated_at', 'updated_at');
        }
      }
    });
  }
  return dbPromise;
}

// -----------------------------------------------------------------------------
// SUBJECTS
// -----------------------------------------------------------------------------

export async function getAllSubjects() {
  const db = await getDB();
  const all = await db.getAll('subjects');
  return all.filter((s) => !s.deleted_at);
}

export async function getAllSubjectsRaw() {
  const db = await getDB();
  return db.getAll('subjects');
}

export async function putSubject(subject, enqueueSync = true) {
  const db = await getDB();
  const now = new Date().toISOString();
  const item = {
    ...subject,
    updated_at: subject.updated_at || now,
    created_at: subject.created_at || now,
    deleted_at: subject.deleted_at || null
  };
  await db.put('subjects', item);

  if (enqueueSync) {
    await queueMutation('upsert', 'subjects', item);
  }
  return item;
}

export async function bulkPutSubjects(subjects) {
  const db = await getDB();
  const tx = db.transaction('subjects', 'readwrite');
  for (const s of subjects) {
    await tx.store.put(s);
  }
  await tx.done;
}

export async function softDeleteSubject(subjectId) {
  const db = await getDB();
  const subject = await db.get('subjects', subjectId);
  if (!subject) return null;

  const now = new Date().toISOString();
  const updated = {
    ...subject,
    deleted_at: now,
    updated_at: now
  };
  await db.put('subjects', updated);
  await queueMutation('upsert', 'subjects', updated);
  return updated;
}

// -----------------------------------------------------------------------------
// SNIPPETS
// -----------------------------------------------------------------------------

export async function getAllSnippets() {
  const db = await getDB();
  const all = await db.getAll('snippets');
  return all.filter((s) => !s.deleted_at);
}

export async function getAllSnippetsRaw() {
  const db = await getDB();
  return db.getAll('snippets');
}

export async function getTrashSnippets() {
  const db = await getDB();
  const all = await db.getAll('snippets');
  return all
    .filter((s) => Boolean(s.deleted_at))
    .sort((a, b) => new Date(b.deleted_at).getTime() - new Date(a.deleted_at).getTime());
}

export async function putSnippet(snippet, enqueueSync = true) {
  const db = await getDB();
  const now = new Date().toISOString();
  const item = {
    ...snippet,
    tags: Array.isArray(snippet.tags) ? snippet.tags : [],
    code: typeof snippet.code === 'string' ? snippet.code : '',
    title: typeof snippet.title === 'string' ? snippet.title : 'Untitled Snippet',
    updated_at: snippet.updated_at || now,
    created_at: snippet.created_at || now,
    deleted_at: snippet.deleted_at || null
  };
  await db.put('snippets', item);

  if (enqueueSync) {
    await queueMutation('upsert', 'snippets', item);
  }
  return item;
}

export async function bulkPutSnippets(snippets) {
  const db = await getDB();
  const tx = db.transaction('snippets', 'readwrite');
  for (const s of snippets) {
    await tx.store.put(s);
  }
  await tx.done;
}

export async function softDeleteSnippet(snippetId) {
  const db = await getDB();
  const snippet = await db.get('snippets', snippetId);
  if (!snippet) return null;

  const now = new Date().toISOString();
  const updated = {
    ...snippet,
    deleted_at: now,
    updated_at: now
  };
  await db.put('snippets', updated);
  await queueMutation('upsert', 'snippets', updated);
  return updated;
}

export async function restoreSnippet(snippetId) {
  const db = await getDB();
  const snippet = await db.get('snippets', snippetId);
  if (!snippet) return null;

  const now = new Date().toISOString();
  const updated = {
    ...snippet,
    deleted_at: null,
    updated_at: now
  };
  await db.put('snippets', updated);
  await queueMutation('upsert', 'snippets', updated);
  return updated;
}

export async function permanentlyDeleteSnippet(snippetId) {
  const db = await getDB();
  await db.delete('snippets', snippetId);
  await queueMutation('delete', 'snippets', { id: snippetId });
}

// -----------------------------------------------------------------------------
// METADATA & SETTINGS
// -----------------------------------------------------------------------------

export async function getMeta(key, defaultValue = null) {
  try {
    const db = await getDB();
    const entry = await db.get('metadata', key);
    return entry ? entry.value : defaultValue;
  } catch {
    return defaultValue;
  }
}

export async function setMeta(key, value) {
  try {
    const db = await getDB();
    await db.put('metadata', { key, value, updated_at: new Date().toISOString() });
  } catch (err) {
    console.warn('Failed to save metadata:', key, err);
  }
}

// -----------------------------------------------------------------------------
// SYNC OUTBOX QUEUE
// -----------------------------------------------------------------------------

export async function queueMutation(action, table, data) {
  try {
    const db = await getDB();
    await db.add('sync_queue', {
      action, // 'upsert' | 'delete'
      table,  // 'subjects' | 'snippets'
      data,
      created_at: new Date().toISOString()
    });
  } catch (err) {
    console.error('Failed to queue sync mutation:', err);
  }
}

export async function getSyncQueue() {
  try {
    const db = await getDB();
    return await db.getAll('sync_queue');
  } catch {
    return [];
  }
}

export async function removeQueueItem(id) {
  try {
    const db = await getDB();
    await db.delete('sync_queue', id);
  } catch (err) {
    console.error('Failed to dequeue sync item:', id, err);
  }
}

// -----------------------------------------------------------------------------
// SEEDING
// -----------------------------------------------------------------------------

export async function seedIfEmpty(defaultSubjects = [], defaultSnippets = []) {
  const db = await getDB();
  const existingCount = await db.count('subjects');

  if (existingCount === 0) {
    // Use an old deterministic timestamp so untouched default samples never
    // overwrite real user edits or deletes when syncing with another device.
    const seedUpdatedAt = '2026-01-01T00:00:00.000Z';
    const subjectsToSeed = defaultSubjects.map((s) => ({
      ...s,
      created_at: s.createdAt ? `${s.createdAt}T00:00:00.000Z` : seedUpdatedAt,
      updated_at: seedUpdatedAt,
      deleted_at: null
    }));

    const snippetsToSeed = defaultSnippets.map((s) => ({
      ...s,
      code: s.code || '',
      tags: Array.isArray(s.tags) ? s.tags : [],
      created_at: s.createdAt ? `${s.createdAt}T00:00:00.000Z` : seedUpdatedAt,
      updated_at: seedUpdatedAt,
      deleted_at: null
    }));

    await bulkPutSubjects(subjectsToSeed);
    await bulkPutSnippets(snippetsToSeed);
    return { seeded: true, subjects: subjectsToSeed, snippets: snippetsToSeed };
  }

  return { seeded: false };
}

// -----------------------------------------------------------------------------
// NOTES VAULT (Subjects -> Chapters -> Notes -> Binary Blob Attachments)
// -----------------------------------------------------------------------------

export async function getAllNoteSubjects() {
  const db = await getDB();
  const all = await db.getAll('note_subjects');
  return all
    .filter((s) => !s.deleted_at)
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name));
}

export async function getAllNoteSubjectsRaw() {
  const db = await getDB();
  return db.getAll('note_subjects');
}

export async function putNoteSubject(subject, enqueueSync = true) {
  const db = await getDB();
  const now = new Date().toISOString();
  const item = {
    ...subject,
    created_at: subject.created_at || now,
    updated_at: subject.updated_at || now,
    deleted_at: subject.deleted_at || null
  };
  await db.put('note_subjects', item);
  if (enqueueSync) await queueMutation('upsert', 'note_subjects', item);
  return item;
}

export async function softDeleteNoteSubjectCascade(subjectId) {
  const db = await getDB();
  const now = new Date().toISOString();
  const sub = await db.get('note_subjects', subjectId);
  if (sub) {
    const upd = { ...sub, deleted_at: now, updated_at: now };
    await db.put('note_subjects', upd);
    await queueMutation('upsert', 'note_subjects', upd);
  }
  const chapters = await db.getAllFromIndex('note_chapters', 'subjectId', subjectId);
  for (const ch of chapters) {
    if (!ch.deleted_at) {
      const upd = { ...ch, deleted_at: now, updated_at: now };
      await db.put('note_chapters', upd);
      await queueMutation('upsert', 'note_chapters', upd);
    }
  }
  const notes = await db.getAllFromIndex('notes', 'subjectId', subjectId);
  for (const n of notes) {
    if (!n.deleted_at) {
      const upd = { ...n, deleted_at: now, updated_at: now };
      await db.put('notes', upd);
      await queueMutation('upsert', 'notes', upd);
    }
  }
}

export async function getAllNoteChapters() {
  const db = await getDB();
  const all = await db.getAll('note_chapters');
  return all
    .filter((c) => !c.deleted_at)
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name));
}

export async function getAllNoteChaptersRaw() {
  const db = await getDB();
  return db.getAll('note_chapters');
}

export async function putNoteChapter(chapter, enqueueSync = true) {
  const db = await getDB();
  const now = new Date().toISOString();
  const item = {
    ...chapter,
    created_at: chapter.created_at || now,
    updated_at: chapter.updated_at || now,
    deleted_at: chapter.deleted_at || null
  };
  await db.put('note_chapters', item);
  if (enqueueSync) await queueMutation('upsert', 'note_chapters', item);
  return item;
}

export async function softDeleteNoteChapterCascade(chapterId) {
  const db = await getDB();
  const now = new Date().toISOString();
  const ch = await db.get('note_chapters', chapterId);
  if (ch) {
    const upd = { ...ch, deleted_at: now, updated_at: now };
    await db.put('note_chapters', upd);
    await queueMutation('upsert', 'note_chapters', upd);
  }
  const notes = await db.getAllFromIndex('notes', 'chapterId', chapterId);
  for (const n of notes) {
    if (!n.deleted_at) {
      const upd = { ...n, deleted_at: now, updated_at: now };
      await db.put('notes', upd);
      await queueMutation('upsert', 'notes', upd);
    }
  }
}

export async function getAllNotes() {
  const db = await getDB();
  const all = await db.getAll('notes');
  return all.filter((n) => !n.deleted_at);
}

export async function getAllNotesRaw() {
  const db = await getDB();
  return db.getAll('notes');
}

export async function getTrashNotes() {
  const db = await getDB();
  const all = await db.getAll('notes');
  return all
    .filter((n) => Boolean(n.deleted_at))
    .sort((a, b) => new Date(b.deleted_at).getTime() - new Date(a.deleted_at).getTime());
}

export async function putNote(note, enqueueSync = true) {
  const db = await getDB();
  const now = new Date().toISOString();
  const item = {
    ...note,
    tags: Array.isArray(note.tags) ? note.tags : [],
    title: typeof note.title === 'string' && note.title.trim() ? note.title : 'Untitled Note',
    created_at: note.created_at || now,
    updated_at: note.updated_at || now,
    deleted_at: note.deleted_at || null
  };
  await db.put('notes', item);
  if (enqueueSync) await queueMutation('upsert', 'notes', item);
  return item;
}

export async function softDeleteNote(noteId) {
  const db = await getDB();
  const note = await db.get('notes', noteId);
  if (!note) return null;
  const now = new Date().toISOString();
  const updated = { ...note, deleted_at: now, updated_at: now };
  await db.put('notes', updated);
  await queueMutation('upsert', 'notes', updated);
  return updated;
}

export async function restoreNote(noteId) {
  const db = await getDB();
  const note = await db.get('notes', noteId);
  if (!note) return null;
  const now = new Date().toISOString();
  // Ensure parent subject & chapter are also restored so note is visible again
  const sub = await db.get('note_subjects', note.subjectId);
  if (sub?.deleted_at) {
    const uSub = { ...sub, deleted_at: null, updated_at: now };
    await db.put('note_subjects', uSub);
    await queueMutation('upsert', 'note_subjects', uSub);
  }
  const ch = await db.get('note_chapters', note.chapterId);
  if (ch?.deleted_at) {
    const uCh = { ...ch, deleted_at: null, updated_at: now };
    await db.put('note_chapters', uCh);
    await queueMutation('upsert', 'note_chapters', uCh);
  }
  const updated = { ...note, deleted_at: null, updated_at: now };
  await db.put('notes', updated);
  await queueMutation('upsert', 'notes', updated);
  return updated;
}

export async function permanentlyDeleteNote(noteId) {
  const db = await getDB();
  await db.delete('notes', noteId);
  await queueMutation('delete', 'notes', { id: noteId });
  const atts = await db.getAllFromIndex('note_attachments', 'noteId', noteId);
  for (const att of atts) {
    await db.delete('note_attachments', att.id);
    await queueMutation('delete', 'note_attachments', { id: att.id });
  }
}

export async function putNoteAttachment(attachment) {
  const db = await getDB();
  const now = new Date().toISOString();
  const item = {
    ...attachment,
    created_at: attachment.created_at || now,
    updated_at: attachment.updated_at || now,
    deleted_at: attachment.deleted_at || null
  };
  await db.put('note_attachments', item);
  return item;
}

export async function getNoteAttachment(id) {
  if (!id) return null;
  const db = await getDB();
  return db.get('note_attachments', id);
}

export async function getAllNoteAttachmentsRaw() {
  const db = await getDB();
  return db.getAll('note_attachments');
}

export async function deleteNoteAttachmentLocal(id) {
  if (!id) return;
  const db = await getDB();
  await db.delete('note_attachments', id);
}

export async function bulkPutNoteData({ noteSubjects = [], noteChapters = [], notes = [], noteAttachments = [] }) {
  const db = await getDB();
  if (noteSubjects.length) {
    const tx = db.transaction('note_subjects', 'readwrite');
    for (const s of noteSubjects) await tx.store.put(s);
    await tx.done;
  }
  if (noteChapters.length) {
    const tx = db.transaction('note_chapters', 'readwrite');
    for (const c of noteChapters) await tx.store.put(c);
    await tx.done;
  }
  if (notes.length) {
    const tx = db.transaction('notes', 'readwrite');
    for (const n of notes) await tx.store.put(n);
    await tx.done;
  }
  if (noteAttachments.length) {
    const tx = db.transaction('note_attachments', 'readwrite');
    for (const a of noteAttachments) await tx.store.put(a);
    await tx.done;
  }
}
