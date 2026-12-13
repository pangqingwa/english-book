import type { VocabProgressRecord, VocabularyWord } from '../types/learning';

export const REVIEW_INTERVAL_DAYS = [0, 1, 3, 7, 15, 30] as const;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function createInitialVocabProgress(wordId: string, now = Date.now()): VocabProgressRecord {
  return {
    wordId,
    firstLearnedAt: now,
    lastReviewedAt: now,
    nextReviewAt: now,
    intervalDays: 0,
    reviewCount: 0,
    correctCount: 0,
    wrongCount: 0,
    masteryLevel: 0,
    isFavorite: false,
    isHardWord: false,
  };
}

export function updateVocabProgress(
  existing: VocabProgressRecord | undefined,
  wordId: string,
  isCorrect: boolean,
  now = Date.now(),
): VocabProgressRecord {
  const base = existing ?? createInitialVocabProgress(wordId, now);
  const nextMastery = isCorrect
    ? (Math.min(5, base.masteryLevel + 1) as VocabProgressRecord['masteryLevel'])
    : (Math.max(0, base.masteryLevel - 1) as VocabProgressRecord['masteryLevel']);

  const intervalDays = isCorrect
    ? REVIEW_INTERVAL_DAYS[Math.min(REVIEW_INTERVAL_DAYS.length - 1, nextMastery)]
    : 1;

  const masteredAt =
    nextMastery >= 4
      ? (base.masteredAt ?? (base.masteryLevel >= 4 ? base.lastReviewedAt : now))
      : undefined;

  return {
    ...base,
    lastReviewedAt: now,
    nextReviewAt: now + intervalDays * MS_PER_DAY,
    masteredAt,
    intervalDays,
    reviewCount: base.reviewCount + 1,
    correctCount: base.correctCount + (isCorrect ? 1 : 0),
    wrongCount: base.wrongCount + (isCorrect ? 0 : 1),
    masteryLevel: nextMastery,
  };
}

export function isWordDueForReview(record: VocabProgressRecord | undefined, now = Date.now()): boolean {
  if (!record) return false;
  return record.reviewCount > 0 && record.masteryLevel < 5 && record.nextReviewAt <= now;
}

export function getMasteryLabel(level: number): string {
  if (level >= 4) return '已掌握';
  if (level >= 2) return '巩固中';
  if (level >= 1) return '初学';
  return '未学习';
}

export function summarizeVocabularyStats(
  words: VocabularyWord[],
  progressMap: Record<string, VocabProgressRecord>,
  now = Date.now(),
) {
  let masteredCount = 0;
  let dueReviewCount = 0;
  let learningCount = 0;
  let favoriteCount = 0;

  for (const w of words) {
    const rec = progressMap[w.id];
    if (!rec) continue;
    if (rec.isFavorite) favoriteCount += 1;
    if (rec.masteryLevel >= 4) {
      masteredCount += 1;
    } else if (rec.reviewCount > 0) {
      learningCount += 1;
    }
    if (isWordDueForReview(rec, now)) {
      dueReviewCount += 1;
    }
  }

  return {
    totalWords: words.length,
    masteredCount,
    dueReviewCount,
    learningCount,
    favoriteCount,
  };
}

export interface DueReviewWordItem {
  word: VocabularyWord;
  record: VocabProgressRecord;
  overdueMs: number;
  overdueHours: number;
}

export interface DueReviewSummary {
  dueWords: DueReviewWordItem[];
  dueCount: number;
  overdueMoreThan24hCount: number;
  upcomingIn24hCount: number;
  nextUpcomingAt: number | null;
}

/**
 * Computes immediately due review words and upcoming review schedule strictly from nextReviewAt.
 */
export function summarizeDueReviewWords(
  words: VocabularyWord[],
  progressMap: Record<string, VocabProgressRecord>,
  now = Date.now(),
): DueReviewSummary {
  const dueWords: DueReviewWordItem[] = [];
  let overdueMoreThan24hCount = 0;
  let upcomingIn24hCount = 0;
  let nextUpcomingAt: number | null = null;

  for (const word of words) {
    const record = progressMap[word.id];
    if (!record || record.reviewCount <= 0 || record.masteryLevel >= 5) continue;

    if (record.nextReviewAt <= now) {
      const overdueMs = Math.max(0, now - record.nextReviewAt);
      if (overdueMs >= MS_PER_DAY) {
        overdueMoreThan24hCount += 1;
      }
      dueWords.push({
        word,
        record,
        overdueMs,
        overdueHours: Math.floor(overdueMs / (60 * 60 * 1000)),
      });
    } else {
      if (record.nextReviewAt <= now + MS_PER_DAY) {
        upcomingIn24hCount += 1;
      }
      if (nextUpcomingAt === null || record.nextReviewAt < nextUpcomingAt) {
        nextUpcomingAt = record.nextReviewAt;
      }
    }
  }

  // Sort most overdue (earliest nextReviewAt) first; tie-break by wrongCount descending
  dueWords.sort((a, b) => {
    if (a.record.nextReviewAt !== b.record.nextReviewAt) {
      return a.record.nextReviewAt - b.record.nextReviewAt;
    }
    return b.record.wrongCount - a.record.wrongCount;
  });

  return {
    dueWords,
    dueCount: dueWords.length,
    overdueMoreThan24hCount,
    upcomingIn24hCount,
    nextUpcomingAt,
  };
}

export function formatOverdueDurationZh(overdueMs: number): string {
  const mins = Math.floor(overdueMs / (60 * 1000));
  if (mins < 60) return mins <= 1 ? '刚刚到期' : `已到期 ${mins} 分钟`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `已到期 ${hours} 小时`;
  const days = Math.floor(hours / 24);
  return `已逾期 ${days} 天`;
}

