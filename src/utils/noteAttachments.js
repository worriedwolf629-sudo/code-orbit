import {
  putNoteAttachment,
  getNoteAttachment,
  deleteNoteAttachmentLocal
} from './db';
import {
  ALLOWED_IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  validateImageFile,
  makeNoteId
} from './noteSchema';

const objectUrlCache = new Map();

function readImageDimensions(blob) {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve({ width: null, height: null });
  }
  return new Promise((resolve) => {
    let url = null;
    try {
      url = URL.createObjectURL(blob);
      const img = new Image();
      const timer = setTimeout(() => {
        if (url) URL.revokeObjectURL(url);
        resolve({ width: null, height: null });
      }, 2500);
      img.onload = () => {
        clearTimeout(timer);
        const dims = { width: img.naturalWidth || null, height: img.naturalHeight || null };
        URL.revokeObjectURL(url);
        resolve(dims);
      };
      img.onerror = () => {
        clearTimeout(timer);
        if (url) URL.revokeObjectURL(url);
        resolve({ width: null, height: null });
      };
      img.src = url;
    } catch {
      if (url) URL.revokeObjectURL(url);
      resolve({ width: null, height: null });
    }
  });
}

export async function saveAttachmentBlob(blob, { noteId = '', mimeType = '', filename = 'image.png' } = {}) {
  const mime = String(mimeType || blob?.type || 'image/png').split(';')[0].trim().toLowerCase();
  const check = validateImageFile({ type: mime, size: blob?.size || 0 });
  if (!check.ok) {
    throw new Error(check.error);
  }
  const dims = await readImageDimensions(blob);
  const id = makeNoteId('att');
  const now = new Date().toISOString();
  const record = await putNoteAttachment({
    id,
    noteId,
    filename: String(filename || 'image').slice(0, 120),
    mimeType: mime,
    size: blob.size,
    width: dims.width,
    height: dims.height,
    blob,
    storagePath: null,
    syncedLocal: false,
    syncedCloud: false,
    created_at: now,
    updated_at: now,
    deleted_at: null
  });

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objUrl = URL.createObjectURL(blob);
    objectUrlCache.set(id, objUrl);
  }
  return record;
}

export async function getAttachmentObjectUrl(attId) {
  if (!attId) return null;
  if (objectUrlCache.has(attId)) return objectUrlCache.get(attId);
  const rec = await getNoteAttachment(attId);
  if (!rec?.blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }
  const url = URL.createObjectURL(rec.blob);
  objectUrlCache.set(attId, url);
  return url;
}

export function revokeAttachmentUrl(attId) {
  const url = objectUrlCache.get(attId);
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.delete(attId);
}

export function clearAttachmentUrlCache() {
  for (const url of objectUrlCache.values()) {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }
  objectUrlCache.clear();
}

export async function removeAttachmentLocal(attId) {
  revokeAttachmentUrl(attId);
  await deleteNoteAttachmentLocal(attId);
}

export function dataUrlToBlob(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return null;
  const header = dataUrl.slice(5, comma);
  const isBase64 = /;base64/i.test(header);
  const mime = header.split(';')[0].trim().toLowerCase() || 'image/png';
  if (!ALLOWED_IMAGE_MIMES.has(mime)) return null;
  const payload = dataUrl.slice(comma + 1);
  if (!isBase64) return null;
  // Rough byte size guard before allocating
  if (payload.length > Math.ceil(MAX_IMAGE_BYTES * 1.45)) return null;
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES || bytes.byteLength === 0) return null;
  return { blob: new Blob([bytes], { type: mime }), mimeType: mime };
}

export async function saveImageFromDataUrl(dataUrl, { noteId = '', filename = 'pasted-image' } = {}) {
  const parsed = dataUrlToBlob(dataUrl);
  if (!parsed) return null;
  const ext = parsed.mimeType.split('/')[1] || 'png';
  return saveAttachmentBlob(parsed.blob, {
    noteId,
    mimeType: parsed.mimeType,
    filename: `${filename}.${ext === 'jpeg' ? 'jpg' : ext}`
  });
}

export async function tryPersistExternalImage(url, { noteId = '', timeoutMs = 5000 } = {}) {
  if (typeof url !== 'string' || typeof fetch !== 'function') return null;
  if (!/^https?:\/\//i.test(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { mode: 'cors', signal: controller.signal });
    if (!res.ok) return null;
    const rawMime = (res.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(rawMime)) return null;
    const blob = await res.blob();
    if (blob.size === 0 || blob.size > MAX_IMAGE_BYTES) return null;
    return await saveAttachmentBlob(blob, {
      noteId,
      mimeType: rawMime,
      filename: 'imported-diagram'
    });
  } catch {
    // CORS or offline — caller should fall back to placeholder instead of expiring link
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const s = String(reader.result || '');
      const comma = s.indexOf(',');
      resolve(comma !== -1 ? s.slice(comma + 1) : '');
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode image'));
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64, mimeType = 'image/png') {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}
