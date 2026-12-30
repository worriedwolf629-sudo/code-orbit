import { describe, it, expect } from 'vitest';
import {
  isLikelyMarkdown,
  markdownToTiptapNodes,
  plainTextToTiptapNodes,
  splitInlineMath,
  isSafeHref,
  preprocessAndSanitizeHtml,
  parseClipboardToTiptapNodes,
  captureClipboardImageFiles
} from '../utils/notePaste';
import { decodeSvgDataUrl } from '../utils/noteAttachments';
import {
  validateOrRepairNote,
  validateOrRepairNoteSubject,
  validateOrRepairNoteChapter,
  validateImageFile,
  extractPlainTextFromDoc,
  collectAttachmentIdsFromDoc,
  serializeDocToMarkdown
} from '../utils/noteSchema';
import { parseBackupPreview } from '../utils/backupService';

describe('Notes Vault — Smart Paste & Markdown Detection', () => {
  it('recognizes ChatGPT-style Markdown prose', () => {
    const md = `## Hardware Organization

A pipeline executes **multiple instructions** simultaneously.

- Fetch stage reads instruction
- Decode stage interprets opcode
- Execute stage runs ALU
- Write-back updates registers`;
    expect(isLikelyMarkdown(md)).toBe(true);
  });

  it('does NOT misclassify raw C, Java, or Python code as Markdown', () => {
    const cCode = `#include <stdio.h>
#define MAX 100
int main() {
    int a = 5;
    printf("%d", a);
    return 0;
}`;
    const javaCode = `public class BinarySearch {
    int search(int[] a, int x) {
        int lo = 0;
        return -1;
    }
}`;
    expect(isLikelyMarkdown(cCode)).toBe(false);
    expect(isLikelyMarkdown(javaCode)).toBe(false);
  });

  it('converts mixed Markdown into native Tiptap blocks (headings, bullets, table, code, mermaid, math, callout)', () => {
    const md = `## Pipelining Overview

Pipeline speedup approaches $k$ stages when balanced.

- **IF**: Instruction Fetch
- **ID**: Instruction Decode
- **EX**: Execute
- **WB**: Write Back

$$
S = \\frac{k \\cdot n}{k + n - 1}
$$

| Stage | Function |
| --- | --- |
| IF | Read instruction from cache |
| EX | Perform ALU operation |

\`\`\`c
int add(int a, int b) {
    return a + b;
}
\`\`\`

\`\`\`mermaid
flowchart LR
  IF --> ID --> EX --> WB
\`\`\`

> Remember: Cache misses stall the pipeline!

---`;

    const nodes = markdownToTiptapNodes(md);
    const types = nodes.map((n) => n.type);

    expect(types).toContain('heading');
    expect(types).toContain('paragraph');
    expect(types).toContain('bulletList');
    expect(types).toContain('mathBlock');
    expect(types).toContain('table');
    expect(types).toContain('codeBlock');
    expect(types).toContain('mermaidBlock');
    expect(types).toContain('callout');
    expect(types).toContain('horizontalRule');

    const pNode = nodes.find((n) => n.type === 'paragraph');
    expect(pNode.content.some((c) => c.type === 'mathInline' && c.attrs.latex === 'k')).toBe(true);

    const codeNode = nodes.find((n) => n.type === 'codeBlock');
    expect(codeNode.attrs.language).toBe('c');

    const callout = nodes.find((n) => n.type === 'callout');
    expect(callout.attrs.variant).toBe('remember');
  });

  it('handles \\[...\\] display math and preserves inline math delimiters safely', () => {
    const inline = splitInlineMath('Time complexity is $O(n \\log n)$ and space is \\(O(1)\\).');
    expect(inline.filter((n) => n.type === 'mathInline')).toHaveLength(2);
    expect(inline[1].attrs.latex).toBe('O(n \\log n)');
    expect(inline[3].attrs.latex).toBe('O(1)');

    const block = markdownToTiptapNodes('\\[\nT = \\frac{n}{k}\n\\]');
    expect(block[0].type).toBe('mathBlock');
    expect(block[0].attrs.latex).toBe('T = \\frac{n}{k}');
  });

  it('rejects dangerous URL protocols', () => {
    expect(isSafeHref('https://example.com')).toBe(true);
    expect(isSafeHref('mailto:test@example.com')).toBe(true);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('data:text/html,<script>alert(1)</script>')).toBe(false);
  });

  it('converts plain text paragraphs preserving line breaks', () => {
    const nodes = plainTextToTiptapNodes('Line 1\nLine 2\n\nParagraph 2');
    expect(nodes).toHaveLength(2);
    expect(nodes[0].content.some((c) => c.type === 'hardBreak')).toBe(true);
  });

  it('sanitizes HTML stripping scripts and inline handlers', () => {
    const dirty = '<div><script>alert(1)</script><p onclick="evil()">Safe text</p><iframe src="https://evil.test"></iframe></div>';
    const clean = preprocessAndSanitizeHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('<iframe');
    expect(clean).toContain('Safe text');
  });

  it('prefers real image files over HTML wrapper + image URL text when copying images', async () => {
    const fakePng = new File([new Uint8Array([137, 80, 78, 71])], 'diagram.png', { type: 'image/png' });
    const fakeClipboard = {
      getData: (t) => {
        if (t === 'text/html') return '<meta charset="utf-8"><style>.a{color:red}</style><img src="https://chatgpt.com/expired.png" />';
        if (t === 'text/plain') return 'https://chatgpt.com/expired.png';
        return '';
      },
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => fakePng }],
      files: [fakePng]
    };
    const res = await parseClipboardToTiptapNodes(fakeClipboard);
    expect(res.kind).toBe('images');
    expect(res.files).toHaveLength(1);
    expect(res.files[0].name).toBe('diagram.png');
  });

  it('prefers binary image when ChatGPT Copy image includes <img> wrapper and short alt text', async () => {
    const fakePng = new File([new Uint8Array([137, 80, 78, 71])], 'war-hazard.png', { type: 'image/png' });
    const cd = {
      types: ['text/html', 'text/plain', 'Files'],
      getData: (t) => {
        if (t === 'text/html') return '<div class="relative"><img src="https://chatgpt.com/backend-api/estuary/content?id=123" alt="WAR pipeline diagram" /></div>';
        if (t === 'text/plain') return 'WAR pipeline diagram';
        return '';
      },
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => fakePng }],
      files: [fakePng]
    };
    const res = await parseClipboardToTiptapNodes(cd, { imageFiles: captureClipboardImageFiles(cd) });
    expect(res.kind).toBe('images');
    expect(res.files[0].name).toBe('war-hazard.png');
  });

  it('supports image/avif validation and SVG data URL decoding', () => {
    expect(validateImageFile({ type: 'image/avif', size: 4096 }).ok).toBe(true);
    const svg = '<svg viewBox="0 0 100 50"><rect width="100" height="50"/></svg>';
    const b64 = btoa(svg);
    expect(decodeSvgDataUrl(`data:image/svg+xml;base64,${b64}`)).toBe(svg);
    expect(decodeSvgDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)).toBe(svg);
  });

  it('captures image files from clipboardData.files when items is empty (WebKit fallback)', () => {
    const fakeWebp = new File([new Uint8Array([82, 73, 70, 70])], 'chart.webp', { type: 'image/webp' });
    const files = captureClipboardImageFiles({ items: [], files: [fakeWebp] });
    expect(files).toHaveLength(1);
    expect(files[0].type).toBe('image/webp');
  });
});

describe('Notes Vault — Schema, Serialization & Backup', () => {
  it('validates and repairs incomplete note objects safely', () => {
    const sub = validateOrRepairNoteSubject({ name: 'COA' });
    const ch = validateOrRepairNoteChapter({ name: 'Chapter 5 - Pipelining' }, sub.id);
    const note = validateOrRepairNote({ title: 'Cache Memory' }, sub.id, ch.id);
    expect(sub.id).toBeTruthy();
    expect(ch.subjectId).toBe(sub.id);
    expect(note.contentJson.type).toBe('doc');
    expect(note.is_pinned).toBe(false);
  });

  it('validates image MIME types and max size limit', () => {
    expect(validateImageFile({ type: 'image/png', size: 1024 }).ok).toBe(true);
    expect(validateImageFile({ type: 'image/webp', size: 2048 }).ok).toBe(true);
    expect(validateImageFile({ type: 'image/svg+xml', size: 512 }).ok).toBe(false);
    expect(validateImageFile({ type: 'text/html', size: 100 }).ok).toBe(false);
    expect(validateImageFile({ type: 'image/png', size: 12 * 1024 * 1024 }).ok).toBe(false);
  });

  it('extracts preview text, collects attachment IDs, and exports Markdown', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Role of Cache' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Reduces memory latency.' }] },
        { type: 'noteImage', attrs: { attachmentId: 'att-123', caption: 'Pipeline diagram' } },
        { type: 'mathBlock', attrs: { latex: 'CPI = 1 + stall' } }
      ]
    };
    expect(extractPlainTextFromDoc(doc)).toContain('Role of Cache');
    expect(collectAttachmentIdsFromDoc(doc)).toEqual(['att-123']);
    const md = serializeDocToMarkdown('Pipelining', doc);
    expect(md).toContain('# Pipelining');
    expect(md).toContain('## Role of Cache');
    expect(md).toContain('CPI = 1 + stall');
    expect(md).toContain('attachment://att-123');
  });

  it('remains backwards-compatible with v1 snippet-only backups and supports v2.1 notes backups', () => {
    const v1 = parseBackupPreview(
      JSON.stringify({
        subjects: [{ id: 'sub-1', name: 'DSA' }],
        snippets: [{ id: 'sn-1', subjectId: 'sub-1', title: 'Binary Search', code: 'int x=1;' }]
      })
    );
    expect(v1.ok).toBe(true);
    expect(v1.snippetCount).toBe(1);
    expect(v1.noteCount).toBe(0);

    const v2 = parseBackupPreview(
      JSON.stringify({
        subjects: [],
        snippets: [],
        noteSubjects: [{ id: 'nsub-1', name: 'COA' }],
        noteChapters: [{ id: 'nch-1', subjectId: 'nsub-1', name: 'Ch 5' }],
        notes: [{ id: 'note-1', subjectId: 'nsub-1', chapterId: 'nch-1', title: 'Pipelining' }],
        noteAttachments: []
      })
    );
    expect(v2.ok).toBe(true);
    expect(v2.noteSubjectCount).toBe(1);
    expect(v2.noteCount).toBe(1);
  });
});
