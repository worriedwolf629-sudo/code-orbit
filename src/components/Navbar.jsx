import React, { useState } from 'react';
import {
  List,
  NotebookPen,
  Plus,
  Trash2,
  BookOpen,
  Settings
} from 'lucide-react';
import ContextMenu, { useLongPressMenu } from './ContextMenu';

function SubjectTabButton({ sub, isActive, count, onSelect, onOpenContextMenu }) {
  const color = sub.color || 'var(--accent)';
  const press = useLongPressMenu((pos) => onOpenContextMenu(pos, sub, count));

  return (
    <button
      role="tab"
      aria-selected={isActive}
      onContextMenu={press.onContextMenu}
      onTouchStart={press.onTouchStart}
      onTouchMove={press.onTouchMove}
      onTouchEnd={press.onTouchEnd}
      onTouchCancel={press.onTouchCancel}
      onClick={() => {
        if (press.consumeLongPressClick()) return;
        onSelect(sub.id);
      }}
      className="subject-tab"
      style={{
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none'
      }}
    >
      <span
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          background: color,
          opacity: isActive ? 1 : 0.5,
          flexShrink: 0
        }}
      />
      <span>{sub.name}</span>
      <span
        style={{
          fontSize: '11px',
          fontFamily: 'var(--font-mono)',
          color: isActive ? 'var(--text-body)' : 'var(--text-dim)'
        }}
      >
        {count}
      </span>
      {isActive && (
        <span
          className="subject-tab-indicator"
          style={{ background: 'var(--accent)' }}
        />
      )}
    </button>
  );
}

export default function Navbar({
  activeView,
  setActiveView,
  subjects,
  activeSubjectId,
  setActiveSubjectId,
  snippets,
  syncStatus = 'offline',
  user = null,
  onManualSync,
  onOpenSubjectModal,
  onDeleteSubject,
  onOpenNewSnippetModal,
  trashCount = 0
}) {
  const [subjectCtxMenu, setSubjectCtxMenu] = useState(null);

  const openSubjectContextMenu = (pos, sub, count) => {
    if (!onDeleteSubject) return;
    setSubjectCtxMenu({
      x: pos.x,
      y: pos.y,
      title: sub.name,
      items: [
        {
          label: `Delete "${sub.name}"`,
          icon: Trash2,
          danger: true,
          onClick: () => {
            const msg =
              count > 0
                ? `Move subject "${sub.name}" and its ${count} ${count === 1 ? 'snippet' : 'snippets'} to Trash?`
                : `Move subject "${sub.name}" to Trash?`;
            if (window.confirm(msg)) {
              onDeleteSubject(sub.id);
            }
          }
        }
      ]
    });
  };

  const getSyncBadge = () => {
    switch (syncStatus) {
      case 'synced':
        return { dotColor: 'var(--accent)', label: 'Synced', title: 'Synced live' };
      case 'syncing':
        return { dotColor: 'var(--warning)', label: 'Syncing', title: 'Synchronizing...' };
      case 'error':
        return { dotColor: 'var(--danger)', label: 'Error', title: 'Sync failed (tap to retry)' };
      case 'offline':
      default:
        return {
          dotColor: 'var(--text-dim)',
          label: user ? 'Offline' : 'Local',
          title: user ? 'Offline (cached locally)' : 'Saved locally — tap to pair'
        };
    }
  };

  const syncBadge = getSyncBadge();

  // Keep List first, Notes second (Graph preserved separately on disk), then Recall and Settings
  const navItems = [
    { id: 'list', label: 'List', aria: 'Library list view', icon: List },
    { id: 'notes', label: 'Notes', aria: 'Academic notes vault', icon: NotebookPen },
    { id: 'revision', label: 'Recall', aria: 'Revision mode', icon: BookOpen },
    { id: 'settings', label: 'Settings', aria: 'Settings', icon: Settings }
  ];

  const showSubjectStrip = activeView !== 'settings' && activeView !== 'notes';

  return (
    <>
      <header className="app-header">
        <div className="app-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <h1
              style={{
                margin: 0,
                fontSize: '18px',
                fontWeight: 700,
                letterSpacing: '-0.03em',
                color: 'var(--text-primary)',
                whiteSpace: 'nowrap'
              }}
            >
              CodeOrbit
            </h1>
            <button
              type="button"
              onClick={onManualSync}
              title={syncBadge.title}
              aria-label={`Sync status: ${syncBadge.label}`}
              style={{
                background: 'transparent',
                padding: '4px 6px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '11.5px',
                color: syncBadge.dotColor,
                fontWeight: 500,
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              <span
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: syncBadge.dotColor
                }}
              />
              <span>{syncBadge.label}</span>
            </button>
          </div>

          {/* Desktop inline view switcher */}
          <nav
            aria-label="Primary"
            className="desktop-only-flex"
            style={{
              background: 'var(--bg-surface)',
              padding: '3px',
              borderRadius: 'var(--radius-m)',
              border: '1px solid var(--border)',
              flexShrink: 0
            }}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  aria-label={item.aria}
                  aria-current={isActive ? 'page' : undefined}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 12px',
                    borderRadius: '7px',
                    background: isActive ? 'var(--bg-raised)' : 'transparent',
                    color: isActive ? 'var(--accent)' : 'var(--text-body)',
                    fontWeight: isActive ? 600 : 500,
                    fontSize: '12.5px',
                    whiteSpace: 'nowrap',
                    position: 'relative'
                  }}
                >
                  <Icon size={14} />
                  <span>{item.label}</span>
                  {item.id === 'settings' && trashCount > 0 && (
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: 'var(--danger)'
                      }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Desktop New button (for code snippets) */}
          {activeView !== 'notes' && (
            <div className="desktop-only-flex" style={{ alignItems: 'center', flexShrink: 0 }}>
              <button
                type="button"
                onClick={onOpenNewSnippetModal}
                title="New snippet"
                aria-label="New snippet"
                style={{
                  height: '36px',
                  padding: '0 14px',
                  borderRadius: 'var(--radius-m)',
                  background: 'var(--accent)',
                  color: 'var(--accent-text)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '13px',
                  fontWeight: 600,
                  whiteSpace: 'nowrap'
                }}
              >
                <Plus size={16} strokeWidth={2.5} />
                <span>New</span>
              </button>
            </div>
          )}
        </div>

        {/* Clean underline subject tabs (hold-press / right-click to delete) */}
        {showSubjectStrip && (
          <div className="subject-tabs-bar" role="tablist" aria-label="Subjects">
            {subjects.map((sub) => {
              const isActive = sub.id === activeSubjectId;
              const count = snippets.filter((s) => s.subjectId === sub.id).length;

              return (
                <SubjectTabButton
                  key={sub.id}
                  sub={sub}
                  isActive={isActive}
                  count={count}
                  onSelect={setActiveSubjectId}
                  onOpenContextMenu={openSubjectContextMenu}
                />
              );
            })}

            <button
              type="button"
              onClick={onOpenSubjectModal}
              title="Add subject"
              aria-label="Add subject"
              className="subject-tab"
              style={{ color: 'var(--text-dim)', minWidth: '40px', justifyContent: 'center' }}
            >
              <Plus size={15} />
            </button>
          </div>
        )}
      </header>

      {/* Mobile floating + button (hidden on Settings and Notes, where Notes provides contextual +) */}
      {activeView !== 'settings' && activeView !== 'notes' && (
        <button
          type="button"
          className="mobile-fab"
          onClick={onOpenNewSnippetModal}
          aria-label="New snippet"
          title="New snippet"
        >
          <Plus size={24} strokeWidth={2.4} />
        </button>
      )}

      {/* Mobile persistent 4-tab bottom navigation */}
      <nav className="mobile-bottom-nav" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              aria-label={item.aria}
              aria-current={isActive ? 'page' : undefined}
              className="mobile-nav-tab"
            >
              <Icon size={20} strokeWidth={isActive ? 2.2 : 1.7} />
              <span>{item.label}</span>
              {item.id === 'settings' && trashCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '8px',
                    right: 'calc(50% - 14px)',
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    background: 'var(--danger)'
                  }}
                />
              )}
            </button>
          );
        })}
      </nav>

      <ContextMenu state={subjectCtxMenu} onClose={() => setSubjectCtxMenu(null)} />
    </>
  );
}
