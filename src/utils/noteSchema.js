import { z } from 'zod';

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif'
]);
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export const EMPTY_NOTE_DOC = {
  type: 'doc',
  content: [{ type: 'paragraph' }]
};

export const NoteSubjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).default('Untitled Subject'),
  description: z.string().default(''),
  color: z.string().default('#D9FF80'),
  linkedCodeSubjectId: z.string().nullable().default(null),
  sortOrder: z.number().int().default(0),
  created_at: z.string().default(() => new Date().toISOString()),
  updated_at: z.string().default(() => new Date().toISOString()),
  deleted_at: z.string().nullable().default(null)
});

export const NoteChapterSchema = z.object({
  id: z.string().min(1),
  subjectId: z.string().min(1),
  name: z.string().min(1).default('Untitled Chapter'),
  sortOrder: z.number().int().default(0),
  created_at: z.string().default(() => new Date().toISOString()),
  updated_at: z.string().default(() => new Date().toISOString()),
  deleted_at: z.string().nullable().default(null)
});

export const NoteSchema = z.object({
  id: z.string().min(1),
  subjectId: z.string().min(1),
  chapterId: z.string().min(1),
  title: z.string().min(1).default('Untitled Note'),
  contentJson: z.any().default(() => ({ ...EMPTY_NOTE_DOC })),
  plainPreview: z.string().default(''),
  tags: z.array(z.string()).default([]),
  sortOrder: z.number().int().default(0),
  is_pinned: z.boolean().default(false),
  is_starred: z.boolean().default(false),
  last_opened_at: z.string().nullable().default(null),
  created_at: z.string().default(() => new Date().toISOString()),
  updated_at: z.string().default(() => new Date().toISOString()),
  deleted_at: z.string().nullable().default(null)
});

export function makeNoteId(prefix = 'note') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function extractPlainTextFromDoc(doc, maxLen = 180) {
  if (!doc || typeof doc !== 'object') return '';
  const parts = [];

  const walk = (node) => {
    if (!node || parts.join(' ').length >= maxLen + 80) return;
    if (typeof node.text === 'string') {
      parts.push(node.text);
    } else if (node.type === 'mathInline' || node.type === 'mathBlock') {
      if (node.attrs?.latex) parts.push(node.attrs.latex);
    } else if (node.type === 'noteImage') {
      parts.push(node.attrs?.caption ? `[Image: ${node.attrs.caption}]` : '[Image]');
    } else if (node.type === 'diagramPlaceholder') {
      parts.push('[Diagram]');
    } else if (node.type === 'mermaidBlock') {
      parts.push('[Mermaid diagram]');
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
      if (
        node.type === 'paragraph' ||
        node.type === 'heading' ||
        node.type === 'listItem' ||
        node.type === 'taskItem'
      ) {
        parts.push(' ');
      }
    }
  };

  walk(doc);
  const text = parts.join('').replace(/\s+/g, ' ').trim();
  if (maxLen <= 0) return text;
  return text.length > maxLen ? `${text.slice(0, maxLen).trim()}…` : text;
}

/**
 * Extracts full plain text from a Tiptap JSON document without truncation
 * so snippet.notes stays searchable, exportable, and backup-safe.
 */
export function extractFullNoteTextFromDoc(doc) {
  if (!doc || typeof doc !== 'object') return '';
  const blockTexts = [];
  const collectInline = (node) => {
    if (!node) return '';
    if (typeof node.text === 'string') return node.text;
    if (node.type === 'mathInline' || node.type === 'mathBlock') {
      return node.attrs?.latex || '';
    }
    if (node.type === 'noteImage') {
      return node.attrs?.caption ? `[Image: ${node.attrs.caption}]` : '[Image]';
    }
    if (node.type === 'diagramPlaceholder') return '[Diagram]';
    if (node.type === 'mermaidBlock') return node.attrs?.source ? `[Diagram]\n${node.attrs.source}` : '[Mermaid diagram]';
    if (node.type === 'hardBreak') return '\n';
    if (Array.isArray(node.content)) return node.content.map(collectInline).join('');
    return '';
  };
  const walkBlock = (node) => {
    if (!node) return;
    if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'codeBlock') {
      const t = collectInline(node).trim();
      if (t) blockTexts.push(t);
      return;
    }
    if (node.type === 'mathBlock' || node.type === 'noteImage' || node.type === 'mermaidBlock' || node.type === 'diagramPlaceholder') {
      const t = collectInline(node).trim();
      if (t) blockTexts.push(t);
      return;
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) walkBlock(child);
    }
  };
  walkBlock(doc);
  return blockTexts.join('\n').trim();
}

export function collectAttachmentIdsFromDoc(doc) {
  const ids = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'noteImage' && node.attrs?.attachmentId) {
      ids.add(String(node.attrs.attachmentId));
    }
    if (Array.isArray(node.content)) {
      for (const c of node.content) walk(c);
    }
  };
  walk(doc);
  return [...ids];
}

export function validateOrRepairNoteSubject(raw) {
  const now = new Date().toISOString();
  if (!raw || typeof raw !== 'object') {
    return NoteSubjectSchema.parse({ id: makeNoteId('nsub'), created_at: now, updated_at: now });
  }
  const res = NoteSubjectSchema.safeParse({
    ...raw,
    id: raw.id || makeNoteId('nsub'),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled Subject',
    color: typeof raw.color === 'string' && raw.color.trim() ? raw.color : '#D9FF80',
    linkedCodeSubjectId: raw.linkedCodeSubjectId || null,
    sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : 0,
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now,
    deleted_at: raw.deleted_at || null
  });
  return res.success
    ? res.data
    : NoteSubjectSchema.parse({ id: String(raw.id || makeNoteId('nsub')), name: 'Recovered Subject' });
}

export function validateOrRepairNoteChapter(raw, fallbackSubjectId = 'nsub-general') {
  const now = new Date().toISOString();
  if (!raw || typeof raw !== 'object') {
    return NoteChapterSchema.parse({ id: makeNoteId('nch'), subjectId: fallbackSubjectId, created_at: now, updated_at: now });
  }
  const res = NoteChapterSchema.safeParse({
    ...raw,
    id: raw.id || makeNoteId('nch'),
    subjectId: raw.subjectId || fallbackSubjectId,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled Chapter',
    sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : 0,
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now,
    deleted_at: raw.deleted_at || null
  });
  return res.success
    ? res.data
    : NoteChapterSchema.parse({ id: String(raw.id || makeNoteId('nch')), subjectId: fallbackSubjectId, name: 'Recovered Chapter' });
}

export function validateOrRepairNote(raw, fallbackSubjectId = 'nsub-general', fallbackChapterId = 'nch-general') {
  const now = new Date().toISOString();
  if (!raw || typeof raw !== 'object') {
    return NoteSchema.parse({
      id: makeNoteId('note'),
      subjectId: fallbackSubjectId,
      chapterId: fallbackChapterId,
      created_at: now,
      updated_at: now
    });
  }
  const contentJson =
    raw.contentJson && typeof raw.contentJson === 'object' && raw.contentJson.type === 'doc'
      ? raw.contentJson
      : { ...EMPTY_NOTE_DOC };

  const res = NoteSchema.safeParse({
    ...raw,
    id: raw.id || makeNoteId('note'),
    subjectId: raw.subjectId || fallbackSubjectId,
    chapterId: raw.chapterId || fallbackChapterId,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Untitled Note',
    contentJson,
    plainPreview: typeof raw.plainPreview === 'string' ? raw.plainPreview : extractPlainTextFromDoc(contentJson),
    tags: Array.isArray(raw.tags) ? raw.tags.filter((t) => typeof t === 'string') : [],
    sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : 0,
    is_pinned: Boolean(raw.is_pinned),
    is_starred: Boolean(raw.is_starred),
    last_opened_at: raw.last_opened_at || null,
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now,
    deleted_at: raw.deleted_at || null
  });
  return res.success
    ? res.data
    : NoteSchema.parse({
        id: String(raw.id || makeNoteId('note')),
        subjectId: fallbackSubjectId,
        chapterId: fallbackChapterId,
        title: String(raw.title || 'Recovered Note'),
        contentJson: { ...EMPTY_NOTE_DOC }
      });
}

export function validateImageFile(file) {
  if (!file) return { ok: false, error: 'No image file provided.' };
  const mime = String(file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(mime)) {
    return { ok: false, error: `Unsupported image type "${mime || 'unknown'}". Use PNG, JPEG, WebP, or GIF.` };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return { ok: false, error: `Image is too large (${mb} MB). Maximum size is 10 MB.` };
  }
  return { ok: true, mime };
}

export function serializeDocToMarkdown(title, doc) {
  const renderMarks = (node) => {
    let text = node.text || '';
    const marks = Array.isArray(node.marks) ? node.marks : [];
    for (const m of marks) {
      if (m.type === 'code') text = `\`${text}\``;
      else if (m.type === 'bold') text = `**${text}**`;
      else if (m.type === 'italic') text = `*${text}*`;
      else if (m.type === 'strike') text = `~~${text}~~`;
      else if (m.type === 'link' && m.attrs?.href) text = `[${text}](${m.attrs.href})`;
    }
    return text;
  };

  const renderInline = (nodes = []) =>
    nodes
      .map((n) => {
        if (n.type === 'text') return renderMarks(n);
        if (n.type === 'mathInline') return `$${n.attrs?.latex || ''}$`;
        if (n.type === 'hardBreak') return '\n';
        return '';
      })
      .join('');

  const renderBlocks = (nodes = [], indent = '') =>
    nodes
      .map((n) => {
        switch (n.type) {
          case 'heading':
            return `${'#'.repeat(n.attrs?.level || 2)} ${renderInline(n.content)}`;
          case 'paragraph':
            return renderInline(n.content);
          case 'codeBlock':
            return `\`\`\`${n.attrs?.language || ''}\n${(n.content || []).map((c) => c.text || '').join('')}\n\`\`\``;
          case 'mermaidBlock':
            return `\`\`\`mermaid\n${n.attrs?.source || ''}\n\`\`\``;
          case 'mathBlock':
            return `$$\n${n.attrs?.latex || ''}\n$$`;
          case 'blockquote':
            return renderBlocks(n.content || [])
              .split('\n')
              .map((l) => `> ${l}`)
              .join('\n');
          case 'callout':
            return `> **${n.attrs?.title || 'Note'}:** ${renderBlocks(n.content || []).replace(/\n+/g, ' ')}`;
          case 'bulletList':
            return (n.content || [])
              .map((li) => `${indent}- ${renderBlocks(li.content || [], `${indent}  `).trimStart()}`)
              .join('\n');
          case 'orderedList':
            return (n.content || [])
              .map((li, i) => `${indent}${i + 1}. ${renderBlocks(li.content || [], `${indent}   `).trimStart()}`)
              .join('\n');
          case 'taskList':
            return (n.content || [])
              .map((li) => `${indent}- [${li.attrs?.checked ? 'x' : ' '}] ${renderBlocks(li.content || [], `${indent}  `).trimStart()}`)
              .join('\n');
          case 'horizontalRule':
            return '---';
          case 'noteImage':
            return `![${n.attrs?.caption || n.attrs?.alt || 'Image'}](attachment://${n.attrs?.attachmentId || ''})`;
          case 'diagramPlaceholder':
            return `> *[Diagram placeholder: ${n.attrs?.label || 'Insert screenshot'}]*`;
          case 'toggleSection':
            return `### ${n.attrs?.title || 'Details'}\n\n${renderBlocks(n.content || [])}`;
          case 'table': {
            const rows = n.content || [];
            if (!rows.length) return '';
            const mdRows = rows.map((r) =>
              `| ${(r.content || []).map((cell) => renderBlocks(cell.content || []).replace(/\n/g, ' ').trim()).join(' | ')} |`
            );
            if (mdRows.length > 0) {
              const colCount = (rows[0].content || []).length;
              mdRows.splice(1, 0, `| ${Array(colCount).fill('---').join(' | ')} |`);
            }
            return mdRows.join('\n');
          }
          default:
            return Array.isArray(n.content) ? renderBlocks(n.content, indent) : '';
        }
      })
      .filter((chunk) => chunk !== undefined)
      .join('\n\n');

  return `# ${title || 'Untitled Note'}\n\n${renderBlocks(doc?.content || [])}\n`;
}

export function formatRelativeTime(iso) {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return 'Just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
