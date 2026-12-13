import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendTranslationHistoryEntries,
  buildLocalTranslationMarkdown,
  buildTranslationPromptPayload,
  classifyTranslationFailure,
  clearTranslationHistory,
  extractParagraphNewVocabulary,
  extractReadingParagraphs,
  getCachedParagraphTranslation,
  loadTranslationHistory,
  partitionArticleParagraphsByCache,
  READING_TRANSLATION_HISTORY_KEY,
  READING_TRANSLATION_SESSION_KEY,
  saveCachedParagraphTranslations,
  type StorageLike,
} from './readingTranslation';
import type { ReadingArticle, VocabProgressRecord, VocabularyWord } from '../types/learning';

function createMemoryStorage(): StorageLike & { dump: Record<string, string> } {
  const dump: Record<string, string> = {};
  return {
    dump,
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(dump, key) ? dump[key] : null;
    },
    setItem(key: string, value: string) {
      dump[key] = value;
    },
    removeItem(key: string) {
      delete dump[key];
    },
  };
}

const sampleArticle: ReadingArticle = {
  id: 'read-demo-1',
  title: 'How Memory Works',
  genre: '科普文章',
  level: '中考专项',
  source: '系统原创',
  keyPhrases: ['spaced repetition'],
  questionIds: [],
  sentences: [
    {
      id: 's1',
      en: 'Scientists found that spaced review strengthens long-term memory.',
      zh: '科学家发现间隔复习能增强长期记忆。',
      keyWords: [{ word: 'spaced', meaning: '间隔的' }],
      grammarNote: '宾语从句',
      structureLabel: '主干句',
    },
    {
      id: 's2',
      en: 'Reviewing a short text after one day prevents rapid forgetting.',
      zh: '一天后复习短文可防止快速遗忘。',
      keyWords: [],
      grammarNote: '动名词作主语',
      structureLabel: '细节句',
    },
    {
      id: 's3',
      en: '   ',
      zh: '',
      keyWords: [],
      grammarNote: '',
      structureLabel: '空句',
    },
  ],
};

const sampleVocab: VocabularyWord[] = [
  {
    id: 'voc-scientist',
    word: 'scientist',
    ipa: '/ˈsaɪəntɪst/',
    pos: 'n.',
    meaningZh: '科学家',
    bookId: '8a',
    unitId: 'u1',
    topic: '职业',
    exampleEn: 'She wants to be a scientist.',
    exampleZh: '她想成为一名科学家。',
    source: '教材原文',
  },
  {
    id: 'voc-memory',
    word: 'memory',
    ipa: '/ˈmeməri/',
    pos: 'n.',
    meaningZh: '记忆；记忆力',
    bookId: '8a',
    unitId: 'u2',
    topic: '学习',
    exampleEn: 'Good habits improve memory.',
    exampleZh: '好习惯有助于提升记忆力。',
    source: '教材原文',
  },
];

test('extractReadingParagraphs automatically pulls non-empty English paragraphs with fallbackZh', () => {
  const paragraphs = extractReadingParagraphs(sampleArticle);
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[0].id, 's1');
  assert.equal(paragraphs[0].textEn, 'Scientists found that spaced review strengthens long-term memory.');
  assert.equal(paragraphs[1].id, 's2');
  assert.equal(paragraphs[1].label, '第 2 段');

  const payload = buildTranslationPromptPayload(sampleArticle, paragraphs);
  assert.equal(payload.articleId, 'read-demo-1');
  assert.equal(payload.paragraphs.length, 2);
  assert.equal(payload.paragraphs[0].text, paragraphs[0].textEn);
});

test('sessionStorage cache hits skip redundant AI calls and partitionArticleParagraphsByCache isolates misses', () => {
  const storage = createMemoryStorage();
  const paragraphs = extractReadingParagraphs(sampleArticle);

  const initial = partitionArticleParagraphsByCache(sampleArticle.id, paragraphs, storage);
  assert.equal(Object.keys(initial.cachedById).length, 0);
  assert.equal(initial.missingParagraphs.length, 2);

  saveCachedParagraphTranslations(
    sampleArticle.id,
    [
      {
        id: paragraphs[0].id,
        textEn: paragraphs[0].textEn,
        textZh: '科学家们发现间隔复习有助于巩固长期记忆。',
        providerLabel: 'Gemini AI 引擎',
      },
    ],
    storage,
    1700000000000,
  );

  assert.ok(storage.dump[READING_TRANSLATION_SESSION_KEY]);

  const singleHit = getCachedParagraphTranslation(sampleArticle.id, paragraphs[0], storage);
  assert.equal(singleHit?.textZh, '科学家们发现间隔复习有助于巩固长期记忆。');

  const partial = partitionArticleParagraphsByCache(sampleArticle.id, paragraphs, storage);
  assert.equal(Object.keys(partial.cachedById).length, 1);
  assert.equal(partial.missingParagraphs.length, 1);
  assert.equal(partial.missingParagraphs[0].id, 's2');

  saveCachedParagraphTranslations(
    sampleArticle.id,
    [
      {
        id: paragraphs[1].id,
        textEn: paragraphs[1].textEn,
        textZh: '一天后回看短文能有效避免快速遗忘。',
        providerLabel: 'Gemini AI 引擎',
      },
    ],
    storage,
    1700000001000,
  );
  const full = partitionArticleParagraphsByCache(sampleArticle.id, paragraphs, storage);
  assert.equal(Object.keys(full.cachedById).length, 2);
  assert.equal(full.missingParagraphs.length, 0);
});

test('local translation history saves, deduplicates, exports markdown, and clears cleanly', () => {
  const localStore = createMemoryStorage();
  const saved = appendTranslationHistoryEntries(
    sampleArticle.id,
    sampleArticle.title,
    [
      {
        paragraphId: 's1',
        paragraphLabel: '第 1 段',
        textEn: sampleArticle.sentences[0].en,
        textZh: '科学家发现间隔复习能增强长期记忆。',
        providerLabel: 'Gemini AI 引擎',
      },
    ],
    localStore,
    1700000000000,
  );

  assert.equal(saved.length, 1);
  assert.ok(localStore.dump[READING_TRANSLATION_HISTORY_KEY]);

  // Duplicate paragraph updates timestamp instead of duplicating row
  const updated = appendTranslationHistoryEntries(
    sampleArticle.id,
    sampleArticle.title,
    [
      {
        paragraphId: 's1',
        paragraphLabel: '第 1 段',
        textEn: sampleArticle.sentences[0].en,
        textZh: '科学家发现，间隔复习能有效增强长期记忆。',
        providerLabel: 'Gemini AI 引擎',
      },
    ],
    localStore,
    1700000500000,
  );
  assert.equal(updated.length, 1);
  assert.equal(loadTranslationHistory(localStore)[0].textZh, '科学家发现，间隔复习能有效增强长期记忆。');

  const mdBilingual = buildLocalTranslationMarkdown(
    sampleArticle.title,
    [{ label: '第 1 段', textEn: sampleArticle.sentences[0].en, textZh: updated[0].textZh }],
    true,
  );
  assert.match(mdBilingual, /> Scientists found/);
  assert.match(mdBilingual, /双语对照/);

  const mdZhOnly = buildLocalTranslationMarkdown(
    sampleArticle.title,
    [{ label: '第 1 段', textEn: sampleArticle.sentences[0].en, textZh: updated[0].textZh }],
    false,
  );
  assert.equal(mdZhOnly.includes('> Scientists found'), false);
  assert.match(mdZhOnly, /纯中文译文/);

  const cleared = clearTranslationHistory(localStore);
  assert.equal(cleared.length, 0);
  assert.equal(loadTranslationHistory(localStore).length, 0);
});

test('extractParagraphNewVocabulary identifies inflected textbook words and flags study-plan status', () => {
  const progress: Record<string, VocabProgressRecord> = {
    'voc-memory': {
      wordId: 'voc-memory',
      firstLearnedAt: 1000,
      lastReviewedAt: 1000,
      nextReviewAt: 2000,
      intervalDays: 1,
      reviewCount: 2,
      correctCount: 2,
      wrongCount: 0,
      masteryLevel: 4,
      isFavorite: false,
      isHardWord: false,
    },
  };

  const extracted = extractParagraphNewVocabulary(
    sampleArticle.sentences[0].en,
    sampleArticle.sentences[0].keyWords,
    sampleVocab,
    progress,
  );

  // Should find 'spaced' (from keyWords), 'scientist' (from 'Scientists' plural), and 'memory' (in progress)
  const words = extracted.map((e) => e.vocabWord.word.toLowerCase());
  assert.ok(words.includes('spaced'));
  assert.ok(words.includes('scientist'));
  assert.ok(words.includes('memory'));

  const scientistItem = extracted.find((e) => e.vocabWord.word === 'scientist');
  assert.equal(scientistItem?.isInStudyPlan, false);
  assert.equal(scientistItem?.isHardOrNew, true);

  const memoryItem = extracted.find((e) => e.vocabWord.word === 'memory');
  assert.equal(memoryItem?.isInStudyPlan, true);
  assert.equal(memoryItem?.isHardOrNew, false);
});

test('classifyTranslationFailure distinguishes unavailable backend states from general errors', () => {
  const unavailable503 = classifyTranslationFailure(503, '未检测到有效的 GEMINI_API_KEY');
  assert.equal(unavailable503.unavailable, true);

  const unavailableNetwork = classifyTranslationFailure(null, 'Failed to fetch');
  assert.equal(unavailableNetwork.unavailable, true);

  const general400 = classifyTranslationFailure(400, '请求参数不完整');
  assert.equal(general400.unavailable, false);
});
