// Shared recall statistics helpers — backwards compatible with existing snippets
// where `review_count` holds remembered count and `missed_count` holds forgot count.

export function getSnippetRecallCounts(snippet = {}) {
  const remembered = Number(snippet.review_count || 0);
  const partial = Number(snippet.partial_count || 0);
  const forgot = Number(snippet.missed_count || 0);
  const sum = remembered + partial + forgot;
  const totalAttempts = Math.max(Number(snippet.total_attempts || 0), sum);
  return { remembered, partial, forgot, totalAttempts };
}

export function applyRecallResult(snippet, result) {
  const counts = getSnippetRecallCounts(snippet);
  const isKnew = result === 'knew';
  const isPartial = result === 'partial';
  const isMissed = result === 'missed';

  const now = new Date().toISOString();
  return {
    ...snippet,
    recall_score: isKnew ? 'knew' : isPartial ? 'partial' : 'missed',
    review_count: counts.remembered + (isKnew ? 1 : 0),
    partial_count: counts.partial + (isPartial ? 1 : 0),
    missed_count: counts.forgot + (isMissed ? 1 : 0),
    total_attempts: counts.totalAttempts + 1,
    last_reviewed: now,
    updated_at: now
  };
}

export function computeDashboardStats(snippets = []) {
  const list = Array.isArray(snippets) ? snippets : [];
  let remembered = 0;
  let weak = 0;
  let unreviewed = 0;
  let totalRememberedAttempts = 0;
  let totalPartialAttempts = 0;
  let totalAttempts = 0;

  for (const s of list) {
    if (!s.last_reviewed && !s.recall_score) {
      unreviewed++;
    } else if (s.recall_score === 'knew') {
      remembered++;
    } else {
      weak++;
    }
    const c = getSnippetRecallCounts(s);
    totalRememberedAttempts += c.remembered;
    totalPartialAttempts += c.partial;
    totalAttempts += c.totalAttempts;
  }

  const accuracy =
    totalAttempts > 0
      ? Math.round(((totalRememberedAttempts + totalPartialAttempts * 0.5) / totalAttempts) * 100)
      : null;

  return {
    total: list.length,
    remembered,
    weak,
    unreviewed,
    totalAttempts,
    accuracy
  };
}

export function getRecallStatusColor(snippet) {
  if (!snippet?.recall_score && !snippet?.last_reviewed) return null;
  if (snippet.recall_score === 'knew') return '#D9FF80';
  if (snippet.recall_score === 'partial') return '#F5B942';
  if (snippet.recall_score === 'missed') return '#FF6B6B';
  return null;
}
