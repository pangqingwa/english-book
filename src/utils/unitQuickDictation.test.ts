import test from 'node:test';
import assert from 'node:assert/strict';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import {
  buildUnitDictationDeck,
  evaluateChineseTranslation,
  evaluateUnitFlashcardAnswer,
  extractChineseGlossTokens,
  summarizeUnitQuickDictation,
} from './unitQuickDictation';

const sampleWords: VocabularyWord[] = [
  {
    id: 'w-1',
    word: 'conversation',
    ipa: '/ˌkɒnvəˈseɪʃn/',
    pos: 'n.',
    meaningZh: '交谈；谈话',
    bookId: '7a',
    unitId: '7a-u1',
    topic: '问候与交友',
    exampleEn: 'Let us start a conversation.',
    exampleZh: '让我们开始一段对话。',
    source: '教材原文',
  },
  {
    id: 'w-2',
    word: 'beautiful',
    ipa: '/ˈbjuːtɪfl/',
    pos: 'adj.',
    meaningZh: '漂亮的；美丽的（形容景或人）',
    bookId: '7a',
    unitId: '7a-u1',
    topic: '描述',
    exampleEn: 'The garden is beautiful.',
    exampleZh: '这个花园很美。',
    source: '教材原文',
  },
];

test('extractChineseGlossTokens strips parenthetical notes, POS prefixes, and splits separators', () => {
  const tokens = extractChineseGlossTokens('adj. 漂亮的；美丽的（形容景或人）');
  assert.ok(tokens.includes('漂亮的'));
  assert.ok(tokens.includes('漂亮'));
  assert.ok(tokens.includes('美丽的'));
  assert.ok(tokens.includes('美丽'));
});

test('evaluateUnitFlashcardAnswer grades zh_to_en spelling accurately and exposes letterDiff', () => {
  const exact = evaluateUnitFlashcardAnswer('zh_to_en', 'Conversation ', sampleWords[0]);
  assert.equal(exact.isCorrect, true);
  assert.equal(exact.score, 100);
  assert.equal(exact.matchQuality, 'exact');

  const nearMiss = evaluateUnitFlashcardAnswer('zh_to_en', 'conversaton', sampleWords[0]);
  assert.equal(nearMiss.isCorrect, false);
  assert.equal(nearMiss.score, 0);
  assert.equal(nearMiss.matchQuality, 'close');
  assert.ok(Array.isArray(nearMiss.letterDiff));
  assert.ok(nearMiss.letterDiff!.some((d) => d.status === 'missing' && d.targetChar === 'i'));

  const empty = evaluateUnitFlashcardAnswer('zh_to_en', '   ', sampleWords[0]);
  assert.equal(empty.matchQuality, 'empty');
  assert.equal(empty.score, 0);
});

test('evaluateChineseTranslation supports exact match, stripped root, substring, overlap, and rejects wrong input', () => {
  const exact = evaluateChineseTranslation('谈话', sampleWords[0].meaningZh);
  assert.equal(exact.isCorrect, true);
  assert.equal(exact.score, 100);

  const rootMatch = evaluateChineseTranslation('美丽', sampleWords[1].meaningZh);
  assert.equal(rootMatch.isCorrect, true);
  assert.equal(rootMatch.score, 100);

  const partialPhrase = evaluateChineseTranslation('进行交谈', sampleWords[0].meaningZh);
  assert.equal(partialPhrase.isCorrect, true);
  assert.ok(partialPhrase.score >= 80);

  const wrong = evaluateChineseTranslation('跑步', sampleWords[0].meaningZh);
  assert.equal(wrong.isCorrect, false);
  assert.equal(wrong.score, 0);
});

test('buildUnitDictationDeck filters due/hard words and safely falls back when all mastered', () => {
  const now = 100000;
  const progress: Record<string, VocabProgressRecord> = {
    'w-1': {
      wordId: 'w-1',
      firstLearnedAt: 1,
      lastReviewedAt: 100,
      nextReviewAt: 999999999,
      intervalDays: 15,
      reviewCount: 5,
      correctCount: 5,
      wrongCount: 0,
      masteryLevel: 4,
      isFavorite: false,
      isHardWord: false,
    },
    'w-2': {
      wordId: 'w-2',
      firstLearnedAt: 1,
      lastReviewedAt: 100,
      nextReviewAt: 500,
      intervalDays: 1,
      reviewCount: 1,
      correctCount: 0,
      wrongCount: 1,
      masteryLevel: 0,
      isFavorite: false,
      isHardWord: true,
    },
  };

  const dueOnly = buildUnitDictationDeck(sampleWords, progress, 'due_or_hard', now);
  assert.equal(dueOnly.usedFallbackAll, false);
  assert.deepEqual(
    dueOnly.words.map((w) => w.id),
    ['w-2'],
  );

  // When w-2 is also mastered and not due
  const allMasteredProgress: Record<string, VocabProgressRecord> = {
    ...progress,
    'w-2': { ...progress['w-1'], wordId: 'w-2' },
  };
  const fallback = buildUnitDictationDeck(sampleWords, allMasteredProgress, 'due_or_hard', now);
  assert.equal(fallback.usedFallbackAll, true);
  assert.equal(fallback.words.length, 2);
});

test('summarizeUnitQuickDictation computes totals, averages, accuracy, and streaks', () => {
  const summary = summarizeUnitQuickDictation([
    { wordId: 'w-1', direction: 'zh_to_en', input: 'conversation', isCorrect: true, score: 100 },
    { wordId: 'w-2', direction: 'en_to_zh', input: '漂亮', isCorrect: true, score: 100 },
    { wordId: 'w-1', direction: 'en_to_zh', input: 'wrong', isCorrect: false, score: 0 },
    { wordId: 'w-2', direction: 'zh_to_en', input: 'beautiful', isCorrect: true, score: 100 },
  ]);

  assert.equal(summary.total, 4);
  assert.equal(summary.correctCount, 3);
  assert.equal(summary.wrongCount, 1);
  assert.equal(summary.totalScore, 300);
  assert.equal(summary.maxScore, 400);
  assert.equal(summary.averageScore, 75);
  assert.equal(summary.accuracyPct, 75);
  assert.equal(summary.currentStreak, 1);
  assert.equal(summary.bestStreak, 2);
});
