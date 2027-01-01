import React, { useState } from 'react';
import {
  Smartphone,
  RefreshCw,
  FolderPlus,
  FileJson,
  Trash2,
  Type,
  ChevronRight,
  Moon,
  Sun,
  Monitor
} from 'lucide-react';
import { useReadingPrefs } from '../utils/readingPrefs';
import { useAppTheme } from '../utils/appTheme';
import ReadingSettingsSheet from './ReadingSettingsSheet';

function SettingsRow({ icon: Icon, label, sublabel, badge, onClick, danger = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: '100%',
        minHeight: '56px',
        padding: '10px 14px',
        background: 'transparent',
        borderBottom: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        textAlign: 'left',
        color: danger ? 'var(--danger)' : 'var(--text-primary)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
        <div
          style={{
            width: '34px',
            height: '34px',
            borderRadius: '9px',
            background: danger ? 'var(--danger-dim)' : 'var(--bg-raised)',
            color: danger ? 'var(--danger)' : 'var(--text-body)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}
        >
          <Icon size={17} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '14px', fontWeight: 500, color: danger ? 'var(--danger)' : 'var(--text-primary)' }}>
            {label}
          </div>
          {sublabel && (
            <div
              style={{
                fontSize: '12px',
                color: 'var(--text-dim)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {sublabel}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
        {badge}
        <ChevronRight size={16} color="var(--text-dim)" />
      </div>
    </button>
  );
}

export default function SettingsView({
  syncStatus,
  trashCount,
  subjectsCount,
  snippetsCount,
  onManualSync,
  onOpenPhoneModal,
  onOpenSubjectModal,
  onOpenBackupModal,
  onOpenTrashModal
}) {
  const { prefs, updatePref, resetPrefs } = useReadingPrefs();
  const { mode: themeMode, resolved: resolvedTheme, setTheme } = useAppTheme();
  const [readingOpen, setReadingOpen] = useState(false);

  const themeOptions = [
    { id: 'dark', label: 'Dark', Icon: Moon },
    { id: 'light', label: 'Light', Icon: Sun },
    { id: 'system', label: 'System', Icon: Monitor }
  ];

  const statusColor =
    syncStatus === 'synced'
      ? 'var(--accent)'
      : syncStatus === 'syncing'
      ? 'var(--warning)'
      : syncStatus === 'error'
      ? 'var(--danger)'
      : 'var(--text-dim)';

  const statusLabel =
    syncStatus === 'synced'
      ? 'Synced live'
      : syncStatus === 'syncing'
      ? 'Syncing...'
      : syncStatus === 'error'
      ? 'Needs attention'
      : 'Offline (local)';

  const sectionStyle = {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-l)',
    overflow: 'hidden'
  };

  const headingStyle = {
    margin: '0 0 8px 4px',
    fontSize: '11.5px',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--text-dim)'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingBottom: '20px' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 700, letterSpacing: '-0.025em', color: 'var(--text-primary)' }}>
          Settings
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-body)' }}>
          Sync, reading preferences, library tools, and backups.
        </p>
      </div>

      {/* Sync & Connection */}
      <section>
        <h3 style={headingStyle}>Sync & Connection</h3>
        <div style={sectionStyle}>
          <SettingsRow
            icon={Smartphone}
            label="Sync & Pair (Wi-Fi / USB)"
            sublabel={statusLabel}
            badge={
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: statusColor
                }}
              />
            }
            onClick={onOpenPhoneModal}
          />
          <SettingsRow
            icon={RefreshCw}
            label="Sync Now"
            sublabel="Push and pull latest changes immediately"
            onClick={onManualSync}
          />
        </div>
      </section>

      {/* Appearance & Reading Preferences */}
      <section>
        <h3 style={headingStyle}>Appearance & Code Reader</h3>
        <div style={sectionStyle}>
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}
          >
            <div>
              <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>
                Theme
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                Switch between Dark, Light, or System appearance
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Theme mode"
              style={{
                display: 'inline-flex',
                background: 'var(--bg-base)',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '3px',
                gap: '2px'
              }}
            >
              {themeOptions.map(({ id, label, Icon }) => {
                const active = themeMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setTheme(id)}
                    style={{
                      minHeight: '36px',
                      padding: '0 12px',
                      borderRadius: '7px',
                      background: active ? 'var(--accent)' : 'transparent',
                      color: active ? 'var(--accent-text)' : 'var(--text-body)',
                      fontWeight: active ? 600 : 500,
                      fontSize: '12.5px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    <Icon size={14} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <SettingsRow
            icon={Type}
            label="Reading Preferences (Aa)"
            sublabel={`${prefs.fontSize}px · ${prefs.wordWrap ? 'Wrap ON' : 'Horizontal scroll'} · ${
              resolvedTheme === 'light' && prefs.theme === 'codeorbit-dark'
                ? 'github-light (auto)'
                : prefs.theme
            }`}
            onClick={() => setReadingOpen(true)}
          />
        </div>
      </section>

      {/* Library & Safety */}
      <section>
        <h3 style={headingStyle}>Library & Safety</h3>
        <div style={sectionStyle}>
          <SettingsRow
            icon={FolderPlus}
            label="Manage Subjects"
            sublabel={`${subjectsCount} subjects · ${snippetsCount} snippets`}
            onClick={onOpenSubjectModal}
          />
          <SettingsRow
            icon={FileJson}
            label="Backup, Restore & Export"
            sublabel="JSON backups, Markdown export, printable sheets"
            onClick={onOpenBackupModal}
          />
          <SettingsRow
            icon={Trash2}
            label="Trash"
            sublabel={trashCount > 0 ? `${trashCount} recoverable ${trashCount === 1 ? 'item' : 'items'}` : 'Empty'}
            danger={trashCount > 0}
            badge={
              trashCount > 0 ? (
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '11px',
                    fontWeight: 600,
                    background: 'var(--danger-dim)',
                    color: 'var(--danger)',
                    padding: '2px 8px',
                    borderRadius: '999px'
                  }}
                >
                  {trashCount}
                </span>
              ) : null
            }
            onClick={onOpenTrashModal}
          />
        </div>
      </section>

      <div style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-dim)', paddingTop: '4px' }}>
        CodeOrbit v2.1.5 · Offline-first SQLite + IndexedDB
      </div>

      <ReadingSettingsSheet
        open={readingOpen}
        onClose={() => setReadingOpen(false)}
        prefs={prefs}
        updatePref={updatePref}
        resetPrefs={resetPrefs}
      />
    </div>
  );
}
