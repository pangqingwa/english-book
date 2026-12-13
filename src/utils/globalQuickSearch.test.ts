import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GrammarPoint, VocabularyWord } from '../types/learning';
import {
  buildQuickSearchStarterItems,
  searchGlobalLearningItems,
} from './globalQuickSearch';

const SAMPLE_VOCAB: VocabularyWord[] = [
  {
    id: 'v-greet',
    word: 'greet',
    ipa: '/ɡriːt/',
    pos: 'v.',
    meaningZh: '打招呼；问候',
    bookId: '7a',
    unitId: '7a-u1',
    topic: '问候与交友',
    exampleEn: 'We greet our teacher every morning.',
    exampleZh: '我们每天早上向老师问好。',
    source: '教材原文',
  },
  {
    id: 'v-environment',
    word: 'environment',
    ipa: '/ɪnˈvaɪrənmənt/',
    pos: 'n.',
    meaningZh: '环境；自然环境',
    bookId: '8b',
    unitId: '8b-u4',
    topic: '环境保护',
    exampleEn: 'We must protect the environment.',
    exampleZh: '我们必须保护环境。',
    source: '教材原文',
  },
  {
    id: 'v-achieve',
    word: 'achieve',
    ipa: '/əˈtʃiːv/',
    pos: 'v.',
    meaningZh: '达到；完成；实现',
    bookId: '9a',
    unitId: '9a-u2',
    topic: '理想与成长',
    exampleEn: 'Work hard and you will achieve your dream.',
    exampleZh: '努力学习，你会实现梦想。',
    source: '教材原文',
  },
];

const SAMPLE_GRAMMAR: GrammarPoint[] = [
  {
    id: 'g-present-simple',
    category: '时态体系',
    title: '一般现在时',
    subtitle: 'Simple Present Tense · 习惯动作与客观事实',
    bookId: '7a',
    isSystemExtension: false,
    source: '教材原文',
    plainExplanation: '表示经常性、习惯性的动作或客观真理。',
    structures: ['主语 + 动词原形 / 第三人称单数 (-s/-es)', 'do / does + 主语 + 动词原形'],
    usageConditions: ['常与 always, usually, every day 连用'],
    examples: [
      { en: 'She goes to school by bike every day.', zh: '她每天骑自行车去上学。' },
    ],
    sentenceForms: {
      affirmative: 'He likes English.',
      negative: 'He does not like English.',
      question: 'Does he like English?',
    },
    commonMistakes: [],
    comparison: [],
    memoryTip: '三单主语动词加 s/es。',
    animationType: 'tense_timeline',
    exerciseIds: [],
  },
  {
    id: 'g-attributive-clause',
    category: '句子结构',
    title: '定语从句',
    subtitle: 'Attributive Clause · that / which / who 引导',
    bookId: '9a',
    isSystemExtension: true,
    source: '系统原创',
    plainExplanation: '在复合句中修饰名词或代词的从句，相当于形容词作用。',
    structures: ['先行词(人) + who / that + 从句', '先行词(物) + which / that + 从句'],
    usageConditions: ['中考阅读长难句高频考点'],
    examples: [
      { en: 'The book that I bought yesterday helps protect the environment.', zh: '我昨天买的那本书有助于保护环境。' },
    ],
    sentenceForms: {
      affirmative: 'I like music that has great lyrics.',
      negative: 'I do not like stories that are boring.',
      question: 'Do you know the boy who won first prize?',
    },
    commonMistakes: [],
    comparison: [],
    memoryTip: '指人用 who/that，指物用 which/that。',
    animationType: 'object_clause',
    exerciseIds: [],
  },
];

describe('globalQuickSearch', () => {
  it('returns empty array for empty or whitespace queries', () => {
    assert.deepEqual(
      searchGlobalLearningItems('', { vocabulary: SAMPLE_VOCAB, grammar: SAMPLE_GRAMMAR }),
      [],
    );
    assert.deepEqual(
      searchGlobalLearningItems('   ', { vocabulary: SAMPLE_VOCAB, grammar: SAMPLE_GRAMMAR }),
      [],
    );
  });

  it('ranks exact vocabulary match ahead of grammar example occurrence', () => {
    const hits = searchGlobalLearningItems('environment', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
    });
    assert.ok(hits.length >= 2);
    assert.equal(hits[0]?.kind, 'vocab');
    assert.equal(hits[0]?.word?.id, 'v-environment');
    assert.equal(hits[0]?.matchLabel, '精确拼写');
  });

  it('supports typo tolerance and subsequence fuzzy matching on vocabulary', () => {
    const typoHits = searchGlobalLearningItems('enviroment', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
    });
    assert.equal(typoHits[0]?.word?.id, 'v-environment');
    assert.equal(typoHits[0]?.matchLabel, '拼写容错');

    const subHits = searchGlobalLearningItems('grt', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
    });
    assert.equal(subHits[0]?.word?.id, 'v-greet');
    assert.equal(subHits[0]?.matchLabel, '简拼匹配');
  });

  it('finds grammar points by Chinese title, English subtitle, and structure', () => {
    const byTitle = searchGlobalLearningItems('定语从句', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
    });
    assert.equal(byTitle[0]?.kind, 'grammar');
    assert.equal(byTitle[0]?.grammarPoint?.id, 'g-attributive-clause');

    const byEnSub = searchGlobalLearningItems('Simple Present', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
    });
    assert.equal(byEnSub[0]?.kind, 'grammar');
    assert.equal(byEnSub[0]?.grammarPoint?.id, 'g-present-simple');

    const byStruct = searchGlobalLearningItems('does + 主语', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
    });
    assert.equal(byStruct[0]?.grammarPoint?.id, 'g-present-simple');
  });

  it('supports Chinese meaning lookup for vocabulary', () => {
    const hits = searchGlobalLearningItems('打招呼', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
    });
    assert.equal(hits[0]?.kind, 'vocab');
    assert.equal(hits[0]?.word?.id, 'v-greet');
    assert.equal(hits[0]?.matchLabel, '中文释义');
  });

  it('respects filter ("vocab" | "grammar") and limit', () => {
    const grammarOnly = searchGlobalLearningItems('environment', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
      filter: 'grammar',
    });
    assert.equal(grammarOnly.length, 1);
    assert.equal(grammarOnly[0]?.kind, 'grammar');

    const limited = searchGlobalLearningItems('e', {
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
      limit: 2,
    });
    assert.equal(limited.length, 2);
  });

  it('builds balanced starter suggestions for empty focus state', () => {
    const starters = buildQuickSearchStarterItems({
      vocabulary: SAMPLE_VOCAB,
      grammar: SAMPLE_GRAMMAR,
    });
    assert.ok(starters.some((s) => s.kind === 'grammar'));
    assert.ok(starters.some((s) => s.kind === 'vocab'));
  });
});
