import type { BookId, VocabProgressRecord, VocabularyWord } from '../types/learning';
import { isWordDueForReview } from './spacedRepetition';

export type VocabChallengeTag = '高频易错' | '到期复习' | '尚未掌握' | '同步核心词';

export interface DailyVocabChallengeItem {
  id: string;
  wordId: string;
  expectedWord: string;
  displayPos: string;
  meaningZh: string;
  ipa: string;
  sentenceWithBlank: string;
  sentenceZh: string;
  hintMask: string;
  tag: VocabChallengeTag;
  wrongCount: number;
  masteryLevel: number;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildHintMask(word: string): string {
  const clean = word.trim();
  if (clean.length <= 2) return `${clean[0] ?? ''}_`;
  return `${clean[0]}${'_'.repeat(Math.min(7, clean.length - 2))}${clean[clean.length - 1]} (${clean.length}字母)`;
}

function buildBlankedSentence(word: VocabularyWord): {
  sentenceWithBlank: string;
  sentenceZh: string;
} {
  const target = word.word.trim();
  const exampleEn = (word.exampleEn || '').trim();
  const exampleZh = (word.exampleZh || '').trim();

  if (exampleEn && target.length >= 2) {
    const pattern = new RegExp(`\\b${escapeRegExp(target)}\\b`, 'i');
    if (pattern.test(exampleEn)) {
      return {
        sentenceWithBlank: exampleEn.replace(pattern, '________'),
        sentenceZh: exampleZh || `中文提示：${word.meaningZh}`,
      };
    }
  }

  return {
    sentenceWithBlank: `Please write the English word for "${word.meaningZh}" (${word.pos}): ________ .`,
    sentenceZh: exampleZh || `提示词义：${word.meaningZh}`,
  };
}

function isSinglePracticeableWord(w: VocabularyWord): boolean {
  const trimmed = w.word.trim();
  // Prefer single alphabetical words or clean hyphenated words for fast fill-in-the-blank
  return /^[A-Za-z][A-Za-z'-]{1,18}$/.test(trimmed);
}

/**
 * Uses spacedRepetition signals and vocabProgress to select high-priority words
 * (hard words, wrong-count words, due reviews, unmastered words) for a 5-question
 * daily fill-in-the-blank challenge.
 */
export function buildDailyVocabChallenge(
  vocabulary: VocabularyWord[],
  vocabProgress: Record<string, VocabProgressRecord>,
  currentBookId: BookId,
  count = 5,
  batchOffset = 0,
  now = Date.now(),
): DailyVocabChallengeItem[] {
  const candidates = vocabulary.filter(isSinglePracticeableWord);
  if (candidates.length === 0) return [];

  interface ScoredCandidate {
    word: VocabularyWord;
    priority: number;
    tag: VocabChallengeTag;
    wrongCount: number;
    masteryLevel: number;
  }

  const scored: ScoredCandidate[] = [];

  for (const word of candidates) {
    const rec = vocabProgress[word.id];
    const inCurrentBook = word.bookId === currentBookId;

    if (rec && (rec.isHardWord || (rec.wrongCount > 0 && rec.masteryLevel < 4))) {
      scored.push({
        word,
        priority: 1000 + (rec.isHardWord ? 200 : 0) + rec.wrongCount * 30 - rec.masteryLevel * 10 + (inCurrentBook ? 15 : 0),
        tag: '高频易错',
        wrongCount: rec.wrongCount,
        masteryLevel: rec.masteryLevel,
      });
    } else if (rec && isWordDueForReview(rec, now)) {
      scored.push({
        word,
        priority: 700 + (4 - rec.masteryLevel) * 20 + (inCurrentBook ? 15 : 0),
        tag: '到期复习',
        wrongCount: rec.wrongCount,
        masteryLevel: rec.masteryLevel,
      });
    } else if (rec && rec.masteryLevel < 4) {
      scored.push({
        word,
        priority: 500 + (4 - rec.masteryLevel) * 20 + (inCurrentBook ? 15 : 0),
        tag: '尚未掌握',
        wrongCount: rec.wrongCount,
        masteryLevel: rec.masteryLevel,
      });
    } else if (!rec) {
      // Unlearned words: prefer current book with richer example sentences
      const hasMatchingExample =
        Boolean(word.exampleEn) &&
        new RegExp(`\\b${escapeRegExp(word.word.trim())}\\b`, 'i').test(word.exampleEn);
      scored.push({
        word,
        priority: (inCurrentBook ? 300 : 100) + (hasMatchingExample ? 40 : 0),
        tag: '同步核心词',
        wrongCount: 0,
        masteryLevel: 0,
      });
    }
  }

  // If almost everything is mastered, allow reviewing mastered words as fallback
  if (scored.length < count) {
    for (const word of candidates) {
      if (scored.some((s) => s.word.id === word.id)) continue;
      const rec = vocabProgress[word.id];
      scored.push({
        word,
        priority: 50,
        tag: '尚未掌握',
        wrongCount: rec?.wrongCount ?? 0,
        masteryLevel: rec?.masteryLevel ?? 0,
      });
      if (scored.length >= count * 2) break;
    }
  }

  scored.sort((a, b) => b.priority - a.priority || a.word.id.localeCompare(b.word.id));

  // Support rotating batches ("换一组 5 题") while keeping top priority pool
  const poolSize = Math.min(scored.length, Math.max(count, count * 6));
  const pool = scored.slice(0, poolSize);
  const startIndex = pool.length > count ? (batchOffset * count) % pool.length : 0;

  const picked: ScoredCandidate[] = [];
  for (let i = 0; i < Math.min(count, pool.length); i++) {
    picked.push(pool[(startIndex + i) % pool.length]);
  }

  return picked.map((entry, idx) => {
    const { sentenceWithBlank, sentenceZh } = buildBlankedSentence(entry.word);
    return {
      id: `vch-${entry.word.id}-${batchOffset}-${idx}`,
      wordId: entry.word.id,
      expectedWord: entry.word.word.trim(),
      displayPos: entry.word.pos,
      meaningZh: entry.word.meaningZh,
      ipa: entry.word.ipaUs || entry.word.ipa,
      sentenceWithBlank,
      sentenceZh,
      hintMask: buildHintMask(entry.word.word),
      tag: entry.tag,
      wrongCount: entry.wrongCount,
      masteryLevel: entry.masteryLevel,
    };
  });
}

export function gradeVocabChallengeAnswer(expectedWord: string, userInput: string): boolean {
  const norm = (s: string) => s.trim().toLowerCase().replace(/[’‘]/g, "'");
  const cleanUser = norm(userInput);
  if (!cleanUser) return false;
  return cleanUser === norm(expectedWord);
}
