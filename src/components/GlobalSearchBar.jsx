import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search, X } from 'lucide-react';
import { searchVaultSnippets } from '../utils/searchService';
import { InlineCodeHighlight } from './CodeBlock';

export default function GlobalSearchBar({
  snippets,
  subjects,
  activeSubject,
  onSelectSnippet,
  onSelectSubject
}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all'); // 'all' | 'subject'
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) {
        if (e.key === 'Escape' && isOpen) {
          setIsOpen(false);
          inputRef.current?.blur();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      } else if (e.key === '/' && !isOpen) {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  const scopedSnippets = useMemo(() => {
    if (scope === 'subject' && activeSubject?.id) {
      return (snippets || []).filter((s) => s.subjectId === activeSubject.id);
    }
    return snippets || [];
  }, [scope, activeSubject?.id, snippets]);

  const results = useMemo(() => {
    if (!query.trim()) return [];
    return searchVaultSnippets(query, scopedSnippets, subjects, 24);
  }, [query, scopedSnippets, subjects]);

  const handlePickResult = (result) => {
    if (!result) return;
    if (result.subject?.id) {
      onSelectSubject(result.subject.id);
    }
    onSelectSnippet(result.snippet);
    setIsOpen(false);
    setQuery('');
  };

  const handleKeyDownInInput = (e) => {
    if (!isOpen || results.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        handlePickResult(results[selectedIndex]);
      }
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-m)',
          padding: '0 6px 0 12px',
          minHeight: '44px'
        }}
      >
        <Search size={16} color="var(--text-dim)" style={{ flexShrink: 0 }} />

        <input
          ref={inputRef}
          type="text"
          placeholder={
            scope === 'subject' && activeSubject?.name
              ? `Search ${activeSubject.name}...`
              : 'Search code, titles, notes...'
          }
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIndex(0);
            if (e.target.value.trim()) setIsOpen(true);
          }}
          onFocus={() => {
            if (query.trim()) setIsOpen(true);
          }}
          onKeyDown={handleKeyDownInInput}
          style={{
            flex: 1,
            minWidth: 0,
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: 'var(--text-primary)',
            fontSize: '14px',
            padding: '10px 0'
          }}
        />

        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setIsOpen(false);
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            style={{
              background: 'transparent',
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              color: 'var(--text-dim)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <X size={15} />
          </button>
        )}

        {/* Unified scope toggle chip */}
        <button
          type="button"
          onClick={() => {
            setScope((prev) => (prev === 'all' ? 'subject' : 'all'));
            setSelectedIndex(0);
            inputRef.current?.focus();
          }}
          title="Toggle search scope"
          style={{
            height: '30px',
            padding: '0 9px',
            borderRadius: '7px',
            background: scope === 'subject' ? 'var(--accent-dim)' : 'var(--bg-raised)',
            border: `1px solid ${scope === 'subject' ? 'var(--accent)' : 'var(--border)'}`,
            color: scope === 'subject' ? 'var(--accent)' : 'var(--text-body)',
            fontSize: '11.5px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            flexShrink: 0,
            maxWidth: '92px',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
        >
          {scope === 'subject' && activeSubject?.name ? activeSubject.name : 'All'}
        </button>
      </div>

      {/* Floating Results Dropdown */}
      {isOpen && query.trim() && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            right: 0,
            maxHeight: '380px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-focus)',
            borderRadius: 'var(--radius-l)',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.65)',
            zIndex: 150,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          {results.length === 0 ? (
            <div
              style={{
                padding: '24px 16px',
                textAlign: 'center',
                color: 'var(--text-dim)',
                fontSize: '13px'
              }}
            >
              No matches for "{query}" in {scope === 'subject' ? activeSubject?.name : 'all subjects'}.
            </div>
          ) : (
            <div style={{ padding: '6px' }}>
              <div
                style={{
                  padding: '6px 10px',
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'var(--text-dim)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  display: 'flex',
                  justifyContent: 'space-between'
                }}
              >
                <span>Results ({results.length})</span>
                <span className="hide-on-small-mobile">↑ ↓ · Enter</span>
              </div>

              {results.map((res, index) => {
                const isSelected = index === selectedIndex;
                const { snippet, subject, matchedIn, matchSnippet } = res;

                return (
                  <div
                    key={snippet.id}
                    onClick={() => handlePickResult(res)}
                    onMouseEnter={() => setSelectedIndex(index)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-m)',
                      backgroundColor: isSelected ? 'var(--bg-raised)' : 'transparent',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      borderLeft: isSelected ? '2px solid var(--accent)' : '2px solid transparent'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '11px',
                            fontWeight: 600,
                            color: 'var(--text-dim)',
                            flexShrink: 0
                          }}
                        >
                          {String(snippet.serialNumber || 1).padStart(2, '0')}
                        </span>
                        <span
                          style={{
                            fontSize: '13.5px',
                            fontWeight: 600,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {snippet.title}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        <span style={{ fontSize: '11px', color: 'var(--text-body)' }}>
                          {subject.name}
                          {snippet.chapter ? ` · ${snippet.chapter}` : ''}
                        </span>
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 600,
                            color: 'var(--text-dim)',
                            background: 'var(--bg-base)',
                            padding: '2px 5px',
                            borderRadius: '4px',
                            textTransform: 'uppercase',
                            fontFamily: 'var(--font-mono)'
                          }}
                        >
                          {snippet.language}
                        </span>
                      </div>
                    </div>

                    {matchedIn !== 'title' && matchSnippet && (
                      matchedIn === 'code' ? (
                        <div className="search-code-preview">
                          <InlineCodeHighlight code={matchSnippet} language={snippet.language} />
                        </div>
                      ) : (
                        <div
                          style={{
                            fontSize: '11.5px',
                            color: 'var(--text-dim)',
                            background: 'var(--bg-base)',
                            padding: '3px 8px',
                            borderRadius: '5px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <span style={{ color: 'var(--accent)' }}>{matchedIn}:</span> {matchSnippet}
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
