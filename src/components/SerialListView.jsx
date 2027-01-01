import React, { useState, useMemo } from 'react';
import {
  Copy,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Plus,
  ArrowUpDown,
  Star,
  Trash2,
  Pencil,
  FolderPlus,
  SlidersHorizontal,
  MoreVertical,
  X,
  MessageSquare,
  Check
} from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';
import { getRecallStatusColor } from '../utils/recallStats';
import { openInChatGpt } from '../utils/chatgptLink';
import { formatDisplayLanguage } from './CodeBlock';
import { normalizeLanguage } from '../utils/languageDetect';
import ContextMenu, { useLongPressMenu } from './ContextMenu';

const OPEN_CHAPTERS_KEY = 'codeorbit_open_chapters_v1';

function loadOpenChapters() {
  try {
    const raw = JSON.parse(localStorage.getItem(OPEN_CHAPTERS_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveOpenChapters(map) {
  try {
    localStorage.setItem(OPEN_CHAPTERS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function SnippetRow({
  item,
  index,
  listLength,
  isReorderMode,
  chapterScope,
  sortAsc,
  onSelect,
  onToggleStar,
  onMoveSnippet,
  onOpenContextMenu
}) {
  const isLast = index === listLength - 1;
  const statusColor = getRecallStatusColor(item);
  const langLabel = formatDisplayLanguage(normalizeLanguage(item.language || 'java'));
  const press = useLongPressMenu((pos) => onOpenContextMenu(pos, item));

  return (
    <div
      onContextMenu={press.onContextMenu}
      onTouchStart={press.onTouchStart}
      onTouchMove={press.onTouchMove}
      onTouchEnd={press.onTouchEnd}
      onTouchCancel={press.onTouchCancel}
      onClick={() => {
        if (press.consumeLongPressClick()) return;
        if (!isReorderMode) onSelect(item);
      }}
      className="serial-card-item"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '4px',
        minHeight: '56px',
        padding: '4px 4px 4px 14px',
        borderBottom: isLast ? 'none' : '1px solid var(--border)',
        cursor: isReorderMode ? 'default' : 'pointer',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none'
      }}
    >
      {/* Left: serial + title + subtle lang/status */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            fontWeight: 600,
            color: 'var(--text-dim)',
            flexShrink: 0,
            width: '22px',
            fontVariantNumeric: 'tabular-nums'
          }}
        >
          {String(item.serialNumber || index + 1).padStart(2, '0')}
        </span>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: 0 }}>
          <span
            style={{
              fontSize: '14.5px',
              fontWeight: 500,
              color: 'var(--text-primary)',
              lineHeight: 1.3,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {item.title}
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '11.5px',
              color: 'var(--text-dim)',
              lineHeight: 1.2
            }}
          >
            <span>{langLabel}</span>
            {statusColor && (
              <span
                title={
                  item.recall_score === 'knew'
                    ? 'Remembered'
                    : item.recall_score === 'partial'
                    ? 'Partially remembered'
                    : 'Needs practice'
                }
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: statusColor,
                  flexShrink: 0
                }}
              />
            )}
          </span>
        </div>
      </div>

      {/* Right: 44x44px touch targets (Star + menu, or Up/Down in Reorder mode) */}
      <div
        style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        {isReorderMode ? (
          <>
            <button
              type="button"
              onClick={() => onMoveSnippet(item.id, sortAsc ? -1 : 1, chapterScope)}
              aria-label={`Move ${item.title} up`}
              disabled={index === 0}
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '10px',
                background: 'transparent',
                color: 'var(--text-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <ChevronUp size={19} />
            </button>
            <button
              type="button"
              onClick={() => onMoveSnippet(item.id, sortAsc ? 1 : -1, chapterScope)}
              aria-label={`Move ${item.title} down`}
              disabled={index === listLength - 1}
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '10px',
                background: 'transparent',
                color: 'var(--text-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <ChevronDown size={19} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={(e) => onToggleStar(e, item)}
              aria-label={item.is_starred ? 'Remove bookmark' : 'Bookmark snippet'}
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '10px',
                background: 'transparent',
                color: item.is_starred ? 'var(--bookmark)' : 'var(--text-dim)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Star size={17} fill={item.is_starred ? '#FFB52E' : 'none'} />
            </button>

            <button
              type="button"
              aria-label={`Actions for ${item.title}`}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                onOpenContextMenu({ x: rect.left - 140, y: rect.bottom + 4 }, item);
              }}
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '10px',
                background: 'transparent',
                color: 'var(--text-dim)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <MoreVertical size={17} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function ChapterHeader({
  group,
  isOpen,
  isFiltering,
  onToggle,
  onAddCode,
  onOpenContextMenu
}) {
  const press = useLongPressMenu((pos) => {
    if (group.isGeneral) return;
    onOpenContextMenu(pos, group);
  });

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={isOpen}
      onContextMenu={press.onContextMenu}
      onTouchStart={press.onTouchStart}
      onTouchMove={press.onTouchMove}
      onTouchEnd={press.onTouchEnd}
      onTouchCancel={press.onTouchCancel}
      onClick={() => {
        if (press.consumeLongPressClick()) return;
        onToggle();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '6px',
        minHeight: '52px',
        padding: '4px 4px 4px 12px',
        cursor: 'pointer',
        background: isOpen ? 'var(--bg-raised)' : 'var(--bg-surface)',
        borderBottom: isOpen ? '1px solid var(--border)' : 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
        {isOpen ? (
          <ChevronDown size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
        ) : (
          <ChevronRight size={16} color="var(--text-dim)" style={{ flexShrink: 0 }} />
        )}
        <span
          style={{
            fontSize: '14.5px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          {group.name}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11.5px',
            color: 'var(--text-dim)',
            padding: '1px 6px',
            borderRadius: '999px',
            background: 'var(--bg-base)',
            border: '1px solid var(--border)',
            flexShrink: 0
          }}
        >
          {isFiltering ? group.items.length : group.totalCount}
        </span>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onAddCode();
        }}
        title={group.isGeneral ? 'Add code' : `Add code in ${group.name}`}
        aria-label={group.isGeneral ? 'Add code' : `Add code in ${group.name}`}
        style={{
          width: '44px',
          height: '44px',
          borderRadius: '10px',
          background: 'transparent',
          color: 'var(--accent)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}
      >
        <Plus size={19} strokeWidth={2.4} />
      </button>
    </div>
  );
}

export default function SerialListView({
  subject,
  snippets,
  onSelectSnippet,
  onAddNewSnippet,
  onAddSnippetInChapter,
  onCreateChapter,
  onRenameChapter,
  onDeleteChapter,
  onMoveSnippet,
  onDeleteSnippet,
  onShowToast,
  onUpdateSnippet
}) {
  // Mounted with key={activeSubject.id} in App.jsx so filters reset cleanly on subject switch!
  const [sortAsc, setSortAsc] = useState(true);
  const [starredOnly, setStarredOnly] = useState(false);
  const [selectedTag, setSelectedTag] = useState(null);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [showAddChapter, setShowAddChapter] = useState(false);
  const [newChapterName, setNewChapterName] = useState('');
  const [renameChapter, setRenameChapter] = useState(null); // { oldName, value }
  const [openChapters, setOpenChapters] = useState(loadOpenChapters);
  const [ctxMenu, setCtxMenu] = useState(null);

  const safeSnippets = useMemo(() => (Array.isArray(snippets) ? snippets : []), [snippets]);

  const allTags = useMemo(
    () =>
      Array.from(
        new Set(safeSnippets.flatMap((s) => (Array.isArray(s.tags) ? s.tags : [])))
      ).filter(Boolean),
    [safeSnippets]
  );

  const filteredSnippets = useMemo(() => {
    return safeSnippets.filter((item) => {
      if (!item) return false;
      if (starredOnly && !item.is_starred) return false;
      if (selectedTag && (!Array.isArray(item.tags) || !item.tags.includes(selectedTag))) {
        return false;
      }
      return true;
    });
  }, [safeSnippets, starredOnly, selectedTag]);

  const sortItems = (list) =>
    [...list].sort((a, b) =>
      sortAsc
        ? (a.serialNumber || 0) - (b.serialNumber || 0)
        : (b.serialNumber || 0) - (a.serialNumber || 0)
    );

  const sortedSnippets = useMemo(
    () => sortItems(filteredSnippets),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredSnippets, sortAsc]
  );

  const chapterNames = useMemo(() => {
    const fromSubject = Array.isArray(subject?.chapters) ? subject.chapters : [];
    const fromSnippets = safeSnippets.map((s) => (s.chapter || '').trim()).filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const ch of [...fromSubject, ...fromSnippets]) {
      const trimmed = String(ch || '').trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(trimmed);
    }
    return out;
  }, [subject?.chapters, safeSnippets]);

  const hasChapters = chapterNames.length > 0;
  const activeFilterCount = (starredOnly ? 1 : 0) + (selectedTag ? 1 : 0) + (!sortAsc ? 1 : 0);
  const isFiltering = Boolean(starredOnly || selectedTag);

  const toggleChapter = (name) => {
    const key = `${subject.id}::${name}`;
    setOpenChapters((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveOpenChapters(next);
      return next;
    });
  };

  const setChapterOpen = (name, isOpen) => {
    const key = `${subject.id}::${name}`;
    setOpenChapters((prev) => {
      const next = { ...prev, [key]: isOpen };
      saveOpenChapters(next);
      return next;
    });
  };

  const handleAddChapterSubmit = (e) => {
    e.preventDefault();
    const trimmed = newChapterName.trim();
    if (!trimmed) return;
    onCreateChapter?.(subject.id, trimmed);
    setChapterOpen(trimmed, true);
    setNewChapterName('');
    setShowAddChapter(false);
  };

  const handleToggleReorder = () => {
    if (!isReorderMode && isFiltering) {
      onShowToast('Clear filters to reorder snippets safely');
      return;
    }
    setIsReorderMode((prev) => !prev);
  };

  const handleToggleStar = (e, snippet) => {
    e.stopPropagation();
    if (!onUpdateSnippet) return;
    const updated = {
      ...snippet,
      is_starred: !snippet.is_starred,
      updated_at: new Date().toISOString()
    };
    onUpdateSnippet(updated);
    onShowToast(updated.is_starred ? 'Bookmarked' : 'Bookmark removed');
  };

  const openSnippetMenu = (pos, item) => {
    setCtxMenu({
      x: pos.x,
      y: pos.y,
      title: item.title,
      items: [
        {
          label: 'Copy code',
          icon: Copy,
          onClick: async () => {
            const res = await copyToClipboard(item.code || '');
            onShowToast(res.success ? 'Copied code' : 'Copy failed');
          }
        },
        {
          label: 'Ask ChatGPT (Hint)',
          icon: MessageSquare,
          onClick: () => openInChatGpt(item, 'hint', onShowToast)
        },
        ...(onDeleteSnippet
          ? [
              {
                label: 'Delete',
                icon: Trash2,
                danger: true,
                onClick: () => {
                  if (window.confirm(`Move "${item.title}" to Trash?`)) {
                    onDeleteSnippet(item.id);
                  }
                }
              }
            ]
          : [])
      ]
    });
  };

  const openChapterMenu = (pos, group) => {
    setCtxMenu({
      x: pos.x,
      y: pos.y,
      title: group.name,
      items: [
        {
          label: `Add code in ${group.name}`,
          icon: Plus,
          onClick: () => {
            setChapterOpen(group.name, true);
            onAddSnippetInChapter?.(group.name);
          }
        },
        ...(onRenameChapter
          ? [
              {
                label: 'Rename chapter',
                icon: Pencil,
                onClick: () => {
                  setRenameChapter({ oldName: group.name, value: group.name });
                }
              }
            ]
          : []),
        ...(onDeleteChapter
          ? [
              {
                label: 'Delete chapter',
                icon: Trash2,
                danger: true,
                onClick: () => {
                  const msg =
                    group.totalCount > 0
                      ? `Delete chapter "${group.name}"?\nIts ${group.totalCount} ${group.totalCount === 1 ? 'code' : 'codes'} will move to General (nothing deleted).`
                      : `Delete empty chapter "${group.name}"?`;
                  if (window.confirm(msg)) {
                    onDeleteChapter(subject.id, group.name);
                  }
                }
              }
            ]
          : [])
      ]
    });
  };

  const chapterGroups = hasChapters
    ? chapterNames.map((name) => {
        const key = name.toLowerCase();
        const items = sortItems(
          filteredSnippets.filter((s) => (s.chapter || '').trim().toLowerCase() === key)
        );
        const totalCount = safeSnippets.filter(
          (s) => (s.chapter || '').trim().toLowerCase() === key
        ).length;
        return { name, items, totalCount, isGeneral: false };
      })
    : [];

  const generalItems = hasChapters
    ? sortItems(filteredSnippets.filter((s) => !(s.chapter || '').trim()))
    : [];

  const starredCount = safeSnippets.filter((s) => s.is_starred).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {/* Clean single-row action bar: Chapter | Filter | Reorder */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <button
          type="button"
          onClick={() => setShowAddChapter((v) => !v)}
          style={{
            minHeight: '40px',
            padding: '0 12px',
            borderRadius: 'var(--radius-m)',
            background: showAddChapter ? 'var(--accent-dim)' : 'var(--bg-surface)',
            border: `1px solid ${showAddChapter ? 'var(--accent)' : 'var(--border)'}`,
            color: showAddChapter ? 'var(--accent)' : 'var(--text-primary)',
            fontSize: '13px',
            fontWeight: 500,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <FolderPlus size={15} />
          <span>New Chapter</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setIsFilterOpen(true)}
            aria-label="Open filters"
            style={{
              minHeight: '40px',
              padding: '0 12px',
              borderRadius: 'var(--radius-m)',
              background: activeFilterCount > 0 ? 'var(--accent-dim)' : 'var(--bg-surface)',
              border: `1px solid ${activeFilterCount > 0 ? 'var(--accent)' : 'var(--border)'}`,
              color: activeFilterCount > 0 ? 'var(--accent)' : 'var(--text-body)',
              fontSize: '13px',
              fontWeight: 500,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <SlidersHorizontal size={14} />
            <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleReorder}
            aria-label={isReorderMode ? 'Finish reordering' : 'Reorder snippets'}
            style={{
              minHeight: '40px',
              padding: '0 12px',
              borderRadius: 'var(--radius-m)',
              background: isReorderMode ? 'var(--accent)' : 'var(--bg-surface)',
              border: `1px solid ${isReorderMode ? 'var(--accent)' : 'var(--border)'}`,
              color: isReorderMode ? 'var(--accent-text)' : 'var(--text-body)',
              fontSize: '13px',
              fontWeight: isReorderMode ? 600 : 500,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              opacity: !isReorderMode && isFiltering ? 0.5 : 1
            }}
          >
            {isReorderMode ? <Check size={14} /> : <ArrowUpDown size={14} />}
            <span>{isReorderMode ? 'Done' : 'Reorder'}</span>
          </button>
        </div>
      </div>

      {/* Active filter pills (shown only when a filter is applied) */}
      {(starredOnly || selectedTag) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
          {starredOnly && (
            <button
              type="button"
              onClick={() => setStarredOnly(false)}
              style={{
                height: '30px',
                padding: '0 10px',
                borderRadius: '999px',
                background: 'rgba(255, 181, 46, 0.14)',
                border: '1px solid rgba(255, 181, 46, 0.35)',
                color: 'var(--bookmark)',
                fontSize: '12px',
                fontWeight: 500,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              <Star size={11} fill="#FFB52E" /> Starred <X size={12} />
            </button>
          )}
          {selectedTag && (
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              style={{
                height: '30px',
                padding: '0 10px',
                borderRadius: '999px',
                background: 'var(--accent-dim)',
                border: '1px solid rgba(217, 255, 128, 0.35)',
                color: 'var(--accent)',
                fontSize: '12px',
                fontWeight: 500,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              #{selectedTag} <X size={12} />
            </button>
          )}
        </div>
      )}

      {/* Inline Add Chapter form */}
      {showAddChapter && (
        <form
          onSubmit={handleAddChapterSubmit}
          style={{
            display: 'flex',
            gap: '6px',
            alignItems: 'center',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-focus)',
            borderRadius: 'var(--radius-m)',
            padding: '8px'
          }}
        >
          <input
            type="text"
            autoFocus
            value={newChapterName}
            onChange={(e) => setNewChapterName(e.target.value)}
            placeholder="Chapter name, e.g. Chapter 6"
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: '40px',
              padding: '8px 12px',
              background: 'var(--bg-base)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-s)',
              color: 'var(--text-primary)',
              fontSize: '13.5px'
            }}
          />
          <button
            type="submit"
            disabled={!newChapterName.trim()}
            style={{
              minHeight: '40px',
              padding: '0 14px',
              borderRadius: 'var(--radius-s)',
              background: 'var(--accent)',
              color: 'var(--accent-text)',
              fontSize: '13px',
              fontWeight: 600
            }}
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddChapter(false);
              setNewChapterName('');
            }}
            aria-label="Cancel adding chapter"
            style={{
              minHeight: '40px',
              width: '40px',
              borderRadius: 'var(--radius-s)',
              background: 'transparent',
              border: '1px solid var(--border)',
              color: 'var(--text-dim)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <X size={16} />
          </button>
        </form>
      )}

      {/* Reorder mode hint */}
      {isReorderMode && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 'var(--radius-m)',
            background: 'var(--accent-dim)',
            border: '1px solid rgba(217, 255, 128, 0.28)',
            color: 'var(--accent)',
            fontSize: '12.5px',
            fontWeight: 500
          }}
        >
          Reorder mode — tap ↑ or ↓ to move snippets, then tap Done.
        </div>
      )}

      {/* Empty state */}
      {!hasChapters && sortedSnippets.length === 0 && (
        <div
          style={{
            textAlign: 'center',
            padding: '44px 20px',
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-l)',
            border: '1px solid var(--border)'
          }}
        >
          <p style={{ fontSize: '15px', color: 'var(--text-primary)', fontWeight: 600, marginBottom: '6px' }}>
            {isFiltering ? 'No matching snippets' : `No code in ${subject.name} yet`}
          </p>
          <p style={{ fontSize: '13px', color: 'var(--text-dim)', marginBottom: '16px' }}>
            {isFiltering ? 'Try clearing your active filters.' : 'Add your first program or organize by chapter.'}
          </p>
          {isFiltering ? (
            <button
              type="button"
              onClick={() => {
                setStarredOnly(false);
                setSelectedTag(null);
              }}
              style={{
                minHeight: '42px',
                padding: '0 16px',
                background: 'var(--bg-raised)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-m)',
                color: 'var(--text-primary)',
                fontWeight: 500,
                fontSize: '13px'
              }}
            >
              Clear filters
            </button>
          ) : (
            <button
              type="button"
              onClick={onAddNewSnippet}
              style={{
                minHeight: '42px',
                padding: '0 18px',
                background: 'var(--accent)',
                borderRadius: 'var(--radius-m)',
                color: 'var(--accent-text)',
                fontWeight: 600,
                fontSize: '13px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Plus size={16} /> Add Code
            </button>
          )}
        </div>
      )}

      {/* Chapter Dropdown Accordions */}
      {hasChapters && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {[
            ...chapterGroups,
            ...(generalItems.length > 0
              ? [{ name: 'General', items: generalItems, totalCount: generalItems.length, isGeneral: true }]
              : [])
          ].map((group) => {
            if (isFiltering && group.items.length === 0) return null;
            const storageKey = `${subject.id}::${group.isGeneral ? '__general__' : group.name}`;
            const isOpen = isFiltering ? group.items.length > 0 : Boolean(openChapters[storageKey]);

            return (
              <section
                key={storageKey}
                style={{
                  background: 'var(--bg-surface)',
                  borderRadius: 'var(--radius-l)',
                  border: '1px solid var(--border)',
                  overflow: 'hidden'
                }}
              >
                <ChapterHeader
                  group={group}
                  isOpen={isOpen}
                  isFiltering={isFiltering}
                  onToggle={() => toggleChapter(group.isGeneral ? '__general__' : group.name)}
                  onAddCode={() => {
                    if (group.isGeneral) {
                      onAddNewSnippet?.();
                    } else {
                      setChapterOpen(group.name, true);
                      onAddSnippetInChapter?.(group.name);
                    }
                  }}
                  onOpenContextMenu={openChapterMenu}
                />

                {isOpen && (
                  <div>
                    {group.items.length === 0 ? (
                      <div
                        style={{
                          padding: '16px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          color: 'var(--text-dim)',
                          fontSize: '13px'
                        }}
                      >
                        <span>No code in {group.name} yet</span>
                        <button
                          type="button"
                          onClick={() => onAddSnippetInChapter?.(group.name)}
                          style={{
                            height: '36px',
                            padding: '0 12px',
                            borderRadius: 'var(--radius-s)',
                            background: 'var(--accent)',
                            color: 'var(--accent-text)',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <Plus size={14} /> Add Code
                        </button>
                      </div>
                    ) : (
                      group.items.map((item, idx) => (
                        <SnippetRow
                          key={item.id}
                          item={item}
                          index={idx}
                          listLength={group.items.length}
                          isReorderMode={isReorderMode}
                          chapterScope={group.isGeneral ? '' : group.name}
                          sortAsc={sortAsc}
                          onSelect={onSelectSnippet}
                          onToggleStar={handleToggleStar}
                          onMoveSnippet={onMoveSnippet}
                          onOpenContextMenu={openSnippetMenu}
                        />
                      ))
                    )}
                  </div>
                )}
              </section>
            );
          })}

          {isFiltering &&
            chapterGroups.every((g) => g.items.length === 0) &&
            generalItems.length === 0 && (
              <div
                style={{
                  textAlign: 'center',
                  padding: '32px 16px',
                  background: 'var(--bg-surface)',
                  borderRadius: 'var(--radius-l)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-dim)',
                  fontSize: '13px'
                }}
              >
                No matching snippets in {subject.name}.
              </div>
            )}
        </div>
      )}

      {/* Flat list (when subject has no chapters yet) */}
      {!hasChapters && sortedSnippets.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-l)',
            border: '1px solid var(--border)',
            overflow: 'hidden'
          }}
        >
          {sortedSnippets.map((item, index) => (
            <SnippetRow
              key={item.id}
              item={item}
              index={index}
              listLength={sortedSnippets.length}
              isReorderMode={isReorderMode}
              chapterScope={null}
              sortAsc={sortAsc}
              onSelect={onSelectSnippet}
              onToggleStar={handleToggleStar}
              onMoveSnippet={onMoveSnippet}
              onOpenContextMenu={openSnippetMenu}
            />
          ))}
        </div>
      )}

      {/* Filter Bottom Sheet / Dialog */}
      {isFilterOpen && (
        <div
          className="filter-sheet-backdrop modal-overlay"
          onClick={() => setIsFilterOpen(false)}
        >
          <div className="filter-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="rs-grab-handle" />
            <div className="rs-header">
              <span className="rs-title">Filter & Sort</span>
              <button
                type="button"
                className="rs-close-btn"
                aria-label="Close filters"
                onClick={() => setIsFilterOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="rs-body">
              <div className="rs-section">
                <span className="rs-label">Quick Filter</span>
                <button
                  type="button"
                  onClick={() => {
                    setStarredOnly((v) => !v);
                    setIsReorderMode(false);
                  }}
                  style={{
                    minHeight: '46px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    background: starredOnly ? 'rgba(255, 181, 46, 0.14)' : 'var(--bg-raised)',
                    border: `1px solid ${starredOnly ? 'var(--bookmark)' : 'var(--border)'}`,
                    color: starredOnly ? 'var(--bookmark)' : 'var(--text-primary)',
                    fontSize: '13.5px',
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Star size={15} fill={starredOnly ? '#FFB52E' : 'none'} />
                    Starred (Exam List)
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{starredCount}</span>
                </button>
              </div>

              <div className="rs-section">
                <span className="rs-label">Sort Order</span>
                <div className="rs-option-grid">
                  <button
                    type="button"
                    className={`rs-option-btn${sortAsc ? ' is-active' : ''}`}
                    onClick={() => setSortAsc(true)}
                  >
                    Serial 1 → N
                  </button>
                  <button
                    type="button"
                    className={`rs-option-btn${!sortAsc ? ' is-active' : ''}`}
                    onClick={() => setSortAsc(false)}
                  >
                    Serial N → 1
                  </button>
                </div>
              </div>

              {allTags.length > 0 && (
                <div className="rs-section">
                  <span className="rs-label">Topic Tags</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTag(null);
                      }}
                      style={{
                        minHeight: '36px',
                        padding: '0 12px',
                        borderRadius: '999px',
                        background: selectedTag === null ? 'var(--accent-dim)' : 'var(--bg-raised)',
                        border: `1px solid ${selectedTag === null ? 'var(--accent)' : 'var(--border)'}`,
                        color: selectedTag === null ? 'var(--accent)' : 'var(--text-body)',
                        fontSize: '12.5px',
                        fontWeight: 500
                      }}
                    >
                      All topics
                    </button>
                    {allTags.map((tag) => {
                      const active = selectedTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            setSelectedTag(active ? null : tag);
                            setIsReorderMode(false);
                          }}
                          style={{
                            minHeight: '36px',
                            padding: '0 12px',
                            borderRadius: '999px',
                            background: active ? 'var(--accent-dim)' : 'var(--bg-raised)',
                            border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                            color: active ? 'var(--accent)' : 'var(--text-body)',
                            fontSize: '12.5px',
                            fontWeight: 500
                          }}
                        >
                          #{tag}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setStarredOnly(false);
                    setSelectedTag(null);
                    setSortAsc(true);
                  }}
                  style={{
                    flex: '0 0 auto',
                    minHeight: '44px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    background: 'transparent',
                    border: '1px solid var(--border)',
                    color: 'var(--text-body)',
                    fontSize: '13px',
                    fontWeight: 500
                  }}
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setIsFilterOpen(false)}
                  style={{
                    flex: 1,
                    minHeight: '44px',
                    borderRadius: '10px',
                    background: 'var(--accent)',
                    color: 'var(--accent-text)',
                    fontSize: '13.5px',
                    fontWeight: 600
                  }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />

      {/* Rename Chapter Dialog */}
      {renameChapter && (
        <div
          className="filter-sheet-backdrop modal-overlay"
          onClick={() => setRenameChapter(null)}
        >
          <form
            className="filter-sheet-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const nextName = renameChapter.value.trim();
              if (!nextName || !onRenameChapter) {
                setRenameChapter(null);
                return;
              }
              const oldKey = `${subject.id}::${renameChapter.oldName}`;
              const wasOpen = Boolean(openChapters[oldKey]);
              setChapterOpen(nextName, wasOpen);
              onRenameChapter(subject.id, renameChapter.oldName, nextName);
              setRenameChapter(null);
            }}
          >
            <div className="rs-grab-handle" />
            <div className="rs-header">
              <span className="rs-title">Rename chapter</span>
              <button
                type="button"
                className="rs-close-btn"
                aria-label="Close rename dialog"
                onClick={() => setRenameChapter(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="rs-body" style={{ gap: '12px' }}>
              <input
                type="text"
                autoFocus
                required
                value={renameChapter.value}
                onChange={(e) =>
                  setRenameChapter((prev) => (prev ? { ...prev, value: e.target.value } : null))
                }
                placeholder="Chapter name, e.g. Chapter 2"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  padding: '10px 12px',
                  background: 'var(--bg-base)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  color: 'var(--text-primary)',
                  fontSize: '14px',
                  outline: 'none'
                }}
              />
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setRenameChapter(null)}
                  style={{
                    flex: '0 0 auto',
                    minHeight: '44px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    background: 'transparent',
                    border: '1px solid var(--border)',
                    color: 'var(--text-body)',
                    fontSize: '13px',
                    fontWeight: 500
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!renameChapter.value.trim()}
                  style={{
                    flex: 1,
                    minHeight: '44px',
                    borderRadius: '10px',
                    background: 'var(--accent)',
                    color: 'var(--accent-text)',
                    fontSize: '13.5px',
                    fontWeight: 600
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
