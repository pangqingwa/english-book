import type { VocabProgressRecord } from '../types/learning';
import { getDateKey } from './storage';

export interface DailyVocabMasteryPoint {
  dateKey: string;
  label: string;
  shortLabel: string;
  isToday: boolean;
  cumulativeMastered: number;
  cumulativeLearned: number;
  newMastered: number;
  newLearned: number;
  reviewedCount: number;
}

export interface VocabMasteryTrendSummary {
  currentMastered: number;
  currentLearned: number;
  weekMasteredGain: number;
  weekLearnedGain: number;
  peakDailyNew: number;
  activeDays: number;
}

export interface VocabMasteryTrendData {
  points: DailyVocabMasteryPoint[];
  summary: VocabMasteryTrendSummary;
}

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function endOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).getTime();
}

function shiftLocalDay(baseDate: Date, deltaDays: number): Date {
  return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + deltaDays);
}

/**
 * Builds a deterministic 7-day vocabulary memory & mastery progression dataset
 * from real VocabProgressRecord timestamps so D3 line charts reflect daily growth.
 */
export function buildLast7DaysVocabMasteryTrend(
  vocabProgress: Record<string, VocabProgressRecord>,
  today = Date.now(),
): VocabMasteryTrendData {
  const baseDate = new Date(today);
  const days = Array.from({ length: 7 }, (_, idx) => {
    const delta = idx - 6;
    const d = shiftLocalDay(baseDate, delta);
    return {
      dateKey: getDateKey(d.getTime()),
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      shortLabel: delta === 0 ? '今日' : WEEKDAY_LABELS[d.getDay()],
      isToday: delta === 0,
      startMs: startOfLocalDay(d),
      endMs: endOfLocalDay(d),
    };
  });

  const records = Object.values(vocabProgress);
  const windowStartKey = days[0].dateKey;
  const dayIndexByKey = new Map(days.map((d, idx) => [d.dateKey, idx]));

  let baselineMastered = 0;
  let baselineLearned = 0;

  const dailyNewMastered = new Array<number>(7).fill(0);
  const dailyNewLearned = new Array<number>(7).fill(0);
  const dailyReviewed = new Array<number>(7).fill(0);

  for (const rec of records) {
    if (!rec) continue;

    // Track review activity date
    if (rec.reviewCount > 0 && rec.lastReviewedAt > 0) {
      const reviewKey = getDateKey(rec.lastReviewedAt);
      const revIdx = dayIndexByKey.get(reviewKey);
      if (revIdx !== undefined) {
        dailyReviewed[revIdx] += 1;
      }
    }

    // Track learned / consolidating words (masteryLevel >= 1)
    if (rec.masteryLevel >= 1) {
      const learnedTs = rec.firstLearnedAt || rec.lastReviewedAt;
      if (learnedTs > 0) {
        const learnedKey = getDateKey(learnedTs);
        if (learnedKey < windowStartKey) {
          baselineLearned += 1;
        } else {
          const idx = dayIndexByKey.get(learnedKey);
          if (idx !== undefined) {
            dailyNewLearned[idx] += 1;
          }
        }
      }
    }

    // Track mastered words (masteryLevel >= 4)
    if (rec.masteryLevel >= 4) {
      const masteredTs = rec.masteredAt ?? rec.lastReviewedAt ?? rec.firstLearnedAt;
      if (masteredTs > 0) {
        const masteredKey = getDateKey(masteredTs);
        if (masteredKey < windowStartKey) {
          baselineMastered += 1;
        } else {
          const idx = dayIndexByKey.get(masteredKey);
          if (idx !== undefined) {
            dailyNewMastered[idx] += 1;
          }
        }
      }
    }
  }

  let runningMastered = baselineMastered;
  let runningLearned = baselineLearned;
  let weekMasteredGain = 0;
  let weekLearnedGain = 0;
  let peakDailyNew = 0;
  let activeDays = 0;

  const points: DailyVocabMasteryPoint[] = days.map((day, idx) => {
    const newMastered = dailyNewMastered[idx];
    const newLearned = dailyNewLearned[idx];
    const reviewedCount = dailyReviewed[idx];

    runningMastered += newMastered;
    runningLearned += newLearned;
    weekMasteredGain += newMastered;
    weekLearnedGain += newLearned;

    const dayActivity = Math.max(newMastered, newLearned);
    if (dayActivity > peakDailyNew) peakDailyNew = dayActivity;
    if (newMastered > 0 || newLearned > 0 || reviewedCount > 0) activeDays += 1;

    return {
      dateKey: day.dateKey,
      label: day.label,
      shortLabel: day.shortLabel,
      isToday: day.isToday,
      cumulativeMastered: runningMastered,
      cumulativeLearned: runningLearned,
      newMastered,
      newLearned,
      reviewedCount,
    };
  });

  const last = points[points.length - 1];

  return {
    points,
    summary: {
      currentMastered: last?.cumulativeMastered ?? 0,
      currentLearned: last?.cumulativeLearned ?? 0,
      weekMasteredGain,
      weekLearnedGain,
      peakDailyNew,
      activeDays,
    },
  };
}
