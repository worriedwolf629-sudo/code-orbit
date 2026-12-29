import { describe, it, expect } from 'vitest';
import {
  getSnippetRecallCounts,
  applyRecallResult,
  computeDashboardStats,
  getRecallStatusColor
} from '../utils/recallStats';

describe('recallStats helpers', () => {
  it('tracks remembered, partial, forgot, and total attempts accurately', () => {
    let s = { id: '1', review_count: 0, missed_count: 0 };
    s = applyRecallResult(s, 'knew');
    expect(s.recall_score).toBe('knew');
    s = applyRecallResult(s, 'partial');
    expect(s.recall_score).toBe('partial');
    s = applyRecallResult(s, 'missed');
    expect(s.recall_score).toBe('missed');

    const c = getSnippetRecallCounts(s);
    expect(c).toEqual({ remembered: 1, partial: 1, forgot: 1, totalAttempts: 3 });
  });

  it('computes dashboard metrics and weighted accuracy', () => {
    const stats = computeDashboardStats([
      { recall_score: 'knew', last_reviewed: '2026-12-30', review_count: 2, missed_count: 0, partial_count: 0 },
      { recall_score: 'partial', last_reviewed: '2026-12-30', review_count: 0, missed_count: 0, partial_count: 1 },
      { recall_score: 'missed', last_reviewed: '2026-12-30', review_count: 0, missed_count: 1, partial_count: 0 },
      { recall_score: null, last_reviewed: null }
    ]);
    expect(stats.total).toBe(4);
    expect(stats.remembered).toBe(1);
    expect(stats.weak).toBe(2);
    expect(stats.unreviewed).toBe(1);
    expect(stats.totalAttempts).toBe(4);
    // (2 + 0.5) / 4 = 62.5% -> 63%
    expect(stats.accuracy).toBe(63);
  });

  it('maps recall scores to lime/amber/coral status dots', () => {
    expect(getRecallStatusColor({ recall_score: 'knew' })).toBe('#D9FF80');
    expect(getRecallStatusColor({ recall_score: 'partial' })).toBe('#F5B942');
    expect(getRecallStatusColor({ recall_score: 'missed' })).toBe('#FF6B6B');
    expect(getRecallStatusColor({ recall_score: null })).toBeNull();
  });
});
