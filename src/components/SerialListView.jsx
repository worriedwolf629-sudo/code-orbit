import React, { useState } from 'react';
import {
  Copy,
  Check,
  ChevronUp,
  ChevronDown,
  Search,
  Plus,
  ArrowUpDown,
  Star
} from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';

export default function SerialListView({
  subject,
  snippets,
  onSelectSnippet,
  onAddNewSnippet,
  onMoveSnippet,
  _onDeleteSnippet,
  onShowToast,
  onUpdateSnippet
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [starredOnly, setStarredOnly] = useState(false);
  const [selectedTag, setSelectedTag] = useState(null);

  const allTags = Array.from(
    new Set(
      (Array.isArray(snippets) ? snippets : []).flatMap((s) => (Array.isArray(s.tags) ? s.tags : []))
    )
  ).filter(Boolean);

  const filteredSnippets = (Array.isArray(snippets) ? snippets : []).filter((item) => {
    if (!item) return false;
    if (starredOnly && !item.is_starred) return false;
    if (selectedTag && (!Array.isArray(item.tags) || !item.tags.includes(selectedTag))) return false;

    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    const title = String(item.title || '').toLowerCase();
    const code = String(item.code || '').toLowerCase();
    const lang = String(item.language || '').toLowerCase();
    const notes = String(item.notes || '').toLowerCase();
    const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : '';
    return title.includes(q) || code.includes(q) || lang.includes(q) || tags.includes(q) || notes.includes(q);
  });

  const sortedSnippets = [...filteredSnippets].sort((a, b) => {
    return sortAsc
      ? (a.serialNumber || 0) - (b.serialNumber || 0)
      : (b.serialNumber || 0) - (a.serialNumber || 0);
  });

  const handleQuickCopy = async (e, snippet) => {
    e.stopPropagation();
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

  const starredCount = (Array.isArray(snippets) ? snippets : []).filter((s) => s.is_starred).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Clean filter row */}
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

      {/* Empty state */}
      {sortedSnippets.length === 0 && (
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
            {searchQuery || starredOnly || selectedTag ? 'No matching snippets' : `No snippets in ${subject.name}`}
          </p>
          <p style={{ fontSize: '13px', color: 'var(--text-dim)', marginBottom: '16px' }}>
            {searchQuery || starredOnly || selectedTag
              ? 'Try clearing your filter or search.'
              : 'Tap New to add your first snippet.'}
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

      {/* Compact title-only list */}
      {sortedSnippets.length > 0 && (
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
          {sortedSnippets.map((item, index) => {
            const isCopied = copiedId === item.id;
            const isLast = index === sortedSnippets.length - 1;

            return (
              <div
                key={item.id}
                onClick={() => onSelectSnippet(item)}
                className="serial-card-item"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  minHeight: '50px',
                  padding: '10px 10px 10px 12px',
                  borderBottom: isLast ? 'none' : '1px solid var(--border)',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: subject.color || 'var(--accent)',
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
                    onClick={(e) => handleToggleStar(e, item)}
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
                    onClick={(e) => handleQuickCopy(e, item)}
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
                      onClick={() => onMoveSnippet(item.id, -1)}
                      aria-label="Move up"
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
                      onClick={() => onMoveSnippet(item.id, 1)}
                      aria-label="Move down"
                      disabled={index === sortedSnippets.length - 1}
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
          })}
        </div>
      )}
    </div>
  );
}
