import test from 'node:test';
import assert from 'node:assert/strict';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import {
  getCardsPerPage,
  getLayoutDisplayTitle,
  getSinglePageMaxCount,
  isSinglePagePresetLayout,
  paginatePrintItems,
  selectWordsForPrint,
  slicePagesForSinglePageLock,
  truncatePrintText,
} from './vocabPrintCards';

function makeWord(id: string, word: string): VocabularyWord {
  return {
    id,
    word,
    ipa: `/${word}/`,
    pos: 'n.',
    meaningZh: `${word} 的释义`,
    bookId: '7a',
    unitId: 'u1',
    unitLabel: 'Unit 1',
    topic: '基础词汇',
    source: '教材目录信息',
    exampleEn: `This is ${word}.`,
    exampleZh: `这是 ${word}。`,
  };
}

const sampleVocab = [
  makeWord('w1', 'apple'),
  makeWord('w2', 'banana'),
  makeWord('w3', 'cherry'),
  makeWord('w4', 'dragon'),
];

const sampleProgress: Record<string, VocabProgressRecord> = {
  w1: {
    wordId: 'w1',
    masteryLevel: 5,
    correctCount: 5,
    wrongCount: 0,
    firstLearnedAt: 500,
    lastReviewedAt: 1000,
    nextReviewAt: 9999999999999,
    intervalDays: 30,
    reviewCount: 5,
    isFavorite: true,
    isHardWord: false,
  },
  w2: {
    wordId: 'w2',
    masteryLevel: 1,
    correctCount: 1,
    wrongCount: 3,
    firstLearnedAt: 500,
    lastReviewedAt: 1000,
    nextReviewAt: 500,
    intervalDays: 1,
    reviewCount: 4,
    isFavorite: false,
    isHardWord: true,
  },
  w3: {
    wordId: 'w3',
    masteryLevel: 2,
    correctCount: 2,
    wrongCount: 1,
    firstLearnedAt: 500,
    lastReviewedAt: 1000,
    nextReviewAt: 500,
    intervalDays: 3,
    reviewCount: 3,
    isFavorite: false,
    isHardWord: false,
  },
};

test('selectWordsForPrint prioritizes hard/mistake/unfamiliar words and respects maxCount', () => {
  const res = selectWordsForPrint(
    {
      vocabulary: sampleVocab,
      filteredWords: sampleVocab,
      vocabProgress: sampleProgress,
      scope: 'unfamiliar',
      maxCount: 3,
    },
    2000,
  );
  // w1 is masteryLevel 5 with 0 mistakes/hard, so excluded from unfamiliar!
  assert.equal(res.totalMatching, 3);
  assert.deepEqual(
    res.words.map((w) => w.id),
    ['w2', 'w3', 'w4'],
  );
});

test('selectWordsForPrint supports favorites, hard, and current_filter scopes cleanly', () => {
  const favRes = selectWordsForPrint({
    vocabulary: sampleVocab,
    filteredWords: sampleVocab,
    vocabProgress: sampleProgress,
    scope: 'favorites',
    maxCount: 10,
  });
  assert.deepEqual(favRes.words.map((w) => w.id), ['w1']);

  const hardRes = selectWordsForPrint({
    vocabulary: sampleVocab,
    filteredWords: sampleVocab,
    vocabProgress: sampleProgress,
    scope: 'hard',
    maxCount: 10,
  });
  assert.deepEqual(hardRes.words.map((w) => w.id), ['w2']);

  const filterRes = selectWordsForPrint({
    vocabulary: sampleVocab,
    filteredWords: [sampleVocab[2], sampleVocab[3]],
    vocabProgress: sampleProgress,
    scope: 'current_filter',
    maxCount: 1,
  });
  assert.deepEqual(filterRes.words.map((w) => w.id), ['w3']);
});

test('paginatePrintItems, getCardsPerPage, and truncatePrintText behave deterministically', () => {
  assert.equal(getCardsPerPage('pocket_cards'), 8);
  assert.equal(getCardsPerPage('fold_cards'), 6);
  assert.equal(getCardsPerPage('study_sheet'), 16);
  assert.equal(getCardsPerPage('pocket_single_sheet'), 24);
  assert.equal(getCardsPerPage('mini_cards_single'), 12);

  assert.equal(getSinglePageMaxCount('pocket_single_sheet'), 24);
  assert.equal(getSinglePageMaxCount('mini_cards_single'), 12);
  assert.equal(isSinglePagePresetLayout('pocket_single_sheet'), true);
  assert.equal(isSinglePagePresetLayout('mini_cards_single'), true);
  assert.equal(isSinglePagePresetLayout('pocket_cards'), false);

  const pages = paginatePrintItems([1, 2, 3, 4, 5], 2);
  assert.deepEqual(pages, [[1, 2], [3, 4], [5]]);
  assert.deepEqual(slicePagesForSinglePageLock(pages, true), [[1, 2]]);
  assert.deepEqual(slicePagesForSinglePageLock(pages, false), pages);
  assert.deepEqual(paginatePrintItems([], 8), []);

  assert.equal(truncatePrintText('  hello   world  ', 20), 'hello world');
  assert.equal(truncatePrintText('abcdefghij', 6), 'abcde…');
  assert.match(getLayoutDisplayTitle('pocket_single_sheet'), /24词/);
  assert.match(getLayoutDisplayTitle('mini_cards_single'), /3×4/);
});
