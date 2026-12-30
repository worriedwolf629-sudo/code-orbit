import DOMPurify from 'dompurify';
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
import { getLocalSyncConfig, isDesktopApp } from './localSyncClient';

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

export function sanitizeSvgMarkup(rawSvg) {
  if (!rawSvg) return '';
  if (typeof DOMPurify?.sanitize === 'function' && DOMPurify.isSupported) {
    return DOMPurify.sanitize(String(rawSvg), {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'a', 'image'],
      FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'href', 'xlink:href']
    });
  }
  return '';
}

export function decodeSvgDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !/^data:image\/svg\+xml/i.test(dataUrl)) return null;
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return null;
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  try {
    if (/;base64/i.test(header)) {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return decodeURIComponent(payload);
  } catch {
    return null;
  }
}

export async function fetchDesktopClipboardImage() {
  if (!isDesktopApp()) return null;
  const cfg = getLocalSyncConfig();
  if (!cfg?.token) return null;
  try {
    const res = await fetch(`${cfg.serverUrl}/api/local-sync/clipboard-image`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: 'no-store'
    });
    if (res.status !== 200) return null;
    const mime = (res.headers.get('Content-Type') || 'image/png').split(';')[0].trim().toLowerCase();
    if (mime === 'image/svg+xml') {
      const svgText = await res.text();
      const safeSvg = sanitizeSvgMarkup(svgText);
      if (!safeSvg) return null;
      return { kind: 'svg', svg: safeSvg, mimeType: 'image/svg+xml' };
    }
    if (!ALLOWED_IMAGE_MIMES.has(mime)) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0 || blob.size > MAX_IMAGE_BYTES) return null;
    const ext = mime.split('/')[1] || 'png';
    return new File([blob], `pasted-image-${Date.now()}.${ext === 'jpeg' ? 'jpg' : ext}`, { type: mime });
  } catch {
    return null;
  }
}

export async function readAsyncClipboardImages() {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.read) return [];
  try {
    const items = await navigator.clipboard.read();
    const out = [];
    for (const item of items) {
      const mime =
        ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/svg+xml'].find(
          (m) => item.types.includes(m)
        ) || item.types.find((t) => t.startsWith('image/'));
      if (!mime) continue;
      const blob = await item.getType(mime);
      if (!blob || blob.size === 0 || blob.size > MAX_IMAGE_BYTES) continue;
      if (mime === 'image/svg+xml') {
        const text = await blob.text();
        const safeSvg = sanitizeSvgMarkup(text);
        if (safeSvg) out.push({ kind: 'svg', svg: safeSvg, mimeType: 'image/svg+xml' });
      } else if (ALLOWED_IMAGE_MIMES.has(mime)) {
        const ext = mime.split('/')[1] || 'png';
        out.push(new File([blob], `pasted-image-${Date.now()}.${ext === 'jpeg' ? 'jpg' : ext}`, { type: mime }));
      }
    }
    return out;
  } catch {
    // Permission denied or unsupported
    return [];
  }
}

export async function saveAttachmentOrSvg(item, { noteId = '', filename = 'pasted-diagram' } = {}) {
  if (!item) return null;
  if (item.kind === 'svg' && item.svg) {
    return saveSanitizedSvgAsPng(item.svg, { noteId, filename });
  }
  const mime = String(item.type || '').split(';')[0].trim().toLowerCase();
  if (mime === 'image/svg+xml') {
    const raw = await item.text();
    const safe = sanitizeSvgMarkup(raw);
    return safe ? saveSanitizedSvgAsPng(safe, { noteId, filename }) : null;
  }
  return saveAttachmentBlob(item, { noteId, mimeType: mime, filename: item.name || filename });
}

export async function saveSanitizedSvgAsPng(svgMarkup, { noteId = '', filename = 'diagram' } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !svgMarkup) return null;
  try {
    const parser = new DOMParser();
    const svgDoc = parser.parseFromString(svgMarkup, 'image/svg+xml');
    const svgEl = svgDoc.querySelector('svg');
    if (!svgEl) return null;
    if (!svgEl.getAttribute('xmlns')) svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

    let w = parseFloat(svgEl.getAttribute('width') || '0');
    let h = parseFloat(svgEl.getAttribute('height') || '0');
    const vb = (svgEl.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if ((!w || !h) && vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      w = vb[2];
      h = vb[3];
    }
    if (!w || w < 10) w = 720;
    if (!h || h < 10) h = 360;
    const scale = Math.min(2, 1600 / Math.max(w, h));
    const outW = Math.round(w * scale);
    const outH = Math.round(h * scale);
    svgEl.setAttribute('width', String(w));
    svgEl.setAttribute('height', String(h));

    const serialized = new XMLSerializer().serializeToString(svgEl);
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;

    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error('SVG render timeout')), 3000);
      el.onload = () => { clearTimeout(timer); resolve(el); };
      el.onerror = () => { clearTimeout(timer); reject(new Error('SVG render error')); };
      el.src = svgDataUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#14161B';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);

    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob || pngBlob.size === 0 || pngBlob.size > MAX_IMAGE_BYTES) return null;
    return await saveAttachmentBlob(pngBlob, {
      noteId,
      mimeType: 'image/png',
      filename: `${filename}.png`
    });
  } catch {
    return null;
  }
}

export async function tryPersistExternalImage(url, { noteId = '', timeoutMs = 5000 } = {}) {
  if (typeof url !== 'string' || typeof fetch !== 'function') return null;
  if (!/^https?:\/\//i.test(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { mode: 'cors', signal: controller.signal });
    if (res.ok) {
      const rawMime = (res.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      if (ALLOWED_IMAGE_MIMES.has(rawMime)) {
        const blob = await res.blob();
        if (blob.size > 0 && blob.size <= MAX_IMAGE_BYTES) {
          return await saveAttachmentBlob(blob, {
            noteId,
            mimeType: rawMime,
            filename: 'imported-diagram'
          });
        }
      }
    }
  } catch {
    // Fall through to desktop public-HTTPS image proxy if available
  } finally {
    clearTimeout(timer);
  }

  if (isDesktopApp() && /^https:\/\//i.test(url)) {
    const cfg = getLocalSyncConfig();
    if (cfg?.token) {
      try {
        const res = await fetch(`${cfg.serverUrl}/api/local-sync/fetch-image`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ url })
        });
        if (res.ok) {
          const rawMime = (res.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
          if (ALLOWED_IMAGE_MIMES.has(rawMime)) {
            const blob = await res.blob();
            if (blob.size > 0 && blob.size <= MAX_IMAGE_BYTES) {
              return await saveAttachmentBlob(blob, {
                noteId,
                mimeType: rawMime,
                filename: 'imported-diagram'
              });
            }
          }
        }
      } catch {
        // ignore and return null -> caller renders placeholder
      }
    }
  }
  return null;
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
