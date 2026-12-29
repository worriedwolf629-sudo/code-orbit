import React, { useState, useEffect, useRef } from 'react';
import {
  List,
  GitFork,
  Plus,
  FileJson,
  Smartphone,
  Trash2,
  User,
  BookOpen,
  MoreVertical,
  FolderPlus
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
          opacity: isActive ? 1 : 0.55,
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
          style={{ background: color }}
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
  onOpenBackupModal,
  onOpenPhoneModal,
  onOpenAuthModal,
  onOpenTrashModal,
  trashCount = 0
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [subjectCtxMenu, setSubjectCtxMenu] = useState(null);
  const menuRef = useRef(null);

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

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const getSyncBadge = () => {
    switch (syncStatus) {
      case 'synced':
        return { dotColor: 'var(--accent)', label: 'Synced', title: 'Synced live' };
      case 'syncing':
        return { dotColor: '#f59e0b', label: 'Syncing', title: 'Synchronizing...' };
      case 'error':
        return { dotColor: 'var(--danger)', label: 'Error', title: 'Sync failed (tap to retry)' };
      case 'offline':
      default:
        return {
          dotColor: 'var(--text-dim)',
          label: user ? 'Offline' : 'Local',
          title: user ? 'Offline (cached locally)' : 'Saved locally — tap to pair laptop/phone'
        };
    }
  };

  const syncBadge = getSyncBadge();

  const navItems = [
    { id: 'list', label: 'List', aria: 'List view', icon: List },
    { id: 'network', label: 'Graph', aria: 'Graph view', icon: GitFork },
    { id: 'revision', label: 'Recall', aria: 'Active recall view', icon: BookOpen }
  ];

  const menuItemStyle = {
    width: '100%',
    minHeight: '44px',
    padding: '10px 12px',
    background: 'transparent',
    color: 'var(--text-primary)',
    fontSize: '13.5px',
    fontWeight: 500,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    borderRadius: 'var(--radius-s)',
    textAlign: 'left'
  };

  return (
    <>
      <header className="app-header">
        <div className="app-header-row">
          {/* Brand + subtle sync dot */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <h1
              style={{
                margin: 0,
                fontSize: '18px',
                fontWeight: 700,
                letterSpacing: '-0.025em',
                color: 'var(--text-primary)',
                whiteSpace: 'nowrap'
              }}
            >
              CodeOrbit
            </h1>
            <button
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
              padding: '2px',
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
                  onClick={() => setActiveView(item.id)}
                  aria-label={item.aria}
                  aria-current={isActive ? 'page' : undefined}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '5px 11px',
                    borderRadius: '6px',
                    background: isActive ? 'var(--bg-raised)' : 'transparent',
                    color: isActive ? 'var(--text-primary)' : 'var(--text-dim)',
                    fontWeight: isActive ? 600 : 500,
                    fontSize: '12.5px',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Icon size={14} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            <div className="desktop-only-flex" style={{ alignItems: 'center', gap: '4px' }}>
              <button
                onClick={onOpenAuthModal}
                title={user ? `Signed in as ${user.email}` : 'Account'}
                aria-label="Account"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: 'var(--radius-m)',
                  background: 'transparent',
                  color: user ? 'var(--accent)' : 'var(--text-body)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 600
                }}
              >
                {user && user.email ? user.email[0].toUpperCase() : <User size={16} />}
              </button>

              <button
                onClick={onOpenTrashModal}
                title="Trash"
                aria-label="Trash"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: 'var(--radius-m)',
                  background: 'transparent',
                  color: trashCount > 0 ? 'var(--danger)' : 'var(--text-body)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative'
                }}
              >
                <Trash2 size={16} />
                {trashCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: '3px',
                      right: '3px',
                      background: 'var(--danger)',
                      color: '#fff',
                      fontSize: '9px',
                      fontWeight: 700,
                      minWidth: '14px',
                      height: '14px',
                      padding: '0 3px',
                      borderRadius: '999px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    {trashCount}
                  </span>
                )}
              </button>

              <button
                onClick={onOpenBackupModal}
                title="Backup"
                aria-label="Backup"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: 'var(--radius-m)',
                  background: 'transparent',
                  color: 'var(--text-body)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <FileJson size={16} />
              </button>

              <button
                onClick={onOpenPhoneModal}
                title="Phone link"
                aria-label="Phone link"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: 'var(--radius-m)',
                  background: 'transparent',
                  color: 'var(--text-body)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Smartphone size={16} />
              </button>
            </div>

            <button
              onClick={onOpenNewSnippetModal}
              title="New snippet"
              aria-label="New snippet"
              style={{
                height: '34px',
                padding: '0 12px',
                borderRadius: 'var(--radius-m)',
                background: 'var(--accent)',
                color: '#0f0f12',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '13px',
                fontWeight: 600,
                whiteSpace: 'nowrap'
              }}
            >
              <Plus size={16} strokeWidth={2.4} />
              <span>New</span>
            </button>

            <div ref={menuRef} className="mobile-only-flex" style={{ position: 'relative' }}>
              <button
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="More options"
                aria-expanded={menuOpen}
                aria-haspopup="true"
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: 'var(--radius-m)',
                  background: menuOpen ? 'var(--bg-raised)' : 'transparent',
                  color: 'var(--text-body)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative'
                }}
              >
                <MoreVertical size={18} />
                {trashCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: '6px',
                      right: '6px',
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: 'var(--danger)'
                    }}
                  />
                )}
              </button>

              {menuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    minWidth: '210px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-focus)',
                    borderRadius: 'var(--radius-l)',
                    padding: '6px',
                    zIndex: 90,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px'
                  }}
                >
                  <button
                    style={menuItemStyle}
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAuthModal();
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <User size={16} color="var(--text-body)" />
                      <span>{user ? user.email : 'Account & Sync'}</span>
                    </span>
                  </button>

                  <button
                    style={menuItemStyle}
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenSubjectModal();
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <FolderPlus size={16} color="var(--text-body)" />
                      <span>Manage Subjects</span>
                    </span>
                  </button>

                  <button
                    style={menuItemStyle}
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenBackupModal();
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <FileJson size={16} color="var(--text-body)" />
                      <span>Backup & Import</span>
                    </span>
                  </button>

                  <button
                    style={{
                      ...menuItemStyle,
                      color: trashCount > 0 ? 'var(--danger)' : 'var(--text-primary)'
                    }}
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenTrashModal();
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <Trash2 size={16} color={trashCount > 0 ? 'var(--danger)' : 'var(--text-body)'} />
                      <span>Trash</span>
                    </span>
                    {trashCount > 0 && (
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '11px',
                          fontWeight: 600,
                          background: 'var(--danger-dim)',
                          color: 'var(--danger)',
                          padding: '1px 7px',
                          borderRadius: '999px'
                        }}
                      >
                        {trashCount}
                      </span>
                    )}
                  </button>

                  <button
                    style={menuItemStyle}
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenPhoneModal();
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <Smartphone size={16} color="var(--text-body)" />
                      <span>Sync & Pair</span>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Clean underline subject tabs (hold-press / right-click to delete) */}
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
            onClick={onOpenSubjectModal}
            title="Add subject"
            aria-label="Add subject"
            className="subject-tab"
            style={{ color: 'var(--text-dim)' }}
          >
            <Plus size={14} />
          </button>
        </div>
      </header>

      {/* Clean mobile bottom navigation */}
      <nav className="mobile-bottom-nav" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveView(item.id)}
              aria-label={item.aria}
              aria-current={isActive ? 'page' : undefined}
              className="mobile-nav-tab"
            >
              <Icon size={20} strokeWidth={isActive ? 2.2 : 1.7} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <ContextMenu state={subjectCtxMenu} onClose={() => setSubjectCtxMenu(null)} />
    </>
  );
}
