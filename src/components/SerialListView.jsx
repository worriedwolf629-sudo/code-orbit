import React, { useState, useMemo } from 'react';
import {
  Copy,
  Check,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Search,
  Plus,
  ArrowUpDown,
  Star,
  Trash2,
  FolderPlus
} from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';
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
    // ignore storage quota errors
  }
}

function SnippetRow({
  item,
  index,
  listLength,
  subjectColor,
  isCopied,
  chapterScope,
  sortAsc,
  onSelect,
  onToggleStar,
  onQuickCopy,
  onMoveSnippet,
  onOpenContextMenu
}) {
  const isLast = index === listLength - 1;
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
        onSelect(item);
      }}
      className="serial-card-item"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        minHeight: '50px',
        padding: '10px 10px 10px 12px',
        borderBottom: isLast ? 'none' : '1px solid var(--border)',
        cursor: 'pointer',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            fontWeight: 600,
            color: subjectColor || 'var(--accent)',
            flexShrink: 0,
            width: '22px'
          }}
        >
          {String(item.serialNumber || index + 1).padStart(2, '0')}
        </span>

        <span
          style={{
            fontSize: '14.5px',
            fontWeight: 500,
            color: 'var(--text-primary)',
            lineHeight: 1.35,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            minWidth: 0
          }}
        >
          {item.title}
        </span>
      </div>

      <div
        style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={(e) => onToggleStar(e, item)}
          title={item.is_starred ? 'Unstar' : 'Star for exam'}
          aria-label="Star snippet"
          style={{
            width: '30px',
            height: '30px',
            borderRadius: 'var(--radius-s)',
            background: 'transparent',
            color: item.is_starred ? '#f59e0b' : 'var(--text-dim)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Star size={14} fill={item.is_starred ? '#f59e0b' : 'none'} />
        </button>

        <button
          onClick={(e) => onQuickCopy(e, item)}
          title="Copy code"
          aria-label={`Copy ${item.title}`}
          style={{
            width: '30px',
            height: '30px',
            borderRadius: 'var(--radius-s)',
            background: isCopied ? 'var(--accent-dim)' : 'transparent',
            color: isCopied ? 'var(--accent)' : 'var(--text-dim)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          {isCopied ? <Check size={14} /> : <Copy size={14} />}
        </button>

        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: '2px' }}>
          <button
            onClick={() => onMoveSnippet(item.id, sortAsc ? -1 : 1, chapterScope)}
            aria-label="Move up"
            title="Move up"
            disabled={index === 0}
            style={{
              width: '22px',
              height: '16px',
              background: 'transparent',
              color: 'var(--text-dim)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <ChevronUp size={13} />
          </button>
          <button
            onClick={() => onMoveSnippet(item.id, sortAsc ? 1 : -1, chapterScope)}
            aria-label="Move down"
            title="Move down"
            disabled={index === listLength - 1}
            style={{
              width: '22px',
              height: '16px',
              background: 'transparent',
              color: 'var(--text-dim)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <ChevronDown size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

function ChapterHeader({
  group,
  isOpen,
  isFiltering,
  subjectColor,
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
        gap: '8px',
        minHeight: '50px',
        padding: '10px 10px 10px 12px',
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
          <ChevronDown size={16} color="var(--text-body)" style={{ flexShrink: 0 }} />
        ) : (
          <ChevronRight size={16} color="var(--text-dim)" style={{ flexShrink: 0 }} />
        )}
        <span
          style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            background: group.isGeneral ? 'var(--text-dim)' : subjectColor || 'var(--accent)',
            flexShrink: 0
          }}
        />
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
            background: 'var(--bg-base)',
            border: '1px solid var(--border)',
            padding: '1px 7px',
            borderRadius: '999px',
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
          width: '32px',
          height: '32px',
          borderRadius: 'var(--radius-s)',
          background: 'var(--accent-dim)',
          color: 'var(--accent)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}
      >
        <Plus size={16} strokeWidth={2.4} />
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
  onDeleteChapter,
  onMoveSnippet,
  onDeleteSnippet,
  onShowToast,
  onUpdateSnippet
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [starredOnly, setStarredOnly] = useState(false);
  const [selectedTag, setSelectedTag] = useState(null);
  const [showAddChapter, setShowAddChapter] = useState(false);
  const [newChapterName, setNewChapterName] = useState('');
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
    const q = searchQuery.toLowerCase().trim();
    return safeSnippets.filter((item) => {
      if (!item) return false;
      if (starredOnly && !item.is_starred) return false;
      if (selectedTag && (!Array.isArray(item.tags) || !item.tags.includes(selectedTag))) {
        return false;
      }
      if (!q) return true;
      const title = String(item.title || '').toLowerCase();
      const code = String(item.code || '').toLowerCase();
      const lang = String(item.language || '').toLowerCase();
      const notes = String(item.notes || '').toLowerCase();
      const chapter = String(item.chapter || '').toLowerCase();
      const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : '';
      return (
        title.includes(q) ||
        code.includes(q) ||
        lang.includes(q) ||
        tags.includes(q) ||
        notes.includes(q) ||
        chapter.includes(q)
      );
    });
  }, [safeSnippets, starredOnly, selectedTag, searchQuery]);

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
  const isFiltering = Boolean(searchQuery.trim() || starredOnly || selectedTag);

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

  const handleQuickCopy = async (e, snippet) => {
    e?.stopPropagation?.();
    const res = await copyToClipboard(snippet.code || '');
    if (res.success) {
      setCopiedId(snippet.id);
      onShowToast('Copied to clipboard');
      setTimeout(() => setCopiedId(null), 1800);
    } else {
      onShowToast('Copy failed, select manually');
    }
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
    onShowToast(updated.is_starred ? 'Added to Exam List' : 'Removed from Exam List');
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
          onClick: () => handleQuickCopy(null, item)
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

  const starredCount = safeSnippets.filter((s) => s.is_starred).length;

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Clean filter row + Add Chapter button */}
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: '10px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-dim)',
              pointerEvents: 'none'
            }}
          />
          <input
            type="text"
            placeholder={`Filter ${subject.name}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              minHeight: '38px',
              padding: '7px 10px 7px 30px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-m)',
              color: 'var(--text-primary)',
              fontSize: '13px'
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => setShowAddChapter((v) => !v)}
          title="Add chapter"
          aria-label="Add chapter"
          style={{
            minHeight: '38px',
            padding: '0 10px',
            background: showAddChapter ? 'var(--bg-raised)' : 'var(--bg-surface)',
            border: showAddChapter ? '1px solid var(--accent)' : '1px solid var(--border)',
            borderRadius: 'var(--radius-m)',
            color: showAddChapter ? 'var(--accent)' : 'var(--text-body)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '12px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <FolderPlus size={14} />
          <span>Chapter</span>
        </button>

        <button
          onClick={() => setStarredOnly(!starredOnly)}
          title="Exam List (starred)"
          aria-label="Filter starred snippets"
          style={{
            minHeight: '38px',
            padding: '0 10px',
            background: starredOnly ? '#f59e0b' : 'var(--bg-surface)',
            border: starredOnly ? '1px solid #f59e0b' : '1px solid var(--border)',
            borderRadius: 'var(--radius-m)',
            color: starredOnly ? '#0f0f12' : 'var(--text-body)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '12px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <Star size={13} fill={starredOnly ? '#0f0f12' : 'none'} />
          <span>{starredCount}</span>
        </button>

        <button
          onClick={() => setSortAsc(!sortAsc)}
          title={`Sort: ${sortAsc ? '1 to N' : 'N to 1'}`}
          aria-label="Toggle sort order"
          style={{
            minHeight: '38px',
            width: '38px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-m)',
            color: 'var(--text-body)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}
        >
          <ArrowUpDown size={14} />
        </button>
      </div>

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
            placeholder="Chapter name, e.g. Chapter 5"
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: '36px',
              padding: '6px 10px',
              background: 'var(--bg-base)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-s)',
              color: 'var(--text-primary)',
              fontSize: '13px'
            }}
          />
          <button
            type="submit"
            disabled={!newChapterName.trim()}
            style={{
              minHeight: '36px',
              padding: '0 14px',
              borderRadius: 'var(--radius-s)',
              background: 'var(--accent)',
              color: '#0f0f12',
              fontSize: '12.5px',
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
            style={{
              minHeight: '36px',
              padding: '0 10px',
              borderRadius: 'var(--radius-s)',
              background: 'transparent',
              border: '1px solid var(--border)',
              color: 'var(--text-dim)',
              fontSize: '12.5px'
            }}
          >
            Cancel
          </button>
        </form>
      )}

      {/* Subtle tag chips */}
      {allTags.length > 0 && (
        <div
          style={{
            display: 'flex',
            gap: '5px',
            overflowX: 'auto',
            scrollbarWidth: 'none',
            paddingBottom: '2px'
          }}
        >
          <button
            onClick={() => setSelectedTag(null)}
            style={{
              padding: '3px 9px',
              borderRadius: '999px',
              background: selectedTag === null ? 'var(--bg-raised)' : 'transparent',
              color: selectedTag === null ? 'var(--text-primary)' : 'var(--text-dim)',
              fontSize: '11.5px',
              fontWeight: selectedTag === null ? 600 : 400,
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
          >
            All
          </button>
          {allTags.map((tag) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                onClick={() => setSelectedTag(active ? null : tag)}
                style={{
                  padding: '3px 9px',
                  borderRadius: '999px',
                  background: active ? 'var(--accent-dim)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-dim)',
                  fontSize: '11.5px',
                  fontWeight: active ? 500 : 400,
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                #{tag}
              </button>
            );
          })}
        </div>
      )}

      {/* Empty state (no chapters and no snippets) */}
      {!hasChapters && sortedSnippets.length === 0 && (
        <div
          style={{
            textAlign: 'center',
            padding: '40px 20px',
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-l)',
            border: '1px solid var(--border)'
          }}
        >
          <p style={{ fontSize: '15px', color: 'var(--text-primary)', fontWeight: 600, marginBottom: '6px' }}>
            {isFiltering ? 'No matching snippets' : `No snippets in ${subject.name}`}
          </p>
          <p style={{ fontSize: '13px', color: 'var(--text-dim)', marginBottom: '16px' }}>
            {isFiltering ? 'Try clearing your filter or search.' : 'Tap New to add your first snippet.'}
          </p>
          <button
            onClick={onAddNewSnippet}
            style={{
              minHeight: '40px',
              padding: '0 16px',
              background: 'var(--accent)',
              borderRadius: 'var(--radius-m)',
              color: '#0f0f12',
              fontWeight: 600,
              fontSize: '13px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            <Plus size={15} />
            Add Code
          </button>
        </div>
      )}

      {/* Chapter Dropdown Accordions (hold-press / right-click to delete) */}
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
                  subjectColor={subject.color}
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
                            height: '32px',
                            padding: '0 10px',
                            borderRadius: 'var(--radius-s)',
                            background: 'var(--accent)',
                            color: '#0f0f12',
                            fontSize: '12px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <Plus size={13} />
                          Add Code
                        </button>
                      </div>
                    ) : (
                      group.items.map((item, idx) => (
                        <SnippetRow
                          key={item.id}
                          item={item}
                          index={idx}
                          listLength={group.items.length}
                          subjectColor={subject.color}
                          isCopied={copiedId === item.id}
                          chapterScope={group.isGeneral ? '' : group.name}
                          sortAsc={sortAsc}
                          onSelect={onSelectSnippet}
                          onToggleStar={handleToggleStar}
                          onQuickCopy={handleQuickCopy}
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

      {/* Flat compact title-only list (hold-press / right-click to delete) */}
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
              subjectColor={subject.color}
              isCopied={copiedId === item.id}
              chapterScope={null}
              sortAsc={sortAsc}
              onSelect={onSelectSnippet}
              onToggleStar={handleToggleStar}
              onQuickCopy={handleQuickCopy}
              onMoveSnippet={onMoveSnippet}
              onOpenContextMenu={openSnippetMenu}
            />
          ))}
        </div>
      )}

      <ContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />
    </div>
  );
}
