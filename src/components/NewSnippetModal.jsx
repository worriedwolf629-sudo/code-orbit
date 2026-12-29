import React, { useState, useEffect } from 'react';
import { X, Clipboard, Check, AlertTriangle } from 'lucide-react';
import { SUPPORTED_LANGUAGES, getLanguageLabel } from '../utils/syntaxHighlight';
import { detectLanguage, normalizeLanguage } from '../utils/languageDetect';
import { cleanPastedContent } from '../utils/clipboardClean';
import { checkSnippetSize, validateOrRepairSnippet } from '../utils/schema';
import CodeEditor from './CodeEditor';
import DarkSelect from './DarkSelect';

export default function NewSnippetModal({
  subjects,
  activeSubjectId,
  initialChapter = '',
  currentSnippetsCount,
  onClose,
  onCreateSnippet,
  onShowToast
}) {
  const [selectedSubjectId, setSelectedSubjectId] = useState(
    activeSubjectId || (subjects[0] && subjects[0].id)
  );
  const [chapter, setChapter] = useState(initialChapter || '');
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('java');
  const [manualLangOverride, setManualLangOverride] = useState(false);
  const [detectedBadge, setDetectedBadge] = useState('');
  const [notes, setNotes] = useState('');
  const [serialNumber, setSerialNumber] = useState(currentSnippetsCount + 1);
  const [tags, setTags] = useState('');
  const [timeComplexity, setTimeComplexity] = useState('');
  const [spaceComplexity, setSpaceComplexity] = useState('');
  const [commonMistake, setCommonMistake] = useState('');

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleLanguageDetected = (detected) => {
    if (!manualLangOverride && detected && detected !== 'plaintext') {
      setLanguage(detected);
      setDetectedBadge(`Auto: ${getLanguageLabel(detected)}`);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const raw = await navigator.clipboard.readText();
      if (raw) {
        const cleaned = cleanPastedContent(raw, { mode: 'code' });
        const text = cleaned.text;
        setCode(text);
        if (!manualLangOverride) {
          const detected = cleaned.fencedLanguage
            ? normalizeLanguage(cleaned.fencedLanguage)
            : detectLanguage(text);
          if (detected !== 'plaintext') {
            setLanguage(detected);
            setDetectedBadge(`Auto: ${getLanguageLabel(detected)}`);
            onShowToast(
              cleaned.changed
                ? `Pasted & cleaned · detected ${getLanguageLabel(detected)}`
                : `Pasted · detected ${getLanguageLabel(detected)}`
            );
            return;
          }
        }
        onShowToast(cleaned.changed ? 'Pasted & cleaned ChatGPT formatting' : 'Pasted from clipboard');
      } else {
        onShowToast('Clipboard is empty');
      }
    } catch {
      onShowToast('Paste directly into the code box');
    }
  };

  const sizeCheck = checkSnippetSize(code);

  const handleSubmit = (e) => {
    e.preventDefault();

    if (!title.trim()) {
      onShowToast('Please enter a heading/title');
      return;
    }

    if (!code.trim()) {
      onShowToast('Please paste or write code');
      return;
    }

    if (!sizeCheck.ok) {
      if (!window.confirm(`${sizeCheck.warning}\n\nDo you want to save it anyway?`)) {
        return;
      }
    }

    const parsedTags = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const resolvedLang = manualLangOverride
      ? normalizeLanguage(language)
      : (() => {
          const d = detectLanguage(code);
          return d !== 'plaintext' ? d : normalizeLanguage(language);
        })();

    const rawSnippet = {
      id: `snip-${Date.now()}`,
      subjectId: selectedSubjectId,
      chapter: chapter.trim(),
      title: title.trim(),
      code: code,
      language: resolvedLang,
      notes: notes.trim(),
      serialNumber: parseInt(serialNumber, 10) || (currentSnippetsCount + 1),
      tags: parsedTags,
      time_complexity: timeComplexity.trim(),
      space_complexity: spaceComplexity.trim(),
      common_mistake: commonMistake.trim(),
      is_starred: false,
      recall_score: null,
      review_count: 0,
      missed_count: 0,
      last_reviewed: null,
      createdAt: new Date().toISOString().split('T')[0]
    };

    const validatedSnippet = validateOrRepairSnippet(rawSnippet, selectedSubjectId);
    onCreateSnippet(validatedSnippet);
    onShowToast(`Saved "${title.trim()}"`);
    onClose();
  };

  return (
    <div
      className="modal-overlay sheet-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div
        className="modal-content sheet-on-mobile"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '620px',
          maxHeight: 'calc(100dvh - 40px)',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: 'var(--radius-l)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-base)'
          }}
        >
          <div>
            <h3
              style={{
                margin: 0,
                fontSize: '15px',
                fontWeight: 600,
                color: 'var(--text-primary)',
                letterSpacing: '-0.02em'
              }}
            >
              New Code Snippet
            </h3>
            <p
              style={{
                margin: '2px 0 0 0',
                fontSize: '12px',
                color: 'var(--text-dim)'
              }}
            >
              Add a snippet under a subject with heading and code
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'transparent',
              color: 'var(--text-dim)',
              padding: '6px',
              borderRadius: 'var(--radius-s)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          style={{
            padding: '16px 18px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}
        >
          {/* Subject & Order row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 90px',
              gap: '12px'
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: 'var(--text-dim)',
                  marginBottom: '6px'
                }}
              >
                Subject
              </label>
              <DarkSelect
                ariaLabel="Subject"
                value={selectedSubjectId}
                onChange={(val) => {
                  setSelectedSubjectId(val);
                  setChapter('');
                }}
                options={subjects.map((sub) => ({ value: sub.id, label: sub.name }))}
              />
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: 'var(--text-dim)',
                  marginBottom: '6px'
                }}
              >
                Serial #
              </label>
              <input
                type="number"
                min="1"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                style={{
                  width: '100%',
                  background: 'var(--bg-base)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-m)',
                  padding: '9px 12px',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  fontFamily: 'var(--font-mono)'
                }}
              />
            </div>
          </div>

          {/* Chapter selector (if subject has chapters or one was pre-selected) */}
          {(() => {
            const targetSub = subjects.find((s) => s.id === selectedSubjectId);
            const chList = Array.from(
              new Set([...(Array.isArray(targetSub?.chapters) ? targetSub.chapters : []), ...(chapter ? [chapter] : [])])
            ).filter(Boolean);
            if (chList.length === 0) return null;
            return (
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    fontWeight: 500,
                    color: 'var(--text-dim)',
                    marginBottom: '6px'
                  }}
                >
                  Chapter (optional)
                </label>
                <DarkSelect
                  ariaLabel="Chapter"
                  value={chapter}
                  onChange={(val) => setChapter(val)}
                  options={[
                    { value: '', label: 'None (General)' },
                    ...chList.map((ch) => ({ value: ch, label: ch }))
                  ]}
                />
              </div>
            );
          })()}

          {/* Heading / Title */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 500,
                color: 'var(--text-dim)',
                marginBottom: '6px'
              }}
            >
              Heading / Title
            </label>
            <input
              type="text"
              placeholder="e.g. Reverse a Linked List (Iterative & Recursive)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              style={{
                width: '100%',
                background: 'var(--bg-base)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-m)',
                padding: '10px 12px',
                color: 'var(--text-primary)',
                fontSize: '13px'
              }}
            />
          </div>

          {/* Language and paste button row */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '6px'
              }}
            >
              <label
                style={{
                  fontSize: '12px',
                  fontWeight: 500,
                  color: 'var(--text-dim)'
                }}
              >
                Code {detectedBadge && <span style={{ color: '#56B6C2', marginLeft: '6px' }}>{detectedBadge}</span>}
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <DarkSelect
                  compact
                  ariaLabel="Language"
                  value={language}
                  onChange={(val) => {
                    setLanguage(val);
                    setManualLangOverride(true);
                    setDetectedBadge('');
                  }}
                  style={{ fontFamily: 'var(--font-mono)' }}
                  options={SUPPORTED_LANGUAGES.map((lang) => ({ value: lang.id, label: lang.name }))}
                />

                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    background: 'var(--bg-raised)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-s)',
                    padding: '4px 8px',
                    color: 'var(--text-body)',
                    fontSize: '11px'
                  }}
                >
                  <Clipboard size={12} />
                  <span>Paste</span>
                </button>
              </div>
            </div>

            <CodeEditor
              value={code}
              onChange={setCode}
              language={language}
              onDetectLanguage={handleLanguageDetected}
              onPasteCleaned={() => onShowToast('Cleaned ChatGPT formatting')}
              placeholder="// Paste or write your code here..."
              minHeight="220px"
              maxHeight="380px"
            />

            {sizeCheck.warning && (
              <div
                style={{
                  marginTop: '6px',
                  padding: '6px 10px',
                  borderRadius: 'var(--radius-s)',
                  background: sizeCheck.ok ? 'rgba(245, 158, 11, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  border: `1px solid ${sizeCheck.ok ? '#f59e0b' : 'var(--danger)'}`,
                  color: sizeCheck.ok ? '#f59e0b' : 'var(--danger)',
                  fontSize: '11px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <AlertTriangle size={13} />
                <span>{sizeCheck.warning}</span>
              </div>
            )}
          </div>

          {/* Complexity & Tags */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 120px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-dim)', marginBottom: '4px' }}>
                Time Complexity
              </label>
              <input
                type="text"
                placeholder="e.g. O(log N)"
                value={timeComplexity}
                onChange={(e) => setTimeComplexity(e.target.value)}
                style={{
                  width: '100%',
                  background: 'var(--bg-base)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-m)',
                  padding: '8px 10px',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                  fontFamily: 'var(--font-mono)'
                }}
              />
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-dim)', marginBottom: '4px' }}>
                Space Complexity
              </label>
              <input
                type="text"
                placeholder="e.g. O(1)"
                value={spaceComplexity}
                onChange={(e) => setSpaceComplexity(e.target.value)}
                style={{
                  width: '100%',
                  background: 'var(--bg-base)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-m)',
                  padding: '8px 10px',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                  fontFamily: 'var(--font-mono)'
                }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-dim)', marginBottom: '4px' }}>
              Tags (comma-separated)
            </label>
            <input
              type="text"
              placeholder="e.g. Binary Search, Arrays, Two Pointers"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              style={{
                width: '100%',
                background: 'var(--bg-base)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-m)',
                padding: '8px 10px',
                color: 'var(--text-primary)',
                fontSize: '12px'
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-dim)', marginBottom: '4px' }}>
              Common Exam Mistake / Trap (optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Forget to check if head is null; index out of bounds"
              value={commonMistake}
              onChange={(e) => setCommonMistake(e.target.value)}
              style={{
                width: '100%',
                background: 'var(--bg-base)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-m)',
                padding: '8px 10px',
                color: 'var(--text-primary)',
                fontSize: '12px'
              }}
            />
          </div>

          {/* Key Insights / Notes */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 500,
                color: 'var(--text-dim)',
                marginBottom: '6px'
              }}
            >
              Notes (optional)
            </label>
            <textarea
              placeholder="e.g. Time complexity: O(n), Space complexity: O(1). Remember edge case when head is null."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              style={{
                width: '100%',
                background: 'var(--bg-base)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-m)',
                padding: '8px 12px',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                lineHeight: '1.4',
                resize: 'none'
              }}
            />
          </div>

          {/* Action buttons */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
              paddingTop: '8px',
              borderTop: '1px solid var(--border)'
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'transparent',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-m)',
                padding: '8px 16px',
                color: 'var(--text-body)',
                fontSize: '13px',
                fontWeight: 500
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={{
                background: 'var(--accent)',
                color: '#000000',
                border: 'none',
                borderRadius: 'var(--radius-m)',
                padding: '8px 18px',
                fontSize: '13px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Check size={14} />
              <span>Save Snippet</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
