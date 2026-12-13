import type { BookId, VocabProgressRecord, VocabularyWord } from '../types/learning';

export type EliminationScope = 'weak_due' | 'current_book' | 'all_zhongkao';

export interface EliminationEnglishTile {
  tileId: string;
  wordId: string;
  word: string;
  ipa: string;
  pos: string;
  bookId: BookId;
}

export interface EliminationMeaningTile {
  tileId: string;
  wordId: string;
  meaningZh: string;
  pos: string;
}

export interface WordEliminationDeck {
  scope: EliminationScope;
  pairCount: number;
  englishTiles: EliminationEnglishTile[];
  meaningTiles: EliminationMeaningTile[];
  wordMap: Record<string, VocabularyWord>;
}

export interface EliminationRoundSummary {
  totalPairs: number;
  matchedPairs: number;
  wrongAttempts: number;
  accuracyPct: number;
  bestCombo: number;
  elapsedSec: number;
  weakWords: VocabularyWord[];
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const nextRand = () => {
    seed += 0x6d2b79f5;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildWordEliminationDeck(params: {
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  currentBookId: BookId;
  scope: EliminationScope;
  pairCount: number;
  seed?: string;
  now?: number;
}): WordEliminationDeck {
  const now = params.now ?? Date.now();
  const seed = params.seed ?? String(now);
  const requestedPairs = Math.max(4, Math.min(12, params.pairCount));

  // Deduplicate by normalized word and normalized meaning so matching is unambiguous
  const scoredPool = params.vocabulary
    .map((w) => {
      const vp = params.vocabProgress[w.id];
      const isDue = Boolean(vp && vp.nextReviewAt <= now && vp.masteryLevel < 5);
      const isWeak = Boolean(vp && (vp.wrongCount > 0 || vp.isHardWord));
      let priority = 0;

      if (params.scope === 'weak_due') {
        if (vp?.isHardWord) priority += 40;
        if (vp && vp.wrongCount > 0) priority += vp.wrongCount * 15;
        if (isDue) priority += 25;
        if (w.bookId === params.currentBookId) priority += 8;
        if (!vp) priority += 4;
      } else if (params.scope === 'current_book') {
        priority += w.bookId === params.currentBookId ? 100 : 0;
        if (isWeak || isDue) priority += 20;
      } else {
        // all_zhongkao: balanced mix leaning 8/9th grade + weak words
        const gradeBonus = w.bookId.startsWith('9') ? 18 : w.bookId.startsWith('8') ? 14 : 10;
        priority += gradeBonus;
        if (isWeak || isDue) priority += 25;
      }

      return { word: w, priority };
    })
    .filter((entry) => {
      if (params.scope === 'current_book') {
        const hasCurrentBook = params.vocabulary.some((v) => v.bookId === params.currentBookId);
        return hasCurrentBook ? entry.word.bookId === params.currentBookId : true;
      }
      return true;
    });

  // Shuffle first within deterministic seed, then sort stably by priority tier
  const shuffledPool = deterministicShuffle(scoredPool, `${seed}-pool`);
  shuffledPool.sort((a, b) => b.priority - a.priority);

  const picked: VocabularyWord[] = [];
  const seenWordText = new Set<string>();
  const seenMeaningText = new Set<string>();

  for (const item of shuffledPool) {
    const wKey = item.word.word.trim().toLowerCase();
    const mKey = item.word.meaningZh.trim();
    if (!wKey || !mKey) continue;
    if (seenWordText.has(wKey) || seenMeaningText.has(mKey)) continue;
    seenWordText.add(wKey);
    seenMeaningText.add(mKey);
    picked.push(item.word);
    if (picked.length >= requestedPairs) break;
  }

  const wordMap: Record<string, VocabularyWord> = {};
  for (const w of picked) {
    wordMap[w.id] = w;
  }

  const englishTiles = deterministicShuffle(
    picked.map((w) => ({
      tileId: `en-${w.id}`,
      wordId: w.id,
      word: w.word,
      ipa: w.ipa,
      pos: w.pos,
      bookId: w.bookId,
    })),
    `${seed}-en`,
  );

  const meaningTiles = deterministicShuffle(
    picked.map((w) => ({
      tileId: `zh-${w.id}`,
      wordId: w.id,
      meaningZh: w.meaningZh,
      pos: w.pos,
    })),
    `${seed}-zh`,
  );

  return {
    scope: params.scope,
    pairCount: picked.length,
    englishTiles,
    meaningTiles,
    wordMap,
  };
}

export function evaluateEliminationMatch(
  englishWordId: string,
  meaningWordId: string,
  currentCombo: number,
): {
  isMatch: boolean;
  nextCombo: number;
  pointsEarned: number;
} {
  const isMatch = Boolean(englishWordId) && englishWordId === meaningWordId;
  if (isMatch) {
    const nextCombo = currentCombo + 1;
    const pointsEarned = 10 + Math.min(20, (nextCombo - 1) * 5);
    return { isMatch: true, nextCombo, pointsEarned };
  }
  return { isMatch: false, nextCombo: 0, pointsEarned: 0 };
}

export function computeEliminationSummary(params: {
  totalPairs: number;
  matchedPairs: number;
  wrongAttempts: number;
  bestCombo: number;
  elapsedSec: number;
  wrongWordIds: string[];
  wordMap: Record<string, VocabularyWord>;
}): EliminationRoundSummary {
  const totalAttempts = params.matchedPairs + params.wrongAttempts;
  const accuracyPct =
    totalAttempts > 0 ? Math.round((params.matchedPairs / totalAttempts) * 100) : 100;
  const uniqueWeakIds = Array.from(new Set(params.wrongWordIds));
  const weakWords = uniqueWeakIds
    .map((id) => params.wordMap[id])
    .filter((w): w is VocabularyWord => Boolean(w));

  return {
    totalPairs: params.totalPairs,
    matchedPairs: params.matchedPairs,
    wrongAttempts: params.wrongAttempts,
    accuracyPct,
    bestCombo: params.bestCombo,
    elapsedSec: Math.max(0, params.elapsedSec),
    weakWords,
  };
}
