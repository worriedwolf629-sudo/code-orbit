import { supabase, isSupabaseConfigured } from './supabaseClient';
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
    storagePath: att.storagePath || null,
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

    // Upload local attachments that server doesn't have yet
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

    // Download remote attachments missing local blob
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
        // Store metadata only until the uploading device pushes the binary
        await db.put('note_attachments', {
          ...stripBlobForMeta(rAtt),
          blob: null,
          syncedLocal: false,
          syncedCloud: false
        });
        continue;
      }
      try {
        const downloaded = await localDownloadAttachment(rAtt.id);
        await db.put('note_attachments', {
          ...stripBlobForMeta(rAtt),
          mimeType: downloaded.mimeType || rAtt.mimeType,
          blob: downloaded.blob,
          syncedLocal: true,
          syncedCloud: false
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

export async function runCloudNotesSync(user) {
  if (!user || !isSupabaseConfigured || !supabase || notesSyncInProgress) return false;
  notesSyncInProgress = true;
  try {
    const db = await getDB();
    const queue = (await getSyncQueue()).filter((q) => NOTE_TABLES.has(q.table));

    for (const item of queue) {
      if (item.action === 'delete') {
        const { error } = await supabase.from(item.table).delete().eq('id', item.data.id);
        if (!error) await removeQueueItem(item.id);
        continue;
      }
      if (item.table === 'note_subjects') {
        const d = item.data;
        const { error } = await supabase.from('note_subjects').upsert({
          id: d.id,
          user_id: user.id,
          name: d.name,
          description: d.description || '',
          color: d.color || '#D9FF80',
          linked_code_subject_id: d.linkedCodeSubjectId || null,
          sort_order: d.sortOrder || 0,
          created_at: d.created_at,
          updated_at: d.updated_at,
          deleted_at: d.deleted_at || null
        });
        if (!error) await removeQueueItem(item.id);
      } else if (item.table === 'note_chapters') {
        const d = item.data;
        const { error } = await supabase.from('note_chapters').upsert({
          id: d.id,
          user_id: user.id,
          subject_id: d.subjectId,
          name: d.name,
          sort_order: d.sortOrder || 0,
          created_at: d.created_at,
          updated_at: d.updated_at,
          deleted_at: d.deleted_at || null
        });
        if (!error) await removeQueueItem(item.id);
      } else if (item.table === 'notes') {
        const d = item.data;
        const { error } = await supabase.from('notes').upsert({
          id: d.id,
          user_id: user.id,
          subject_id: d.subjectId,
          chapter_id: d.chapterId,
          title: d.title,
          content_json: d.contentJson,
          plain_preview: d.plainPreview || '',
          tags: d.tags || [],
          sort_order: d.sortOrder || 0,
          is_pinned: Boolean(d.is_pinned),
          is_starred: Boolean(d.is_starred),
          last_opened_at: d.last_opened_at || null,
          created_at: d.created_at,
          updated_at: d.updated_at,
          deleted_at: d.deleted_at || null
        });
        if (!error) await removeQueueItem(item.id);
      }
    }

    // Upload unsynced blobs to private Supabase Storage bucket
    const rawAttachments = await getAllNoteAttachmentsRaw();
    let pending = 0;
    for (const att of rawAttachments) {
      if (att.deleted_at || !att.blob || att.syncedCloud) continue;
      const ext = (att.mimeType || 'image/png').split('/')[1] || 'png';
      const path = `${user.id}/${att.id}.${ext === 'jpeg' ? 'jpg' : ext}`;
      const { error: upErr } = await supabase.storage
        .from('note-attachments')
        .upload(path, att.blob, { contentType: att.mimeType, upsert: true });
      if (upErr) {
        pending += 1;
        continue;
      }
      const { error: rowErr } = await supabase.from('note_attachments').upsert({
        id: att.id,
        user_id: user.id,
        note_id: att.noteId,
        filename: att.filename || 'image',
        mime_type: att.mimeType,
        size_bytes: att.size || att.blob.size,
        width: att.width || null,
        height: att.height || null,
        storage_path: path,
        created_at: att.created_at,
        updated_at: att.updated_at,
        deleted_at: null
      });
      if (!rowErr) {
        await db.put('note_attachments', { ...att, storagePath: path, syncedCloud: true });
      } else {
        pending += 1;
      }
    }

    // Pull remote updates
    const [rSubs, rChs, rNotes, rAtts] = await Promise.all([
      supabase.from('note_subjects').select('*'),
      supabase.from('note_chapters').select('*'),
      supabase.from('notes').select('*'),
      supabase.from('note_attachments').select('*')
    ]);

    let changed = false;
    if (!rSubs.error) {
      changed = (await mergeLwwTable(
        db,
        'note_subjects',
        (rSubs.data || []).map((r) => ({
          id: r.id,
          name: r.name,
          description: r.description || '',
          color: r.color || '#D9FF80',
          linkedCodeSubjectId: r.linked_code_subject_id || null,
          sortOrder: r.sort_order || 0,
          created_at: r.created_at,
          updated_at: r.updated_at,
          deleted_at: r.deleted_at || null
        }))
      )) || changed;
    }
    if (!rChs.error) {
      changed = (await mergeLwwTable(
        db,
        'note_chapters',
        (rChs.data || []).map((r) => ({
          id: r.id,
          subjectId: r.subject_id,
          name: r.name,
          sortOrder: r.sort_order || 0,
          created_at: r.created_at,
          updated_at: r.updated_at,
          deleted_at: r.deleted_at || null
        }))
      )) || changed;
    }
    if (!rNotes.error) {
      changed = (await mergeLwwTable(
        db,
        'notes',
        (rNotes.data || []).map((r) => ({
          id: r.id,
          subjectId: r.subject_id,
          chapterId: r.chapter_id,
          title: r.title,
          contentJson: r.content_json,
          plainPreview: r.plain_preview || '',
          tags: Array.isArray(r.tags) ? r.tags : [],
          sortOrder: r.sort_order || 0,
          is_pinned: Boolean(r.is_pinned),
          is_starred: Boolean(r.is_starred),
          last_opened_at: r.last_opened_at || null,
          created_at: r.created_at,
          updated_at: r.updated_at,
          deleted_at: r.deleted_at || null
        }))
      )) || changed;
    }
    if (!rAtts.error) {
      for (const r of rAtts.data || []) {
        if (r.deleted_at || !r.storage_path) continue;
        const local = await db.get('note_attachments', r.id);
        if (local?.blob) continue;
        const { data: blob, error: dlErr } = await supabase.storage
          .from('note-attachments')
          .download(r.storage_path);
        if (!dlErr && blob) {
          await db.put('note_attachments', {
            id: r.id,
            noteId: r.note_id,
            filename: r.filename || 'image',
            mimeType: r.mime_type || blob.type || 'image/png',
            size: r.size_bytes || blob.size,
            width: r.width || null,
            height: r.height || null,
            storagePath: r.storage_path,
            blob,
            syncedLocal: false,
            syncedCloud: true,
            created_at: r.created_at,
            updated_at: r.updated_at,
            deleted_at: null
          });
          changed = true;
        } else {
          pending += 1;
        }
      }
    }

    pendingNotesCount = pending;
    if (changed) notifyNotesChanged();
    return true;
  } catch (err) {
    console.warn('Cloud notes sync failed:', err?.message || err);
    return false;
  } finally {
    notesSyncInProgress = false;
  }
}
