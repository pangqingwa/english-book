import type { BookId, VocabProgressRecord, VocabularyWord } from '../types/learning';
import { isWordDueForReview } from './spacedRepetition';

export type VocabularySortMode =
  | 'default'
  | 'error_desc'
  | 'mastery_asc'
  | 'mastery_desc'
  | 'due_first';

export type FuzzyMatchType = 'none' | 'exact' | 'prefix' | 'substring' | 'typo' | 'subsequence';

export interface FuzzyMatchResult {
  matched: boolean;
  score: number;
  matchType: FuzzyMatchType;
}

export interface VocabularySearchResultItem {
  word: VocabularyWord;
  matchType: FuzzyMatchType;
  matchScore: number;
  errorScore: number;
  masteryLevel: number;
  wrongCount: number;
  isHardWord: boolean;
  isDue: boolean;
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance supporting
 * insertions, deletions, substitutions, and adjacent transpositions (e.g., "freind" -> "friend").
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost, // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1); // adjacent transposition
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

/**
 * Checks whether `query` is an ordered subsequence of `target` (e.g., "grt" -> "greet")
 * and returns a compactness score in [0, 1], or -1 if not a subsequence.
 */
function subsequenceCompactness(query: string, target: string): number {
  if (!query || query.length > target.length) return -1;
  let qi = 0;
  let firstIdx = -1;
  let lastIdx = -1;
  let consecutiveBonus = 0;
  let prevMatchIdx = -2;

  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) {
      if (firstIdx === -1) firstIdx = ti;
      lastIdx = ti;
      if (ti === prevMatchIdx + 1) consecutiveBonus += 1;
      prevMatchIdx = ti;
      qi += 1;
    }
  }

  if (qi !== query.length) return -1;
  const span = Math.max(1, lastIdx - firstIdx + 1);
  const density = query.length / span;
  const startBonus = firstIdx === 0 ? 0.15 : 0;
  const consecRatio = query.length > 1 ? consecutiveBonus / (query.length - 1) : 0;
  return Math.min(1, density * 0.65 + consecRatio * 0.2 + startBonus);
}

function maxAllowedEdits(len: number): number {
  if (len <= 2) return 0;
  if (len <= 4) return 1;
  if (len <= 8) return 2;
  return 3;
}

/**
 * Scores a vocabulary word against a search query with exact, prefix, substring,
 * Damerau-Levenshtein typo tolerance, and ordered-subsequence fuzzy matching.
 */
export function scoreVocabularyFuzzyMatch(
  word: VocabularyWord,
  rawQuery: string,
): FuzzyMatchResult {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return { matched: true, score: 0, matchType: 'none' };

  const wordLower = word.word.toLowerCase();
  const meaningLower = (word.meaningZh ?? '').toLowerCase();
  const topicLower = (word.topic ?? '').toLowerCase();
  const unitLower = (word.unitLabel ?? '').toLowerCase();

  // 1. Exact word match
  if (wordLower === q) {
    return { matched: true, score: 100, matchType: 'exact' };
  }

  // 2. Prefix match on English word
  if (wordLower.startsWith(q)) {
    const closeness = Math.min(8, Math.round((q.length / Math.max(1, wordLower.length)) * 8));
    return { matched: true, score: 88 + closeness, matchType: 'prefix' };
  }

  // 3. Direct substring match on word, meaning, topic, or word forms
  if (wordLower.includes(q)) {
    return { matched: true, score: 82, matchType: 'substring' };
  }
  if (meaningLower.includes(q)) {
    return { matched: true, score: 80, matchType: 'substring' };
  }
  if (topicLower.includes(q) || unitLower.includes(q)) {
    return { matched: true, score: 74, matchType: 'substring' };
  }
  const extraFields = [
    ...(word.forms ?? []),
    ...(word.derivatives ?? []),
    ...(word.collocations ?? []),
  ];
  if (extraFields.some((f) => f.toLowerCase().includes(q))) {
    return { matched: true, score: 72, matchType: 'substring' };
  }

  const isAsciiQuery = /^[a-z'\s-]+$/.test(q);

  // 4. Typo tolerance (Damerau-Levenshtein) for English queries >= 3 chars
  if (isAsciiQuery && q.length >= 3) {
    const cleanQ = q.replace(/\s+/g, ' ').trim();
    const limit = maxAllowedEdits(cleanQ.length);

    // Check full word and individual space-separated tokens
    const tokens = wordLower.split(/[\s/-]+/).filter((t) => t.length >= 2);
    const targets = [wordLower, ...tokens];

    let bestDist = Infinity;
    let bestTargetLen = wordLower.length;

    for (const target of targets) {
      if (Math.abs(target.length - cleanQ.length) <= limit) {
        const d = damerauLevenshtein(cleanQ, target);
        if (d < bestDist) {
          bestDist = d;
          bestTargetLen = target.length;
        }
      }
      // Also check prefix slice for longer words (e.g. "enviro" matching "environment")
      if (target.length > cleanQ.length + 1 && cleanQ.length >= 4) {
        const prefixSlice = target.slice(0, cleanQ.length + 1);
        const dPrefix = damerauLevenshtein(cleanQ, prefixSlice);
        if (dPrefix <= Math.min(limit, 1) && dPrefix < bestDist) {
          bestDist = dPrefix;
          bestTargetLen = prefixSlice.length;
        }
      }
    }

    if (bestDist <= limit && bestDist > 0) {
      const similarity = 1 - bestDist / Math.max(cleanQ.length, bestTargetLen, 1);
      const score = Math.round(52 + similarity * 20);
      return { matched: true, score, matchType: 'typo' };
    }
  }

  // 5. Ordered subsequence fuzzy match (e.g. "grt" -> "greet", "cnvsn" -> "conversation", or Chinese chars)
  const compactQ = q.replace(/\s+/g, '');
  if (compactQ.length >= 2) {
    if (isAsciiQuery) {
      const compactWord = wordLower.replace(/[\s'-]+/g, '');
      // Require first character match for short 2-3 char subsequence queries to keep precision high
      const firstCharOk = compactQ.length >= 4 || compactWord.startsWith(compactQ[0]);
      if (firstCharOk) {
        const compactness = subsequenceCompactness(compactQ, compactWord);
        if (compactness >= 0.42) {
          return {
            matched: true,
            score: Math.round(40 + compactness * 22),
            matchType: 'subsequence',
          };
        }
      }
    } else {
      // Chinese character subsequence match against meaningZh
      const compactness = subsequenceCompactness(compactQ, meaningLower);
      if (compactness >= 0.35) {
        return {
          matched: true,
          score: Math.round(42 + compactness * 22),
          matchType: 'subsequence',
        };
      }
    }
  }

  return { matched: false, score: 0, matchType: 'none' };
}

/**
 * Calculates a deterministic error-proneness score ("易错程度") for sorting.
 * Higher score = more error-prone / higher review priority.
 */
export function computeErrorPronenessScore(
  record: VocabProgressRecord | undefined,
  now = Date.now(),
): number {
  if (!record) return 0;
  let score = 0;
  score += record.wrongCount * 30;
  if (record.isHardWord) score += 45;
  if (record.reviewCount > 0 && record.wrongCount > 0) {
    const errorRate = record.wrongCount / record.reviewCount;
    score += Math.round(errorRate * 40);
  }
  if (record.wrongCount > 0 && isWordDueForReview(record, now)) {
    score += 10;
  }
  return score;
}

export interface FilterAndSortVocabularyParams {
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  bookFilter: 'all' | BookId;
  unitFilter: string;
  statusFilter: 'all' | 'due' | 'favorites' | 'hard';
  searchQuery: string;
  sortMode: VocabularySortMode;
  now?: number;
}

export function filterAndSortVocabulary({
  vocabulary,
  vocabProgress,
  bookFilter,
  unitFilter,
  statusFilter,
  searchQuery,
  sortMode,
  now = Date.now(),
}: FilterAndSortVocabularyParams): VocabularySearchResultItem[] {
  const hasQuery = searchQuery.trim().length > 0;
  const items: (VocabularySearchResultItem & { origIndex: number })[] = [];

  for (let i = 0; i < vocabulary.length; i++) {
    const w = vocabulary[i];
    if (bookFilter !== 'all' && w.bookId !== bookFilter) continue;
    if (unitFilter !== 'all' && w.unitId !== unitFilter) continue;

    const rec = vocabProgress[w.id];
    const isDue = isWordDueForReview(rec, now);
    if (statusFilter === 'due' && !isDue) continue;
    if (statusFilter === 'favorites' && !rec?.isFavorite) continue;
    if (statusFilter === 'hard' && !rec?.isHardWord) continue;

    const match = scoreVocabularyFuzzyMatch(w, searchQuery);
    if (!match.matched) continue;

    items.push({
      word: w,
      matchType: match.matchType,
      matchScore: match.score,
      errorScore: computeErrorPronenessScore(rec, now),
      masteryLevel: rec?.masteryLevel ?? 0,
      wrongCount: rec?.wrongCount ?? 0,
      isHardWord: Boolean(rec?.isHardWord),
      isDue,
      origIndex: i,
    });
  }

  items.sort((a, b) => {
    if (sortMode === 'error_desc') {
      if (b.errorScore !== a.errorScore) return b.errorScore - a.errorScore;
      if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
      if (Number(b.isHardWord) !== Number(a.isHardWord)) {
        return Number(b.isHardWord) - Number(a.isHardWord);
      }
      if (a.masteryLevel !== b.masteryLevel) return a.masteryLevel - b.masteryLevel;
      if (hasQuery && b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return a.origIndex - b.origIndex;
    }

    if (sortMode === 'mastery_asc') {
      if (a.masteryLevel !== b.masteryLevel) return a.masteryLevel - b.masteryLevel;
      if (b.errorScore !== a.errorScore) return b.errorScore - a.errorScore;
      if (hasQuery && b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return a.origIndex - b.origIndex;
    }

    if (sortMode === 'mastery_desc') {
      if (b.masteryLevel !== a.masteryLevel) return b.masteryLevel - a.masteryLevel;
      const aCorrect = vocabProgress[a.word.id]?.correctCount ?? 0;
      const bCorrect = vocabProgress[b.word.id]?.correctCount ?? 0;
      if (bCorrect !== aCorrect) return bCorrect - aCorrect;
      if (a.wrongCount !== b.wrongCount) return a.wrongCount - b.wrongCount;
      if (hasQuery && b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return a.origIndex - b.origIndex;
    }

    if (sortMode === 'due_first') {
      if (Number(b.isDue) !== Number(a.isDue)) return Number(b.isDue) - Number(a.isDue);
      if (b.errorScore !== a.errorScore) return b.errorScore - a.errorScore;
      if (a.masteryLevel !== b.masteryLevel) return a.masteryLevel - b.masteryLevel;
      return a.origIndex - b.origIndex;
    }

    // Default sort: rank by fuzzy search score when searching, otherwise preserve curriculum order
    if (hasQuery && b.matchScore !== a.matchScore) {
      return b.matchScore - a.matchScore;
    }
    if (hasQuery && a.word.word.length !== b.word.word.length) {
      return a.word.word.length - b.word.word.length;
    }
    return a.origIndex - b.origIndex;
  });

  return items.map(({ origIndex: _ignored, ...rest }) => rest);
}
