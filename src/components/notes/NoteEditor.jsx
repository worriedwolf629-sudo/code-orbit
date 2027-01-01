import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import Placeholder from '@tiptap/extension-placeholder';
import {
  ArrowLeft,
  Star,
  Pin,
  MoreVertical,
  Edit3,
  Eye,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading2,
  List,
  ListOrdered,
  CheckSquare,
  Highlighter,
  ImagePlus,
  Table as TableIcon,
  Sigma,
  Code2,
  Undo2,
  Redo2,
  Plus,
  X,
  Quote,
  Minus,
  Bookmark,
  ChevronRightSquare,
  GitBranch,
  FileCode2,
  ClipboardType,
  Download,
  Copy,
  Trash2
} from 'lucide-react';
import {
  NoteModeContext,
  NoteCodeBlock,
  MathInline,
  MathBlock,
  NoteImage,
  DiagramPlaceholder,
  MermaidBlock,
  Callout,
  ToggleSection
} from './extensions/noteExtensions';
import {
  captureClipboardImageFiles,
  parseClipboardToTiptapNodes,
  replacePlaceholdersWithSavedImages,
  markdownToTiptapNodes,
  plainTextToTiptapNodes,
  isSafeHref
} from '../../utils/notePaste';
import {
  saveAttachmentOrSvg,
  readAsyncClipboardImages,
  fetchDesktopClipboardImage
} from '../../utils/noteAttachments';
import {
  extractPlainTextFromDoc,
  serializeDocToMarkdown,
  formatRelativeTime
} from '../../utils/noteSchema';
import { getPendingNotesSyncCount } from '../../utils/notesSync';
import { copyToClipboard } from '../../utils/clipboard';

const SLASH_ITEMS = [
  { id: 'h1', label: 'Heading 1', desc: 'Large section title', icon: Heading2 },
  { id: 'h2', label: 'Heading 2', desc: 'Medium heading', icon: Heading2 },
  { id: 'h3', label: 'Heading 3', desc: 'Subheading', icon: Heading2 },
  { id: 'bullet', label: 'Bullet list', desc: 'Unordered list', icon: List },
  { id: 'ordered', label: 'Numbered list', desc: 'Ordered steps', icon: ListOrdered },
  { id: 'checklist', label: 'Checklist', desc: 'Interactive tasks', icon: CheckSquare },
  { id: 'callout', label: 'Callout box', desc: 'Remember / Tip / Warning', icon: Bookmark },
  { id: 'quote', label: 'Blockquote', desc: 'Quoted note', icon: Quote },
  { id: 'code', label: 'Code block', desc: 'Syntax-highlighted code', icon: Code2 },
  { id: 'equation', label: 'Equation (LaTeX)', desc: 'Display KaTeX math block', icon: Sigma },
  { id: 'table', label: 'Table', desc: '3×3 structured table', icon: TableIcon },
  { id: 'image', label: 'Image / Diagram', desc: 'Upload from device', icon: ImagePlus },
  { id: 'mermaid', label: 'Mermaid diagram', desc: 'Flowchart or sequence', icon: GitBranch },
  { id: 'toggle', label: 'Toggle section', desc: 'Collapsible details', icon: ChevronRightSquare },
  { id: 'divider', label: 'Divider', desc: 'Horizontal rule', icon: Minus },
  { id: 'placeholder', label: 'Diagram placeholder', desc: 'Slot to paste screenshot later', icon: ImagePlus }
];

const HIGHLIGHT_COLORS = [
  { id: 'lime', label: 'Lime', swatch: '#D9FF80', value: 'rgba(217, 255, 128, 0.28)' },
  { id: 'yellow', label: 'Yellow', swatch: '#F5B942', value: 'rgba(245, 185, 66, 0.28)' },
  { id: 'blue', label: 'Blue', swatch: '#61AFEF', value: 'rgba(97, 175, 239, 0.28)' },
  { id: 'green', label: 'Green', swatch: '#98C379', value: 'rgba(152, 195, 121, 0.28)' },
  { id: 'pink', label: 'Red / Pink', swatch: '#FF6B6B', value: 'rgba(255, 107, 107, 0.28)' },
  { id: 'purple', label: 'Purple', swatch: '#C678DD', value: 'rgba(198, 120, 221, 0.28)' }
];

function getScrollKey(noteId) {
  return `codeorbit_note_scroll_${noteId}`;
}

export default function NoteEditor({
  note,
  subjectName,
  chapterName,
  initialMode = 'read', // 'read' for existing, 'edit' for newly created
  embedded = false,
  embeddedTitle = 'Explanation & Notes',
  onBack,
  onSaveNote,
  onToggleStar,
  onTogglePin,
  onDuplicateNote,
  onDeleteNote,
  onShowToast
}) {
  const [mode, setMode] = useState(initialMode);
  const [title, setTitle] = useState(note.title || 'Untitled Note');
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'saving' | 'unsaved' | 'error'
  const [imageUploading, setImageUploading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [insertSheetOpen, setInsertSheetOpen] = useState(false);
  const [insertFilter, setInsertFilter] = useState('');
  const [pasteModalMode, setPasteModalMode] = useState(null); // null | 'markdown' | 'plain'
  const [pasteText, setPasteText] = useState('');
  const [lightbox, setLightbox] = useState(null); // { src, caption }
  const [highlightPickerOpen, setHighlightPickerOpen] = useState(false);
  const [selToolbar, setSelToolbar] = useState(null); // { from, to, top, left, text, activeColor }
  const [hlUndoToast, setHlUndoToast] = useState(null); // { label } | null

  const scrollRef = useRef(null);
  const fileInputRef = useRef(null);
  const pendingImagePosRef = useRef(null); // { pos, action: 'insert' | 'replace' }
  const saveTimerRef = useRef(null);
  const selTimerRef = useRef(null);
  const hlUndoStackRef = useRef([]);
  const hlUndoTimerRef = useRef(null);
  const latestTitleRef = useRef(title);
  const latestNoteRef = useRef(note);
  const titleInputRef = useRef(null);

  latestTitleRef.current = title;
  latestNoteRef.current = note;

  const commitSave = useCallback(
    async (docJson, nextTitle = latestTitleRef.current) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      setSaveState('saving');
      try {
        const cleanTitle = String(nextTitle || '').trim() || 'Untitled Note';
        const updated = {
          ...latestNoteRef.current,
          title: cleanTitle,
          contentJson: docJson,
          plainPreview: extractPlainTextFromDoc(docJson, 180),
          updated_at: new Date().toISOString()
        };
        latestNoteRef.current = updated;
        try { lastContentSigRef.current = JSON.stringify(docJson); } catch { /* ignore */ }
        await onSaveNote(updated);
        setSaveState('saved');
      } catch {
        setSaveState('unsaved');
      }
    },
    [onSaveNote]
  );

  const scheduleSave = useCallback(
    (editorInstance) => {
      setSaveState('unsaved');
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        if (editorInstance && !editorInstance.isDestroyed) {
          commitSave(editorInstance.getJSON(), latestTitleRef.current);
        }
      }, 650);
    },
    [commitSave]
  );

  const insertImageFiles = useCallback(
    async (editorInstance, files, target = null) => {
      if (!editorInstance || !files?.length) return false;
      setImageUploading(true);
      setSaveState('saving');
      let anySaved = false;
      let anyFailed = false;
      try {
        for (const file of files) {
          try {
            const saved = await saveAttachmentOrSvg(file, {
              noteId: latestNoteRef.current.id,
              filename: file.name || 'pasted-diagram'
            });
            if (!saved) {
              anyFailed = true;
              continue;
            }
            const nodeJson = {
              type: 'noteImage',
              attrs: {
                attachmentId: saved.id,
                alt: file.name || 'Diagram',
                caption: '',
                widthPercent: 100
              }
            };
            if (target && typeof target.pos === 'number' && target.action === 'replace') {
              const existing = editorInstance.state.doc.nodeAt(target.pos);
              if (existing) {
                editorInstance
                  .chain()
                  .focus()
                  .deleteRange({ from: target.pos, to: target.pos + existing.nodeSize })
                  .insertContentAt(target.pos, [nodeJson, { type: 'paragraph' }])
                  .run();
              } else {
                editorInstance.chain().focus().insertContent([nodeJson, { type: 'paragraph' }]).run();
              }
              target = null; // Insert subsequent images cleanly right after
            } else {
              // Follow pasted image with an empty paragraph so consecutive Ctrl+V pastes never overwrite the selected image
              const curSel = editorInstance.state.selection;
              const insertPos = curSel.node?.type?.name === 'noteImage' ? curSel.to : curSel.to;
              editorInstance
                .chain()
                .focus()
                .insertContentAt(insertPos, [nodeJson, { type: 'paragraph' }])
                .run();
            }
            anySaved = true;
          } catch (err) {
            anyFailed = true;
            onShowToast?.(err?.message || 'Failed to save image');
          }
        }
        if (anySaved) {
          onShowToast?.(anyFailed ? 'Some images could not be saved' : 'Image saved offline');
          await commitSave(editorInstance.getJSON(), latestTitleRef.current);
        }
        if (anyFailed && !anySaved) {
          setSaveState('error');
          onShowToast?.('Could not save image — check format and size (≤ 10 MB)');
        }
      } finally {
        setImageUploading(false);
      }
      return anySaved;
    },
    [onShowToast, commitSave]
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        codeBlock: false,
        link: false,
        underline: false
      }),
      Underline,
      Highlight.configure({ multicolor: true }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        validate: isSafeHref
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({
        placeholder: 'Write notes, paste directly from ChatGPT, or type / to insert blocks…'
      }),
      NoteCodeBlock,
      MathInline,
      MathBlock,
      NoteImage,
      DiagramPlaceholder,
      MermaidBlock,
      Callout,
      ToggleSection
    ],
    content: note.contentJson || { type: 'doc', content: [{ type: 'paragraph' }] },
    editable: mode === 'edit',
    editorProps: {
      attributes: {
        class: 'note-prose'
      },
      handlePaste(view, event) {
        const cd = event.clipboardData;
        if (!cd) return false;
        const ed = editorRef.current;
        if (!ed || !ed.isEditable) return false;

        // Avoid intercepting paste inside code blocks / LaTeX inputs
        const sel = view.state.selection;
        if (sel.$from.parent.type.name === 'codeBlock') {
          return false;
        }
        const activeTag = (document.activeElement?.tagName || '').toLowerCase();
        if (activeTag === 'input' || activeTag === 'textarea') return false;

        // Synchronously capture image files BEFORE any async step clears DataTransfer
        const capturedImages = captureClipboardImageFiles(cd);
        const html = cd.getData('text/html') || '';
        const md = cd.getData('text/markdown') || '';
        const plain = cd.getData('text/plain') || '';
        const hasImgFile = capturedImages.length > 0;

        // Pure short single-line plain text (no HTML, no markdown, no images): let ProseMirror insert natively
        if (!html && !md && !hasImgFile && plain && !plain.includes('\n') && !/[$#*`\[\]|\\<>]/.test(plain)) {
          return false;
        }

        // Capture placeholder target if a diagramPlaceholder node is selected
        const replaceTarget =
          sel.node?.type?.name === 'diagramPlaceholder'
            ? { pos: sel.from, action: 'replace' }
            : null;

        const tryAsyncImageFallbacks = async () => {
          // Priority 3: Asynchronous Clipboard API (explicit user-initiated paste only)
          const asyncImgs = await readAsyncClipboardImages();
          if (asyncImgs.length) return asyncImgs;
          // Priority 4: Trusted local authenticated desktop clipboard helper (Wayland/WebKitGTK)
          const desktopImg = await fetchDesktopClipboardImage();
          return desktopImg ? [desktopImg] : [];
        };

        // When clipboardData is completely empty on Ctrl+V (common on WebKitGTK/Wayland image paste)
        if (!html && !md && !plain && !hasImgFile) {
          event.preventDefault();
          tryAsyncImageFallbacks().then(async (imgs) => {
            if (imgs.length && ed && !ed.isDestroyed) {
              await insertImageFiles(ed, imgs, replaceTarget);
            } else {
              onShowToast?.('No image or text found in clipboard');
            }
          });
          return true;
        }

        event.preventDefault();
        parseClipboardToTiptapNodes(cd, {
          noteId: latestNoteRef.current.id,
          persistImages: true,
          imageFiles: capturedImages
        })
          .then(async (result) => {
            if (!ed || ed.isDestroyed) return;
            if (result.kind === 'images' && result.files?.length) {
              await insertImageFiles(ed, result.files, replaceTarget);
              return;
            }

            let nodes = result.nodes || [];
            // If HTML produced ONLY placeholder(s), try Priority 3 (Clipboard API) and Priority 4 (desktop wl-paste)
            if (nodes.length > 0 && nodes.every((n) => n.type === 'diagramPlaceholder')) {
              const recovered = await tryAsyncImageFallbacks();
              if (recovered.length) {
                await insertImageFiles(ed, recovered, replaceTarget);
                return;
              }
            } else if (result.placeholderCount > 0) {
              // Mixed HTML: try matching unresolved placeholder(s) cleanly without discarding surrounding text
              const recovered = await tryAsyncImageFallbacks();
              if (recovered.length === result.placeholderCount) {
                const filled = await replacePlaceholdersWithSavedImages(nodes, recovered, {
                  noteId: latestNoteRef.current.id
                });
                nodes = filled.nodes;
              }
            }

            if (nodes.length > 0) {
              if (replaceTarget && nodes.length === 1 && nodes[0].type === 'noteImage') {
                const existing = ed.state.doc.nodeAt(replaceTarget.pos);
                if (existing) {
                  ed.chain()
                    .focus()
                    .deleteRange({ from: replaceTarget.pos, to: replaceTarget.pos + existing.nodeSize })
                    .insertContentAt(replaceTarget.pos, nodes[0])
                    .run();
                } else {
                  ed.chain().focus().insertContent(nodes).run();
                }
              } else {
                ed.chain().focus().insertContent(nodes).run();
              }
              if (result.kind === 'html' && !nodes.every((n) => n.type === 'diagramPlaceholder')) {
                onShowToast?.('Pasted formatted content');
              } else if (result.kind === 'markdown') {
                onShowToast?.('Converted Markdown paste');
              }
              scheduleSave(ed);
            } else {
              const fallbackImgs = await tryAsyncImageFallbacks();
              if (fallbackImgs.length && ed && !ed.isDestroyed) {
                await insertImageFiles(ed, fallbackImgs, replaceTarget);
              }
            }
          })
          .catch(() => {
            if (plain && ed && !ed.isDestroyed) {
              ed.chain().focus().insertContent(plainTextToTiptapNodes(plain)).run();
              scheduleSave(ed);
            }
          });
        return true;
      },
      handleDrop(view, event) {
        const files = Array.from(event.dataTransfer?.files || []).filter((f) =>
          f.type?.startsWith('image/')
        );
        if (!files.length) return false;
        event.preventDefault();
        const ed = editorRef.current;
        if (ed && ed.isEditable) {
          insertImageFiles(ed, files);
        }
        return true;
      },
      handleKeyDown(_view, event) {
        if (event.key === '/' && editorRef.current?.isEditable) {
          const sel = _view.state.selection;
          if (sel.$from.parent.type.name === 'codeBlock') return false;
          const textBefore = sel.$from.parent.textBetween(0, sel.$from.parentOffset, '\0', '\0');
          if (!textBefore || textBefore.endsWith(' ')) {
            // Open Notion-style slash menu cleanly
            setTimeout(() => {
              setInsertFilter('');
              setInsertSheetOpen(true);
            }, 0);
            return false;
          }
        }
        return false;
      }
    },
    onUpdate({ editor: ed, transaction }) {
      // Ignore Read Mode mount/normalization updates so opening a note or snippet never triggers a phantom save
      if (!ed.isEditable || !transaction?.docChanged) return;
      scheduleSave(ed);
    }
  });

  const editorRef = useRef(editor);
  editorRef.current = editor;

  // Attach callbacks for custom NodeViews
  useEffect(() => {
    if (!editor) return;
    editor.storage.noteHandlers = {
      openLightbox: (data) => setLightbox(data),
      pickImageForPos: (pos, action = 'insert') => {
        pendingImagePosRef.current = typeof pos === 'number' ? { pos, action } : null;
        fileInputRef.current?.click();
      },
      pasteClipboardAtPos: async (pos) => {
        const target = typeof pos === 'number' ? { pos, action: 'replace' } : null;
        // Try browser async clipboard first, then trusted local desktop Wayland/X11 clipboard helper
        const asyncImgs = await readAsyncClipboardImages();
        if (asyncImgs.length && editor && !editor.isDestroyed) {
          await insertImageFiles(editor, asyncImgs, target);
          return;
        }
        const desktopFile = await fetchDesktopClipboardImage();
        if (desktopFile && editor && !editor.isDestroyed) {
          await insertImageFiles(editor, [desktopFile], target);
          return;
        }
        onShowToast?.('No image in clipboard — copy an image or click Upload');
      }
    };
  }, [editor]);

  // Sync editable mode
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(mode === 'edit');
    setSelToolbar(null);
  }, [editor, mode]);

  // Keep Read Mode document updated if content changes externally (e.g. snippet Edit form or sync)
  const lastContentSigRef = useRef('');
  useEffect(() => {
    if (!editor || editor.isDestroyed || mode !== 'read' || !note.contentJson) return;
    let sig = '';
    try {
      sig = JSON.stringify(note.contentJson);
    } catch {
      return;
    }
    if (!lastContentSigRef.current) {
      lastContentSigRef.current = sig;
      return;
    }
    if (sig !== lastContentSigRef.current) {
      lastContentSigRef.current = sig;
      try {
        const curSig = JSON.stringify(editor.getJSON());
        if (curSig !== sig) {
          editor.commands.setContent(note.contentJson, { emitUpdate: false });
        }
      } catch {
        // ignore invalid external doc
      }
    }
  }, [editor, mode, note.contentJson]);

  // Helper: map current DOM selection inside .note-prose to ProseMirror [from, to]
  const readDomSelectionInNote = useCallback(() => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed || typeof window === 'undefined') return null;
    const domSel = window.getSelection();
    if (!domSel || domSel.rangeCount === 0 || domSel.isCollapsed) return null;
    const range = domSel.getRangeAt(0);
    const text = domSel.toString();
    if (!text || !text.trim()) return null;

    const proseEl = ed.view?.dom;
    if (!proseEl || !proseEl.contains(range.startContainer) || !proseEl.contains(range.endContainer)) {
      return null;
    }
    const startEl =
      range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    if (
      startEl?.closest?.(
        'input, textarea, pre, code.note-code-raw, .note-code-block, .note-mermaid-block, .note-math-block, .notes-sheet-card'
      )
    ) {
      return null;
    }

    let from;
    let to;
    try {
      const p1 = ed.view.posAtDOM(range.startContainer, range.startOffset);
      const p2 = ed.view.posAtDOM(range.endContainer, range.endOffset);
      from = Math.min(p1, p2);
      to = Math.max(p1, p2);
    } catch {
      return null;
    }
    const docSize = ed.state.doc.content.size;
    from = Math.max(1, Math.min(from, docSize));
    to = Math.max(from, Math.min(to, docSize));
    if (to <= from) return null;

    const highlightType = ed.state.schema.marks.highlight;
    let activeColor = null;
    if (highlightType) {
      ed.state.doc.nodesBetween(from, to, (node) => {
        if (!node.isText || activeColor) return;
        const m = node.marks?.find((mk) => mk.type === highlightType);
        if (m?.attrs?.color) activeColor = m.attrs.color;
      });
    }

    const rawRect = range.getBoundingClientRect();
    const rect =
      rawRect.width > 0 || rawRect.height > 0 ? rawRect : range.getClientRects()[0] || null;
    if (!rect) return null;

    return { from, to, text, rect, activeColor };
  }, []);

  const showSelectionToolbar = useCallback(
    (anchor = null) => {
      if (insertSheetOpen || menuOpen || pasteModalMode || lightbox) {
        setSelToolbar(null);
        return;
      }
      const info = readDomSelectionInNote();
      if (!info) {
        setSelToolbar(null);
        return;
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const barW = Math.min(info.activeColor ? 320 : 280, vw - 16);
      const barH = 48;
      const isTouch = window.matchMedia?.('(pointer: coarse)')?.matches;
      const baseX = anchor ? anchor.x : info.rect.left + info.rect.width / 2;
      const left = Math.max(8, Math.min(baseX - barW / 2, vw - barW - 8));

      let top;
      if (anchor) {
        top = anchor.y - barH - 12;
        if (top < 64) top = anchor.y + 14;
      } else if (isTouch) {
        // Place below selection on mobile so it stays clear of Android's native Copy bubble above
        top = info.rect.bottom + 12;
        if (top + barH > vh - 84) top = info.rect.top - barH - 12;
      } else {
        top = info.rect.top - barH - 10;
        if (top < 64) top = info.rect.bottom + 10;
      }
      top = Math.max(60, Math.min(top, vh - barH - (mode === 'edit' ? 68 : 16)));

      setSelToolbar({
        from: info.from,
        to: info.to,
        text: info.text,
        activeColor: info.activeColor,
        top: Math.round(top),
        left: Math.round(left)
      });
    },
    [readDomSelectionInNote, insertSheetOpen, menuOpen, pasteModalMode, lightbox, mode]
  );

  // Show floating highlight bar whenever text is selected inside the note (Read or Edit mode)
  useEffect(() => {
    const onSelectionChange = () => {
      if (selTimerRef.current) clearTimeout(selTimerRef.current);
      selTimerRef.current = setTimeout(() => {
        showSelectionToolbar(null);
      }, 80);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      if (selTimerRef.current) clearTimeout(selTimerRef.current);
    };
  }, [showSelectionToolbar]);

  const applySelectionHighlight = useCallback(
    async (colorValue) => {
      const ed = editorRef.current;
      const current = selToolbar;
      if (!ed || ed.isDestroyed || !current) return;
      const highlightType = ed.state.schema.marks.highlight;
      if (!highlightType) return;

      const docSize = ed.state.doc.content.size;
      const from = Math.max(1, Math.min(current.from, docSize));
      const to = Math.max(from, Math.min(current.to, docSize));
      if (to <= from) {
        setSelToolbar(null);
        return;
      }

      const removing = !colorValue || current.activeColor === colorValue;
      // Snapshot exact previous highlight state across [from, to] for instant Undo
      const prevSegments = [];
      ed.state.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isText) return;
        const segFrom = Math.max(from, pos);
        const segTo = Math.min(to, pos + node.nodeSize);
        if (segTo <= segFrom) return;
        const m = node.marks?.find((mk) => mk.type === highlightType);
        prevSegments.push({ from: segFrom, to: segTo, color: m?.attrs?.color || null });
      });

      let tr = ed.state.tr.removeMark(from, to, highlightType);
      if (!removing) {
        tr = tr.addMark(from, to, highlightType.create({ color: colorValue }));
      }
      ed.view.dispatch(tr);

      // Push onto local undo stack and display Undo chip for 6s
      hlUndoStackRef.current.push({ from, to, prevSegments });
      if (hlUndoStackRef.current.length > 20) hlUndoStackRef.current.shift();
      if (hlUndoTimerRef.current) clearTimeout(hlUndoTimerRef.current);
      setHlUndoToast({ label: removing ? 'Highlight removed' : 'Highlighted' });
      hlUndoTimerRef.current = setTimeout(() => {
        setHlUndoToast(null);
      }, 6000);

      // Clear DOM selection so the applied highlight color is immediately visible
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // ignore
      }
      setSelToolbar(null);
      await commitSave(ed.getJSON(), latestTitleRef.current);
    },
    [selToolbar, commitSave]
  );

  const handleUndoHighlight = useCallback(async () => {
    const ed = editorRef.current;
    const entry = hlUndoStackRef.current.pop();
    if (!ed || ed.isDestroyed || !entry) {
      setHlUndoToast(null);
      return;
    }
    const highlightType = ed.state.schema.marks.highlight;
    if (!highlightType) return;

    const docSize = ed.state.doc.content.size;
    const safeFrom = Math.max(1, Math.min(entry.from, docSize));
    const safeTo = Math.max(safeFrom, Math.min(entry.to, docSize));
    let tr = ed.state.tr.removeMark(safeFrom, safeTo, highlightType);
    for (const seg of entry.prevSegments) {
      if (!seg.color) continue;
      const sf = Math.max(1, Math.min(seg.from, docSize));
      const st = Math.max(sf, Math.min(seg.to, docSize));
      if (st > sf) {
        tr = tr.addMark(sf, st, highlightType.create({ color: seg.color }));
      }
    }
    ed.view.dispatch(tr);

    if (hlUndoTimerRef.current) {
      clearTimeout(hlUndoTimerRef.current);
      hlUndoTimerRef.current = null;
    }
    setHlUndoToast(null);
    setSelToolbar(null);
    onShowToast?.('Highlight undone');
    await commitSave(ed.getJSON(), latestTitleRef.current);
  }, [commitSave, onShowToast]);

  // Clicking an existing <mark> in Read Mode opens the highlight toolbar right over it (one-tap recolor / remove)
  const handleArticleClick = useCallback(
    (e) => {
      if (mode !== 'read') return;
      const ed = editorRef.current;
      if (!ed || ed.isDestroyed) return;
      const domSel = window.getSelection();
      if (domSel && !domSel.isCollapsed && domSel.toString().trim().length > 0) return;

      const markEl = e.target?.closest?.('mark');
      if (!markEl || !ed.view?.dom?.contains(markEl)) {
        setSelToolbar(null);
        return;
      }

      let from;
      let to;
      try {
        const p1 = ed.view.posAtDOM(markEl, 0);
        const p2 = ed.view.posAtDOM(markEl, markEl.childNodes.length);
        from = Math.min(p1, p2);
        to = Math.max(p1, p2);
      } catch {
        return;
      }
      const docSize = ed.state.doc.content.size;
      from = Math.max(1, Math.min(from, docSize));
      to = Math.max(from, Math.min(to, docSize));
      if (to <= from) return;

      const rect = markEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const barW = Math.min(320, vw - 16);
      const barH = 48;
      const baseX = rect.left + rect.width / 2;
      const left = Math.max(8, Math.min(baseX - barW / 2, vw - barW - 8));
      let top = rect.top - barH - 10;
      if (top < 64) top = rect.bottom + 10;
      top = Math.max(60, Math.min(top, vh - barH - 16));

      setSelToolbar({
        from,
        to,
        text: markEl.textContent || '',
        activeColor: markEl.getAttribute('data-color') || markEl.style.backgroundColor || null,
        top: Math.round(top),
        left: Math.round(left)
      });
    },
    [mode]
  );

  // Clean up undo toast timer on unmount
  useEffect(() => {
    return () => {
      if (hlUndoTimerRef.current) clearTimeout(hlUndoTimerRef.current);
    };
  }, []);

  const handleCopySelection = useCallback(async () => {
    if (!selToolbar?.text) return;
    const res = await copyToClipboard(selToolbar.text);
    onShowToast?.(res.success ? 'Copied selection' : 'Copy failed, select manually');
    setSelToolbar(null);
  }, [selToolbar, onShowToast]);

  // Auto-resize title textarea in edit mode
  useEffect(() => {
    const el = titleInputRef.current;
    if (!el || mode !== 'edit') return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [title, mode]);

  // Restore last scroll position per note (full-page Notes view only)
  useEffect(() => {
    if (embedded) return;
    const el = scrollRef.current;
    if (!el) return;
    try {
      const saved = parseInt(localStorage.getItem(getScrollKey(note.id)) || '0', 10);
      if (saved > 0) {
        requestAnimationFrame(() => {
          el.scrollTop = saved;
        });
      }
    } catch {
      // ignore
    }
  }, [note.id, embedded]);

  // Flush save on unmount / visibility hidden
  useEffect(() => {
    const flushNow = () => {
      if (saveTimerRef.current && editorRef.current && !editorRef.current.isDestroyed) {
        commitSave(editorRef.current.getJSON(), latestTitleRef.current);
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      flushNow();
    };
  }, [commitSave]);

  const handleClose = useCallback(async () => {
    if (saveTimerRef.current && editorRef.current && !editorRef.current.isDestroyed) {
      await commitSave(editorRef.current.getJSON(), latestTitleRef.current);
    }
    onBack();
  }, [commitSave, onBack]);

  // Escape & Android back handling
  useEffect(() => {
    const onKey = (e) => {
      // Allow Ctrl+Z / Cmd+Z to undo recent highlights right inside Read Mode
      if (
        mode === 'read' &&
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'z' &&
        hlUndoStackRef.current.length > 0
      ) {
        e.preventDefault();
        handleUndoHighlight();
        return;
      }
      if (e.key === 'Escape') {
        if (lightbox) {
          e.stopPropagation();
          setLightbox(null);
          return;
        }
        if (pasteModalMode) {
          e.stopPropagation();
          setPasteModalMode(null);
          return;
        }
        if (insertSheetOpen) {
          e.stopPropagation();
          setInsertSheetOpen(false);
          return;
        }
        if (menuOpen) {
          e.stopPropagation();
          setMenuOpen(false);
          return;
        }
        if (selToolbar) {
          e.stopPropagation();
          setSelToolbar(null);
          return;
        }
        if (!embedded) {
          handleClose();
        }
      }
    };
    if (!embedded) {
      window.__codeorbitNotesBack = () => {
        if (lightbox) { setLightbox(null); return true; }
        if (pasteModalMode) { setPasteModalMode(null); return true; }
        if (insertSheetOpen) { setInsertSheetOpen(false); return true; }
        if (menuOpen) { setMenuOpen(false); return true; }
        if (selToolbar) { setSelToolbar(null); return true; }
        handleClose();
        return true;
      };
    }
    window.addEventListener('keydown', onKey, embedded);
    return () => {
      window.removeEventListener('keydown', onKey, embedded);
      if (!embedded && window.__codeorbitNotesBack) delete window.__codeorbitNotesBack;
    };
  }, [lightbox, pasteModalMode, insertSheetOpen, menuOpen, selToolbar, mode, embedded, handleUndoHighlight, handleClose]);

  const handleTitleChange = (e) => {
    const val = e.target.value;
    setTitle(val);
    latestTitleRef.current = val;
    if (editor) scheduleSave(editor);
  };

  const handleToggleMode = async () => {
    if (mode === 'edit') {
      if (editor && !editor.isDestroyed) {
        await commitSave(editor.getJSON(), latestTitleRef.current);
      }
      setMode('read');
    } else {
      setMode('edit');
    }
  };

  const applySlashCommand = (id) => {
    setInsertSheetOpen(false);
    if (!editor) return;

    // Remove the trailing "/" trigger character if user just typed it
    const { $from } = editor.state.selection;
    const prevChar = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset, '\0', '\0');
    if (prevChar === '/') {
      editor.chain().focus().deleteRange({ from: $from.pos - 1, to: $from.pos }).run();
    }

    const chain = editor.chain().focus();
    switch (id) {
      case 'h1': chain.toggleHeading({ level: 1 }).run(); break;
      case 'h2': chain.toggleHeading({ level: 2 }).run(); break;
      case 'h3': chain.toggleHeading({ level: 3 }).run(); break;
      case 'bullet': chain.toggleBulletList().run(); break;
      case 'ordered': chain.toggleOrderedList().run(); break;
      case 'checklist': chain.toggleTaskList().run(); break;
      case 'quote': chain.toggleBlockquote().run(); break;
      case 'divider': chain.setHorizontalRule().run(); break;
      case 'code': chain.setCodeBlock({ language: 'c' }).run(); break;
      case 'table': chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); break;
      case 'equation':
        chain.insertContent({ type: 'mathBlock', attrs: { latex: '' } }).run();
        break;
      case 'callout':
        chain
          .insertContent({
            type: 'callout',
            attrs: { variant: 'remember', title: 'Remember' },
            content: [{ type: 'paragraph' }]
          })
          .run();
        break;
      case 'toggle':
        chain
          .insertContent({
            type: 'toggleSection',
            attrs: { title: 'Section title', open: true },
            content: [{ type: 'paragraph' }]
          })
          .run();
        break;
      case 'mermaid':
        chain
          .insertContent({
            type: 'mermaidBlock',
            attrs: { source: 'flowchart LR\n  Fetch --> Decode --> Execute' }
          })
          .run();
        break;
      case 'placeholder':
        chain
          .insertContent({
            type: 'diagramPlaceholder',
            attrs: { label: 'Insert diagram or paste screenshot' }
          })
          .run();
        break;
      case 'image':
        pendingImagePosRef.current = null;
        fileInputRef.current?.click();
        break;
      default:
        break;
    }
    scheduleSave(editor);
  };

  const handleApplyPasteModal = () => {
    if (!editor || !pasteText.trim()) {
      setPasteModalMode(null);
      return;
    }
    const nodes =
      pasteModalMode === 'markdown'
        ? markdownToTiptapNodes(pasteText)
        : plainTextToTiptapNodes(pasteText);
    if (nodes.length) {
      editor.commands.insertContent(nodes);
      scheduleSave(editor);
      onShowToast?.(pasteModalMode === 'markdown' ? 'Markdown imported' : 'Plain text pasted');
    }
    setPasteText('');
    setPasteModalMode(null);
  };

  const handleExportMarkdown = () => {
    const docJson = editor?.getJSON() || note.contentJson;
    const md = serializeDocToMarkdown(title, docJson);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^\w-]+/g, '_').slice(0, 60) || 'note'}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setMenuOpen(false);
    onShowToast?.('Exported Markdown');
  };

  const filteredSlash = SLASH_ITEMS.filter((it) => {
    if (!insertFilter.trim()) return true;
    const q = insertFilter.toLowerCase();
    return it.label.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q);
  });

  const pendingSync = getPendingNotesSyncCount();
  const statusText = imageUploading
    ? 'Saving image…'
    : saveState === 'error'
    ? 'Save failed'
    : saveState === 'saving'
    ? 'Saving…'
    : saveState === 'unsaved'
    ? 'Editing'
    : !embedded && pendingSync > 0
    ? `Pending (${pendingSync})`
    : 'Saved';

  const articleNode = (
    <article
      className={`note-article${embedded ? ' is-embedded' : ''}${mode === 'read' ? ' is-read-mode' : ''}`}
      onClick={handleArticleClick}
      onContextMenu={(e) => {
        const info = readDomSelectionInNote();
        if (!info) return;
        e.preventDefault();
        showSelectionToolbar({ x: e.clientX, y: e.clientY });
      }}
    >
      {!embedded && (
        <>
          {mode === 'edit' ? (
            <textarea
              ref={titleInputRef}
              rows={1}
              className="note-title-input"
              value={title}
              placeholder="Note title…"
              onChange={handleTitleChange}
            />
          ) : (
            <h1 className="note-title-read">{title}</h1>
          )}

          <div className="note-meta-line">
            <span>{subjectName}</span>
            <span>·</span>
            <span>{chapterName}</span>
            <span>·</span>
            <span>Edited {formatRelativeTime(note.updated_at)}</span>
            {note.is_pinned && (
              <>
                <span>·</span>
                <span style={{ color: 'var(--accent)' }}>Pinned</span>
              </>
            )}
          </div>
        </>
      )}

      <NoteModeContext.Provider value={mode}>
        <EditorContent editor={editor} />
      </NoteModeContext.Provider>
    </article>
  );

  return (
    <div className={embedded ? 'note-embedded' : 'note-page'}>
      {/* Hidden file picker for image uploads */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          const target = pendingImagePosRef.current;
          pendingImagePosRef.current = null;
          if (files.length && editor) {
            if (mode !== 'edit') setMode('edit');
            insertImageFiles(editor, files, target);
          }
          e.target.value = '';
        }}
      />

      {embedded ? (
        <>
          <div className="note-embedded-head">
            <h2 className="cv-section-heading" style={{ margin: 0 }}>{embeddedTitle}</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
              <span className="note-save-pill" style={saveState === 'error' ? { color: 'var(--danger)' } : undefined}>
                {statusText}
              </span>
              <button
                type="button"
                className={`note-mode-btn${mode === 'edit' ? ' is-reading' : ''}`}
                onClick={handleToggleMode}
              >
                {mode === 'edit' ? <Eye size={14} /> : <Edit3 size={14} />}
                <span>{mode === 'edit' ? 'Done' : 'Edit'}</span>
              </button>
              <button
                type="button"
                className="notes-icon-btn"
                onClick={() => setMenuOpen(true)}
                aria-label="Note actions"
              >
                <MoreVertical size={18} />
              </button>
            </div>
          </div>
          {articleNode}
        </>
      ) : (
        <>
          {/* Top Navigation */}
          <header className="note-topbar">
            <div className="note-topbar-left">
              <button
                type="button"
                className="notes-icon-btn"
                onClick={handleClose}
                aria-label="Back to chapter"
              >
                <ArrowLeft size={20} />
              </button>
              <span className="note-breadcrumb">
                {subjectName} / {chapterName}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
              <span className="note-save-pill" style={saveState === 'error' ? { color: 'var(--danger)' } : undefined}>
                {statusText}
              </span>
              <button
                type="button"
                className="notes-icon-btn"
                onClick={() => onToggleStar(latestNoteRef.current)}
                aria-label={note.is_starred ? 'Remove star' : 'Star for exam'}
                title={note.is_starred ? 'Starred for exam' : 'Star for exam'}
              >
                <Star
                  size={19}
                  color={note.is_starred ? 'var(--bookmark)' : 'var(--text-body)'}
                  fill={note.is_starred ? 'var(--bookmark)' : 'none'}
                />
              </button>
              <button
                type="button"
                className={`note-mode-btn${mode === 'edit' ? ' is-reading' : ''}`}
                onClick={handleToggleMode}
              >
                {mode === 'edit' ? <Eye size={15} /> : <Edit3 size={15} />}
                <span>{mode === 'edit' ? 'Done' : 'Edit'}</span>
              </button>
              <button
                type="button"
                className="notes-icon-btn"
                onClick={() => setMenuOpen(true)}
                aria-label="Note actions"
              >
                <MoreVertical size={19} />
              </button>
            </div>
          </header>

          {/* Scrollable Document Area */}
          <div
            ref={scrollRef}
            className="note-scroll"
            onScroll={(e) => {
              if (selToolbar) setSelToolbar(null);
              try {
                localStorage.setItem(getScrollKey(note.id), String(Math.round(e.currentTarget.scrollTop)));
              } catch {
                // ignore
              }
            }}
          >
            {articleNode}
          </div>
        </>
      )}

      {/* Floating Selection Highlight Bar (Read Mode & Edit Mode, desktop right-click + mobile selection) */}
      {selToolbar && (
        <div
          className="note-sel-toolbar"
          role="toolbar"
          aria-label="Highlight selected text"
          style={{
            top: `${selToolbar.top}px`,
            left: `${selToolbar.left}px`
          }}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {HIGHLIGHT_COLORS.map((c) => {
            const active = selToolbar.activeColor === c.value;
            return (
              <button
                key={c.id}
                type="button"
                className={`note-sel-swatch${active ? ' is-active' : ''}`}
                title={`Highlight ${c.label}`}
                aria-label={`Highlight ${c.label}`}
                onClick={() => applySelectionHighlight(c.value)}
              >
                <span style={{ background: c.swatch }} />
              </button>
            );
          })}
          {selToolbar.activeColor && (
            <button
              type="button"
              className="note-sel-btn is-danger"
              title="Remove highlight"
              aria-label="Remove highlight"
              onClick={() => applySelectionHighlight(null)}
            >
              <Trash2 size={15} />
            </button>
          )}
          <div className="note-sel-sep" />
          <button
            type="button"
            className="note-sel-btn"
            title="Copy selected text"
            aria-label="Copy selected text"
            onClick={handleCopySelection}
          >
            <Copy size={15} />
          </button>
        </div>
      )}

      {/* Post-Highlight Floating Undo Chip (Read & Edit Mode) */}
      {hlUndoToast && (
        <div
          className={`note-hl-undo-chip${embedded ? ' is-embedded' : ''}${embedded && mode === 'edit' ? ' is-editing' : ''}`}
          role="status"
          aria-live="polite"
          style={!embedded && mode === 'edit' ? { bottom: '68px' } : undefined}
        >
          <span>{hlUndoToast.label}</span>
          <button
            type="button"
            className="note-hl-undo-btn"
            onClick={handleUndoHighlight}
          >
            <Undo2 size={14} />
            <span>Undo</span>
          </button>
          <button
            type="button"
            className="note-hl-undo-close"
            onClick={() => {
              if (hlUndoTimerRef.current) clearTimeout(hlUndoTimerRef.current);
              setHlUndoToast(null);
            }}
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Highlight Color Picker Bar (appears above toolbar when active) */}
      {mode === 'edit' && editor && highlightPickerOpen && (
        <div className={`note-highlight-bar${embedded ? ' is-embedded' : ''}`} role="group" aria-label="Highlight color picker">
          {HIGHLIGHT_COLORS.map((c) => {
            const active = editor.isActive('highlight', { color: c.value });
            return (
              <button
                key={c.id}
                type="button"
                className={`note-hl-swatch${active ? ' is-active' : ''}`}
                title={`Highlight ${c.label}`}
                aria-label={`Highlight ${c.label}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor.chain().focus().toggleHighlight({ color: c.value }).run();
                  scheduleSave(editor);
                }}
              >
                <span style={{ background: c.swatch }} />
              </button>
            );
          })}
          <button
            type="button"
            className="note-hl-clear"
            title="Remove highlight"
            aria-label="Remove highlight"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              editor.chain().focus().unsetHighlight().run();
              scheduleSave(editor);
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Mobile & Desktop Sticky Formatting Toolbar (Edit Mode only, 44px touch targets) */}
      {mode === 'edit' && editor && (
        <div className={`note-editor-toolbar${embedded ? ' is-embedded' : ''}`} role="toolbar" aria-label="Formatting toolbar">
          <button
            type="button"
            className="note-tb-btn"
            onClick={() => { setInsertFilter(''); setInsertSheetOpen(true); }}
            aria-label="Insert block"
            title="Insert block (/)"
          >
            <Plus size={19} color="var(--accent)" />
          </button>
          <div className="note-tb-sep" />
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('bold') ? ' is-active' : ''}`}
            onClick={() => editor.chain().focus().toggleBold().run()}
            aria-label="Bold"
          >
            <Bold size={18} />
          </button>
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('italic') ? ' is-active' : ''}`}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            aria-label="Italic"
          >
            <Italic size={18} />
          </button>
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('underline') ? ' is-active' : ''}`}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            aria-label="Underline"
          >
            <UnderlineIcon size={18} />
          </button>
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('strike') ? ' is-active' : ''}`}
            onClick={() => editor.chain().focus().toggleStrike().run()}
            aria-label="Strikethrough"
          >
            <Strikethrough size={18} />
          </button>
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('heading', { level: 2 }) ? ' is-active' : ''}`}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            aria-label="Heading"
          >
            <Heading2 size={18} />
          </button>
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('highlight') || highlightPickerOpen ? ' is-active' : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setHighlightPickerOpen((open) => !open)}
            aria-label="Highlight colors"
            aria-expanded={highlightPickerOpen}
            title="Highlight color"
          >
            <Highlighter size={18} />
          </button>
          <div className="note-tb-sep" />
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('bulletList') ? ' is-active' : ''}`}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            aria-label="Bullet list"
          >
            <List size={18} />
          </button>
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('orderedList') ? ' is-active' : ''}`}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            aria-label="Numbered list"
          >
            <ListOrdered size={18} />
          </button>
          <button
            type="button"
            className={`note-tb-btn${editor.isActive('taskList') ? ' is-active' : ''}`}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            aria-label="Checklist"
          >
            <CheckSquare size={18} />
          </button>
          <div className="note-tb-sep" />
          <button
            type="button"
            className="note-tb-btn"
            onClick={() => { pendingImagePosRef.current = null; fileInputRef.current?.click(); }}
            aria-label="Insert image"
          >
            <ImagePlus size={18} />
          </button>
          <button
            type="button"
            className="note-tb-btn"
            onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
            aria-label="Insert table"
          >
            <TableIcon size={18} />
          </button>
          <button
            type="button"
            className="note-tb-btn"
            onClick={() => editor.chain().focus().insertContent({ type: 'mathBlock', attrs: { latex: '' } }).run()}
            aria-label="Insert equation"
          >
            <Sigma size={18} />
          </button>
          <button
            type="button"
            className="note-tb-btn"
            onClick={() => editor.chain().focus().setCodeBlock({ language: 'c' }).run()}
            aria-label="Insert code block"
          >
            <Code2 size={18} />
          </button>
          <div className="note-tb-sep" />
          <button
            type="button"
            className="note-tb-btn"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            aria-label="Undo"
          >
            <Undo2 size={18} />
          </button>
          <button
            type="button"
            className="note-tb-btn"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            aria-label="Redo"
          >
            <Redo2 size={18} />
          </button>
        </div>
      )}

      {/* Insert / Slash Command Sheet */}
      {insertSheetOpen && (
        <div className="notes-sheet-backdrop" onClick={() => setInsertSheetOpen(false)}>
          <div className="notes-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="notes-sheet-head">
              <span>Insert Block</span>
              <button type="button" className="notes-icon-btn" onClick={() => setInsertSheetOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
              <input
                type="text"
                autoFocus
                placeholder="Filter blocks (heading, image, equation, table…)"
                value={insertFilter}
                onChange={(e) => setInsertFilter(e.target.value)}
                style={{
                  width: '100%',
                  background: 'var(--bg-base)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  padding: '9px 12px',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  outline: 'none'
                }}
              />
            </div>
            <div style={{ overflowY: 'auto' }}>
              {filteredSlash.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="notes-slash-item"
                    onClick={() => applySlashCommand(item.id)}
                  >
                    <span className="notes-slash-icon">
                      <Icon size={16} />
                    </span>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 600 }}>{item.label}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-body)' }}>{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Note Actions Sheet (3-dot menu) */}
      {menuOpen && (
        <div className="notes-sheet-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="notes-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="notes-sheet-head">
              <span>Note Actions</span>
              <button type="button" className="notes-icon-btn" onClick={() => setMenuOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ overflowY: 'auto' }}>
              {!embedded && onTogglePin && (
                <button
                  type="button"
                  className="notes-slash-item"
                  onClick={() => { onTogglePin(latestNoteRef.current); setMenuOpen(false); }}
                >
                  <span className="notes-slash-icon"><Pin size={16} /></span>
                  <div>{note.is_pinned ? 'Unpin note' : 'Pin note to top'}</div>
                </button>
              )}
              <button
                type="button"
                className="notes-slash-item"
                onClick={() => {
                  setMode('edit');
                  setPasteText('');
                  setPasteModalMode('markdown');
                  setMenuOpen(false);
                }}
              >
                <span className="notes-slash-icon"><FileCode2 size={16} /></span>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600 }}>Paste Markdown</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-body)' }}>Convert ChatGPT Markdown to rich blocks</div>
                </div>
              </button>
              <button
                type="button"
                className="notes-slash-item"
                onClick={() => {
                  setMode('edit');
                  setPasteText('');
                  setPasteModalMode('plain');
                  setMenuOpen(false);
                }}
              >
                <span className="notes-slash-icon"><ClipboardType size={16} /></span>
                <div>Paste as plain text</div>
              </button>
              <button
                type="button"
                className="notes-slash-item"
                onClick={() => {
                  setMode('edit');
                  pendingImagePosRef.current = null;
                  setMenuOpen(false);
                  fileInputRef.current?.click();
                }}
              >
                <span className="notes-slash-icon"><ImagePlus size={16} /></span>
                <div>Insert image / screenshot</div>
              </button>
              <button
                type="button"
                className="notes-slash-item"
                onClick={handleExportMarkdown}
              >
                <span className="notes-slash-icon"><Download size={16} /></span>
                <div>Export note as .md</div>
              </button>
              {!embedded && onDuplicateNote && (
                <button
                  type="button"
                  className="notes-slash-item"
                  onClick={() => { onDuplicateNote(latestNoteRef.current); setMenuOpen(false); }}
                >
                  <span className="notes-slash-icon"><Copy size={16} /></span>
                  <div>Duplicate note</div>
                </button>
              )}
              {!embedded && onDeleteNote && (
                <button
                  type="button"
                  className="notes-slash-item"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => {
                    setMenuOpen(false);
                    if (window.confirm(`Move "${title}" to Trash?`)) {
                      onDeleteNote(note.id);
                    }
                  }}
                >
                  <span className="notes-slash-icon" style={{ color: 'var(--danger)' }}><Trash2 size={16} /></span>
                  <div>Move to Trash</div>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Explicit Paste Markdown / Paste Plain Modal */}
      {pasteModalMode && (
        <div className="notes-sheet-backdrop" onClick={() => setPasteModalMode(null)}>
          <div className="notes-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="notes-sheet-head">
              <span>{pasteModalMode === 'markdown' ? 'Paste Markdown' : 'Paste as Plain Text'}</span>
              <button type="button" className="notes-icon-btn" onClick={() => setPasteModalMode(null)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <textarea
                rows={8}
                data-raw-paste="true"
                autoFocus
                placeholder={
                  pasteModalMode === 'markdown'
                    ? 'Paste ChatGPT Markdown, tables, LaTeX, or ```mermaid blocks…'
                    : 'Paste raw plain text without formatting…'
                }
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                style={{
                  width: '100%',
                  background: 'var(--bg-base)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '10px 12px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12.5px',
                  outline: 'none'
                }}
              />
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button type="button" className="notes-ghost-btn" onClick={() => setPasteModalMode(null)}>
                  Cancel
                </button>
                <button type="button" className="notes-primary-btn" onClick={handleApplyPasteModal}>
                  Insert into Note
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightbox && (
        <div className="notes-lightbox" onClick={() => setLightbox(null)}>
          <button
            type="button"
            className="notes-lightbox-close"
            onClick={() => setLightbox(null)}
            aria-label="Close zoom"
          >
            <X size={20} />
          </button>
          <img src={lightbox.src} alt={lightbox.caption || 'Zoomed diagram'} onClick={(e) => e.stopPropagation()} />
          {lightbox.caption && (
            <div style={{ color: '#A1A1AA', fontSize: '13.5px', textAlign: 'center', maxWidth: '720px' }}>
              {lightbox.caption}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
