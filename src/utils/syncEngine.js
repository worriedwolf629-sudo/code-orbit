import { supabase, isSupabaseConfigured } from './supabaseClient';
import {
  getAllSubjectsRaw,
  getAllSnippetsRaw,
  putSubject,
  putSnippet,
  getSyncQueue,
  removeQueueItem,
  getMeta,
  setMeta,
  getDB
} from './db';
import {
  isLocalSyncConfigured,
  localSyncRequest,
  subscribeLocalSyncEvents,
  getDeviceId
} from './localSyncClient';
import { runLocalNotesSync, runCloudNotesSync } from './notesSync';

// Sync States: 'synced' | 'syncing' | 'offline' | 'error'
let currentSyncStatus = 'offline';
let lastSyncError = '';

const statusListeners = new Set();
const dataChangeListeners = new Set();
let realtimeChannel = null;
let stopLocalEvents = null;
let localRetryTimer = null;
let syncInProgress = false;
let syncPending = false;
let initialized = false;

export function getSyncStatus() {
  return currentSyncStatus;
}

export function getLastSyncError() {
  return lastSyncError;
}

export function getActiveSyncMode() {
  if (isLocalSyncConfigured()) return 'local';
  if (isSupabaseConfigured && supabase) return 'cloud';
  return 'none';
}

export function subscribeSyncStatus(callback) {
  statusListeners.add(callback);
  callback(currentSyncStatus);
  return () => statusListeners.delete(callback);
}

export function subscribeDataChanges(callback) {
  dataChangeListeners.add(callback);
  return () => dataChangeListeners.delete(callback);
}

function updateStatus(newStatus, errMsg = '') {
  currentSyncStatus = newStatus;
  lastSyncError = errMsg;
  statusListeners.forEach((fn) => {
    try {
      fn(newStatus);
    } catch (e) {
      console.warn('Status listener error:', e);
    }
  });
}

function notifyDataChanged() {
  dataChangeListeners.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      console.warn('Data change listener error:', e);
    }
  });
}

function parseMs(iso) {
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

// -----------------------------------------------------------------------------
// FORMAT MAPPERS (CamelCase JS <-> SnakeCase Postgres for optional Supabase)
// -----------------------------------------------------------------------------

function toDbSubject(s, userId) {
  return {
    id: s.id,
    user_id: userId,
    name: s.name,
    description: s.description || '',
    color: s.color || '#2dd4bf',
    icon: s.icon || 'Boxes',
    created_at: s.created_at || new Date().toISOString(),
    updated_at: s.updated_at || new Date().toISOString(),
    deleted_at: s.deleted_at || null
  };
}

function fromDbSubject(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    color: row.color || '#2dd4bf',
    icon: row.icon || 'Boxes',
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at || null
  };
}

function toDbSnippet(s, userId) {
  return {
    id: s.id,
    user_id: userId,
    subject_id: s.subjectId,
    serial_number: s.serialNumber || 1,
    title: s.title,
    language: s.language || 'java',
    tags: Array.isArray(s.tags) ? s.tags : [],
    notes: s.notes || '',
    code: s.code || '',
    is_starred: Boolean(s.is_starred),
    time_complexity: s.time_complexity || '',
    space_complexity: s.space_complexity || '',
    common_mistake: s.common_mistake || '',
    last_reviewed: s.last_reviewed || null,
    recall_score: s.recall_score || null,
    review_count: s.review_count || 0,
    missed_count: s.missed_count || 0,
    created_at: s.created_at || new Date().toISOString(),
    updated_at: s.updated_at || new Date().toISOString(),
    deleted_at: s.deleted_at || null
  };
}

function fromDbSnippet(row) {
  return {
    id: row.id,
    subjectId: row.subject_id,
    serialNumber: row.serial_number,
    title: row.title,
    language: row.language,
    tags: Array.isArray(row.tags) ? row.tags : [],
    notes: row.notes || '',
    code: row.code || '',
    is_starred: Boolean(row.is_starred),
    time_complexity: row.time_complexity || '',
    space_complexity: row.space_complexity || '',
    common_mistake: row.common_mistake || '',
    last_reviewed: row.last_reviewed || null,
    recall_score: row.recall_score || null,
    review_count: row.review_count || 0,
    missed_count: row.missed_count || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at || null
  };
}

// -----------------------------------------------------------------------------
// LOCAL LAN / USB SYNC (SQLite WAL + LWW + Tombstones + SSE)
// -----------------------------------------------------------------------------

async function runLocalSync() {
  if (syncInProgress) {
    syncPending = true;
    return true;
  }
  syncInProgress = true;
  syncPending = false;
  updateStatus('syncing');

  try {
    const [subjects, snippets, queue] = await Promise.all([
      getAllSubjectsRaw(),
      getAllSnippetsRaw(),
      getSyncQueue()
    ]);

    const hardDeleteItems = queue.filter(
      (q) => (q.table === 'subjects' || q.table === 'snippets') && q.action === 'delete' && q.data?.id
    );
    const snippetQueue = queue.filter((q) => q.table === 'subjects' || q.table === 'snippets');
    const hardDeletes = hardDeleteItems.map((q) => ({
      table: q.table,
      id: q.data.id,
      deleted_at: q.created_at || new Date().toISOString()
    }));

    const { data } = await localSyncRequest('/api/local-sync/sync', {
      method: 'POST',
      body: {
        deviceId: getDeviceId(),
        subjects,
        snippets,
        hardDeletes
      },
      timeoutMs: 6000
    });

    // Clear flushed snippet/subject queue items (leave note_* items for notesSync)
    for (const q of snippetQueue) {
      await removeQueueItem(q.id);
    }

    const db = await getDB();
    let localChanged = false;

    // Apply server hard deletes locally
    for (const hd of data.hardDeletes || []) {
      if (hd.table !== 'subjects' && hd.table !== 'snippets') continue;
      const existing = await db.get(hd.table, hd.id);
      if (existing && parseMs(existing.updated_at) <= parseMs(hd.deleted_at)) {
        await db.delete(hd.table, hd.id);
        localChanged = true;
      }
    }

    // Apply merged subjects with LWW
    for (const rObj of data.subjects || []) {
      if (!rObj?.id) continue;
      const lObj = await db.get('subjects', rObj.id);
      if (!lObj) {
        await db.put('subjects', rObj);
        localChanged = true;
      } else {
        const rTime = parseMs(rObj.updated_at);
        const lTime = parseMs(lObj.updated_at);
        if (rTime > lTime || (rTime === lTime && rObj.deleted_at && !lObj.deleted_at)) {
          await db.put('subjects', rObj);
          localChanged = true;
        }
      }
    }

    // Apply merged snippets with LWW
    for (const rObj of data.snippets || []) {
      if (!rObj?.id) continue;
      const lObj = await db.get('snippets', rObj.id);
      if (!lObj) {
        await db.put('snippets', rObj);
        localChanged = true;
      } else {
        const rTime = parseMs(rObj.updated_at);
        const lTime = parseMs(lObj.updated_at);
        if (rTime > lTime || (rTime === lTime && rObj.deleted_at && !lObj.deleted_at)) {
          await db.put('snippets', rObj);
          localChanged = true;
        }
      }
    }

    updateStatus('synced');
    if (localChanged) {
      notifyDataChanged();
    }
    runLocalNotesSync().catch(() => {});
    return true;
  } catch (err) {
    if (err?.status === 401) {
      updateStatus('error', err.message || 'Token rejected');
    } else {
      updateStatus('offline', err?.message || 'Laptop unreachable');
    }
    return false;
  } finally {
    syncInProgress = false;
    if (syncPending) {
      syncPending = false;
      setTimeout(() => {
        runLocalSync();
      }, 60);
    }
  }
}

function setupLocalEventStream() {
  if (stopLocalEvents) {
    stopLocalEvents();
    stopLocalEvents = null;
  }
  if (!isLocalSyncConfigured()) return;

  const myId = getDeviceId();
  stopLocalEvents = subscribeLocalSyncEvents(
    (payload) => {
      if (payload?.deviceId && payload.deviceId === myId) return;
      runLocalSync();
    },
    () => {
      updateStatus('error', 'Token rotated — re-pair with laptop');
    },
    (payload) => {
      if (payload?.deviceId && payload.deviceId === myId) return;
      runLocalNotesSync().catch(() => {});
    }
  );
}

export function refreshLocalSyncConnection() {
  if (stopLocalEvents) {
    stopLocalEvents();
    stopLocalEvents = null;
  }
  if (isLocalSyncConfigured()) {
    triggerSync().then((ok) => {
      if (ok) setupLocalEventStream();
    });
  } else {
    updateStatus('offline');
  }
}

// -----------------------------------------------------------------------------
// ONE-TIME LOCALSTORAGE MIGRATION (Supabase)
// -----------------------------------------------------------------------------

export async function checkAndRunMigration(user) {
  if (!user) return;
  const alreadyMigrated = await getMeta(`migrated_${user.id}`, false);
  if (alreadyMigrated) return;

  try {
    const rawSubs = localStorage.getItem('codeorbit_subjects_v1');
    const rawSnips = localStorage.getItem('codeorbit_snippets_v1');

    if (rawSubs || rawSnips) {
      localStorage.setItem(
        'codeorbit_pre_migration_backup',
        JSON.stringify({
          migratedAt: new Date().toISOString(),
          subjects: rawSubs ? JSON.parse(rawSubs) : [],
          snippets: rawSnips ? JSON.parse(rawSnips) : []
        })
      );

      const subjects = rawSubs ? JSON.parse(rawSubs) : [];
      const snippets = rawSnips ? JSON.parse(rawSnips) : [];

      for (const s of subjects) {
        await putSubject(s, true);
      }
      for (const sn of snippets) {
        await putSnippet(sn, true);
      }
    }

    await setMeta(`migrated_${user.id}`, true);
    await triggerSync();
  } catch (err) {
    console.error('Migration error:', err);
  }
}

// -----------------------------------------------------------------------------
// CORE SYNC ENTRYPOINT
// -----------------------------------------------------------------------------

export async function triggerSync() {
  // Prefer local LAN / USB sync whenever paired or running in the desktop app
  if (isLocalSyncConfigured()) {
    const ok = await runLocalSync();
    if (ok && !stopLocalEvents) {
      setupLocalEventStream();
    }
    return ok;
  }

  if (!navigator.onLine) {
    updateStatus('offline');
    return false;
  }

  if (!isSupabaseConfigured || !supabase) {
    updateStatus('offline');
    return false;
  }

  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user;

  if (!user) {
    updateStatus('offline');
    return false;
  }

  if (syncInProgress) return true;
  syncInProgress = true;
  updateStatus('syncing');

  try {
    const db = await getDB();

    const queue = await getSyncQueue();
    for (const item of queue) {
      if (item.table === 'subjects') {
        if (item.action === 'upsert') {
          const payload = toDbSubject(item.data, user.id);
          const { error } = await supabase.from('subjects').upsert(payload);
          if (!error) await removeQueueItem(item.id);
        } else if (item.action === 'delete') {
          const { error } = await supabase.from('subjects').delete().eq('id', item.data.id);
          if (!error) await removeQueueItem(item.id);
        }
      } else if (item.table === 'snippets') {
        if (item.action === 'upsert') {
          const payload = toDbSnippet(item.data, user.id);
          const { error } = await supabase.from('snippets').upsert(payload);
          if (!error) await removeQueueItem(item.id);
        } else if (item.action === 'delete') {
          const { error } = await supabase.from('snippets').delete().eq('id', item.data.id);
          if (!error) await removeQueueItem(item.id);
        }
      }
    }

    const [remoteSubsRes, remoteSnipsRes] = await Promise.all([
      supabase.from('subjects').select('*'),
      supabase.from('snippets').select('*')
    ]);

    if (remoteSubsRes.error) throw remoteSubsRes.error;
    if (remoteSnipsRes.error) throw remoteSnipsRes.error;

    let localChanged = false;

    for (const rRow of remoteSubsRes.data || []) {
      const rObj = fromDbSubject(rRow);
      const lObj = await db.get('subjects', rObj.id);
      if (!lObj) {
        await db.put('subjects', rObj);
        localChanged = true;
      } else {
        const rTime = parseMs(rObj.updated_at);
        const lTime = parseMs(lObj.updated_at);
        if (rTime > lTime) {
          await db.put('subjects', rObj);
          localChanged = true;
        } else if (lTime > rTime) {
          await supabase.from('subjects').upsert(toDbSubject(lObj, user.id));
        }
      }
    }

    for (const rRow of remoteSnipsRes.data || []) {
      const rObj = fromDbSnippet(rRow);
      const lObj = await db.get('snippets', rObj.id);
      if (!lObj) {
        await db.put('snippets', rObj);
        localChanged = true;
      } else {
        const rTime = parseMs(rObj.updated_at);
        const lTime = parseMs(lObj.updated_at);
        if (rTime > lTime) {
          await db.put('snippets', rObj);
          localChanged = true;
        } else if (lTime > rTime) {
          await supabase.from('snippets').upsert(toDbSnippet(lObj, user.id));
        }
      }
    }

    updateStatus('synced');
    if (localChanged) {
      notifyDataChanged();
    }
    runCloudNotesSync(user).catch(() => {});
    return true;
  } catch (err) {
    console.error('Sync failed:', err);
    updateStatus('error', err?.message || 'Cloud sync failed');
    return false;
  } finally {
    syncInProgress = false;
  }
}

// -----------------------------------------------------------------------------
// REALTIME & EVENT LISTENERS
// -----------------------------------------------------------------------------

export function initSyncEngine() {
  if (initialized) return;
  initialized = true;

  window.addEventListener('online', () => {
    triggerSync();
  });

  window.addEventListener('offline', () => {
    if (!isLocalSyncConfigured()) {
      updateStatus('offline');
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isLocalSyncConfigured()) {
      triggerSync();
    }
  });

  if (isLocalSyncConfigured()) {
    triggerSync().then((ok) => {
      if (ok) setupLocalEventStream();
    });
  }

  // Background reconnect + safety poll (only fires when paired locally)
  if (!localRetryTimer) {
    localRetryTimer = setInterval(() => {
      if (isLocalSyncConfigured() && document.visibilityState !== 'hidden') {
        runLocalSync().then((ok) => {
          if (ok && !stopLocalEvents) setupLocalEventStream();
        });
      }
    }, 12000);
  }

  if (isSupabaseConfigured && supabase) {
    supabase.auth.onAuthStateChange(async (_event, session) => {
      if (isLocalSyncConfigured()) return;
      if (session?.user) {
        await checkAndRunMigration(session.user);
        setupRealtimeSubscription(session.user.id);
        triggerSync();
      } else {
        teardownRealtimeSubscription();
        updateStatus('offline');
      }
    });

    supabase.auth.getUser().then(({ data }) => {
      if (isLocalSyncConfigured()) return;
      if (data?.user) {
        checkAndRunMigration(data.user);
        setupRealtimeSubscription(data.user.id);
        triggerSync();
      }
    });
  }
}

function setupRealtimeSubscription(_userId) {
  if (realtimeChannel || !supabase) return;

  realtimeChannel = supabase
    .channel('codeorbit-realtime-vault')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'subjects' }, () => {
      triggerSync();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'snippets' }, () => {
      triggerSync();
    })
    .subscribe();
}

function teardownRealtimeSubscription() {
  if (realtimeChannel && supabase) {
    supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
}
