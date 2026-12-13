import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSixDimensionMastery } from './skillRadarMetrics';

test('computeSixDimensionMastery returns 0 baseline across all 6 dimensions when empty', () => {
  const result = computeSixDimensionMastery({});
  assert.equal(result.dimensions.length, 6);
  assert.deepEqual(
    result.dimensions.map((d) => d.label),
    ['听力', '口语', '阅读', '写作', '词汇', '语法'],
  );
  assert.equal(result.hasAnyActivity, false);
  assert.equal(result.overallScore, 0);
  assert.equal(result.activeDimensionsCount, 0);
  assert.equal(result.strongestDimension, null);
  for (const dim of result.dimensions) {
    assert.equal(dim.score, 0);
    assert.equal(dim.statusLabel, '待开启');
  }
});

test('computeSixDimensionMastery computes real 0-100 scores across all 6 skills and ranks strongest/focus', () => {
  const now = 1_700_000_000_000;
  const result = computeSixDimensionMastery({
    now,
    completedListeningIds: ['l1', 'l2', 'l3', 'l4'],
    totalListenings: 12,
    practicedPhonemeIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'],
    totalPhonemes: 48,
    pronunciationScores: [
      {
        id: 'ps1',
        targetType: 'sentence',
        targetLabel: 'Hello',
        spokenText: 'Hello',
        score: 92,
        feedbackZh: '很好',
        timestamp: now,
        dateKey: '2026-12-12',
      },
    ],
    completedReadingIds: ['r1', 'r2'],
    totalReadings: 10,
    savedWritings: {
      w1: {
        text: 'Last weekend I went to the library with my best friend and we read an interesting book about nature and science together for two hours and learned a lot of useful knowledge from it.',
        updatedAt: now,
      },
    },
    totalWritingPrompts: 5,
    vocabProgress: {
      v1: {
        wordId: 'v1',
        firstLearnedAt: now - 1000,
        lastReviewedAt: now,
        nextReviewAt: now + 86400000,
        intervalDays: 7,
        reviewCount: 4,
        correctCount: 8,
        wrongCount: 0,
        masteryLevel: 5,
        isFavorite: true,
        isHardWord: false,
      },
      v2: {
        wordId: 'v2',
        firstLearnedAt: now - 1000,
        lastReviewedAt: now,
        nextReviewAt: now + 86400000,
        intervalDays: 3,
        reviewCount: 2,
        correctCount: 3,
        wrongCount: 1,
        masteryLevel: 4,
        isFavorite: false,
        isHardWord: false,
      },
    },
    totalVocabCount: 100,
    completedGrammarIds: ['g1'],
    totalGrammarCount: 18,
    quizAttempts: [
      {
        id: 'q1',
        mode: 'topic',
        title: '综合练',
        score: 85,
        totalPoints: 100,
        correctCount: 17,
        totalCount: 20,
        durationSec: 120,
        timestamp: now,
        moduleBreakdown: {
          listening: { correct: 4, total: 5 },
          reading: { correct: 5, total: 5 },
          vocabulary: { correct: 5, total: 5 },
          grammar: { correct: 3, total: 5 },
        },
      },
    ],
  });

  assert.equal(result.hasAnyActivity, true);
  assert.equal(result.activeDimensionsCount, 6);
  assert.ok(result.overallScore > 40 && result.overallScore <= 100);

  const byId = new Map(result.dimensions.map((d) => [d.id, d]));
  assert.ok(byId.get('speaking')!.score >= 65);
  assert.ok(byId.get('reading')!.score >= 70);
  assert.ok(byId.get('vocabulary')!.score >= 60);
  assert.ok(byId.get('listening')!.score >= 55);
  assert.ok(byId.get('writing')!.score >= 45);
  assert.ok(byId.get('grammar')!.score >= 40);
  assert.ok(result.strongestDimension !== null);
  assert.ok(result.focusDimension !== null);
});

test('computeSixDimensionMastery lowers dimension score when unmastered mistakes exist', () => {
  const base = computeSixDimensionMastery({
    completedGrammarIds: ['g1', 'g2'],
    totalGrammarCount: 10,
    quizAttempts: [
      {
        id: 'q1',
        mode: 'topic',
        title: '语法',
        score: 80,
        totalPoints: 100,
        correctCount: 4,
        totalCount: 5,
        durationSec: 60,
        timestamp: 1000,
        moduleBreakdown: { grammar: { correct: 4, total: 5 } },
      },
    ],
  });

  const withMistakes = computeSixDimensionMastery({
    completedGrammarIds: ['g1', 'g2'],
    totalGrammarCount: 10,
    quizAttempts: [
      {
        id: 'q1',
        mode: 'topic',
        title: '语法',
        score: 80,
        totalPoints: 100,
        correctCount: 4,
        totalCount: 5,
        durationSec: 60,
        timestamp: 1000,
        moduleBreakdown: { grammar: { correct: 4, total: 5 } },
      },
    ],
    mistakes: [
      {
        id: 'm1',
        questionId: 'q1',
        prompt: 'p1',
        knowledgeId: 'g1',
        knowledgeLabel: '时态',
        module: 'grammar',
        correctAnswer: 'A',
        lastUserAnswer: 'B',
        wrongCount: 2,
        firstWrongAt: 900,
        lastWrongAt: 1000,
        mastered: false,
        isFavorite: false,
        explanationZh: 'exp',
      },
      {
        id: 'm2',
        questionId: 'q2',
        prompt: 'p2',
        knowledgeId: 'g2',
        knowledgeLabel: '从句',
        module: 'grammar',
        correctAnswer: 'A',
        lastUserAnswer: 'B',
        wrongCount: 1,
        firstWrongAt: 900,
        lastWrongAt: 1000,
        mastered: false,
        isFavorite: false,
        explanationZh: 'exp',
      },
    ],
  });

  const baseGrammar = base.dimensions.find((d) => d.id === 'grammar')!.score;
  const mistakeGrammar = withMistakes.dimensions.find((d) => d.id === 'grammar')!.score;
  assert.ok(mistakeGrammar < baseGrammar);
});

test('computeSixDimensionMastery resolves knowledgeMastery domain from knowledgeCatalog and applies retention decay', () => {
  const now = 1_700_000_000_000;
  const fresh = computeSixDimensionMastery({
    now,
    knowledgeCatalog: [
      { id: 'kp-read-main', domain: 'reading' },
      { id: 'kp-listen-detail', domain: 'listening' },
    ],
    knowledgeMastery: {
      'kp-read-main': {
        knowledgeId: 'kp-read-main',
        status: 'mastered',
        masteryScore: 92,
        stabilityDays: 10,
        easeFactor: 2.5,
        attemptCount: 3,
        correctCount: 3,
        wrongCount: 0,
        consecutiveCorrect: 3,
        consecutiveWrong: 0,
        recentHistory: [],
        lastPracticedAt: now,
        nextReviewAt: now + 10 * 86_400_000,
        updatedAt: now,
      },
      'kp-listen-detail': {
        knowledgeId: 'kp-listen-detail',
        status: 'vague',
        masteryScore: 60,
        stabilityDays: 2,
        easeFactor: 2.1,
        attemptCount: 2,
        correctCount: 1,
        wrongCount: 1,
        consecutiveCorrect: 0,
        consecutiveWrong: 1,
        recentHistory: [],
        lastPracticedAt: now - 6 * 86_400_000,
        nextReviewAt: now - 4 * 86_400_000,
        updatedAt: now - 6 * 86_400_000,
      },
    },
  });

  const reading = fresh.dimensions.find((d) => d.id === 'reading')!;
  const listening = fresh.dimensions.find((d) => d.id === 'listening')!;
  assert.equal(reading.hasActivity, true);
  assert.equal(listening.hasActivity, true);
  assert.ok(reading.score > listening.score);
  assert.ok(reading.score >= 55);
  assert.ok(listening.score > 0 && listening.score < 50);
});
