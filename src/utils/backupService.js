import {
  getDB,
  getMeta,
  setMeta,
  bulkPutSubjects,
  bulkPutSnippets,
  bulkPutNoteData,
  getAllNoteSubjectsRaw,
  getAllNoteChaptersRaw,
  getAllNotesRaw,
  getAllNoteAttachmentsRaw
} from './db';
import { validateOrRepairSubject, validateOrRepairSnippet } from './schema';
import {
  validateOrRepairNoteSubject,
  validateOrRepairNoteChapter,
  validateOrRepairNote
} from './noteSchema';
import { blobToBase64, base64ToBlob } from './noteAttachments';
import { detectLanguage } from './languageDetect';

const ROLLING_BACKUP_THRESHOLD = 5;
const MAX_ROLLING_SNAPSHOTS = 5;

// -----------------------------------------------------------------------------
// ROLLING LOCAL SNAPSHOTS
// -----------------------------------------------------------------------------

export async function recordChangeAndCheckAutoBackup() {
  try {
    const currentCount = (await getMeta('change_counter_since_backup', 0)) + 1;

    if (currentCount >= ROLLING_BACKUP_THRESHOLD) {
      await createRollingSnapshot();
      await setMeta('change_counter_since_backup', 0);
    } else {
      await setMeta('change_counter_since_backup', currentCount);
    }
  } catch (err) {
    console.warn('Auto backup check error:', err);
  }
}

export async function createRollingSnapshot(note = 'Auto-snapshot') {
  try {
    const db = await getDB();
    const subjects = (await db.getAll('subjects')) || [];
    const snippets = (await db.getAll('snippets')) || [];

    const snapshot = {
      id: `snap-${Date.now()}`,
      timestamp: new Date().toISOString(),
      note,
      subjectCount: subjects.length,
      snippetCount: snippets.length,
      sampleTitles: snippets.slice(0, 3).map((s) => s.title),
      data: {
        subjects,
        snippets
      }
    };

    const existing = (await getMeta('rolling_snapshots', [])) || [];
    const updated = [snapshot, ...existing].slice(0, MAX_ROLLING_SNAPSHOTS);
    await setMeta('rolling_snapshots', updated);
    return snapshot;
  } catch (err) {
    console.error('Failed to create rolling snapshot:', err);
    return null;
  }
}

export async function getRollingSnapshots() {
  try {
    return (await getMeta('rolling_snapshots', [])) || [];
  } catch {
    return [];
  }
}

// -----------------------------------------------------------------------------
// PREVIEW & RESTORE WITH VALIDATION
// -----------------------------------------------------------------------------

export async function buildFullBackupPayload(subjects, snippets) {
  const [noteSubjects, noteChapters, notes, rawAttachments] = await Promise.all([
    getAllNoteSubjectsRaw(),
    getAllNoteChaptersRaw(),
    getAllNotesRaw(),
    getAllNoteAttachmentsRaw()
  ]);

  const encodedAttachments = [];
  for (const att of rawAttachments) {
    if (att.deleted_at) continue;
    let base64 = null;
    if (att.blob) {
      try {
        base64 = await blobToBase64(att.blob);
      } catch {
        base64 = null;
      }
    }
    encodedAttachments.push({
      id: att.id,
      noteId: att.noteId,
      filename: att.filename,
      mimeType: att.mimeType,
      size: att.size,
      width: att.width || null,
      height: att.height || null,
      created_at: att.created_at,
      updated_at: att.updated_at,
      deleted_at: null,
      base64
    });
  }

  return {
    app: 'CodeOrbit',
    version: '2.1',
    exportedAt: new Date().toISOString(),
    subjects,
    snippets,
    noteSubjects,
    noteChapters,
    notes,
    noteAttachments: encodedAttachments
  };
}

export function parseBackupPreview(jsonString) {
  try {
    const parsed = JSON.parse(jsonString);

    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Backup is not a valid JSON object.' };
    }

    const rawSubjects = Array.isArray(parsed.subjects) ? parsed.subjects : [];
    const rawSnippets = Array.isArray(parsed.snippets) ? parsed.snippets : [];
    const rawNoteSubjects = Array.isArray(parsed.noteSubjects) ? parsed.noteSubjects : [];
    const rawNoteChapters = Array.isArray(parsed.noteChapters) ? parsed.noteChapters : [];
    const rawNotes = Array.isArray(parsed.notes) ? parsed.notes : [];
    const rawNoteAttachments = Array.isArray(parsed.noteAttachments) ? parsed.noteAttachments : [];

    if (
      rawSubjects.length === 0 &&
      rawSnippets.length === 0 &&
      rawNoteSubjects.length === 0 &&
      rawNotes.length === 0
    ) {
      return { ok: false, error: 'Backup file contains no subjects, snippets, or notes.' };
    }

    const repairedSubjects = rawSubjects.map(validateOrRepairSubject);
    const repairedSnippets = rawSnippets.map((s) => {
      const repaired = validateOrRepairSnippet(s);
      if ((!s?.language || !String(s.language).trim()) && repaired.code) {
        const detected = detectLanguage(repaired.code);
        if (detected !== 'plaintext') {
          repaired.language = detected;
        }
      }
      return repaired;
    });

    const repairedNoteSubjects = rawNoteSubjects.map(validateOrRepairNoteSubject);
    const repairedNoteChapters = rawNoteChapters.map((c) => validateOrRepairNoteChapter(c));
    const repairedNotes = rawNotes.map((n) => validateOrRepairNote(n));
    const repairedNoteAttachments = rawNoteAttachments
      .filter((a) => a && a.id)
      .map((a) => ({
        ...a,
        blob: a.base64 ? base64ToBlob(a.base64, a.mimeType || 'image/png') : null,
        syncedLocal: false,
        syncedCloud: false
      }));

    const sampleTitles = repairedSnippets.slice(0, 4).map((s) => s.title);

    return {
      ok: true,
      exportedAt: parsed.exportedAt || parsed.migratedAt || 'Unknown date',
      subjectCount: repairedSubjects.length,
      snippetCount: repairedSnippets.length,
      noteSubjectCount: repairedNoteSubjects.length,
      noteCount: repairedNotes.length,
      attachmentCount: repairedNoteAttachments.length,
      sampleTitles,
      repairedSubjects,
      repairedSnippets,
      repairedNoteSubjects,
      repairedNoteChapters,
      repairedNotes,
      repairedNoteAttachments
    };
  } catch (err) {
    return { ok: false, error: `Invalid JSON format: ${err.message}` };
  }
}

export async function applyRestore(
  repairedSubjects,
  repairedSnippets,
  mode = 'replace',
  noteData = null
) {
  if (mode === 'replace') {
    const db = await getDB();
    await db.clear('subjects');
    await db.clear('snippets');
    if (noteData && (noteData.noteSubjects?.length || noteData.notes?.length)) {
      await db.clear('note_subjects');
      await db.clear('note_chapters');
      await db.clear('notes');
      await db.clear('note_attachments');
    }
  }

  await bulkPutSubjects(repairedSubjects);
  await bulkPutSnippets(repairedSnippets);
  if (noteData) {
    await bulkPutNoteData({
      noteSubjects: noteData.noteSubjects || [],
      noteChapters: noteData.noteChapters || [],
      notes: noteData.notes || [],
      noteAttachments: (noteData.noteAttachments || []).map((a) => {
        const clean = { ...a };
        delete clean.base64;
        return clean;
      })
    });
  }
  await createRollingSnapshot('Pre-restore backup');
}

