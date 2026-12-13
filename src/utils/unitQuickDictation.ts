import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import {
  evaluateDictationAnswer,
  type DictationLetterDiffItem,
} from './vocabDictation';

export type QuickDictationDirection = 'zh_to_en' | 'en_to_zh';
export type QuickDictationDeckScope = 'all' | 'due_or_hard';

export interface QuickDictationEvaluation {
  direction: QuickDictationDirection;
  isCorrect: boolean;
  score: number;
  matchQuality: 'exact' | 'close' | 'wrong' | 'empty';
  feedbackLabel: string;
  matchedGloss: string | null;
  acceptedGlosses: string[];
  letterDiff?: DictationLetterDiffItem[];
  normalizedInput: string;
  normalizedTarget: string;
}

export interface QuickDictationAttemptRecord {
  wordId: string;
  direction: QuickDictationDirection;
  input: string;
  isCorrect: boolean;
  score: number;
}

export interface QuickDictationSummary {
  total: number;
  correctCount: number;
  wrongCount: number;
  totalScore: number;
  maxScore: number;
  averageScore: number;
  accuracyPct: number;
  currentStreak: number;
  bestStreak: number;
}

const POS_PREFIX_REGEX =
  /^(?:[a-z]+\.\s*)+(?:&\s*[a-z]+\.\s*)*/i;

function normalizeChineseText(raw: string): string {
  return raw
    .trim()
    .replace(POS_PREFIX_REGEX, '')
    .replace(/[（(][^（）()]*[）)]/g, '')
    .replace(/[\s，,、；;。.!！?？:：'"“”‘’~～·…—\-/\\]+/g, '')
    .toLowerCase();
}

export function extractChineseGlossTokens(meaningZh: string): string[] {
  const withoutParens = (meaningZh ?? '')
    .replace(/[（(][^（）()]*[）)]/g, ' ')
    .replace(POS_PREFIX_REGEX, '');

  const rawParts = withoutParens
    .split(/[；;，,、/\n]+/)
    .map((part) => normalizeChineseText(part))
    .filter((part) => part.length > 0);

  const tokens = new Set<string>();
  for (const part of rawParts) {
    tokens.add(part);
    // For adjective/adverb glosses like "美丽的" or "安静地", allow core root "美丽" / "安静"
    if (part.length >= 3 && (part.endsWith('的') || part.endsWith('地'))) {
      tokens.add(part.slice(0, -1));
    }
  }

  return Array.from(tokens);
}

export function evaluateChineseTranslation(
  input: string,
  meaningZh: string,
): Omit<QuickDictationEvaluation, 'direction' | 'letterDiff'> {
  const normalizedInput = normalizeChineseText(input);
  const acceptedGlosses = extractChineseGlossTokens(meaningZh);
  const normalizedTarget = acceptedGlosses[0] ?? normalizeChineseText(meaningZh);

  if (!normalizedInput) {
    return {
      isCorrect: false,
      score: 0,
      matchQuality: 'empty',
      feedbackLabel: '请先输入中文释义再提交评分',
      matchedGloss: null,
      acceptedGlosses,
      normalizedInput,
      normalizedTarget,
    };
  }

  // 1. Exact match against any gloss token
  for (const gloss of acceptedGlosses) {
    if (normalizedInput === gloss) {
      return {
        isCorrect: true,
        score: 100,
        matchQuality: 'exact',
        feedbackLabel: '译义精准 · +100 分',
        matchedGloss: gloss,
        acceptedGlosses,
        normalizedInput,
        normalizedTarget,
      };
    }
  }

  // 2. Clean containment match (avoid false positives on 1-char particles)
  for (const gloss of acceptedGlosses) {
    if (
      (normalizedInput.length >= 2 && gloss.includes(normalizedInput)) ||
      (gloss.length >= 2 && normalizedInput.includes(gloss))
    ) {
      return {
        isCorrect: true,
        score: 90,
        matchQuality: 'close',
        feedbackLabel: '译义准确 · +90 分',
        matchedGloss: gloss,
        acceptedGlosses,
        normalizedInput,
        normalizedTarget,
      };
    }
  }

  // 3. Character overlap ratio check (>= 65% overlap on >= 2 chars)
  if (normalizedInput.length >= 2) {
    const inputChars = new Set(normalizedInput.split(''));
    let bestOverlapRatio = 0;
    let bestGloss: string | null = null;

    for (const gloss of acceptedGlosses) {
      if (gloss.length < 2) continue;
      const glossChars = Array.from(new Set(gloss.split('')));
      let shared = 0;
      for (const ch of glossChars) {
        if (inputChars.has(ch)) shared += 1;
      }
      const denom = Math.max(glossChars.length, inputChars.size);
      const ratio = denom > 0 ? shared / denom : 0;
      if (ratio > bestOverlapRatio) {
        bestOverlapRatio = ratio;
        bestGloss = gloss;
      }
    }

    if (bestOverlapRatio >= 0.65 && bestGloss) {
      return {
        isCorrect: true,
        score: 80,
        matchQuality: 'close',
        feedbackLabel: '基本正确 · +80 分',
        matchedGloss: bestGloss,
        acceptedGlosses,
        normalizedInput,
        normalizedTarget,
      };
    }
  }

  return {
    isCorrect: false,
    score: 0,
    matchQuality: 'wrong',
    feedbackLabel: '释义不匹配 · 0 分',
    matchedGloss: null,
    acceptedGlosses,
    normalizedInput,
    normalizedTarget,
  };
}

export function evaluateUnitFlashcardAnswer(
  direction: QuickDictationDirection,
  input: string,
  word: Pick<VocabularyWord, 'word' | 'meaningZh'>,
): QuickDictationEvaluation {
  if (direction === 'zh_to_en') {
    const trimmed = input.trim();
    const res = evaluateDictationAnswer(input, word.word);
    if (!trimmed) {
      return {
        direction,
        isCorrect: false,
        score: 0,
        matchQuality: 'empty',
        feedbackLabel: '请先输入英文拼写再提交评分',
        matchedGloss: null,
        acceptedGlosses: [word.word],
        letterDiff: res.letterDiff,
        normalizedInput: res.normalizedInput,
        normalizedTarget: res.normalizedTarget,
      };
    }

    const wrongSteps = res.letterDiff.filter((item) => item.status !== 'match').length;
    const isNearMiss = !res.isCorrect && res.targetLength >= 4 && wrongSteps <= 1;

    return {
      direction,
      isCorrect: res.isCorrect,
      score: res.isCorrect ? 100 : 0,
      matchQuality: res.isCorrect ? 'exact' : isNearMiss ? 'close' : 'wrong',
      feedbackLabel: res.isCorrect
        ? '拼写完全正确 · +100 分'
        : isNearMiss
          ? '差 1 个字母就对了 · 0 分'
          : '拼写有误 · 请对照下方字母提示',
      matchedGloss: res.isCorrect ? word.word : null,
      acceptedGlosses: [word.word],
      letterDiff: res.letterDiff,
      normalizedInput: res.normalizedInput,
      normalizedTarget: res.normalizedTarget,
    };
  }

  const zhResult = evaluateChineseTranslation(input, word.meaningZh);
  return {
    direction,
    ...zhResult,
  };
}

export function buildUnitDictationDeck(
  unitWords: readonly VocabularyWord[],
  vocabProgress: Record<string, VocabProgressRecord>,
  scope: QuickDictationDeckScope,
  now = Date.now(),
): { words: VocabularyWord[]; usedFallbackAll: boolean } {
  if (unitWords.length === 0) {
    return { words: [], usedFallbackAll: false };
  }

  if (scope === 'all') {
    return { words: [...unitWords], usedFallbackAll: false };
  }

  const priorityWords = unitWords.filter((w) => {
    const prog = vocabProgress[w.id];
    if (!prog) return true;
    return prog.isHardWord || prog.wrongCount > 0 || prog.nextReviewAt <= now || prog.masteryLevel < 2;
  });

  if (priorityWords.length === 0) {
    return { words: [...unitWords], usedFallbackAll: true };
  }

  return { words: priorityWords, usedFallbackAll: false };
}

export function summarizeUnitQuickDictation(
  attempts: readonly QuickDictationAttemptRecord[],
): QuickDictationSummary {
  const total = attempts.length;
  let correctCount = 0;
  let totalScore = 0;
  let currentStreak = 0;
  let bestStreak = 0;

  for (const item of attempts) {
    totalScore += item.score;
    if (item.isCorrect) {
      correctCount += 1;
      currentStreak += 1;
      if (currentStreak > bestStreak) bestStreak = currentStreak;
    } else {
      currentStreak = 0;
    }
  }

  const maxScore = total * 100;
  return {
    total,
    correctCount,
    wrongCount: total - correctCount,
    totalScore,
    maxScore,
    averageScore: total > 0 ? Math.round(totalScore / total) : 0,
    accuracyPct: total > 0 ? Math.round((correctCount / total) * 100) : 0,
    currentStreak,
    bestStreak,
  };
}
