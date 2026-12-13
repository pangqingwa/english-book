import test from 'node:test';
import assert from 'node:assert/strict';
import type { MistakeRecord } from '../types/learning';
import {
  getMistakeCardsPerPage,
  paginateMistakeItems,
  selectMistakesForPrint,
  truncateMistakeText,
} from './mistakePrintCards';

function makeMistake(id: string, overrides?: Partial<MistakeRecord>): MistakeRecord {
  return {
    id,
    questionId: `q-${id}`,
    prompt: `Sample question ${id}`,
    knowledgeId: `k-${id}`,
    knowledgeLabel: `语法考点 ${id}`,
    module: 'grammar',
    correctAnswer: 'has gone',
    lastUserAnswer: 'has been',
    wrongCount: 2,
    firstWrongAt: 1000,
    lastWrongAt: 2000,
    mastered: false,
    isFavorite: false,
    explanationZh: '解析内容',
    ...overrides,
  };
}

const sampleMistakes: MistakeRecord[] = [
  makeMistake('m1', { mastered: false, isFavorite: true }),
  makeMistake('m2', { mastered: true, isFavorite: false }),
  makeMistake('m3', { mastered: false, isFavorite: false }),
];

test('selectMistakesForPrint filters by current_filter, active_only, favorites, and all_effective', () => {
  assert.deepEqual(
    selectMistakesForPrint({
      filteredMistakes: [sampleMistakes[2]],
      allEffectiveMistakes: sampleMistakes,
      scope: 'current_filter',
      maxCount: 10,
    }).mistakes.map((m) => m.id),
    ['m3'],
  );

  assert.deepEqual(
    selectMistakesForPrint({
      filteredMistakes: sampleMistakes,
      allEffectiveMistakes: sampleMistakes,
      scope: 'active_only',
      maxCount: 10,
    }).mistakes.map((m) => m.id),
    ['m1', 'm3'],
  );

  assert.deepEqual(
    selectMistakesForPrint({
      filteredMistakes: sampleMistakes,
      allEffectiveMistakes: sampleMistakes,
      scope: 'favorites',
      maxCount: 10,
    }).mistakes.map((m) => m.id),
    ['m1'],
  );

  assert.equal(
    selectMistakesForPrint({
      filteredMistakes: sampleMistakes,
      allEffectiveMistakes: sampleMistakes,
      scope: 'all_effective',
      maxCount: 2,
    }).mistakes.length,
    2,
  );
});

test('paginateMistakeItems, getMistakeCardsPerPage, and truncateMistakeText work deterministically', () => {
  assert.equal(getMistakeCardsPerPage('correction_cards'), 6);
  assert.equal(getMistakeCardsPerPage('mistake_sheet'), 8);
  assert.deepEqual(paginateMistakeItems([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(truncateMistakeText('  hello   mistake  ', 30), 'hello mistake');
  assert.equal(truncateMistakeText('abcdefghij', 6), 'abcde…');
});
