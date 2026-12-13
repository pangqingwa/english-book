import test from 'node:test';
import assert from 'node:assert/strict';
import { getBaseBundle } from './curriculumData';
import { buildSmartReviewRecommendations } from './smartReviewRecommender';
import type { KnowledgeMasteryRecord } from '../engine/knowledgeMastery';

const bundle = getBaseBundle();
const NOW = new Date('2026-12-08T12:00:00Z').getTime();

test('buildSmartReviewRecommendations prioritizes not_mastered knowledge points and wrong/due words in top 10', () => {
  const knowledgeMastery: Record<string, KnowledgeMasteryRecord> = {
    'g-present-continuous': {
      knowledgeId: 'g-present-continuous',
      masteryScore: 22,
      status: 'not_mastered',
      stabilityDays: 1,
      easeFactor: 2.0,
      attemptCount: 3,
      correctCount: 0,
      wrongCount: 3,
      consecutiveCorrect: 0,
      consecutiveWrong: 3,
      lastPracticedAt: NOW - 3 * 24 * 3600 * 1000,
      nextReviewAt: NOW - 24 * 3600 * 1000,
      recentHistory: [],
      updatedAt: NOW - 3 * 24 * 3600 * 1000,
    },
    'g-passive-voice': {
      knowledgeId: 'g-passive-voice',
      masteryScore: 58,
      status: 'vague',
      stabilityDays: 2,
      easeFactor: 2.3,
      attemptCount: 2,
      correctCount: 1,
      wrongCount: 1,
      consecutiveCorrect: 1,
      consecutiveWrong: 0,
      lastPracticedAt: NOW - 2 * 24 * 3600 * 1000,
      nextReviewAt: NOW - 3600 * 1000,
      recentHistory: [],
      updatedAt: NOW - 2 * 24 * 3600 * 1000,
    },
  };

  const w1 = bundle.vocabulary[0];
  const w2 = bundle.vocabulary[1];

  const summary = buildSmartReviewRecommendations({
    grammar: bundle.grammar,
    units: bundle.units,
    vocabulary: bundle.vocabulary,
    vocabProgress: {
      [w1.id]: {
        wordId: w1.id,
        firstLearnedAt: NOW - 5 * 86400000,
        lastReviewedAt: NOW - 3 * 86400000,
        nextReviewAt: NOW - 86400000,
        intervalDays: 1,
        reviewCount: 3,
        correctCount: 1,
        wrongCount: 3,
        masteryLevel: 1,
        isFavorite: false,
        isHardWord: true,
      },
      [w2.id]: {
        wordId: w2.id,
        firstLearnedAt: NOW - 4 * 86400000,
        lastReviewedAt: NOW - 2 * 86400000,
        nextReviewAt: NOW - 3600000,
        intervalDays: 2,
        reviewCount: 2,
        correctCount: 2,
        wrongCount: 0,
        masteryLevel: 3,
        isFavorite: false,
        isHardWord: false,
      },
    },
    mistakes: [],
    completedGrammarIds: [],
    unitProgress: {},
    knowledgeMastery,
    currentBookId: '7a',
    limit: 10,
    now: NOW,
  });

  assert.equal(summary.items.length, 10);
  assert.equal(summary.hasPersonalizedData, true);
  assert.ok(summary.criticalCount >= 2);

  const topIds = summary.items.slice(0, 4).map((i) => i.id);
  assert.ok(topIds.includes('kp:g-present-continuous'));
  assert.ok(topIds.includes(`vocab:${w1.id}`));

  const pcItem = summary.items.find((i) => i.id === 'kp:g-present-continuous');
  assert.equal(pcItem?.targetSection, 'grammar');
  assert.equal(pcItem?.grammarId, 'g-present-continuous');

  const w1Item = summary.items.find((i) => i.id === `vocab:${w1.id}`);
  assert.equal(w1Item?.targetSection, 'vocabulary');
  assert.equal(w1Item?.wordId, w1.id);
});

test('buildSmartReviewRecommendations provides balanced cold-start 10 recommendations when no mastery data exists yet', () => {
  const summary = buildSmartReviewRecommendations({
    grammar: bundle.grammar,
    units: bundle.units,
    vocabulary: bundle.vocabulary,
    vocabProgress: {},
    mistakes: [],
    completedGrammarIds: [],
    unitProgress: {},
    knowledgeMastery: {},
    currentBookId: '7a',
    limit: 10,
    now: NOW,
  });

  assert.equal(summary.items.length, 10);
  assert.equal(summary.hasPersonalizedData, false);
  assert.equal(summary.knowledgeCount, 5);
  assert.equal(summary.vocabularyCount, 5);
});
