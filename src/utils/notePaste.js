import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { detectLanguage, normalizeLanguage } from './languageDetect';
import {
  saveImageFromDataUrl,
  tryPersistExternalImage,
  saveSanitizedSvgAsPng
} from './noteAttachments';

const SAFE_PROTOCOLS = /^(https?:|mailto:)/i;

const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'div', 'span', 'br', 'hr',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'mark', 'code', 'pre',
  'ul', 'ol', 'li', 'input',
  'blockquote', 'a',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'img', 'figure', 'figcaption',
  'details', 'summary'
];

const ALLOWED_ATTR = [
  'href', 'title', 'alt', 'src', 'class', 'type', 'checked', 'colspan', 'rowspan',
  'data-katex-inline', 'data-katex-block', 'data-diagram-placeholder', 'data-code-lang',
  'data-safe-svg-b64'
];

function encodeUtf8Base64(str) {
  try {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  } catch {
    return '';
  }
}

function decodeUtf8Base64(b64) {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

function stripZeroWidth(text) {
  return String(text || '')
    .replace(/\u200B|\u200C|\u200D|\uFEFF/g, '')
    .replace(/\u00A0/g, ' ');
}

export function isSafeHref(href) {
  const s = String(href || '').trim();
  if (!s) return false;
  if (s.startsWith('#') || s.startsWith('/')) return true;
  return SAFE_PROTOCOLS.test(s);
}

// Detect whether plain text looks like Markdown prose rather than raw programming code.
export function isLikelyMarkdown(rawText) {
  const text = stripZeroWidth(rawText).replace(/\r\n?/g, '\n').trim();
  if (!text) return false;

  const lines = text.split('\n');
  const firstNonEmpty = lines.find((l) => l.trim().length > 0) || '';

  // Strong raw source code indicators (when there are no fenced code blocks)
  const hasFencedBlock = /^```[\w+-]*\s*$/m.test(text);
  const hasPreprocessor = /^\s*#\s*(include|define|ifdef|ifndef|endif|pragma|import)\b/m.test(text);
  const hasCodeLines = lines.filter((l) =>
    /;\s*$|^\s*(public\s+class|class\s+\w+\s*\{|int\s+main\s*\(|void\s+\w+\s*\(|def\s+\w+\s*\(|function\s+\w+\s*\(|const\s+\w+\s*=|let\s+\w+\s*=|return\s+[^;]+;|import\s+\{)/.test(l)
  ).length;

  if (!hasFencedBlock && (hasPreprocessor || hasCodeLines >= 2)) {
    return false;
  }

  // Fenced code blocks + surrounding prose or Mermaid
  if (hasFencedBlock) return true;

  let signals = 0;

  // ATX headings (exclude C preprocessor `#include` / `#define`)
  if (/^#{1,6}\s+(?!include\b|define\b|ifdef\b|ifndef\b|pragma\b)\S/m.test(text)) signals += 2;
  // Bullet list items (at least 2)
  const bulletCount = lines.filter((l) => /^\s*[-*•]\s+\S/.test(l)).length;
  if (bulletCount >= 2) signals += 2;
  else if (bulletCount === 1 && !/^[-*]\s*\d/.test(firstNonEmpty)) signals += 1;
  // Numbered list items
  if (lines.filter((l) => /^\s*\d+\.\s+\S/.test(l)).length >= 2) signals += 2;
  // Markdown tables
  if (/^\|.+\|\s*\n\|[\s:-]+\|/m.test(text)) signals += 3;
  // Bold / italic / inline code
  if (/\*\*[^*\n]{2,}\*\*/.test(text)) signals += 2;
  if (/`[^`\n]+`/.test(text) && !hasPreprocessor) signals += 1;
  // Blockquotes
  if (/^>\s+\S/m.test(text)) signals += 1;
  // Display / inline LaTeX equations
  if (/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/.test(text)) signals += 2;
  // Horizontal rule
  if (/^\s*---+\s*$/m.test(text)) signals += 1;
  // Markdown links
  if (/\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(text)) signals += 2;

  return signals >= 2;
}

// Parse inline text containing LaTeX math ($...$, \(...\), \[...\], $$...$$) into Tiptap inline nodes
export function splitInlineMath(text, baseMarks = []) {
  const s = String(text || '');
  if (!s) return [];
  const pattern = /\\\(([\s\S]+?)\\\)|(?<!\\)\$([^\n$]+?)(?<!\\)\$/g;
  const nodes = [];
  let last = 0;
  let match;
  while ((match = pattern.exec(s)) !== null) {
    // Avoid treating currency like "$100 and $200" as math if content looks numeric prose
    const expr = (match[1] ?? match[2] ?? '').trim();
    const isDollar = match[2] !== undefined;
    if (isDollar && /^\d[\d,.]*\s+(and|or|to|per)\b/i.test(expr)) {
      continue;
    }
    if (isDollar && !expr) continue;
    if (match.index > last) {
      const piece = s.slice(last, match.index);
      if (piece) {
        const node = { type: 'text', text: piece };
        if (baseMarks.length) node.marks = [...baseMarks];
        nodes.push(node);
      }
    }
    nodes.push({ type: 'mathInline', attrs: { latex: expr } });
    last = pattern.lastIndex;
  }
  if (last < s.length) {
    const rest = s.slice(last);
    if (rest) {
      const node = { type: 'text', text: rest };
      if (baseMarks.length) node.marks = [...baseMarks];
      nodes.push(node);
    }
  }
  return nodes;
}

function detectCalloutFromText(rawText) {
  const trimmed = String(rawText || '').trim();
  if (/^remember\s*[:—-]/i.test(trimmed)) return { variant: 'remember', title: 'Remember' };
  if (/^important\s*[:—-]/i.test(trimmed)) return { variant: 'warning', title: 'Important' };
  if (/^(tip|exam\s+tip|shortcut)\s*[:—-]/i.test(trimmed)) return { variant: 'tip', title: 'Tip' };
  if (/^(warning|caution|common\s+trap)\s*[:—-]/i.test(trimmed)) return { variant: 'warning', title: 'Warning' };
  if (/^(note|short\s+note)\s*[:—-]/i.test(trimmed)) return { variant: 'note', title: 'Note' };
  return null;
}

function extractTextFromInlineNodes(nodes = []) {
  return nodes
    .map((n) => {
      if (n.type === 'text') return n.text || '';
      if (n.type === 'mathInline') return n.attrs?.latex || '';
      return '';
    })
    .join('');
}

function normalizeEmptyParagraph(content) {
  if (!Array.isArray(content) || content.length === 0) return { type: 'paragraph' };
  // Merge adjacent plain text nodes without marks? Tiptap handles them natively
  return { type: 'paragraph', content };
}

function splitParagraphWithDisplayMath(inlineNodes = []) {
  // If a paragraph contains solely $$...$$ or \[...\], promote to mathBlock
  const full = extractTextFromInlineNodes(inlineNodes).trim();
  const displayMatch =
    full.match(/^\$\$([\s\S]+?)\$\$$/) || full.match(/^\\\[([\s\S]+?)\\\]$/);
  if (displayMatch) {
    return [{ type: 'mathBlock', attrs: { latex: displayMatch[1].trim() } }];
  }

  // If paragraph starts with Remember:/Tip:/Warning:, wrap cleanly as callout!
  if (inlineNodes.length > 0) {
    const callout = detectCalloutFromText(full);
    if (callout && full.length > callout.title.length + 2) {
      return [
        {
          type: 'callout',
          attrs: { variant: callout.variant, title: callout.title },
          content: [normalizeEmptyParagraph(inlineNodes)]
        }
      ];
    }
  }

  return [normalizeEmptyParagraph(inlineNodes)];
}

// ============================================================================
// HTML SANITIZATION & DOM -> TIPTAP CONVERTER
// ============================================================================

function getDomParser() {
  if (typeof DOMParser !== 'undefined') return new DOMParser();
  return null;
}

export function preprocessAndSanitizeHtml(rawHtml) {
  const parser = getDomParser();
  if (!parser) {
    // Non-DOM fallback (e.g., Node unit tests); real browsers always use DOMPurify + DOMParser
    if (typeof DOMPurify?.sanitize === 'function' && DOMPurify.isSupported) {
      return DOMPurify.sanitize(String(rawHtml || ''), {
        ALLOWED_TAGS,
        ALLOWED_ATTR,
        ALLOW_DATA_ATTR: false
      });
    }
    return String(rawHtml || '')
      .replace(/<(script|style|iframe|object|embed|svg|math|form|button)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<(script|style|iframe|object|embed|svg|math|form|button)\b[^>]*\/?>/gi, '')
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript):[^"']*\2/gi, '$1=""');
  }

  // Parse into an inert document (scripts never run)
  const doc = parser.parseFromString(String(rawHtml || ''), 'text/html');

  // 1. Strip ChatGPT chrome & unsafe elements before anything else
  const removeSelectors = [
    'script', 'style', 'noscript', 'iframe', 'object', 'embed', 'form',
    'button', 'nav', 'header', 'footer', 'select', 'option', 'textarea',
    '.sr-only', '[data-testid*="copy"]', '[aria-label*="Copy"]',
    '[data-testid*="feedback"]', '[data-testid*="toolbar"]'
  ];
  doc.querySelectorAll(removeSelectors.join(',')).forEach((el) => el.remove());

  // 2. Extract KaTeX equations into safe data-katex-* markers before DOMPurify strips <annotation>
  doc.querySelectorAll('.katex-display').forEach((el) => {
    const ann = el.querySelector('annotation[encoding="application/x-tex"]');
    const tex = ann?.textContent?.trim();
    if (tex) {
      const marker = doc.createElement('div');
      marker.setAttribute('data-katex-block', tex);
      el.replaceWith(marker);
    }
  });
  doc.querySelectorAll('.katex').forEach((el) => {
    const ann = el.querySelector('annotation[encoding="application/x-tex"]');
    const tex = ann?.textContent?.trim();
    if (tex) {
      const marker = doc.createElement('span');
      marker.setAttribute('data-katex-inline', tex);
      el.replaceWith(marker);
    }
  });
  doc.querySelectorAll('math').forEach((el) => {
    const ann = el.querySelector('annotation[encoding="application/x-tex"]') || el;
    const tex = ann?.textContent?.trim();
    if (tex) {
      const isDisplay = el.getAttribute('display') === 'block';
      const marker = doc.createElement(isDisplay ? 'div' : 'span');
      marker.setAttribute(isDisplay ? 'data-katex-block' : 'data-katex-inline', tex);
      el.replaceWith(marker);
    }
  });

  // 3. Preserve safe static <svg> diagrams as rasterizable markers; fall back to placeholder for <canvas>
  doc.querySelectorAll('svg, canvas').forEach((el) => {
    const tagName = el.tagName.toLowerCase();
    const w = parseFloat(el.getAttribute('width') || '0');
    const h = parseFloat(el.getAttribute('height') || '0');
    if (w > 0 && w <= 32 && h > 0 && h <= 32) {
      el.remove();
      return;
    }
    if (tagName === 'svg') {
      const hasShapes = Boolean(
        el.querySelector('rect, path, circle, line, polygon, polyline, ellipse, text')
      );
      if (hasShapes) {
        const cleanSvg = DOMPurify.sanitize(el.outerHTML, {
          USE_PROFILES: { svg: true, svgFilters: true },
          FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'a', 'image'],
          FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'href', 'xlink:href']
        });
        const encoded = encodeUtf8Base64(cleanSvg);
        if (cleanSvg && encoded) {
          const holder = doc.createElement('div');
          holder.setAttribute('data-safe-svg-b64', encoded);
          el.replaceWith(holder);
          return;
        }
      }
    }
    const ph = doc.createElement('div');
    ph.setAttribute('data-diagram-placeholder', 'Insert diagram or paste screenshot');
    el.replaceWith(ph);
  });

  // 4. Preserve code block language labels on <pre>
  doc.querySelectorAll('pre').forEach((pre) => {
    const code = pre.querySelector('code');
    if (!code) return;
    const cls = `${code.getAttribute('class') || ''} ${pre.getAttribute('class') || ''}`;
    const m = cls.match(/(?:language|lang)-([a-zA-Z0-9_+-]+)/);
    if (m) {
      pre.setAttribute('data-code-lang', m[1].toLowerCase());
    }
  });

  // 5. Run DOMPurify with strict allowlist (keeps data-katex-* and data-diagram-placeholder!)
  const purifier = DOMPurify;
  const cleanHtml = purifier.sanitize(doc.body.innerHTML, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'button'],
    FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'onmouseover'],
    ALLOW_DATA_ATTR: false
  });

  return cleanHtml;
}

function collectInlineNodes(node, activeMarks = []) {
  const result = [];
  if (!node) return result;

  // Text node
  if (node.nodeType === 3) {
    const raw = stripZeroWidth(node.textContent || '');
    if (!raw) return result;
    // Don't split inline math if inside inline code mark
    if (activeMarks.some((m) => m.type === 'code')) {
      result.push({ type: 'text', text: raw, marks: [...activeMarks] });
    } else {
      result.push(...splitInlineMath(raw, activeMarks));
    }
    return result;
  }

  if (node.nodeType !== 1) return result;
  const tag = node.tagName.toLowerCase();

  // KaTeX inline marker
  if (node.hasAttribute('data-katex-inline')) {
    const latex = node.getAttribute('data-katex-inline') || '';
    if (latex) result.push({ type: 'mathInline', attrs: { latex } });
    return result;
  }

  if (tag === 'br') {
    result.push({ type: 'hardBreak' });
    return result;
  }

  let nextMarks = activeMarks;
  if (tag === 'strong' || tag === 'b') {
    nextMarks = [...activeMarks, { type: 'bold' }];
  } else if (tag === 'em' || tag === 'i') {
    nextMarks = [...activeMarks, { type: 'italic' }];
  } else if (tag === 'u') {
    nextMarks = [...activeMarks, { type: 'underline' }];
  } else if (tag === 's' || tag === 'del') {
    nextMarks = [...activeMarks, { type: 'strike' }];
  } else if (tag === 'code') {
    nextMarks = [...activeMarks, { type: 'code' }];
  } else if (tag === 'mark') {
    nextMarks = [...activeMarks, { type: 'highlight' }];
  } else if (tag === 'a') {
    const href = node.getAttribute('href') || '';
    if (isSafeHref(href)) {
      nextMarks = [...activeMarks, { type: 'link', attrs: { href } }];
    }
  }

  for (const child of node.childNodes) {
    result.push(...collectInlineNodes(child, nextMarks));
  }
  return result;
}

async function convertImageElement(el, caption = '', { noteId = '', persistImages = true } = {}) {
  const src = el.getAttribute('src') || '';
  const alt = el.getAttribute('alt') || '';
  if (!persistImages || !src) {
    return {
      type: 'diagramPlaceholder',
      attrs: { label: caption || alt || 'Insert diagram or paste screenshot' }
    };
  }

  let saved = null;
  if (src.startsWith('data:image/')) {
    saved = await saveImageFromDataUrl(src, { noteId, filename: alt || 'pasted-diagram' });
  } else if (/^https?:\/\//i.test(src)) {
    saved = await tryPersistExternalImage(src, { noteId });
  }

  if (saved) {
    return {
      type: 'noteImage',
      attrs: {
        attachmentId: saved.id,
        alt: alt || '',
        caption: caption || '',
        widthPercent: 100
      }
    };
  }

  return {
    type: 'diagramPlaceholder',
    attrs: {
      label: caption || alt || 'Insert diagram or paste screenshot'
    }
  };
}

async function convertListElement(el, opts) {
  const tag = el.tagName.toLowerCase();
  const isOrdered = tag === 'ol';
  const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
  if (!items.length) return null;

  const isTaskList = items.some((li) => li.querySelector(':scope > input[type="checkbox"]'));
  if (isTaskList) {
    const content = [];
    for (const li of items) {
      const cb = li.querySelector(':scope > input[type="checkbox"]');
      const checked = Boolean(cb?.hasAttribute('checked'));
      if (cb) cb.remove();
      const blocks = await convertBlockChildren(li, opts, { wrapInlineInParagraph: true });
      content.push({
        type: 'taskItem',
        attrs: { checked },
        content: blocks.length ? blocks : [{ type: 'paragraph' }]
      });
    }
    return { type: 'taskList', content };
  }

  const content = [];
  for (const li of items) {
    const blocks = await convertBlockChildren(li, opts, { wrapInlineInParagraph: true });
    content.push({
      type: 'listItem',
      content: blocks.length ? blocks : [{ type: 'paragraph' }]
    });
  }
  return { type: isOrdered ? 'orderedList' : 'bulletList', content };
}

async function convertTableElement(el) {
  const rows = Array.from(el.querySelectorAll('tr'));
  if (!rows.length) return null;
  const content = [];
  for (const tr of rows) {
    const cells = Array.from(tr.children).filter((c) => {
      const t = c.tagName.toLowerCase();
      return t === 'th' || t === 'td';
    });
    if (!cells.length) continue;
    content.push({
      type: 'tableRow',
      content: cells.map((cell) => {
        const isHeader = cell.tagName.toLowerCase() === 'th';
        const inline = collectInlineNodes(cell).filter((n) => !(n.type === 'text' && !n.text));
        return {
          type: isHeader ? 'tableHeader' : 'tableCell',
          content: [normalizeEmptyParagraph(inline)]
        };
      })
    });
  }
  return content.length ? { type: 'table', content } : null;
}

const BLOCK_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'ul', 'ol', 'pre',
  'blockquote', 'table', 'hr', 'img', 'figure', 'details'
]);

async function convertBlockChildren(parent, opts, { wrapInlineInParagraph = false } = {}) {
  const blocks = [];
  let inlineBuf = [];

  const flushInline = () => {
    const trimmed = inlineBuf.filter((n, idx, arr) => {
      if (n.type !== 'text') return true;
      if (idx === 0 && !n.text.trim()) return false;
      if (idx === arr.length - 1 && !n.text.trim()) return false;
      return true;
    });
    if (trimmed.length > 0) {
      const joined = extractTextFromInlineNodes(trimmed).trim();
      if (joined || trimmed.some((n) => n.type !== 'text')) {
        blocks.push(...splitParagraphWithDisplayMath(trimmed));
      }
    }
    inlineBuf = [];
  };

  for (const child of parent.childNodes) {
    if (child.nodeType === 3) {
      const txt = stripZeroWidth(child.textContent || '');
      if (txt.trim() || inlineBuf.length > 0) {
        inlineBuf.push(...splitInlineMath(txt));
      }
      continue;
    }
    if (child.nodeType !== 1) continue;
    const tag = child.tagName.toLowerCase();

    if (child.hasAttribute('data-katex-block')) {
      flushInline();
      const latex = child.getAttribute('data-katex-block') || '';
      if (latex) blocks.push({ type: 'mathBlock', attrs: { latex } });
      continue;
    }
    if (child.hasAttribute('data-safe-svg-b64')) {
      flushInline();
      const svgMarkup = decodeUtf8Base64(child.getAttribute('data-safe-svg-b64') || '');
      if (opts.persistImages && svgMarkup) {
        const saved = await saveSanitizedSvgAsPng(svgMarkup, {
          noteId: opts.noteId || '',
          filename: 'diagram'
        });
        if (saved) {
          blocks.push({
            type: 'noteImage',
            attrs: {
              attachmentId: saved.id,
              alt: 'Diagram',
              caption: '',
              widthPercent: 100
            }
          });
          continue;
        }
      }
      blocks.push({
        type: 'diagramPlaceholder',
        attrs: { label: 'Insert diagram or paste screenshot' }
      });
      continue;
    }
    if (child.hasAttribute('data-diagram-placeholder')) {
      flushInline();
      blocks.push({
        type: 'diagramPlaceholder',
        attrs: { label: child.getAttribute('data-diagram-placeholder') || 'Insert diagram or paste screenshot' }
      });
      continue;
    }
    if (child.hasAttribute('data-katex-inline')) {
      inlineBuf.push({ type: 'mathInline', attrs: { latex: child.getAttribute('data-katex-inline') || '' } });
      continue;
    }

    if (!BLOCK_TAGS.has(tag)) {
      inlineBuf.push(...collectInlineNodes(child));
      continue;
    }

    flushInline();

    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(4, Math.max(1, parseInt(tag[1], 10)));
      const inline = collectInlineNodes(child);
      if (inline.length) {
        blocks.push({ type: 'heading', attrs: { level }, content: inline });
      }
    } else if (tag === 'p') {
      // Check if p wraps a sole image or display math
      const imgs = child.querySelectorAll('img');
      if (imgs.length === 1 && !child.textContent?.trim()) {
        blocks.push(await convertImageElement(imgs[0], '', opts));
      } else {
        const inline = collectInlineNodes(child);
        if (inline.length) {
          blocks.push(...splitParagraphWithDisplayMath(inline));
        }
      }
    } else if (tag === 'div') {
      const nested = await convertBlockChildren(child, opts);
      blocks.push(...nested);
    } else if (tag === 'ul' || tag === 'ol') {
      const listNode = await convertListElement(child, opts);
      if (listNode) blocks.push(listNode);
    } else if (tag === 'pre') {
      const codeEl = child.querySelector('code') || child;
      const rawCode = stripZeroWidth(codeEl.textContent || '').replace(/\n+$/, '');
      const declared = child.getAttribute('data-code-lang') || '';
      if (declared === 'mermaid') {
        blocks.push({ type: 'mermaidBlock', attrs: { source: rawCode } });
      } else {
        const lang = declared ? normalizeLanguage(declared) : detectLanguage(rawCode);
        blocks.push({
          type: 'codeBlock',
          attrs: { language: lang || 'plaintext' },
          content: rawCode ? [{ type: 'text', text: rawCode }] : []
        });
      }
    } else if (tag === 'blockquote') {
      const inner = await convertBlockChildren(child, opts, { wrapInlineInParagraph: true });
      if (inner.length === 1 && inner[0].type === 'callout') {
        blocks.push(inner[0]);
      } else {
        const textAll = inner
          .map((b) => extractTextFromInlineNodes(b.content || []))
          .join(' ');
        const callout = detectCalloutFromText(textAll);
        if (callout) {
          blocks.push({
            type: 'callout',
            attrs: { variant: callout.variant, title: callout.title },
            content: inner.length ? inner : [{ type: 'paragraph' }]
          });
        } else {
          blocks.push({
            type: 'blockquote',
            content: inner.length ? inner : [{ type: 'paragraph' }]
          });
        }
      }
    } else if (tag === 'table') {
      const tableNode = await convertTableElement(child);
      if (tableNode) blocks.push(tableNode);
    } else if (tag === 'hr') {
      blocks.push({ type: 'horizontalRule' });
    } else if (tag === 'img') {
      blocks.push(await convertImageElement(child, '', opts));
    } else if (tag === 'figure') {
      const img = child.querySelector('img');
      const cap = child.querySelector('figcaption')?.textContent?.trim() || '';
      if (img) {
        blocks.push(await convertImageElement(img, cap, opts));
      } else if (child.querySelector('[data-diagram-placeholder]')) {
        blocks.push({
          type: 'diagramPlaceholder',
          attrs: { label: cap || 'Insert diagram or paste screenshot' }
        });
      }
    } else if (tag === 'details') {
      const summary = child.querySelector('summary');
      const title = summary?.textContent?.trim() || 'Toggle section';
      if (summary) summary.remove();
      const inner = await convertBlockChildren(child, opts, { wrapInlineInParagraph: true });
      blocks.push({
        type: 'toggleSection',
        attrs: { title, open: true },
        content: inner.length ? inner : [{ type: 'paragraph' }]
      });
    }
  }

  flushInline();
  if (wrapInlineInParagraph && blocks.length === 0) {
    return [{ type: 'paragraph' }];
  }
  return blocks;
}

export async function htmlToTiptapNodes(rawHtml, opts = {}) {
  const cleanHtml = preprocessAndSanitizeHtml(rawHtml);
  const parser = getDomParser();
  if (!parser) {
    // Node fallback: strip tags and split paragraphs
    const text = cleanHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return text ? plainTextToTiptapNodes(text) : [];
  }
  const doc = parser.parseFromString(cleanHtml, 'text/html');
  return convertBlockChildren(doc.body, {
    noteId: opts.noteId || '',
    persistImages: opts.persistImages !== false
  });
}

// ============================================================================
// MARKDOWN -> TIPTAP CONVERTER (via marked.lexer — safe, zero raw HTML)
// ============================================================================

function inlineTokensToNodes(tokens = [], activeMarks = []) {
  const out = [];
  for (const t of tokens) {
    if (t.type === 'text') {
      if (Array.isArray(t.tokens) && t.tokens.length > 0) {
        out.push(...inlineTokensToNodes(t.tokens, activeMarks));
      } else {
        out.push(...splitInlineMath(stripZeroWidth(t.text || ''), activeMarks));
      }
    } else if (t.type === 'strong') {
      out.push(...inlineTokensToNodes(t.tokens || [], [...activeMarks, { type: 'bold' }]));
    } else if (t.type === 'em') {
      out.push(...inlineTokensToNodes(t.tokens || [], [...activeMarks, { type: 'italic' }]));
    } else if (t.type === 'del') {
      out.push(...inlineTokensToNodes(t.tokens || [], [...activeMarks, { type: 'strike' }]));
    } else if (t.type === 'codespan') {
      out.push({
        type: 'text',
        text: stripZeroWidth(t.text || ''),
        marks: [...activeMarks, { type: 'code' }]
      });
    } else if (t.type === 'link') {
      const marks = isSafeHref(t.href)
        ? [...activeMarks, { type: 'link', attrs: { href: t.href } }]
        : activeMarks;
      out.push(...inlineTokensToNodes(t.tokens || [], marks));
    } else if (t.type === 'br') {
      out.push({ type: 'hardBreak' });
    } else if (t.type === 'escape') {
      out.push({ type: 'text', text: t.text || '', marks: [...activeMarks] });
    } else if (t.raw) {
      out.push(...splitInlineMath(stripZeroWidth(t.raw), activeMarks));
    }
  }
  return out;
}

function blockTokensToNodes(tokens = []) {
  const blocks = [];
  for (const t of tokens) {
    if (t.type === 'space') continue;
    if (t.type === 'heading') {
      const level = Math.min(4, Math.max(1, t.depth || 2));
      const content = inlineTokensToNodes(t.tokens || []);
      blocks.push({ type: 'heading', attrs: { level }, content });
    } else if (t.type === 'paragraph') {
      const raw = stripZeroWidth(t.text || '').trim();
      const dm = raw.match(/^\$\$([\s\S]+?)\$\$$/) || raw.match(/^\\\[([\s\S]+?)\\\]$/);
      if (dm) {
        blocks.push({ type: 'mathBlock', attrs: { latex: dm[1].trim() } });
      } else {
        const inline = inlineTokensToNodes(t.tokens || []);
        blocks.push(...splitParagraphWithDisplayMath(inline));
      }
    } else if (t.type === 'code') {
      const langRaw = String(t.lang || '').trim().toLowerCase().split(/\s+/)[0];
      const codeText = stripZeroWidth(t.text || '');
      if (langRaw === 'mermaid') {
        blocks.push({ type: 'mermaidBlock', attrs: { source: codeText } });
      } else {
        const lang = langRaw ? normalizeLanguage(langRaw) : detectLanguage(codeText);
        blocks.push({
          type: 'codeBlock',
          attrs: { language: lang || 'plaintext' },
          content: codeText ? [{ type: 'text', text: codeText }] : []
        });
      }
    } else if (t.type === 'blockquote') {
      const inner = blockTokensToNodes(t.tokens || []);
      if (inner.length === 1 && inner[0].type === 'callout') {
        blocks.push(inner[0]);
      } else {
        const joined = inner.map((b) => extractTextFromInlineNodes(b.content || [])).join(' ');
        const callout = detectCalloutFromText(joined);
        if (callout) {
          blocks.push({
            type: 'callout',
            attrs: { variant: callout.variant, title: callout.title },
            content: inner.length ? inner : [{ type: 'paragraph' }]
          });
        } else {
          blocks.push({
            type: 'blockquote',
            content: inner.length ? inner : [{ type: 'paragraph' }]
          });
        }
      }
    } else if (t.type === 'list') {
      const isTask = t.items.some((it) => it.task);
      if (isTask) {
        blocks.push({
          type: 'taskList',
          content: t.items.map((it) => ({
            type: 'taskItem',
            attrs: { checked: Boolean(it.checked) },
            content: normalizeListItemBlocks(it.tokens || [])
          }))
        });
      } else {
        blocks.push({
          type: t.ordered ? 'orderedList' : 'bulletList',
          content: t.items.map((it) => ({
            type: 'listItem',
            content: normalizeListItemBlocks(it.tokens || [])
          }))
        });
      }
    } else if (t.type === 'table') {
      const headerRow = {
        type: 'tableRow',
        content: (t.header || []).map((h) => ({
          type: 'tableHeader',
          content: [normalizeEmptyParagraph(inlineTokensToNodes(h.tokens || []))]
        }))
      };
      const bodyRows = (t.rows || []).map((row) => ({
        type: 'tableRow',
        content: row.map((cell) => ({
          type: 'tableCell',
          content: [normalizeEmptyParagraph(inlineTokensToNodes(cell.tokens || []))]
        }))
      }));
      blocks.push({ type: 'table', content: [headerRow, ...bodyRows] });
    } else if (t.type === 'hr') {
      blocks.push({ type: 'horizontalRule' });
    } else if (t.raw && t.raw.trim()) {
      // Never inject raw HTML tokens — fall back to safe plain text paragraph
      blocks.push(normalizeEmptyParagraph(splitInlineMath(stripZeroWidth(t.raw.trim()))));
    }
  }
  return blocks;
}

function normalizeListItemBlocks(tokens) {
  const inner = [];
  for (const tk of tokens) {
    if (tk.type === 'text') {
      const inline = tk.tokens?.length
        ? inlineTokensToNodes(tk.tokens)
        : splitInlineMath(stripZeroWidth(tk.text || ''));
      inner.push(normalizeEmptyParagraph(inline));
    } else {
      inner.push(...blockTokensToNodes([tk]));
    }
  }
  return inner.length ? inner : [{ type: 'paragraph' }];
}

export function markdownToTiptapNodes(rawMarkdown) {
  const text = stripZeroWidth(rawMarkdown || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return [];
  // Normalize \[ ... \] display math into $$ ... $$ on own lines so marked treats them as standalone blocks
  const normalized = text
    .replace(/\\\[\s*\n?([\s\S]*?)\n?\s*\\\]/g, (_, eq) => `\n\n$$\n${eq.trim()}\n$$\n\n`);
  const tokens = marked.lexer(normalized, { gfm: true, breaks: false });
  return blockTokensToNodes(tokens);
}

export function plainTextToTiptapNodes(rawText) {
  const text = stripZeroWidth(rawText || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return [];
  const paragraphs = text.split(/\n{2,}/);
  return paragraphs.map((p) => {
    const lines = p.split('\n');
    const content = [];
    lines.forEach((line, idx) => {
      if (line) content.push({ type: 'text', text: line });
      if (idx < lines.length - 1) content.push({ type: 'hardBreak' });
    });
    return normalizeEmptyParagraph(content);
  });
}

export async function parseClipboardToTiptapNodes(clipboardData, opts = {}) {
  if (!clipboardData) return { kind: 'empty', nodes: [] };

  const html = clipboardData.getData?.('text/html') || '';
  const md = clipboardData.getData?.('text/markdown') || '';
  const plain = clipboardData.getData?.('text/plain') || '';
  const imageFiles = [];
  if (clipboardData.items) {
    for (const item of clipboardData.items) {
      if (item.kind === 'file' && item.type?.startsWith('image/')) {
        const f = item.getAsFile?.();
        if (f) imageFiles.push(f);
      }
    }
  }
  if (imageFiles.length === 0 && clipboardData.files) {
    for (const f of clipboardData.files) {
      if (f.type?.startsWith('image/')) imageFiles.push(f);
    }
  }

  // Strip <head>, <style>, <script>, <title> before checking if HTML carries real prose
  const htmlStripped = html
    .replace(/<(head|style|script|title)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const plainTrim = plain.trim();
  const plainIsJustUrl = /^https?:\/\/\S+$/i.test(plainTrim);

  // Case 1: Image files present with no real surrounding prose (covers Brave/Chrome/WebKit Copy Image & screenshots)
  if (imageFiles.length > 0 && (!html.trim() || (!htmlStripped && (!plainTrim || plainIsJustUrl)))) {
    return { kind: 'images', files: imageFiles, nodes: [] };
  }

  // Case 2: Raw standalone <svg> copied as text/plain
  if (!html.trim() && /^<svg[\s>][\s\S]*<\/svg>$/i.test(plainTrim)) {
    const nodes = await htmlToTiptapNodes(plainTrim, opts);
    if (nodes.length > 0) return { kind: 'html', nodes };
  }

  // Case 2: Rich HTML (ChatGPT web copy, docs, Notion) — NEVER also insert text/plain
  if (html.trim()) {
    const nodes = await htmlToTiptapNodes(html, opts);
    if (nodes.length > 0) {
      return { kind: 'html', nodes };
    }
  }

  // Case 3: Explicit text/markdown clipboard flavor
  if (md.trim()) {
    const nodes = markdownToTiptapNodes(md);
    if (nodes.length > 0) return { kind: 'markdown', nodes };
  }

  // Case 4: Smart Markdown detection inside text/plain (strictly avoids raw source code!)
  if (plain.trim() && isLikelyMarkdown(plain)) {
    const nodes = markdownToTiptapNodes(plain);
    if (nodes.length > 0) return { kind: 'markdown', nodes };
  }

  // Case 5: Image files accompanied by fallback text URL
  if (imageFiles.length > 0) {
    return { kind: 'images', files: imageFiles, nodes: [] };
  }

  // Case 6: Plain text
  return { kind: 'plain', nodes: plainTextToTiptapNodes(plain) };
}
