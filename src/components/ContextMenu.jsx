import React, { useEffect, useRef } from 'react';

/**
 * Reusable hook for desktop right-click + mobile long-press (~450ms).
 * Cancels cleanly if finger moves >10px (scrolling) and suppresses the
 * trailing synthetic click after a long-press.
 */
export function useLongPressMenu(onTrigger) {
  const timerRef = useRef(null);
  const startPosRef = useRef({ x: 0, y: 0 });
  const firedRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => clearTimer(), []);

  return {
    onContextMenu: (e) => {
      e.preventDefault();
      e.stopPropagation();
      firedRef.current = false;
      onTrigger({ x: e.clientX, y: e.clientY });
    },
    onTouchStart: (e) => {
      const t = e.touches?.[0];
      if (!t) return;
      firedRef.current = false;
      startPosRef.current = { x: t.clientX, y: t.clientY };
      clearTimer();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        firedRef.current = true;
        try {
          navigator.vibrate?.(15);
        } catch {
          // ignore if unavailable
        }
        onTrigger({ x: t.clientX, y: t.clientY });
      }, 450);
    },
    onTouchMove: (e) => {
      if (!timerRef.current) return;
      const t = e.touches?.[0];
      if (!t) return;
      const dx = Math.abs(t.clientX - startPosRef.current.x);
      const dy = Math.abs(t.clientY - startPosRef.current.y);
      if (dx > 10 || dy > 10) {
        clearTimer();
      }
    },
    onTouchEnd: () => {
      clearTimer();
    },
    onTouchCancel: () => {
      clearTimer();
    },
    consumeLongPressClick: () => {
      if (firedRef.current) {
        firedRef.current = false;
        return true;
      }
      return false;
    }
  };
}

/**
 * Clean viewport-clamped dark context menu for subjects, chapters, and code rows.
 */
export default function ContextMenu({ state, onClose }) {
  const menuRef = useRef(null);

  useEffect(() => {
    if (!state) return undefined;
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose();
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [state, onClose]);

  if (!state) return null;

  const menuWidth = 216;
  const estHeight = 46 + (state.items?.length || 1) * 44;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 360;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const left = Math.max(8, Math.min(state.x, vw - menuWidth - 8));
  const top = Math.max(8, Math.min(state.y, vh - estHeight - 8));

  return (
    <div
      className="modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 280,
        background: 'rgba(0, 0, 0, 0.35)'
      }}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={menuRef}
        role="menu"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          left: `${left}px`,
          top: `${top}px`,
          width: `${menuWidth}px`,
          background: 'var(--bg-raised)',
          border: '1px solid var(--border-focus)',
          borderRadius: '12px',
          padding: '6px',
          boxShadow: '0 14px 36px rgba(0, 0, 0, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
          fontFamily: "'Geist Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        }}
      >
        {state.title && (
          <div
            style={{
              padding: '6px 10px 7px',
              marginBottom: '2px',
              borderBottom: '1px solid var(--border)',
              fontSize: '11.5px',
              fontWeight: 600,
              color: 'var(--text-body)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {state.title}
          </div>
        )}

        {(state.items || []).map((item, idx) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label || idx}
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                item.onClick?.();
              }}
              style={{
                width: '100%',
                minHeight: '42px',
                padding: '8px 10px',
                borderRadius: '8px',
                background: 'transparent',
                color: item.danger ? 'var(--danger)' : 'var(--text-primary)',
                fontSize: '13.5px',
                fontWeight: 500,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                textAlign: 'left'
              }}
            >
              {Icon && <Icon size={15} color={item.danger ? 'var(--danger)' : 'var(--text-body)'} />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
