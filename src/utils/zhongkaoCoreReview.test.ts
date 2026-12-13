import test from 'node:test';
import assert from 'node:assert/strict';
import { getBaseBundle, mergeImportedPayloads } from './curriculumData';
import {
  buildWordEliminationDeck,
  computeEliminationSummary,
  evaluateEliminationMatch,
} from './zhongkaoWordElimination';
import {
  buildFoundationTestQuestions,
  summarizeFoundationDiagnostics,
} from './zhongkaoFoundationTest';
import { gradeQuizAttempt } from './quizEngine';
import { defaultTextbookDataBridge } from '../core/content/textbookDataInterface';

const bundle = getBaseBundle();

test('Word Elimination deck deduplicates words/meanings, prioritizes weak words, and scores combos', () => {
  const targetWord = bundle.vocabulary[0];
  const deck = buildWordEliminationDeck({
    vocabulary: bundle.vocabulary,
    vocabProgress: {
      [targetWord.id]: {
        wordId: targetWord.id,
        firstLearnedAt: 1000,
        lastReviewedAt: 2000,
        nextReviewAt: 3000,
        intervalDays: 1,
        reviewCount: 3,
        correctCount: 0,
        wrongCount: 4,
        masteryLevel: 0,
        isFavorite: false,
        isHardWord: true,
      },
    },
    currentBookId: '7a',
    scope: 'weak_due',
    pairCount: 8,
    seed: 'test-seed-1',
    now: 5000,
  });

  assert.equal(deck.pairCount, 8);
  assert.equal(deck.englishTiles.length, 8);
  assert.equal(deck.meaningTiles.length, 8);
  assert.ok(deck.wordMap[targetWord.id], 'Weak/hard word should appear in weak_due deck');

  const hit = evaluateEliminationMatch(targetWord.id, targetWord.id, 1);
  assert.equal(hit.isMatch, true);
  assert.equal(hit.nextCombo, 2);
  assert.equal(hit.pointsEarned, 15);

  const miss = evaluateEliminationMatch(targetWord.id, bundle.vocabulary[1].id, 2);
  assert.equal(miss.isMatch, false);
  assert.equal(miss.nextCombo, 0);

  const summary = computeEliminationSummary({
    totalPairs: 8,
    matchedPairs: 8,
    wrongAttempts: 2,
    bestCombo: 5,
    elapsedSec: 42,
    wrongWordIds: [targetWord.id, targetWord.id],
    wordMap: deck.wordMap,
  });
  assert.equal(summary.accuracyPct, 80);
  assert.equal(summary.weakWords.length, 1);
  assert.equal(summary.weakWords[0].id, targetWord.id);
});

test('Foundation Test builds mixed, vocabulary, grammar, and spelling tests and grades cleanly', () => {
  const mixed = buildFoundationTestQuestions({
    questions: bundle.questions,
    vocabulary: bundle.vocabulary,
    dimension: 'mixed',
    count: 10,
    currentBookId: '8a',
    seed: 'fd-1',
  });
  assert.equal(mixed.length, 10);

  const spelling = buildFoundationTestQuestions({
    questions: bundle.questions,
    vocabulary: bundle.vocabulary,
    dimension: 'spelling',
    count: 5,
    seed: 'fd-2',
  });
  assert.equal(spelling.length, 5);
  assert.ok(spelling.every((q) => q.type === 'spelling' || q.type === 'fill_blank'));

  const userAnswers: Record<string, string> = {};
  mixed.forEach((q, idx) => {
    userAnswers[q.id] =
      idx < 7
        ? (Array.isArray(q.correctAnswer) ? q.correctAnswer[0] : q.correctAnswer)
        : '__wrong__';
  });

  const graded = gradeQuizAttempt(mixed, userAnswers);
  assert.equal(graded.correctCount, 7);
  assert.equal(graded.accuracyPct, 70);

  const diag = summarizeFoundationDiagnostics(graded);
  assert.equal(diag.accuracyPct, 70);
  assert.equal(diag.masteryTierLabel, '稳步提升中');
  assert.ok(diag.breakdown.length >= 1);
});

test('StandardTextbookDataBridge inspects 6 volume slots, validates packages, and merges dynamically', () => {
  const samplePack = defaultTextbookDataBridge.createSampleExtensionPack('8b');
  const validation = defaultTextbookDataBridge.validatePackage(samplePack);
  assert.equal(validation.valid, true);
  assert.ok(validation.payload);

  const merged = mergeImportedPayloads(bundle, [samplePack]);
  assert.ok(merged.vocabulary.some((v) => v.id === 'v-8b-ext-achieve'));
  assert.ok(merged.units.some((u) => u.id === '8b-custom-u1'));

  const slots = defaultTextbookDataBridge.inspectVolumeSlots({
    books: merged.books,
    units: merged.units,
    vocabulary: merged.vocabulary,
    grammar: merged.grammar,
    importedPayloads: [samplePack],
  });
  assert.equal(slots.length, 6);
  const slot8b = slots.find((s) => s.bookId === '8b');
  assert.ok(slot8b);
  assert.ok(slot8b.importedUnitsCount >= 4);
  assert.equal(slot8b.status, 'core_ready');
});
