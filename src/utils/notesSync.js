import {
  getDB,
  getAllNoteSubjectsRaw,
  getAllNoteChaptersRaw,
  getAllNotesRaw,
  getAllNoteAttachmentsRaw,
  getSyncQueue,
  removeQueueItem
} from './db';
import {
  isLocalSyncConfigured,
  localSyncRequest,
  localUploadAttachment,
  localDownloadAttachment,
  getDeviceId
} from './localSyncClient';

const NOTE_TABLES = new Set(['note_subjects', 'note_chapters', 'notes', 'note_attachments']);
const notesChangeListeners = new Set();
let pendingNotesCount = 0;
let notesSyncInProgress = false;

export function subscribeNotesDataChanges(cb) {
  notesChangeListeners.add(cb);
  return () => notesChangeListeners.delete(cb);
}

function notifyNotesChanged() {
  notesChangeListeners.forEach((cb) => {
    try {
      cb();
    } catch (e) {
      console.warn('Notes listener error:', e);
    }
  });
}

export function getPendingNotesSyncCount() {
  return pendingNotesCount;
}

function parseMs(iso) {
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function stripBlobForMeta(att) {
  return {
    id: att.id,
    noteId: att.noteId || '',
    filename: att.filename || 'image',
    mimeType: att.mimeType || 'image/png',
    size: att.size || 0,
    width: att.width || null,
    height: att.height || null,
    created_at: att.created_at,
    updated_at: att.updated_at,
    deleted_at: att.deleted_at || null
  };
}

async function mergeLwwTable(db, storeName, items = []) {
  let changed = false;
  for (const rObj of items) {
    if (!rObj?.id) continue;
    const lObj = await db.get(storeName, rObj.id);
    if (!lObj) {
      await db.put(storeName, rObj);
      changed = true;
    } else {
      const rTime = parseMs(rObj.updated_at);
      const lTime = parseMs(lObj.updated_at);
      if (rTime > lTime || (rTime === lTime && rObj.deleted_at && !lObj.deleted_at)) {
        await db.put(storeName, rObj);
        changed = true;
      }
    }
  }
  return changed;
}

export async function runLocalNotesSync() {
  if (!isLocalSyncConfigured() || notesSyncInProgress) return false;
  notesSyncInProgress = true;

  try {
    const [noteSubjects, noteChapters, notes, rawAttachments, queue] = await Promise.all([
      getAllNoteSubjectsRaw(),
      getAllNoteChaptersRaw(),
      getAllNotesRaw(),
      getAllNoteAttachmentsRaw(),
      getSyncQueue()
    ]);

    const noteQueue = queue.filter((q) => NOTE_TABLES.has(q.table));
    const hardDeletes = noteQueue
      .filter((q) => q.action === 'delete' && q.data?.id)
      .map((q) => ({
        table: q.table,
        id: q.data.id,
        deleted_at: q.created_at || new Date().toISOString()
      }));

    const { data } = await localSyncRequest('/api/local-sync/notes-sync', {
      method: 'POST',
      body: {
        deviceId: getDeviceId(),
        noteSubjects,
        noteChapters,
        notes,
        noteAttachments: rawAttachments.map(stripBlobForMeta),
        hardDeletes
      },
      timeoutMs: 8000
    });

    for (const q of noteQueue) {
      await removeQueueItem(q.id);
    }

    const db = await getDB();
    let changed = false;

    for (const hd of data.hardDeletes || []) {
      if (!NOTE_TABLES.has(hd.table)) continue;
      const existing = await db.get(hd.table, hd.id);
      if (existing && parseMs(existing.updated_at) <= parseMs(hd.deleted_at)) {
        await db.delete(hd.table, hd.id);
        changed = true;
      }
    }

    if (await mergeLwwTable(db, 'note_subjects', data.noteSubjects)) changed = true;
    if (await mergeLwwTable(db, 'note_chapters', data.noteChapters)) changed = true;
    if (await mergeLwwTable(db, 'notes', data.notes)) changed = true;

    const serverHasFile = new Set(
      (data.noteAttachments || []).filter((a) => a.hasFile).map((a) => a.id)
    );
    let pendingUploads = 0;

    for (const att of rawAttachments) {
      if (att.deleted_at) continue;
      if (att.blob && (!att.syncedLocal || !serverHasFile.has(att.id))) {
        try {
          await localUploadAttachment(att.id, att.blob, att.mimeType);
          await db.put('note_attachments', { ...att, syncedLocal: true });
          serverHasFile.add(att.id);
        } catch {
          pendingUploads += 1;
        }
      }
    }

    for (const rAtt of data.noteAttachments || []) {
      if (!rAtt?.id || rAtt.deleted_at) continue;
      const local = await db.get('note_attachments', rAtt.id);
      if (local?.blob) {
        if (!local.syncedLocal && serverHasFile.has(rAtt.id)) {
          await db.put('note_attachments', { ...local, syncedLocal: true });
        }
        continue;
      }
      if (!rAtt.hasFile) {
        await db.put('note_attachments', {
          ...stripBlobForMeta(rAtt),
          blob: null,
          syncedLocal: false
        });
        continue;
      }
      try {
        const downloaded = await localDownloadAttachment(rAtt.id);
        await db.put('note_attachments', {
          ...stripBlobForMeta(rAtt),
          mimeType: downloaded.mimeType || rAtt.mimeType,
          blob: downloaded.blob,
          syncedLocal: true
        });
        changed = true;
      } catch {
        pendingUploads += 1;
      }
    }

    pendingNotesCount = pendingUploads;
    if (changed) notifyNotesChanged();
    return true;
  } catch (err) {
    console.warn('Local notes sync skipped/failed:', err?.message || err);
    return false;
  } finally {
    notesSyncInProgress = false;
  }
}
