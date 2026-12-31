import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

/**
 * Custom dark dropdown that renders identically across WebKitGTK/GNOME,
 * Android WebView, Chrome, and Firefox (avoids white native <select> boxes).
 */
export default function DarkSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Select...',
  style = {},
  compact = false,
  ariaLabel = 'Select option'
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const selected = options.find((o) => String(o.value) === String(value));

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: compact ? 'auto' : '100%' }}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        style={{
          width: compact ? 'auto' : '100%',
          minHeight: compact ? '30px' : '42px',
          padding: compact ? '4px 10px' : '9px 12px',
          background: 'var(--bg-surface)',
          border: `1px solid ${open ? 'var(--accent)' : 'var(--border)'}`,
          borderRadius: compact ? '7px' : '10px',
          color: 'var(--text-primary)',
          fontSize: compact ? '12px' : '13.5px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          textAlign: 'left',
          ...style
        }}
      >
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: selected ? 'var(--text-primary)' : 'var(--text-dim)'
          }}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={compact ? 13 : 15}
          color="var(--text-body)"
          style={{
            flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 140ms ease'
          }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: compact ? 'auto' : 0,
            minWidth: compact ? '156px' : '100%',
            maxHeight: '260px',
            overflowY: 'auto',
            background: 'var(--bg-raised)',
            border: '1px solid var(--border-focus)',
            borderRadius: '10px',
            padding: '4px',
            zIndex: 250,
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.25)',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px'
          }}
        >
          {options.map((opt) => {
            const isActive = String(opt.value) === String(value);
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isActive}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                style={{
                  width: '100%',
                  minHeight: '36px',
                  padding: '7px 10px',
                  borderRadius: '7px',
                  background: isActive ? 'var(--accent-dim)' : 'transparent',
                  color: isActive ? 'var(--accent)' : 'var(--text-primary)',
                  fontSize: compact ? '12px' : '13px',
                  fontWeight: isActive ? 600 : 400,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  textAlign: 'left'
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {opt.label}
                </span>
                {isActive && <Check size={14} color="var(--accent)" style={{ flexShrink: 0 }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
