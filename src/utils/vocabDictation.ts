import type { VocabularyWord } from '../types/learning';

export interface DictationEvaluationResult {
  isCorrect: boolean;
  normalizedInput: string;
  normalizedTarget: string;
  matchedPrefixChars: number;
  targetLength: number;
  letterDiff: DictationLetterDiffItem[];
}

export interface DictationLetterDiffItem {
  targetChar: string;
  inputChar: string;
  status: 'match' | 'wrong' | 'missing' | 'extra';
}

export interface DictationAttemptRecord {
  wordId: string;
  word: string;
  input: string;
  isCorrect: boolean;
}

export interface DictationSessionSummary {
  total: number;
  correctCount: number;
  wrongCount: number;
  accuracyPct: number;
  wrongWordIds: string[];
}

export function normalizeDictationWord(raw: string): string {
  return raw
    .trim()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Computes optimal character-level alignment between user's spelling input
 * and the target word so subtle typos (missing letters, swapped letters, extra chars)
 * are highlighted clearly on instant check.
 */
export function diffDictationLetters(
  input: string,
  targetWord: string,
): DictationLetterDiffItem[] {
  const a = normalizeDictationWord(targetWord);
  const b = normalizeDictationWord(input);
  const n = a.length;
  const m = b.length;

  if (n === 0 && m === 0) return [];

  // DP edit-distance matrix
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) dp[i][0] = i;
  for (let j = 0; j <= m; j++) dp[0][j] = j;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const subCost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j - 1] + subCost, // match or replace
        dp[i - 1][j] + 1,           // missing in user's input
        dp[i][j - 1] + 1,           // extra in user's input
      );
    }
  }

  const aligned: DictationLetterDiffItem[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const subCost = a[i - 1] === b[j - 1] ? 0 : 1;
      if (dp[i][j] === dp[i - 1][j - 1] + subCost) {
        aligned.push({
          targetChar: a[i - 1],
          inputChar: b[j - 1],
          status: subCost === 0 ? 'match' : 'wrong',
        });
        i -= 1;
        j -= 1;
        continue;
      }
    }
    if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      aligned.push({
        targetChar: a[i - 1],
        inputChar: '',
        status: 'missing',
      });
      i -= 1;
    } else if (j > 0) {
      aligned.push({
        targetChar: '',
        inputChar: b[j - 1],
        status: 'extra',
      });
      j -= 1;
    }
  }

  return aligned.reverse();
}

export function evaluateDictationAnswer(input: string, targetWord: string): DictationEvaluationResult {
  const normalizedInput = normalizeDictationWord(input);
  const normalizedTarget = normalizeDictationWord(targetWord);

  let matchedPrefixChars = 0;
  const maxCheck = Math.min(normalizedInput.length, normalizedTarget.length);
  for (let i = 0; i < maxCheck; i++) {
    if (normalizedInput[i] === normalizedTarget[i]) {
      matchedPrefixChars += 1;
    } else {
      break;
    }
  }

  return {
    isCorrect: normalizedTarget.length > 0 && normalizedInput === normalizedTarget,
    normalizedInput,
    normalizedTarget,
    matchedPrefixChars,
    targetLength: normalizedTarget.length,
    letterDiff: diffDictationLetters(normalizedInput, normalizedTarget),
  };
}

/**
 * Formats an English word into a TTS-friendly letter-by-letter spelling cue
 * for screen-free audio verification (e.g., "apple. a, p, p, l, e").
 */
export function formatSpokenLetterSpelling(word: string): string {
  const clean = normalizeDictationWord(word);
  if (!clean) return '';
  const letters = clean
    .split('')
    .map((ch) => (ch === ' ' ? 'space' : ch === '-' ? 'hyphen' : ch))
    .join(', ');
  return `${clean}. ${letters}.`;
}

export function summarizeDictationSession(
  attempts: readonly DictationAttemptRecord[],
): DictationSessionSummary {
  const total = attempts.length;
  let correctCount = 0;
  const wrongWordIds: string[] = [];

  for (const item of attempts) {
    if (item.isCorrect) {
      correctCount += 1;
    } else if (!wrongWordIds.includes(item.wordId)) {
      wrongWordIds.push(item.wordId);
    }
  }

  const wrongCount = total - correctCount;
  const accuracyPct = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  return {
    total,
    correctCount,
    wrongCount,
    accuracyPct,
    wrongWordIds,
  };
}

export function buildDictationQueue(
  words: readonly VocabularyWord[],
  limit: number,
): VocabularyWord[] {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  return words.slice(0, safeLimit);
}

export function estimateSpeechDurationMs(text: string, rate: number): number {
  const safeRate = Math.max(0.5, Math.min(1.5, rate || 0.95));
  const baseMs = Math.max(1100, text.trim().length * 130 + 600);
  return Math.round(baseMs / safeRate);
}
