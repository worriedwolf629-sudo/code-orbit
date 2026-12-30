import React, { useState } from 'react';
import {
  Smartphone,
  RefreshCw,
  User,
  FolderPlus,
  FileJson,
  Trash2,
  Type,
  ChevronRight
} from 'lucide-react';
import { useReadingPrefs } from '../utils/readingPrefs';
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
  user,
  trashCount,
  subjectsCount,
  snippetsCount,
  onManualSync,
  onOpenPhoneModal,
  onOpenAuthModal,
  onOpenSubjectModal,
  onOpenBackupModal,
  onOpenTrashModal
}) {
  const { prefs, updatePref, resetPrefs } = useReadingPrefs();
  const [readingOpen, setReadingOpen] = useState(false);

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
          <SettingsRow
            icon={User}
            label={user ? user.email : 'Cloud Account (Supabase)'}
            sublabel={user ? 'Signed in' : 'Optional — local Wi-Fi/USB sync works without sign-in'}
            onClick={onOpenAuthModal}
          />
        </div>
      </section>

      {/* Reading Preferences */}
      <section>
        <h3 style={headingStyle}>Appearance & Code Reader</h3>
        <div style={sectionStyle}>
          <SettingsRow
            icon={Type}
            label="Reading Preferences (Aa)"
            sublabel={`${prefs.fontSize}px · ${prefs.wordWrap ? 'Wrap ON' : 'Horizontal scroll'} · ${prefs.theme}`}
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
        CodeOrbit v2.1.0 · Offline-first SQLite + IndexedDB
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
