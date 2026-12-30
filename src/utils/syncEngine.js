import {
  getAllSubjectsRaw,
  getAllSnippetsRaw,
  getSyncQueue,
  removeQueueItem,
  getDB
} from './db';
import {
  isLocalSyncConfigured,
  localSyncRequest,
  subscribeLocalSyncEvents,
  getDeviceId
} from './localSyncClient';
import { runLocalNotesSync } from './notesSync';

// Sync States: 'synced' | 'syncing' | 'offline' | 'error'
let currentSyncStatus = 'offline';
let lastSyncError = '';

const statusListeners = new Set();
const dataChangeListeners = new Set();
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
  return isLocalSyncConfigured() ? 'local' : 'none';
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
// LOCAL LAN / HOTSPOT / USB SYNC (SQLite WAL + LWW + Tombstones + SSE)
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

    const snippetQueue = queue.filter((q) => q.table === 'subjects' || q.table === 'snippets');
    const hardDeletes = snippetQueue
      .filter((q) => q.action === 'delete' && q.data?.id)
      .map((q) => ({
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

    for (const hd of data.hardDeletes || []) {
      if (hd.table !== 'subjects' && hd.table !== 'snippets') continue;
      const existing = await db.get(hd.table, hd.id);
      if (existing && parseMs(existing.updated_at) <= parseMs(hd.deleted_at)) {
        await db.delete(hd.table, hd.id);
        localChanged = true;
      }
    }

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

export async function triggerSync() {
  if (!isLocalSyncConfigured()) {
    updateStatus('offline');
    return false;
  }
  const ok = await runLocalSync();
  if (ok && !stopLocalEvents) {
    setupLocalEventStream();
  }
  return ok;
}

export function initSyncEngine() {
  if (initialized) return;
  initialized = true;

  window.addEventListener('online', () => {
    triggerSync();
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

  if (!localRetryTimer) {
    localRetryTimer = setInterval(() => {
      if (isLocalSyncConfigured() && document.visibilityState !== 'hidden') {
        runLocalSync().then((ok) => {
          if (ok && !stopLocalEvents) setupLocalEventStream();
        });
      }
    }, 12000);
  }
}
