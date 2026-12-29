import React, { useState, useMemo } from 'react';
import {
  Shuffle,
  Star,
  RotateCcw,
  FolderOpen,
  Eye,
  ArrowLeft,
  AlertTriangle,
  FileText,
  Printer,
  MessageSquare,
  Lightbulb,
  CheckCircle2,
  XCircle,
  MinusCircle
} from 'lucide-react';
import { downloadSubjectMarkdown, openPrintRevisionSheet } from '../utils/exportService';
import { CHATGPT_ACTIONS, openInChatGpt } from '../utils/chatgptLink';
import { applyRecallResult, computeDashboardStats } from '../utils/recallStats';
import CodeBlock from './CodeBlock';
import DarkSelect from './DarkSelect';

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function RevisionView({
  subject,
  snippets,
  allSubjects = [],
  allSnippets = [],
  onUpdateSnippet,
  onSelectSnippet,
  onShowToast
}) {
  const [scope, setScope] = useState('subject'); // 'subject' | 'all'
  const [selectedChapter, setSelectedChapter] = useState('');
  const [session, setSession] = useState(null); // { modeLabel, ids, index, results: { knew, partial, missed } }
  const [isRevealed, setIsRevealed] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const pool = useMemo(() => {
    return scope === 'all' ? allSnippets : snippets;
  }, [scope, allSnippets, snippets]);

  const stats = useMemo(() => computeDashboardStats(pool), [pool]);

  const availableChapters = useMemo(() => {
    const subs = scope === 'all' ? allSubjects : [subject];
    const fromSubs = subs.flatMap((s) => (Array.isArray(s?.chapters) ? s.chapters : []));
    const fromSnips = pool.map((s) => (s.chapter || '').trim()).filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const c of [...fromSubs, ...fromSnips]) {
      const t = String(c || '').trim();
      if (!t) continue;
      const k = t.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(t);
    }
    return out;
  }, [scope, allSubjects, subject, pool]);

  const starredPool = useMemo(() => pool.filter((s) => s.is_starred), [pool]);
  const weakPool = useMemo(
    () =>
      pool
        .filter((s) => s.recall_score === 'missed' || s.recall_score === 'partial' || !s.last_reviewed)
        .sort((a, b) => {
          const rank = (x) =>
            x.recall_score === 'missed' ? 3 : x.recall_score === 'partial' ? 2 : 1;
          return rank(b) - rank(a);
        }),
    [pool]
  );

  const startSession = (modeLabel, items) => {
    if (!items || items.length === 0) {
      onShowToast('No snippets available for this mode yet');
      return;
    }
    setSession({
      modeLabel,
      ids: items.map((i) => i.id),
      index: 0,
      results: { knew: 0, partial: 0, missed: 0 },
      missedIds: []
    });
    setIsRevealed(false);
    setShowHint(false);
  };

  const handleGrade = (snippet, result) => {
    const updated = applyRecallResult(snippet, result);
    onUpdateSnippet(updated);

    setSession((prev) => {
      if (!prev) return null;
      const nextResults = {
        ...prev.results,
        [result]: (prev.results[result] || 0) + 1
      };
      const nextMissed =
        result === 'knew' ? prev.missedIds : [...prev.missedIds, snippet.id];
      return {
        ...prev,
        index: prev.index + 1,
        results: nextResults,
        missedIds: nextMissed
      };
    });
    setIsRevealed(false);
    setShowHint(false);
  };

  const subjectMap = useMemo(() => {
    const map = {};
    for (const s of allSubjects) map[s.id] = s;
    if (subject?.id) map[subject.id] = subject;
    return map;
  }, [allSubjects, subject]);

  // ---------------------------------------------------------------------------
  // ACTIVE 1-AT-A-TIME RECALL SESSION
  // ---------------------------------------------------------------------------
  if (session) {
    const total = session.ids.length;
    const isComplete = session.index >= total;

    if (isComplete) {
      const doneTotal =
        session.results.knew + session.results.partial + session.results.missed;
      const sessionAccuracy =
        doneTotal > 0
          ? Math.round(
              ((session.results.knew + session.results.partial * 0.5) / doneTotal) * 100
            )
          : 0;
      const retryItems = allSnippets.filter((s) => session.missedIds.includes(s.id));

      return (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-l)',
            padding: '28px 20px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: '18px'
          }}
        >
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
              Session Complete · {session.modeLabel}
            </div>
            <div style={{ fontSize: '42px', fontWeight: 700, color: 'var(--accent)', lineHeight: 1.15, marginTop: '6px' }}>
              {sessionAccuracy}%
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-body)' }}>
              Recall score across {doneTotal} {doneTotal === 1 ? 'program' : 'programs'}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', width: '100%', maxWidth: '360px' }}>
            <div style={{ background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: '10px', padding: '12px 8px' }}>
              <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--accent)' }}>{session.results.knew}</div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>Remembered</div>
            </div>
            <div style={{ background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: '10px', padding: '12px 8px' }}>
              <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--warning)' }}>{session.results.partial}</div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>Partial</div>
            </div>
            <div style={{ background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: '10px', padding: '12px 8px' }}>
              <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--danger)' }}>{session.results.missed}</div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>Forgot</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', maxWidth: '320px' }}>
            {retryItems.length > 0 && (
              <button
                type="button"
                onClick={() => startSession('Weak Retry', retryItems)}
                style={{
                  minHeight: '46px',
                  borderRadius: '12px',
                  background: 'var(--accent)',
                  color: 'var(--accent-text)',
                  fontSize: '14px',
                  fontWeight: 600
                }}
              >
                Practice Missed Again ({retryItems.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setSession(null)}
              style={{
                minHeight: '44px',
                borderRadius: '12px',
                background: 'var(--bg-raised)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                fontSize: '13.5px',
                fontWeight: 500
              }}
            >
              Back to Revision Dashboard
            </button>
          </div>
        </div>
      );
    }

    const currentId = session.ids[session.index];
    const currentItem =
      allSnippets.find((s) => s.id === currentId) ||
      snippets.find((s) => s.id === currentId);

    if (!currentItem) {
      return (
        <button
          type="button"
          onClick={() => setSession(null)}
          style={{
            minHeight: '44px',
            borderRadius: '10px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            color: 'var(--text-primary)'
          }}
        >
          Back to Revision Dashboard
        </button>
      );
    }

    const itemSub = subjectMap[currentItem.subjectId] || subject;
    const progressPct = Math.round(((session.index + 1) / total) * 100);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Session progress bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <button
            type="button"
            onClick={() => setSession(null)}
            style={{
              minHeight: '40px',
              padding: '0 10px 0 6px',
              borderRadius: '10px',
              background: 'transparent',
              color: 'var(--text-body)',
              fontSize: '13.5px',
              fontWeight: 500,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            <ArrowLeft size={16} />
            <span>{session.modeLabel}</span>
          </button>

          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12.5px', color: 'var(--text-body)' }}>
            {session.index + 1} / {total}
          </span>
        </div>

        <div style={{ width: '100%', height: '4px', background: 'var(--bg-surface)', borderRadius: '999px', overflow: 'hidden' }}>
          <div style={{ width: `${progressPct}%`, height: '100%', background: 'var(--accent)', transition: 'width 200ms ease' }} />
        </div>

        {/* Active recall card */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-l)',
            padding: '18px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
              {itemSub?.name || 'Vault'}
              {currentItem.chapter ? ` · ${currentItem.chapter}` : ''} · #
              {String(currentItem.serialNumber || 1).padStart(2, '0')}
            </span>
            {currentItem.is_starred && <Star size={14} color="#FFB52E" fill="#FFB52E" />}
          </div>

          <h3
            onClick={() => onSelectSnippet(currentItem)}
            style={{
              margin: 0,
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              lineHeight: 1.3,
              color: 'var(--text-primary)',
              cursor: 'pointer'
            }}
          >
            {currentItem.title}
          </h3>

          {/* Optional hint toggle so notes/complexity don't spoil recall */}
          {(currentItem.notes || currentItem.time_complexity || currentItem.space_complexity) && (
            <div>
              {showHint ? (
                <div
                  style={{
                    background: 'var(--bg-base)',
                    border: '1px solid var(--border)',
                    borderLeft: '2px solid var(--accent)',
                    borderRadius: '10px',
                    padding: '10px 12px',
                    fontSize: '13px',
                    color: 'var(--text-body)',
                    lineHeight: 1.5
                  }}
                >
                  {(currentItem.time_complexity || currentItem.space_complexity) && (
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11.5px', color: 'var(--accent)', marginBottom: currentItem.notes ? '4px' : 0 }}>
                      {currentItem.time_complexity ? `Time ${currentItem.time_complexity}` : ''}
                      {currentItem.time_complexity && currentItem.space_complexity ? ' · ' : ''}
                      {currentItem.space_complexity ? `Space ${currentItem.space_complexity}` : ''}
                    </div>
                  )}
                  {currentItem.notes && <div>{currentItem.notes}</div>}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHint(true)}
                  style={{
                    minHeight: '36px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    background: 'var(--bg-base)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-body)',
                    fontSize: '12.5px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Lightbulb size={13} color="var(--warning)" />
                  Show hint
                </button>
              )}
            </div>
          )}

          {/* Reveal button OR Full Code */}
          {!isRevealed ? (
            <button
              type="button"
              onClick={() => setIsRevealed(true)}
              style={{
                width: '100%',
                minHeight: '52px',
                borderRadius: '12px',
                background: 'var(--accent)',
                color: 'var(--accent-text)',
                fontSize: '14.5px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                marginTop: '4px'
              }}
            >
              <Eye size={18} />
              Reveal Code
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <CodeBlock
                code={currentItem.code || ''}
                language={currentItem.language || 'java'}
                title={currentItem.title}
                onShowToast={onShowToast}
                isHidden={false}
                onToggleHidden={() => setIsRevealed(false)}
              />

              {currentItem.common_mistake && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'var(--danger-dim)',
                    border: '1px solid rgba(255, 107, 107, 0.28)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    fontSize: '12.5px',
                    color: 'var(--text-primary)'
                  }}
                >
                  <AlertTriangle size={15} color="var(--danger)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong style={{ color: 'var(--danger)' }}>Exam Trap: </strong>
                    {currentItem.common_mistake}
                  </div>
                </div>
              )}

              {/* 3-option recall grading */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => handleGrade(currentItem, 'missed')}
                  style={{
                    minHeight: '48px',
                    borderRadius: '11px',
                    background: 'rgba(255, 107, 107, 0.14)',
                    border: '1px solid rgba(255, 107, 107, 0.35)',
                    color: '#FF6B6B',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '2px'
                  }}
                >
                  <XCircle size={15} />
                  <span>Forgot</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleGrade(currentItem, 'partial')}
                  style={{
                    minHeight: '48px',
                    borderRadius: '11px',
                    background: 'rgba(245, 185, 66, 0.14)',
                    border: '1px solid rgba(245, 185, 66, 0.35)',
                    color: '#F5B942',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '2px'
                  }}
                >
                  <MinusCircle size={15} />
                  <span>Partial</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleGrade(currentItem, 'knew')}
                  style={{
                    minHeight: '48px',
                    borderRadius: '11px',
                    background: 'var(--accent)',
                    border: '1px solid var(--accent)',
                    color: 'var(--accent-text)',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '2px'
                  }}
                >
                  <CheckCircle2 size={15} />
                  <span>Remembered</span>
                </button>
              </div>
            </div>
          )}

          {/* One-tap Ask ChatGPT */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', paddingTop: '2px' }}>
            <span style={{ fontSize: '11.5px', color: 'var(--text-dim)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <MessageSquare size={12} color="var(--accent)" /> Ask ChatGPT:
            </span>
            {CHATGPT_ACTIONS.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => openInChatGpt(currentItem, action.id, onShowToast)}
                style={{
                  minHeight: '34px',
                  padding: '0 11px',
                  borderRadius: '8px',
                  background: 'var(--bg-base)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                  fontWeight: 500
                }}
              >
                {action.shortLabel}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // REVISION DASHBOARD
  // ---------------------------------------------------------------------------
  const chapterItems = selectedChapter
    ? pool.filter((s) => (s.chapter || '').trim().toLowerCase() === selectedChapter.toLowerCase())
    : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header & scope toggle */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 700, letterSpacing: '-0.025em', color: 'var(--text-primary)' }}>
            Revision
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--text-body)' }}>
            Active recall practice — one program at a time.
          </p>
        </div>

        <div
          style={{
            display: 'inline-flex',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '10px',
            padding: '2px'
          }}
        >
          {[
            { id: 'subject', label: subject?.name || 'Subject' },
            { id: 'all', label: 'All' }
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setScope(opt.id);
                setSelectedChapter('');
              }}
              style={{
                height: '32px',
                padding: '0 12px',
                borderRadius: '8px',
                background: scope === opt.id ? 'var(--bg-raised)' : 'transparent',
                color: scope === opt.id ? 'var(--accent)' : 'var(--text-dim)',
                fontSize: '12.5px',
                fontWeight: 600
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dashboard Stats Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
        <div
          style={{
            gridColumn: 'span 2',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-l)',
            padding: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px'
          }}
        >
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Recall Accuracy
            </div>
            <div style={{ fontSize: '30px', fontWeight: 700, color: 'var(--accent)', lineHeight: 1.15, marginTop: '2px' }}>
              {stats.accuracy !== null ? `${stats.accuracy}%` : '—'}
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: '12.5px', color: 'var(--text-body)' }}>
            <div><strong style={{ color: 'var(--text-primary)' }}>{stats.total}</strong> total programs</div>
            <div>{stats.totalAttempts} total attempts</div>
          </div>
        </div>

        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-l)', padding: '14px' }}>
          <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--accent)' }}>{stats.remembered}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-body)' }}>Remembered</div>
        </div>
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-l)', padding: '14px' }}>
          <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--danger)' }}>{stats.weak}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-body)' }}>Needs practice</div>
        </div>
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-l)', padding: '14px' }}>
          <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)' }}>{stats.unreviewed}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-body)' }}>Unreviewed</div>
        </div>
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-l)', padding: '14px' }}>
          <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--bookmark)' }}>{starredPool.length}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-body)' }}>Bookmarked</div>
        </div>
      </div>

      {/* 4 Revision Mode Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {[
          {
            title: 'Random practice',
            desc: `Shuffle all ${pool.length} programs`,
            icon: Shuffle,
            color: 'var(--accent)',
            disabled: pool.length === 0,
            onClick: () => startSession('Random', shuffleArray(pool))
          },
          {
            title: 'Exam preparation',
            desc: `${starredPool.length} bookmarked programs`,
            icon: Star,
            color: 'var(--bookmark)',
            disabled: starredPool.length === 0,
            onClick: () => startSession('Exam Prep', starredPool)
          },
          {
            title: 'Weak programs',
            desc: `${weakPool.length} missed, partial, or unreviewed`,
            icon: RotateCcw,
            color: 'var(--danger)',
            disabled: weakPool.length === 0,
            onClick: () => startSession('Weak Programs', weakPool)
          }
        ].map((mode) => {
          const Icon = mode.icon;
          return (
            <button
              key={mode.title}
              type="button"
              disabled={mode.disabled}
              onClick={mode.onClick}
              style={{
                width: '100%',
                minHeight: '64px',
                padding: '12px 14px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-l)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                textAlign: 'left'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    background: 'var(--bg-raised)',
                    color: mode.color,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <Icon size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-primary)' }}>{mode.title}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{mode.desc}</div>
                </div>
              </div>
              <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--accent)' }}>Start</span>
            </button>
          );
        })}

        {/* Chapter Revision */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-l)',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'var(--bg-raised)',
                color: 'var(--text-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <FolderOpen size={18} />
            </div>
            <div>
              <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-primary)' }}>Chapter revision</div>
              <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                {availableChapters.length > 0
                  ? 'Drill a specific chapter'
                  : 'Create a chapter in List view first'}
              </div>
            </div>
          </div>

          {availableChapters.length > 0 && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <DarkSelect
                  ariaLabel="Select chapter"
                  value={selectedChapter || availableChapters[0]}
                  onChange={(val) => setSelectedChapter(val)}
                  options={availableChapters.map((ch) => ({ value: ch, label: ch }))}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const chosen = selectedChapter || availableChapters[0];
                  const items = pool.filter(
                    (s) => (s.chapter || '').trim().toLowerCase() === chosen.toLowerCase()
                  );
                  startSession(chosen, items);
                }}
                style={{
                  minHeight: '42px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  background: 'var(--accent)',
                  color: 'var(--accent-text)',
                  fontSize: '13px',
                  fontWeight: 600,
                  flexShrink: 0
                }}
              >
                Start{selectedChapter && chapterItems.length > 0 ? ` (${chapterItems.length})` : ''}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Subtle Export helpers */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => {
            const filename = downloadSubjectMarkdown(subject, snippets);
            onShowToast(`Exported ${filename}`);
          }}
          style={{
            flex: 1,
            minHeight: '42px',
            padding: '0 12px',
            borderRadius: '10px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            color: 'var(--text-body)',
            fontSize: '12.5px',
            fontWeight: 500,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <FileText size={14} /> Export .md
        </button>
        <button
          type="button"
          onClick={() => {
            openPrintRevisionSheet(subject, snippets);
            onShowToast('Cheat sheet opened');
          }}
          style={{
            flex: 1,
            minHeight: '42px',
            padding: '0 12px',
            borderRadius: '10px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            color: 'var(--text-body)',
            fontSize: '12.5px',
            fontWeight: 500,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <Printer size={14} /> Print Sheet
        </button>
      </div>
    </div>
  );
}
