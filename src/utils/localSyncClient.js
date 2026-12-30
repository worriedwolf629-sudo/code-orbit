// Local LAN / USB (adb reverse) sync client.
// Works seamlessly in:
//   1. Native GNOME Desktop app (token & URL injected via window.__CODEORBIT_DESKTOP__)
//   2. Android APK WebView (uses window.AndroidSync native HTTP/SSE bridge — zero mixed-content!)
//   3. Standard browsers paired manually

const STORAGE_KEY = 'codeorbit_local_sync_v1';
const DEVICE_ID_KEY = 'codeorbit_device_id_v1';
const DEFAULT_USB_URL = 'http://127.0.0.1:43821';

let lastWorkingUrl = null;
let androidReqSeq = 1;
const androidPending = new Map();
const androidBinaryPending = new Map();

function ensureAndroidCallbacks() {
  if (typeof window === 'undefined') return;
  if (!window.__onAndroidSyncResponse) {
    window.__onAndroidSyncResponse = (reqId, status, bodyText, errMsg) => {
      const entry = androidPending.get(String(reqId));
      if (!entry) return;
      androidPending.delete(String(reqId));
      if (errMsg) {
        entry.reject(new Error(errMsg));
      } else {
        entry.resolve({
          ok: status >= 200 && status < 300,
          status,
          text: bodyText || ''
        });
      }
    };
  }
  if (!window.__onAndroidBinaryResponse) {
    window.__onAndroidBinaryResponse = (reqId, status, mimeType, base64, errMsg) => {
      const entry = androidBinaryPending.get(String(reqId));
      if (!entry) return;
      androidBinaryPending.delete(String(reqId));
      if (errMsg) {
        entry.reject(new Error(errMsg));
      } else {
        entry.resolve({
          ok: status >= 200 && status < 300,
          status,
          mimeType: mimeType || 'application/octet-stream',
          base64: base64 || ''
        });
      }
    };
  }
}

export function isAndroidNativeSync() {
  return typeof window !== 'undefined' && Boolean(window.AndroidSync);
}

export function isDesktopApp() {
  return typeof window !== 'undefined' && Boolean(window.__CODEORBIT_DESKTOP__?.token);
}

export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      const prefix = isDesktopApp() ? 'desktop' : isAndroidNativeSync() ? 'android' : 'web';
      id = `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'device-local';
  }
}

export function normalizeServerUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) {
    s = `http://${s}`;
  }
  return s.replace(/\/+$/, '');
}

export function parsePairInput(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;

  if (text.toLowerCase().startsWith('codeorbit://pair')) {
    try {
      const fake = text.replace(/^codeorbit:\/\/pair/i, 'https://pair.local');
      const u = new URL(fake);
      const url = normalizeServerUrl(u.searchParams.get('url') || '');
      const usbUrl = normalizeServerUrl(u.searchParams.get('usb') || DEFAULT_USB_URL);
      const token = (u.searchParams.get('token') || '').trim();
      if (!token) return null;
      return { serverUrl: url || usbUrl, usbUrl, token };
    } catch {
      return null;
    }
  }
  return null;
}

export function getLocalSyncConfig() {
  if (isDesktopApp()) {
    const boot = window.__CODEORBIT_DESKTOP__;
    let storedToken = null;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved?.rotatedFromDesktop && saved?.token) storedToken = saved.token;
    } catch {
      // ignore
    }
    return {
      serverUrl: normalizeServerUrl(boot.serverUrl || DEFAULT_USB_URL),
      usbUrl: DEFAULT_USB_URL,
      token: storedToken || String(boot.token),
      isDesktop: true
    };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && saved.token && (saved.serverUrl || saved.usbUrl)) {
      return {
        serverUrl: normalizeServerUrl(saved.serverUrl || ''),
        usbUrl: normalizeServerUrl(saved.usbUrl || DEFAULT_USB_URL),
        token: String(saved.token).trim(),
        isDesktop: false
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveLocalSyncConfig({ serverUrl, usbUrl = DEFAULT_USB_URL, token, rotatedFromDesktop = false }) {
  const cfg = {
    serverUrl: normalizeServerUrl(serverUrl || usbUrl || DEFAULT_USB_URL),
    usbUrl: normalizeServerUrl(usbUrl || DEFAULT_USB_URL),
    token: String(token || '').trim(),
    ...(rotatedFromDesktop ? { rotatedFromDesktop: true } : {})
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  lastWorkingUrl = null;
  if (isDesktopApp()) {
    window.__CODEORBIT_DESKTOP__.token = cfg.token;
  }
  return cfg;
}

export function clearLocalSyncConfig() {
  if (isDesktopApp()) return;
  localStorage.removeItem(STORAGE_KEY);
  lastWorkingUrl = null;
}

export function isLocalSyncConfigured() {
  return Boolean(getLocalSyncConfig()?.token);
}

export function getCandidateUrls(cfg = getLocalSyncConfig()) {
  if (!cfg) return [];
  const raw = [];
  if (cfg.isDesktop) {
    raw.push(cfg.serverUrl || DEFAULT_USB_URL);
  } else {
    if (lastWorkingUrl) raw.push(lastWorkingUrl);
    if (cfg.serverUrl) raw.push(cfg.serverUrl);
    if (cfg.usbUrl) raw.push(cfg.usbUrl);
    raw.push(DEFAULT_USB_URL);
  }
  return [...new Set(raw.map(normalizeServerUrl).filter(Boolean))];
}

export function getLastWorkingUrl() {
  return lastWorkingUrl;
}

async function rawRequest(url, { method = 'GET', body = null, token = '', timeoutMs = 4500 } = {}) {
  if (isAndroidNativeSync()) {
    ensureAndroidCallbacks();
    const reqId = String(androidReqSeq++);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (androidPending.has(reqId)) {
          androidPending.delete(reqId);
          reject(new Error('Request timed out'));
        }
      }, timeoutMs);

      androidPending.set(reqId, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });

      try {
        window.AndroidSync.requestJson(
          reqId,
          url,
          method,
          body !== null ? JSON.stringify(body) : '',
          token || ''
        );
      } catch (err) {
        clearTimeout(timer);
        androidPending.delete(reqId);
        reject(err);
      }
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== null) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: 'no-store'
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } finally {
    clearTimeout(timer);
  }
}

export async function localSyncRequest(path, options = {}, overrideCfg = null) {
  const cfg = overrideCfg || getLocalSyncConfig();
  if (!cfg || !cfg.token) {
    throw new Error('Local sync is not paired');
  }
  const candidates = getCandidateUrls(cfg);
  let lastErr = null;

  for (const base of candidates) {
    try {
      const res = await rawRequest(`${base}${path}`, {
        method: options.method || 'GET',
        body: options.body ?? null,
        token: cfg.token,
        timeoutMs: options.timeoutMs || 4500
      });
      if (res.status === 401) {
        const authErr = new Error('Pairing token rejected (re-pair with laptop)');
        authErr.status = 401;
        throw authErr;
      }
      if (!res.ok) {
        const err = new Error(`Sync server error (${res.status})`);
        err.status = res.status;
        throw err;
      }
      lastWorkingUrl = base;
      const data = res.text ? JSON.parse(res.text) : {};
      return { base, data };
    } catch (err) {
      if (err?.status === 401) throw err;
      lastErr = err;
    }
  }
  throw lastErr || new Error('Laptop sync server unreachable');
}

export async function fetchLocalSyncInfo() {
  const { base, data } = await localSyncRequest('/api/local-sync/info', { timeoutMs: 2500 });
  return { base, ...data };
}

export async function regenerateLocalToken() {
  const { data } = await localSyncRequest('/api/local-sync/regenerate-token', {
    method: 'POST',
    body: {}
  });
  if (data?.token) {
    const cfg = getLocalSyncConfig();
    saveLocalSyncConfig({
      serverUrl: cfg?.serverUrl || DEFAULT_USB_URL,
      usbUrl: cfg?.usbUrl || DEFAULT_USB_URL,
      token: data.token,
      rotatedFromDesktop: isDesktopApp()
    });
  }
  return data?.token;
}

export async function testPairing({ serverUrl, usbUrl = DEFAULT_USB_URL, token }) {
  const tempCfg = {
    serverUrl: normalizeServerUrl(serverUrl || usbUrl || DEFAULT_USB_URL),
    usbUrl: normalizeServerUrl(usbUrl || DEFAULT_USB_URL),
    token: String(token || '').trim(),
    isDesktop: false
  };
  if (!tempCfg.token) {
    throw new Error('Pairing token is required');
  }
  const { base, data } = await localSyncRequest('/api/local-sync/info', { timeoutMs: 3500 }, tempCfg);
  saveLocalSyncConfig({
    serverUrl: tempCfg.serverUrl,
    usbUrl: tempCfg.usbUrl,
    token: tempCfg.token
  });
  lastWorkingUrl = base;
  return { base, info: data };
}

function blobToBase64Internal(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const s = String(reader.result || '');
      const comma = s.indexOf(',');
      resolve(comma !== -1 ? s.slice(comma + 1) : '');
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode blob'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlobInternal(base64, mimeType) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export async function localUploadAttachment(attId, blob, mimeType) {
  const cfg = getLocalSyncConfig();
  if (!cfg || !cfg.token) throw new Error('Local sync is not paired');
  const candidates = getCandidateUrls(cfg);
  let lastErr = null;
  for (const base of candidates) {
    const url = `${base}/api/local-sync/attachments/${encodeURIComponent(attId)}`;
    try {
      if (isAndroidNativeSync() && window.AndroidSync.uploadAttachmentBase64) {
        ensureAndroidCallbacks();
        const b64 = await blobToBase64Internal(blob);
        const reqId = String(androidReqSeq++);
        const res = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            if (androidPending.has(reqId)) {
              androidPending.delete(reqId);
              reject(new Error('Attachment upload timed out'));
            }
          }, 25000);
          androidPending.set(reqId, {
            resolve: (v) => { clearTimeout(timer); resolve(v); },
            reject: (e) => { clearTimeout(timer); reject(e); }
          });
          window.AndroidSync.uploadAttachmentBase64(reqId, url, mimeType, b64, cfg.token);
        });
        if (!res.ok) throw new Error(`Upload failed (${res.status})`);
        lastWorkingUrl = base;
        return true;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        const res = await fetch(url, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            'Content-Type': mimeType || 'application/octet-stream'
          },
          body: blob,
          signal: controller.signal
        });
        if (res.status === 401) {
          const authErr = new Error('Token rejected');
          authErr.status = 401;
          throw authErr;
        }
        if (!res.ok) throw new Error(`Upload failed (${res.status})`);
        lastWorkingUrl = base;
        return true;
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      if (err?.status === 401) throw err;
      lastErr = err;
    }
  }
  throw lastErr || new Error('Could not upload attachment');
}

export async function localDownloadAttachment(attId) {
  const cfg = getLocalSyncConfig();
  if (!cfg || !cfg.token) throw new Error('Local sync is not paired');
  const candidates = getCandidateUrls(cfg);
  let lastErr = null;
  for (const base of candidates) {
    const url = `${base}/api/local-sync/attachments/${encodeURIComponent(attId)}`;
    try {
      if (isAndroidNativeSync() && window.AndroidSync.downloadAttachmentBase64) {
        ensureAndroidCallbacks();
        const reqId = String(androidReqSeq++);
        const res = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            if (androidBinaryPending.has(reqId)) {
              androidBinaryPending.delete(reqId);
              reject(new Error('Attachment download timed out'));
            }
          }, 25000);
          androidBinaryPending.set(reqId, {
            resolve: (v) => { clearTimeout(timer); resolve(v); },
            reject: (e) => { clearTimeout(timer); reject(e); }
          });
          window.AndroidSync.downloadAttachmentBase64(reqId, url, cfg.token);
        });
        if (!res.ok) throw new Error(`Download failed (${res.status})`);
        lastWorkingUrl = base;
        return { blob: base64ToBlobInternal(res.base64, res.mimeType), mimeType: res.mimeType };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: { Authorization: `Bearer ${cfg.token}` },
          signal: controller.signal,
          cache: 'no-store'
        });
        if (!res.ok) throw new Error(`Download failed (${res.status})`);
        const mimeType = (res.headers.get('Content-Type') || 'application/octet-stream').split(';')[0].trim();
        const blob = await res.blob();
        lastWorkingUrl = base;
        return { blob, mimeType };
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Could not download attachment');
}

export function subscribeLocalSyncEvents(onSyncEvent, onAuthError, onNotesSyncEvent) {
  const cfg = getLocalSyncConfig();
  if (!cfg || !cfg.token) return () => {};

  const targetBase = lastWorkingUrl || getCandidateUrls(cfg)[0];
  if (!targetBase) return () => {};

  const sseUrl = `${targetBase}/api/local-sync/events?token=${encodeURIComponent(cfg.token)}`;

  if (isAndroidNativeSync()) {
    window.__onAndroidSyncEvent = (eventName, rawData) => {
      if (eventName === 'token-rotated' || eventName === 'auth-error') {
        onAuthError?.();
        return;
      }
      if (eventName === 'sync') {
        try {
          onSyncEvent(JSON.parse(rawData || '{}'));
        } catch {
          onSyncEvent({});
        }
      }
      if (eventName === 'notes-sync') {
        try {
          onNotesSyncEvent?.(JSON.parse(rawData || '{}'));
        } catch {
          onNotesSyncEvent?.({});
        }
      }
    };
    try {
      window.AndroidSync.startSse(sseUrl);
    } catch {
      // fallback polling in syncEngine will still keep syncing
    }
    return () => {
      try {
        window.AndroidSync.stopSse();
      } catch {
        // ignore
      }
    };
  }

  let es = null;
  try {
    es = new EventSource(sseUrl);
    es.addEventListener('sync', (e) => {
      try {
        onSyncEvent(JSON.parse(e.data || '{}'));
      } catch {
        onSyncEvent({});
      }
    });
    es.addEventListener('notes-sync', (e) => {
      try {
        onNotesSyncEvent?.(JSON.parse(e.data || '{}'));
      } catch {
        onNotesSyncEvent?.({});
      }
    });
    es.addEventListener('token-rotated', () => {
      onAuthError?.();
    });
  } catch {
    return () => {};
  }

  return () => {
    if (es) es.close();
  };
}
