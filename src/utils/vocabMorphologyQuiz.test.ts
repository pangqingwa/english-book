import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { VocabularyWord } from '../types/learning';
import {
  buildMorphologyQuizSession,
  gradeMorphologyAnswer,
  normalizeMorphologyAnswer,
} from './vocabMorphologyQuiz';

const SAMPLE_WORDS: VocabularyWord[] = [
  {
    id: 'w-env',
    word: 'environment',
    ipa: '/ɪnˈvaɪrənmənt/',
    pos: 'n.',
    meaningZh: '环境；自然环境',
    bookId: '8b',
    unitId: '8b-u2',
    topic: '自然与环保',
    exampleEn: 'We should protect the environment.',
    exampleZh: '我们应该保护环境。',
    source: '教材原文',
  },
  {
    id: 'w-unhappy',
    word: 'unhappy',
    ipa: '/ʌnˈhæpi/',
    pos: 'adj.',
    meaningZh: '不开心的；难过的',
    bookId: '7b',
    unitId: '7b-u1',
    topic: '情感态度',
    exampleEn: 'He looks unhappy today.',
    exampleZh: '他今天看起来不开心。',
    source: '教材原文',
  },
  {
    id: 'w-impossible',
    word: 'impossible',
    ipa: '/ɪmˈpɒsəbl/',
    pos: 'adj.',
    meaningZh: '不可能的',
    bookId: '8a',
    unitId: '8a-u7',
    topic: '生活常识',
    exampleEn: 'Nothing is impossible.',
    exampleZh: '没有什么是不可能的。',
    source: '教材原文',
  },
  {
    id: 'w-playground',
    word: 'playground',
    ipa: '/ˈpleɪɡraʊnd/',
    pos: 'n.',
    meaningZh: '操场',
    bookId: '7a',
    unitId: '7a-u3',
    topic: '校园设施',
    exampleEn: 'Students run on the playground.',
    exampleZh: '学生们在操场上跑步。',
    source: '教材原文',
  },
  {
    id: 'w-ring',
    word: 'ring',
    ipa: '/rɪŋ/',
    pos: 'n.',
    meaningZh: '戒指；铃声',
    bookId: '7a',
    unitId: '7a-u2',
    topic: '日常用品',
    exampleEn: '',
    exampleZh: '',
    source: '教材原文',
  },
];

describe('vocabMorphologyQuiz', () => {
  it('builds mixed choice and fill questions from affix and compound words while skipping monosyllabic simple words', () => {
    const questions = buildMorphologyQuizSession({
      vocabulary: SAMPLE_WORDS,
      mode: 'mixed',
      count: 4,
      seed: 42,
    });
    assert.equal(questions.length, 4);
    assert.ok(questions.some((q) => q.kind === 'choice'));
    assert.ok(questions.some((q) => q.kind === 'fill'));
    assert.equal(
      questions.some((q) => q.word.word === 'ring'),
      false,
    );
    for (const q of questions) {
      if (q.kind === 'choice') {
        assert.equal(q.options?.length, 4);
        assert.ok(q.options?.includes(q.correctAnswer));
      }
    }
  });

  it('respects choice-only and fill-only mode filters', () => {
    const choiceOnly = buildMorphologyQuizSession({
      vocabulary: SAMPLE_WORDS,
      mode: 'choice',
      count: 3,
      seed: 7,
    });
    assert.ok(choiceOnly.every((q) => q.kind === 'choice'));

    const fillOnly = buildMorphologyQuizSession({
      vocabulary: SAMPLE_WORDS,
      mode: 'fill',
      count: 3,
      seed: 7,
    });
    assert.ok(fillOnly.every((q) => q.kind === 'fill'));
  });

  it('grades affix blanks permissively across hyphenated and bare forms as well as case differences', () => {
    assert.equal(normalizeMorphologyAnswer('  UN- '), 'un');
    assert.equal(normalizeMorphologyAnswer('-ment'), 'ment');

    const affixQ = {
      kind: 'fill' as const,
      correctAnswer: 'un-',
      acceptedAnswers: ['un-', 'un'],
    };
    assert.equal(gradeMorphologyAnswer(affixQ, 'un'), true);
    assert.equal(gradeMorphologyAnswer(affixQ, 'UN-'), true);
    assert.equal(gradeMorphologyAnswer(affixQ, 're-'), false);

    const choiceQ = {
      kind: 'choice' as const,
      correctAnswer: '不；非；解除',
      acceptedAnswers: ['不；非；解除'],
    };
    assert.equal(gradeMorphologyAnswer(choiceQ, '不；非；解除'), true);
    assert.equal(gradeMorphologyAnswer(choiceQ, '再次；重新'), false);
  });
});
