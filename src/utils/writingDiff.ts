import type { WritingAiEvaluation } from '../types/learning';

export type WritingHighlightCategory = 'normal' | 'grammar' | 'vocabulary' | 'coherence';

export interface WritingComparisonSegment {
  id: string;
  text: string;
  category: WritingHighlightCategory;
  originalSnippet?: string;
  revisedSnippet?: string;
  noteZh?: string;
}

export interface WritingComparisonResult {
  originalText: string;
  revisedText: string;
  originalSegments: WritingComparisonSegment[];
  revisedSegments: WritingComparisonSegment[];
  counts: {
    grammar: number;
    vocabulary: number;
    coherence: number;
  };
}

interface HighlightCandidate {
  needle: string;
  category: Exclude<WritingHighlightCategory, 'normal'>;
  originalSnippet: string;
  revisedSnippet: string;
  noteZh: string;
  priority: number;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isSingleWord(text: string): boolean {
  return /^[A-Za-z][A-Za-z'-]*$/.test(text.trim());
}

/**
 * Fallback builder when an external AI provider returns fixes/upgrades
 * without an explicit `revisedEssay` field. Applies coherence, grammar,
 * and vocabulary replacements deterministically.
 */
export function buildFallbackRevisedEssay(
  originalEssay: string,
  evaluation: WritingAiEvaluation,
): string {
  let result = originalEssay;

  const applyFirstMatch = (target: string, replacement: string) => {
    const trimmedTarget = target.trim();
    const trimmedReplacement = replacement.trim();
    if (!trimmedTarget || !trimmedReplacement) return;
    if (trimmedTarget.toLowerCase() === trimmedReplacement.toLowerCase()) return;

    const pattern = isSingleWord(trimmedTarget)
      ? new RegExp(`\\b${escapeRegExp(trimmedTarget)}\\b`, 'i')
      : new RegExp(escapeRegExp(trimmedTarget), 'i');

    if (pattern.test(result)) {
      result = result.replace(pattern, trimmedReplacement);
    }
  };

  for (const fix of evaluation.coherenceFixes ?? []) {
    applyFirstMatch(fix.original, fix.revised);
  }
  for (const fix of evaluation.grammarFixes ?? []) {
    applyFirstMatch(fix.original, fix.corrected);
  }
  for (const up of evaluation.wordUpgrades ?? []) {
    applyFirstMatch(up.basic, up.upgraded);
  }

  return result;
}

interface MatchedSpan {
  start: number;
  end: number;
  category: Exclude<WritingHighlightCategory, 'normal'>;
  originalSnippet: string;
  revisedSnippet: string;
  noteZh: string;
  priority: number;
}

function segmentTextByCandidates(
  text: string,
  candidates: HighlightCandidate[],
  sidePrefix: 'orig' | 'rev',
): WritingComparisonSegment[] {
  if (!text) return [];

  // Sort longer phrases first; on tie, prefer grammar > coherence > vocabulary
  const ordered = [...candidates]
    .filter((c) => c.needle.trim().length > 0)
    .sort((a, b) => {
      const lenDiff = b.needle.trim().length - a.needle.trim().length;
      if (lenDiff !== 0) return lenDiff;
      return a.priority - b.priority;
    });

  const spans: MatchedSpan[] = [];

  for (const cand of ordered) {
    const needle = cand.needle.trim();
    const regex = isSingleWord(needle)
      ? new RegExp(`\\b${escapeRegExp(needle)}\\b`, 'gi')
      : new RegExp(escapeRegExp(needle), 'gi');

    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (end <= start) break;

      const overlaps = spans.some((s) => start < s.end && end > s.start);
      if (!overlaps) {
        spans.push({
          start,
          end,
          category: cand.category,
          originalSnippet: cand.originalSnippet,
          revisedSnippet: cand.revisedSnippet,
          noteZh: cand.noteZh,
          priority: cand.priority,
        });
        // Highlight first non-overlapping match per candidate to avoid over-highlighting common words
        break;
      }
    }
  }

  spans.sort((a, b) => a.start - b.start);

  const segments: WritingComparisonSegment[] = [];
  let cursor = 0;
  let segIdx = 0;

  for (const span of spans) {
    if (span.start > cursor) {
      segments.push({
        id: `${sidePrefix}-${segIdx++}`,
        text: text.slice(cursor, span.start),
        category: 'normal',
      });
    }
    segments.push({
      id: `${sidePrefix}-${segIdx++}`,
      text: text.slice(span.start, span.end),
      category: span.category,
      originalSnippet: span.originalSnippet,
      revisedSnippet: span.revisedSnippet,
      noteZh: span.noteZh,
    });
    cursor = span.end;
  }

  if (cursor < text.length) {
    segments.push({
      id: `${sidePrefix}-${segIdx++}`,
      text: text.slice(cursor),
      category: 'normal',
    });
  }

  return segments;
}

/**
 * Pure helper that builds color-coded highlight segments for side-by-side
 * comparison of the student's original essay vs. AI-revised essay across
 * three categories: grammar, vocabulary, and coherence/logic.
 */
export function buildWritingComparison(
  originalEssay: string,
  evaluation: WritingAiEvaluation,
): WritingComparisonResult {
  const originalText = originalEssay.trim();
  const revisedText =
    evaluation.revisedEssay && evaluation.revisedEssay.trim().length > 0
      ? evaluation.revisedEssay.trim()
      : buildFallbackRevisedEssay(originalText, evaluation);

  const origCandidates: HighlightCandidate[] = [];
  const revCandidates: HighlightCandidate[] = [];

  for (const fix of evaluation.grammarFixes ?? []) {
    if (!fix.original?.trim() && !fix.corrected?.trim()) continue;
    origCandidates.push({
      needle: fix.original,
      category: 'grammar',
      originalSnippet: fix.original,
      revisedSnippet: fix.corrected,
      noteZh: fix.reasonZh,
      priority: 1,
    });
    revCandidates.push({
      needle: fix.corrected,
      category: 'grammar',
      originalSnippet: fix.original,
      revisedSnippet: fix.corrected,
      noteZh: fix.reasonZh,
      priority: 1,
    });
  }

  for (const fix of evaluation.coherenceFixes ?? []) {
    if (!fix.original?.trim() && !fix.revised?.trim()) continue;
    origCandidates.push({
      needle: fix.original,
      category: 'coherence',
      originalSnippet: fix.original,
      revisedSnippet: fix.revised,
      noteZh: fix.reasonZh,
      priority: 2,
    });
    revCandidates.push({
      needle: fix.revised,
      category: 'coherence',
      originalSnippet: fix.original,
      revisedSnippet: fix.revised,
      noteZh: fix.reasonZh,
      priority: 2,
    });
  }

  for (const up of evaluation.wordUpgrades ?? []) {
    if (!up.basic?.trim() && !up.upgraded?.trim()) continue;
    origCandidates.push({
      needle: up.basic,
      category: 'vocabulary',
      originalSnippet: up.basic,
      revisedSnippet: up.upgraded,
      noteZh: up.usageZh,
      priority: 3,
    });
    revCandidates.push({
      needle: up.upgraded,
      category: 'vocabulary',
      originalSnippet: up.basic,
      revisedSnippet: up.upgraded,
      noteZh: up.usageZh,
      priority: 3,
    });
  }

  const originalSegments = segmentTextByCandidates(originalText, origCandidates, 'orig');
  const revisedSegments = segmentTextByCandidates(revisedText, revCandidates, 'rev');

  const countCategory = (cat: Exclude<WritingHighlightCategory, 'normal'>) => {
    const origCount = originalSegments.filter((s) => s.category === cat).length;
    const revCount = revisedSegments.filter((s) => s.category === cat).length;
    return Math.max(origCount, revCount);
  };

  return {
    originalText,
    revisedText,
    originalSegments,
    revisedSegments,
    counts: {
      grammar: countCategory('grammar'),
      vocabulary: countCategory('vocabulary'),
      coherence: countCategory('coherence'),
    },
  };
}
