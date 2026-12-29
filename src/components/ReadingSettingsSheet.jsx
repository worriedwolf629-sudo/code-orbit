import React, { useEffect } from 'react';
import { X, Minus, Plus, RotateCcw, Check } from 'lucide-react';
import { CODE_FONT_OPTIONS } from '../utils/readingPrefs';
import { SYNTAX_THEMES } from '../utils/codeOrbitTheme';

function ToggleRow({ label, checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="rs-toggle-row"
    >
      <span className="rs-row-label">{label}</span>
      <span className={`rs-switch${checked ? ' is-on' : ''}`} aria-hidden="true">
        <span className="rs-switch-thumb" />
      </span>
    </button>
  );
}

/**
 * Minimal Aa Reading Settings overlay:
 * - Bottom sheet on mobile (<= 640px)
 * - Popover anchored below the toolbar on desktop (> 640px)
 */
export default function ReadingSettingsSheet({
  open,
  onClose,
  prefs,
  updatePref,
  resetPrefs
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="rs-backdrop modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Reading settings"
    >
      <div className="rs-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="rs-grab-handle" aria-hidden="true" />

        <div className="rs-header">
          <span className="rs-title">Reading settings</span>
          <button
            type="button"
            className="rs-close-btn"
            onClick={onClose}
            aria-label="Close reading settings"
          >
            <X size={18} />
          </button>
        </div>

        <div className="rs-body">
          {/* Font Size */}
          <div className="rs-section">
            <span className="rs-label">Font size</span>
            <div className="rs-stepper">
              <button
                type="button"
                className="rs-stepper-btn"
                onClick={() => updatePref('fontSize', Math.max(10, prefs.fontSize - 1))}
                disabled={prefs.fontSize <= 10}
                aria-label="Decrease font size"
              >
                <Minus size={16} />
              </button>
              <span className="rs-stepper-val">{prefs.fontSize}px</span>
              <button
                type="button"
                className="rs-stepper-btn"
                onClick={() => updatePref('fontSize', Math.min(24, prefs.fontSize + 1))}
                disabled={prefs.fontSize >= 24}
                aria-label="Increase font size"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>

          {/* Font Family */}
          <div className="rs-section">
            <span className="rs-label">Font family</span>
            <div className="rs-option-grid">
              {CODE_FONT_OPTIONS.map((font) => {
                const active = prefs.fontFamily === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    className={`rs-option-btn${active ? ' is-active' : ''}`}
                    onClick={() => updatePref('fontFamily', font.id)}
                    style={{ fontFamily: font.stack }}
                  >
                    <span>{font.name}</span>
                    {active && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Syntax Theme */}
          <div className="rs-section">
            <span className="rs-label">Syntax theme</span>
            <div className="rs-option-grid">
              {SYNTAX_THEMES.map((theme) => {
                const active = prefs.theme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    className={`rs-option-btn${active ? ' is-active' : ''}`}
                    onClick={() => updatePref('theme', theme.id)}
                  >
                    <span className="rs-theme-swatch-wrap">
                      <span
                        className="rs-theme-swatch"
                        style={{ backgroundColor: theme.bg, borderColor: theme.border }}
                      />
                      <span>{theme.name}</span>
                    </span>
                    {active && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Width */}
          <div className="rs-section rs-inline-row">
            <span className="rs-row-label">Tab width</span>
            <div className="rs-seg">
              {[2, 4].map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`rs-seg-btn${prefs.tabWidth === w ? ' is-active' : ''}`}
                  onClick={() => updatePref('tabWidth', w)}
                >
                  {w} spaces
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="rs-toggles">
            <ToggleRow
              label="Show line numbers"
              checked={prefs.showLineNumbers}
              onChange={(val) => updatePref('showLineNumbers', val)}
            />
            <ToggleRow
              label="Word wrap"
              checked={prefs.wordWrap}
              onChange={(val) => updatePref('wordWrap', val)}
            />
            <ToggleRow
              label="Highlight current line"
              checked={prefs.highlightCurrentLine}
              onChange={(val) => updatePref('highlightCurrentLine', val)}
            />
            <ToggleRow
              label="Italic comments"
              checked={prefs.italicComments}
              onChange={(val) => updatePref('italicComments', val)}
            />
          </div>

          <button type="button" className="rs-reset-btn" onClick={resetPrefs}>
            <RotateCcw size={14} />
            <span>Reset to defaults</span>
          </button>
        </div>
      </div>
    </div>
  );
}
