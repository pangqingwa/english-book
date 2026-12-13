import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialVocabProgress,
  updateVocabProgress,
  isWordDueForReview,
  summarizeVocabularyStats,
  summarizeDueReviewWords,
  formatOverdueDurationZh,
} from './spacedRepetition';
import {
  isQuestionCorrect,
  gradeQuizAttempt,
  mergeMistakeRecords,
  analyzeWeaknesses,
} from './quizEngine';
import { checkEnglishWritingRules } from './writingChecker';
import {
  getBaseBundle,
  validateImportPayload,
  mergeImportedPayloads,
  computeBookCompletionStats,
} from './curriculumData';
import {
  buildLast7DaysStudyData,
  buildLast30DaysStudyData,
  computeStreakDays,
  getDateKey,
  getTodayStudyMinutes,
  parseFullBackupBundle,
  createFullBackupBundle,
  createEmptyLearningState,
  DEFAULT_SETTINGS,
} from './storage';
import { buildDailyVocabChallenge, gradeVocabChallengeAnswer } from './vocabChallenge';
import {
  normalizeSpeechVoices,
  selectBestSpeechVoice,
  setPreferredSpeechVoiceURI,
  getPreferredSpeechVoiceURI,
  setPreferredSpeechAccent,
  getPreferredSpeechAccent,
} from './audioSpeech';
import { generateDailyRecommendations } from './recommendations';
import { evaluateAchievements } from './achievements';
import {
  buildVocabChoiceOptions,
  formatChoiceMeaningLabel,
  normalizePosTags,
} from './vocabChoiceEngine';
import {
  compareWaveformsAndProsody,
  evaluatePronunciationTranscript,
  lookupWordInVocabulary,
} from './speechAnalysis';
import { buildWritingComparison } from './writingDiff';
import { buildLast7DaysVocabMasteryTrend } from './vocabMemoryCurve';
import {
  buildModuleCompletionData,
  buildModuleHabitHeatmapData,
  buildStudyDurationSeries,
  computeExamCountdown,
  getDefaultZhongkaoDate,
  parseLocalDateKey,
} from './dashboardAnalytics';
import {
  countMistakesByTag,
  deriveMistakeTags,
  extractCleanTopicTag,
  filterMistakesByTag,
} from './mistakeTags';
import {
  AdaptiveKnowledgeMasteryEngine,
  buildLast30DaysKnowledgeMasteryTrend,
  createUnitTestMountAdapter,
  getRecommendedNextModule,
  type KnowledgePointDescriptor,
} from '../engine/knowledgeMastery';
import { calculateWordPopoverPosition } from './popoverPosition';
import {
  computeErrorPronenessScore,
  damerauLevenshtein,
  filterAndSortVocabulary,
  scoreVocabularyFuzzyMatch,
} from './vocabSearchSort';
import {
  AI_TUTOR_ROLES,
  buildTutorSystemInstruction,
  getAiTutorRole,
  sanitizeChatHistory,
} from './aiTutorConfig';
import type { QuizQuestion, VocabularyWord, WritingAiEvaluation } from '../types/learning';

test('curriculum.json faithfully contains all 6 books and 47 unit entries (3 Starter + 44 formal units)', () => {
  const bundle = getBaseBundle();
  assert.equal(bundle.books.length, 6);
  assert.equal(bundle.units.length, 47);

  const byBook = (bookId: string) => bundle.units.filter((u) => u.bookId === bookId).length;
  assert.equal(byBook('7a'), 10); // 3 Starter + 7 formal
  assert.equal(byBook('7b'), 8);
  assert.equal(byBook('8a'), 8);
  assert.equal(byBook('8b'), 8);
  assert.equal(byBook('9a'), 8);
  assert.equal(byBook('9b'), 5);

  // Verify 9B includes Drama appendix and lacks Vocabulary from Primary School
  const book9b = bundle.books.find((b) => b.id === '9b')!;
  assert.ok(book9b.appendices.some((a) => a.title === 'Drama'));
  assert.ok(!book9b.appendices.some((a) => a.title === 'Vocabulary from Primary School'));
});

test('all 47 units across 7a-9b are fully imported with zero pending_import units and complete 9b textbook data', () => {
  const bundle = getBaseBundle();
  const pendingUnits = bundle.units.filter((u) => u.contentStatus === 'pending_import');
  assert.equal(pendingUnits.length, 0, `Unexpected pending_import units: ${pendingUnits.map((u) => u.id).join(', ')}`);

  const units9b = bundle.units.filter((u) => u.bookId === '9b');
  assert.equal(units9b.length, 5);
  for (const unit of units9b) {
    assert.equal(unit.contentStatus, 'imported');
    assert.ok((unit.sectionA.dialogues?.length ?? 0) > 0, `${unit.id} missing Section A dialogues`);
    assert.ok((unit.sectionA.grammarFocus?.items.length ?? 0) > 0, `${unit.id} missing Grammar Focus`);
    assert.ok((unit.sectionB.readingText?.paragraphs.length ?? 0) > 0, `${unit.id} missing Section B reading`);
    assert.ok((unit.readingPlus?.paragraphs.length ?? 0) > 0, `${unit.id} missing Reading Plus`);
    assert.ok((unit.listeningScripts?.length ?? 0) > 0, `${unit.id} missing Listening Scripts`);
  }

  const vocab9b = bundle.vocabulary.filter((v) => v.bookId === '9b');
  const listenings9b = bundle.listenings.filter((l) => l.bookId === '9b');
  const readings9b = bundle.readings.filter((r) => r.bookId === '9b');
  const book9b = bundle.books.find((b) => b.id === '9b')!;

  assert.equal(vocab9b.length, 207);
  assert.equal(listenings9b.length, 16);
  assert.equal(readings9b.length, 10);
  assert.equal(book9b.irregularVerbs?.length, 98);
  assert.equal(book9b.dramas?.length, 1);
  assert.ok(book9b.dramas![0].title.includes('Nine-Coloured Deer'));
});

test('spaced repetition advances intervals on correct answers and resets to 1 day on mistakes', () => {
  const day0 = new Date('2026-11-23T08:00:00Z').getTime();
  const initial = createInitialVocabProgress('w1', day0);
  const step1 = updateVocabProgress(initial, 'w1', true, day0);
  assert.equal(step1.masteryLevel, 1);
  assert.equal(step1.intervalDays, 1);
  assert.equal(isWordDueForReview(step1, day0), false);
  assert.equal(isWordDueForReview(step1, day0 + 2 * 86400000), true);

  const step2 = updateVocabProgress(step1, 'w1', true, day0 + 86400000);
  assert.equal(step2.masteryLevel, 2);
  assert.equal(step2.intervalDays, 3);

  const failed = updateVocabProgress(step2, 'w1', false, day0 + 4 * 86400000);
  assert.equal(failed.masteryLevel, 1);
  assert.equal(failed.intervalDays, 1);
  assert.equal(failed.wrongCount, 1);
});

test('summarizeVocabularyStats counts mastered and due words accurately', () => {
  const now = 1_700_000_000_000;
  const words: VocabularyWord[] = [
    {
      id: 'w1', word: 'greet', ipa: '/ɡriːt/', pos: 'v.', meaningZh: '问候',
      bookId: '7a', unitId: '7a-starter-1', topic: '问候', exampleEn: 'Hi', exampleZh: '嗨', source: '系统原创',
    },
    {
      id: 'w2', word: 'spell', ipa: '/spel/', pos: 'v.', meaningZh: '拼写',
      bookId: '7a', unitId: '7a-starter-1', topic: '问候', exampleEn: 'Spell it', exampleZh: '拼写', source: '系统原创',
    },
  ];
  const progress = {
    w1: {
      ...createInitialVocabProgress('w1', now - 10 * 86400000),
      reviewCount: 4,
      masteryLevel: 4 as const,
      isFavorite: true,
      nextReviewAt: now + 86400000,
    },
    w2: {
      ...createInitialVocabProgress('w2', now - 5 * 86400000),
      reviewCount: 1,
      masteryLevel: 1 as const,
      nextReviewAt: now - 1000,
    },
  };
  const stats = summarizeVocabularyStats(words, progress, now);
  assert.equal(stats.masteredCount, 1);
  assert.equal(stats.dueReviewCount, 1);
  assert.equal(stats.favoriteCount, 1);
});

test('unified quiz engine grades different question types and logs mistakes accurately', () => {
  const questions: QuizQuestion[] = [
    {
      id: 'q1', knowledgeId: 'k1', knowledgeLabel: '一般现在时', module: 'grammar',
      type: 'single_choice', difficulty: 1, prompt: 'Test 1',
      options: ['am', 'is', 'are'], correctAnswer: 'are', explanationZh: '复数配are', points: 10, source: '系统原创',
    },
    {
      id: 'q2', knowledgeId: 'k2', knowledgeLabel: '连词成句', module: 'zhongkao',
      type: 'word_order', difficulty: 2, prompt: 'Test 2',
      correctAnswer: 'We should make good use of our time every day.', explanationZh: '语序', points: 15, source: '系统原创',
    },
  ];

  assert.equal(isQuestionCorrect(questions[0], 'are'), true);
  assert.equal(isQuestionCorrect(questions[1], 'we should make good use of our time every day'), true);

  const graded = gradeQuizAttempt(questions, { q1: 'is', q2: 'We should make good use of our time every day.' });
  assert.equal(graded.score, 15);
  assert.equal(graded.totalPoints, 25);
  assert.equal(graded.correctCount, 1);
  assert.equal(graded.accuracyPct, 50);

  const mistakes = mergeMistakeRecords([], graded.items, 1000);
  assert.equal(mistakes.length, 1);
  assert.equal(mistakes[0].questionId, 'q1');
  assert.equal(mistakes[0].wrongCount, 1);

  const insights = analyzeWeaknesses(mistakes, []);
  assert.equal(insights.length, 1);
  assert.equal(insights[0].knowledgeLabel, '一般现在时');
});

test('writing rule checker catches capitalization, spelling, punctuation, and subject-verb issues', () => {
  const result = checkEnglishWritingRules("he don't like a apple becuase i am tired");
  assert.ok(result.issues.some((i) => i.category === '拼写与大小写'));
  assert.ok(result.issues.some((i) => i.category === '标点符号'));
  assert.ok(result.issues.some((i) => i.category === '主谓一致'));
  assert.ok(result.issues.some((i) => i.category === '冠词与单复数'));
});

test('curriculum import validation and merging work without modifying core code', () => {
  const invalid = validateImportPayload({ bookId: 'invalid' });
  assert.equal(invalid.valid, false);

  const valid = validateImportPayload({
    version: '1.0.0',
    bookId: '7b',
    units: [{ id: '7b-unit-1', themeZh: '导入后的动物保护主题' }],
  });
  assert.equal(valid.valid, true);

  const merged = mergeImportedPayloads(getBaseBundle(), [valid.payload!]);
  const updatedUnit = merged.units.find((u) => u.id === '7b-unit-1')!;
  assert.equal(updatedUnit.contentStatus, 'pilot_ready');
  assert.equal(updatedUnit.themeZh, '导入后的动物保护主题');
});

test('streak days, study minutes, book completion, and full backup roundtrip work deterministically', () => {
  const baseDay = new Date('2026-11-23T12:00:00Z').getTime();
  const logs = [
    { id: '1', dateKey: getDateKey(baseDay), module: 'vocabulary' as const, title: '背词', minutes: 15, timestamp: baseDay },
    { id: '2', dateKey: getDateKey(baseDay - 86400000), module: 'grammar' as const, title: '语法', minutes: 20, timestamp: baseDay - 86400000 },
  ];
  assert.equal(computeStreakDays(logs, baseDay), 2);
  assert.equal(getTodayStudyMinutes(logs, baseDay), 15);

  const bundle = getBaseBundle();
  const stats = computeBookCompletionStats('7a', bundle.units, {
    '7a-starter-1': { unitId: '7a-starter-1', status: 'completed', completedTasks: ['intro'], projectNote: '', updatedAt: baseDay },
  });
  assert.equal(stats.completed, 1);
  assert.equal(stats.total, 10);
  assert.equal(stats.percent, 10);

  const backup = createFullBackupBundle(DEFAULT_SETTINGS, createEmptyLearningState());
  const parsed = parseFullBackupBundle(backup);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.bundle?.settings.currentBookId, '7a');
});

test('buildLast7DaysStudyData aggregates daily minutes over past 7 calendar days accurately', () => {
  const baseDay = new Date(2026, 10, 24, 14, 0, 0).getTime(); // 2026-11-24 local
  const dayKey = (delta: number) => {
    const d = new Date(2026, 10, 24 + delta, 12, 0, 0);
    return getDateKey(d.getTime());
  };

  const logs = [
    { id: 'l1', dateKey: dayKey(0), module: 'vocabulary' as const, title: '背词 1', minutes: 8, timestamp: baseDay },
    { id: 'l2', dateKey: dayKey(0), module: 'reading' as const, title: '阅读', minutes: 12, timestamp: baseDay },
    { id: 'l3', dateKey: dayKey(-2), module: 'grammar' as const, title: '语法', minutes: 15, timestamp: baseDay - 2 * 86400000 },
    { id: 'l4', dateKey: dayKey(-6), module: 'listening' as const, title: '听力', minutes: 10, timestamp: baseDay - 6 * 86400000 },
    // Older than 7 days — should be excluded from the 7-day window
    { id: 'l5', dateKey: dayKey(-7), module: 'quiz' as const, title: '过期测验', minutes: 30, timestamp: baseDay - 7 * 86400000 },
  ];

  const series = buildLast7DaysStudyData(logs, baseDay);
  assert.equal(series.length, 7);
  assert.equal(series[0].dateKey, dayKey(-6));
  assert.equal(series[0].minutes, 10);
  assert.equal(series[0].sessions, 1);
  assert.equal(series[4].dateKey, dayKey(-2));
  assert.equal(series[4].minutes, 15);
  assert.equal(series[6].dateKey, dayKey(0));
  assert.equal(series[6].minutes, 20);
  assert.equal(series[6].sessions, 2);
  assert.equal(series[6].isToday, true);
  assert.equal(
    series.reduce((sum, item) => sum + item.minutes, 0),
    45,
  );
});

test('computeStreakDays handles consecutive days, yesterday grace period, gaps, and empty logs', () => {
  const baseDay = new Date(2026, 10, 24, 10, 0, 0).getTime();
  const makeLog = (id: string, delta: number, minutes = 5) => {
    const d = new Date(2026, 10, 24 + delta, 9, 0, 0).getTime();
    return { id, dateKey: getDateKey(d), module: 'vocabulary' as const, title: '练习', minutes, timestamp: d };
  };

  assert.equal(computeStreakDays([], baseDay), 0);

  // 3 consecutive days including today (with duplicate log on same day)
  assert.equal(
    computeStreakDays([makeLog('1', 0), makeLog('2', 0), makeLog('3', -1), makeLog('4', -2)], baseDay),
    3,
  );

  // 2 consecutive days ending yesterday (grace period before today's session)
  assert.equal(
    computeStreakDays([makeLog('1', -1), makeLog('2', -2), makeLog('3', -4)], baseDay),
    2,
  );

  // Gap of 2 days since last activity resets streak to 0
  assert.equal(computeStreakDays([makeLog('1', -2), makeLog('2', -3)], baseDay), 0);
});

test('system TTS voice normalization prioritizes English voices and selects preferred voiceURI accurately', () => {
  const sampleVoices = [
    { voiceURI: 'zh-CN-Tingting', name: 'Tingting', lang: 'zh-CN', localService: true, default: false },
    { voiceURI: 'en-US-Samantha', name: 'Samantha', lang: 'en-US', localService: true, default: true },
    { voiceURI: 'en-GB-Daniel', name: 'Daniel', lang: 'en_GB', localService: true, default: false },
    { voiceURI: 'en-AU-Karen', name: 'Karen', lang: 'en-AU', localService: false, default: false },
  ];

  const normalized = normalizeSpeechVoices(sampleVoices);
  assert.equal(normalized.length, 4);
  assert.equal(normalized[0].voiceURI, 'en-GB-Daniel');
  assert.equal(normalized[0].regionLabel, '英式英语');
  assert.equal(normalized[1].voiceURI, 'en-US-Samantha');
  assert.equal(normalized[1].regionLabel, '美式英语');
  assert.equal(normalized[3].voiceURI, 'zh-CN-Tingting');
  assert.equal(normalized[3].isEnglish, false);

  // Explicit preferred voiceURI match
  assert.equal(selectBestSpeechVoice(sampleVoices, 'en-US-Samantha')?.name, 'Samantha');
  // Auto selection prefers en-GB first
  assert.equal(selectBestSpeechVoice(sampleVoices, '')?.name, 'Daniel');
  // Missing saved voiceURI gracefully falls back to best English voice
  assert.equal(selectBestSpeechVoice(sampleVoices, 'non-existent-voice')?.name, 'Daniel');

  setPreferredSpeechVoiceURI('en-US-Samantha');
  assert.equal(getPreferredSpeechVoiceURI(), 'en-US-Samantha');
  setPreferredSpeechVoiceURI('');

  // Backup roundtrip preserves ttsVoiceURI
  const backup = createFullBackupBundle(
    { ...DEFAULT_SETTINGS, ttsVoiceURI: 'en-US-Samantha' },
    createEmptyLearningState(),
  );
  const parsed = parseFullBackupBundle(backup);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.bundle?.settings.ttsVoiceURI, 'en-US-Samantha');
});

test('all 6 books have imported Reading Plus & Listening Scripts with zero pending appendix descriptions', () => {
  const bundle = getBaseBundle();
  for (const book of bundle.books) {
    for (const app of book.appendices) {
      assert.ok(
        !app.description.includes('待导入'),
        `${book.id} appendix ${app.title} still has 待导入 description: ${app.description}`,
      );
    }
  }

  const formalUnits = bundle.units.filter((u) => !u.isStarter);
  assert.equal(formalUnits.length, 44);
  for (const u of formalUnits) {
    assert.ok(
      (u.readingPlus?.paragraphs.length ?? 0) > 0,
      `${u.id} missing Reading Plus paragraphs`,
    );
    assert.ok(
      (u.listeningScripts?.length ?? 0) > 0,
      `${u.id} missing Listening Scripts`,
    );
  }
});

test('original ~700L Lexile reading articles each include full sentences and linked comprehension quizzes', () => {
  const bundle = getBaseBundle();
  const lexileArticles = bundle.readings.filter((r) => Boolean(r.lexile));
  assert.ok(lexileArticles.length >= 7, `Expected >= 7 Lexile ~700L articles, got ${lexileArticles.length}`);

  const questionMap = new Map(bundle.questions.map((q) => [q.id, q]));
  for (const art of lexileArticles) {
    assert.equal(art.source, '系统原创');
    assert.ok(art.sentences.length >= 3, `${art.id} too few sentences`);
    assert.ok(art.questionIds.length >= 2, `${art.id} missing comprehension questions`);
    for (const qId of art.questionIds) {
      const q = questionMap.get(qId);
      assert.ok(q, `${art.id} references missing question ${qId}`);
      assert.ok((q!.options?.length ?? 0) >= 2, `${qId} missing answer options`);
      assert.ok(q!.explanationZh.length > 0, `${qId} missing Chinese explanation`);
    }
  }
});

test('generateDailyRecommendations analyzes incomplete unit tasks and high-frequency weak knowledge points', () => {
  const bundle = getBaseBundle();
  const now = Date.now();

  // Case 1: Student has an in-progress unit + two active weak points
  const recsWithMistakes = generateDailyRecommendations({
    currentBookId: '8a',
    books: bundle.books,
    units: bundle.units,
    unitProgress: {
      '8a-unit-1': {
        unitId: '8a-unit-1',
        status: 'in_progress',
        completedTasks: ['intro', 'sectionA'],
        projectNote: '',
        updatedAt: now,
      },
    },
    mistakes: [
      {
        id: 'm1',
        questionId: 'q-zk-1',
        module: 'zhongkao',
        knowledgeId: 'zk-tense-compare',
        knowledgeLabel: '中考语法：现在完成时 vs 一般过去时',
        prompt: 'Test',
        lastUserAnswer: 'changed',
        correctAnswer: 'has changed',
        explanationZh: 'since + 过去时间点用现在完成时',
        wrongCount: 4,
        firstWrongAt: now,
        lastWrongAt: now,
        mastered: false,
        isFavorite: false,
      },
      {
        id: 'm2',
        questionId: 'q-zk-2',
        module: 'zhongkao',
        knowledgeId: 'zk-relative-clause',
        knowledgeLabel: '中考语法：定语从句',
        prompt: 'Test 2',
        lastUserAnswer: 'who',
        correctAnswer: 'which',
        explanationZh: '先行词为物用 which',
        wrongCount: 2,
        firstWrongAt: now,
        lastWrongAt: now,
        mastered: false,
        isFavorite: false,
      },
    ],
    quizAttempts: [],
    completedGrammarIds: [],
    grammar: bundle.grammar,
    vocabDueCount: 5,
    completedReadingIds: [],
    readings: bundle.readings,
  });

  assert.equal(recsWithMistakes.length, 3);
  assert.equal(recsWithMistakes[0].targetSection, 'curriculum');
  assert.equal(recsWithMistakes[0].targetUnitId, '8a-unit-1');
  assert.ok(recsWithMistakes[0].title.includes('Section B'));
  assert.equal(recsWithMistakes[1].targetSection, 'mistakes');
  assert.ok(recsWithMistakes[1].title.includes('现在完成时'));
  assert.equal(recsWithMistakes[2].targetSection, 'mistakes');
  assert.ok(recsWithMistakes[2].title.includes('定语从句'));

  // Case 2: Fresh student with zero mistakes still receives 3 actionable recommendations
  const recsFresh = generateDailyRecommendations({
    currentBookId: '7a',
    books: bundle.books,
    units: bundle.units,
    unitProgress: {},
    mistakes: [],
    quizAttempts: [],
    completedGrammarIds: [],
    grammar: bundle.grammar,
    vocabDueCount: 0,
    completedReadingIds: [],
    readings: bundle.readings,
  });

  assert.equal(recsFresh.length, 3);
  assert.equal(recsFresh[0].targetSection, 'curriculum');
  assert.ok(recsFresh.some((r) => r.targetSection === 'reading'));
});

test('buildDailyVocabChallenge prioritizes hard, wrong-count, due-review, and unmastered words via spacedRepetition', () => {
  const bundle = getBaseBundle();
  const now = new Date('2026-11-25T10:00:00Z').getTime();
  const sampleWords = bundle.vocabulary.filter((w) => /^[A-Za-z]{3,12}$/.test(w.word.trim())).slice(0, 6);
  assert.ok(sampleWords.length >= 4);

  const [wHard, wDue, wUnmastered, wMastered] = sampleWords;
  const vocabProgress = {
    [wHard.id]: {
      ...createInitialVocabProgress(wHard.id, now - 86400000),
      isHardWord: true,
      wrongCount: 3,
      reviewCount: 3,
      masteryLevel: 1 as const,
    },
    [wDue.id]: {
      ...createInitialVocabProgress(wDue.id, now - 3 * 86400000),
      reviewCount: 2,
      masteryLevel: 2 as const,
      nextReviewAt: now - 3600000,
    },
    [wUnmastered.id]: {
      ...createInitialVocabProgress(wUnmastered.id, now - 3600000),
      reviewCount: 1,
      masteryLevel: 1 as const,
      nextReviewAt: now + 86400000,
    },
    [wMastered.id]: {
      ...createInitialVocabProgress(wMastered.id, now - 10 * 86400000),
      reviewCount: 6,
      masteryLevel: 5 as const,
      nextReviewAt: now + 30 * 86400000,
    },
  };

  const challenge = buildDailyVocabChallenge(bundle.vocabulary, vocabProgress, '7a', 5, 0, now);
  assert.equal(challenge.length, 5);
  assert.equal(challenge[0].wordId, wHard.id);
  assert.equal(challenge[0].tag, '高频易错');
  assert.equal(challenge[1].wordId, wDue.id);
  assert.equal(challenge[1].tag, '到期复习');
  assert.equal(challenge[2].wordId, wUnmastered.id);
  assert.equal(challenge[2].tag, '尚未掌握');
  assert.ok(!challenge.some((c) => c.wordId === wMastered.id));

  assert.equal(gradeVocabChallengeAnswer(wHard.word, `  ${wHard.word.toUpperCase()}  `), true);
  assert.equal(gradeVocabChallengeAnswer(wHard.word, 'wrongword'), false);
});

test('buildLast30DaysStudyData returns 30 consecutive days with aggregated minutes and intensity tiers', () => {
  const anchor = new Date(2026, 10, 25, 12, 0, 0).getTime(); // 2026-11-25
  const logs = [
    { id: 'h1', dateKey: '2026-11-25', module: 'vocabulary' as const, title: 'A', minutes: 15, timestamp: anchor },
    { id: 'h2', dateKey: '2026-11-25', module: 'reading' as const, title: 'B', minutes: 35, timestamp: anchor },
    { id: 'h3', dateKey: '2026-11-20', module: 'speaking' as const, title: 'C', minutes: 12, timestamp: anchor - 5 * 86400000 },
    { id: 'h4', dateKey: '2026-11-01', module: 'quiz' as const, title: 'D', minutes: 5, timestamp: anchor - 24 * 86400000 },
  ];

  const summary = buildLast30DaysStudyData(logs, anchor);
  assert.equal(summary.days.length, 30);
  assert.equal(summary.activeDays, 3);
  assert.equal(summary.totalMinutes, 67);
  assert.equal(summary.maxDailyMinutes, 50);

  const todayCell = summary.days[29];
  assert.equal(todayCell.dateKey, '2026-11-25');
  assert.equal(todayCell.isToday, true);
  assert.equal(todayCell.minutes, 50);
  assert.equal(todayCell.sessions, 2);
  assert.equal(todayCell.intensityLevel, 4);

  const nov20 = summary.days.find((d) => d.dateKey === '2026-11-20');
  assert.equal(nov20?.intensityLevel, 2);
  const nov01 = summary.days.find((d) => d.dateKey === '2026-11-01');
  assert.equal(nov01?.intensityLevel, 1);
});

test('speaking center includes >= 12 original scenarios plus textbook-derived dialogues across multiple books', () => {
  const bundle = getBaseBundle();
  const original = bundle.speakings.filter((s) => s.source === '系统原创');
  const textbook = bundle.speakings.filter((s) => s.source === '教材原文');

  assert.ok(original.length >= 12, `Expected >= 12 original speaking scenarios, got ${original.length}`);
  assert.ok(textbook.length >= 20, `Expected >= 20 textbook speaking scenarios, got ${textbook.length}`);

  const textbookBooks = new Set(textbook.map((s) => s.bookId));
  assert.ok(textbookBooks.size >= 4, `Expected textbook speaking scenarios across >= 4 books, got ${textbookBooks.size}`);

  for (const s of [...original.slice(0, 5), ...textbook.slice(0, 5)]) {
    assert.ok(s.dialogue.length >= 4, `Scenario ${s.id} should have >= 4 dialogue lines`);
    assert.ok(s.usefulExpressions.length >= 2, `Scenario ${s.id} should have >= 2 useful expressions`);
  }
});

test('evaluateAchievements unlocks 7-day streak, early-bird, liaison-master, and grammar-expert medals accurately', () => {
  const anchor = new Date(2026, 10, 25, 7, 30, 0).getTime(); // 07:30 AM local
  const logs = Array.from({ length: 7 }, (_, i) => {
    const ts = anchor - i * 86400000;
    return {
      id: `log-${i}`,
      dateKey: getDateKey(ts),
      module: 'speaking' as const,
      title: '晨读口语',
      minutes: 35,
      timestamp: ts,
    };
  });

  const badges = evaluateAchievements({
    studyLogs: logs,
    completedGrammarIds: ['g1', 'g2', 'g3', 'g4'],
    practicedPhonemeIds: ['p1', 'p2', 'p3', 'p4', 'p5'],
    pronunciationScores: [
      { id: 's1', targetType: 'sentence', targetLabel: '对话1', spokenText: 'Hello', score: 92, feedbackZh: '棒', timestamp: anchor, dateKey: getDateKey(anchor) },
    ],
    vocabProgress: {},
    unitProgress: {},
    completedReadingIds: ['r1', 'r2', 'r3'],
    quizAttempts: [],
    dailyGoalMinutes: 30,
    now: anchor,
  });

  assert.equal(badges.length, 8);
  assert.equal(badges.find((b) => b.id === 'streak-7')?.unlocked, true);
  assert.equal(badges.find((b) => b.id === 'early-bird')?.unlocked, true);
  assert.equal(badges.find((b) => b.id === 'liaison-master')?.unlocked, true);
  assert.equal(badges.find((b) => b.id === 'grammar-expert')?.unlocked, true);
  assert.equal(badges.find((b) => b.id === 'reading-pioneer')?.unlocked, true);
  assert.equal(badges.find((b) => b.id === 'daily-goal-champ')?.unlocked, true);
  assert.equal(badges.find((b) => b.id === 'vocab-hunter')?.unlocked, false);
});

test('compareWaveformsAndProsody generates dual 64-bin waveforms and flags stress & question intonation markers', () => {
  const flatSamples = new Array<number>(64).fill(0.2);
  const resQuestion = compareWaveformsAndProsody('Do you like English music?', flatSamples);

  assert.equal(resQuestion.referenceEnvelope.length, 64);
  assert.equal(resQuestion.userEnvelope.length, 64);
  assert.equal(resQuestion.referencePitch.length, 64);
  assert.equal(resQuestion.userPitch.length, 64);
  assert.ok(resQuestion.rhythmMatchPct >= 42 && resQuestion.rhythmMatchPct <= 99);
  assert.ok(resQuestion.markers.some((m) => m.kind === 'stress'));
  assert.ok(resQuestion.markers.some((m) => m.kind === 'intonation' && m.word.includes('升调')));
});

test('evaluatePronunciationTranscript computes accurate 0-100 scores and word diffs', () => {
  const perfect = evaluatePronunciationTranscript(
    'Nice to meet you!',
    'nice to meet you',
  );
  assert.equal(perfect.score, 100);
  assert.equal(perfect.matchedCount, 4);
  assert.ok(perfect.wordMatches.every((w) => w.status === 'matched'));

  const partial = evaluatePronunciationTranscript(
    'I think English is useful.',
    'I think English',
  );
  assert.ok(partial.score >= 50 && partial.score < 80);
  assert.ok(partial.wordMatches.some((w) => w.status === 'missed'));
  assert.ok(partial.tips.length > 0);

  const empty = evaluatePronunciationTranscript('Hello world', '');
  assert.equal(empty.score, 0);
});

test('lookupWordInVocabulary matches exact and morphologically inflected English words', () => {
  const bundle = getBaseBundle();
  const sample = bundle.vocabulary.find((v) => v.word.toLowerCase() === 'friend');
  assert.ok(sample, 'Expected "friend" in curriculum vocabulary');

  assert.equal(lookupWordInVocabulary('friend', bundle.vocabulary)?.word.toLowerCase(), 'friend');
  assert.equal(lookupWordInVocabulary('friends', bundle.vocabulary)?.word.toLowerCase(), 'friend');
  assert.equal(lookupWordInVocabulary('Friends!', bundle.vocabulary)?.word.toLowerCase(), 'friend');
  assert.equal(lookupWordInVocabulary('nonexistentxyzword', bundle.vocabulary), null);
});

test('buildWritingComparison segments grammar, vocabulary, and coherence highlights without losing text', () => {
  const original =
    'Yesterday I go to the park with my friends. The weather was very good. And we played basketball for two hours.';
  const aiEval: WritingAiEvaluation = {
    predictedScore: 12.5,
    maxScore: 15,
    gradeBand: '二档良好 (10-12.5分)',
    subScores: { content: 3.5, grammar: 3, vocabulary: 3, coherence: 3 },
    grammarFixes: [
      {
        original: 'Yesterday I go to the park',
        corrected: 'Yesterday I went to the park',
        reasonZh: 'Yesterday 提示动作发生在过去，动词应使用一般过去时 went。',
      },
    ],
    wordUpgrades: [
      {
        basic: 'very good',
        upgraded: 'pleasant and sunny',
        usageZh: '用更具体的天气形容词替代笼统的 very good，提升中考作文亮点。',
      },
    ],
    coherenceFixes: [
      {
        original: 'And we played basketball',
        revised: 'Afterward, we played basketball',
        reasonZh: '避免句首频繁使用 And，改用时间过渡副词 Afterward 使行文更连贯。',
      },
    ],
    revisedEssay:
      'Yesterday I went to the park with my friends. The weather was pleasant and sunny. Afterward, we played basketball for two hours.',
    summaryZh: '整体内容完整，注意过去时态一致和高级形容词替换。',
    providerLabel: 'Gemini AI 引擎',
  };

  const result = buildWritingComparison(original, aiEval);
  // Reconstructing segments must preserve exact original and revised texts
  assert.equal(result.originalSegments.map((s) => s.text).join(''), original);
  assert.equal(result.revisedSegments.map((s) => s.text).join(''), aiEval.revisedEssay);

  assert.equal(result.counts.grammar, 1);
  assert.equal(result.counts.vocabulary, 1);
  assert.equal(result.counts.coherence, 1);
  assert.ok(result.originalSegments.some((s) => s.category === 'grammar' && s.text.includes('I go')));
  assert.ok(result.revisedSegments.some((s) => s.category === 'grammar' && s.text.includes('I went')));
  assert.ok(result.revisedSegments.some((s) => s.category === 'vocabulary' && s.text === 'pleasant and sunny'));
  assert.ok(result.revisedSegments.some((s) => s.category === 'coherence' && s.text.includes('Afterward')));

  // Fallback when revisedEssay is omitted still constructs a valid revised text
  const fallbackResult = buildWritingComparison(original, { ...aiEval, revisedEssay: '' });
  assert.ok(fallbackResult.revisedText.includes('Yesterday I went to the park'));
  assert.ok(fallbackResult.revisedText.includes('pleasant and sunny'));
  assert.ok(fallbackResult.revisedText.includes('Afterward, we played basketball'));
});

test('Zhongkao real exam listening bank covers recent 3 years (2024-2026) with >=21 sets across >=18 regions and valid objective MCQs', () => {
  const bundle = getBaseBundle();
  const zhongkaoListenings = bundle.listenings.filter((l) => l.source === '中考真题');
  assert.ok(
    zhongkaoListenings.length >= 21,
    `Expected >= 21 Zhongkao listenings, got ${zhongkaoListenings.length}`,
  );

  const years = new Set(zhongkaoListenings.map((l) => l.examYear));
  assert.ok(years.has(2024), 'Missing 2024 Zhongkao listenings');
  assert.ok(years.has(2025), 'Missing 2025 Zhongkao listenings');
  assert.ok(years.has(2026), 'Missing 2026 Zhongkao listenings');

  const regions = new Set(zhongkaoListenings.map((l) => l.examRegion));
  assert.ok(
    regions.size >= 18,
    `Expected Zhongkao listenings across >= 18 regions, got ${regions.size}`,
  );

  const types = new Set(zhongkaoListenings.map((l) => l.type));
  assert.ok(types.has('对话理解'), 'Missing 对话理解 in Zhongkao listenings');
  assert.ok(types.has('短文理解'), 'Missing 短文理解 in Zhongkao listenings');
  assert.ok(types.has('句子听辨'), 'Missing 句子听辨 in Zhongkao listenings');

  let totalQuestions = 0;
  const questionMap = new Map(bundle.questions.map((q) => [q.id, q]));
  for (const item of zhongkaoListenings) {
    assert.ok(item.examRegion && item.examRegion.length > 0, `${item.id} missing examRegion`);
    assert.ok(item.scriptLines.length >= 3, `${item.id} too few script lines`);
    assert.ok(item.questionIds.length >= 3, `${item.id} should have >= 3 objective questions`);
    totalQuestions += item.questionIds.length;

    for (const qId of item.questionIds) {
      const q = questionMap.get(qId);
      assert.ok(q, `${item.id} references missing question ${qId}`);
      assert.equal(q!.type, 'single_choice');
      assert.equal(q!.options?.length, 4, `${qId} should have 4 options`);
      const ans = Array.isArray(q!.correctAnswer) ? q!.correctAnswer[0] : q!.correctAnswer;
      assert.ok(q!.options!.includes(ans), `${qId} correctAnswer not found in options`);
      assert.ok(q!.explanationZh.length > 0, `${qId} missing Chinese explanation`);
    }
  }
  assert.ok(
    totalQuestions >= 65,
    `Expected >= 65 total Zhongkao listening objective questions, got ${totalQuestions}`,
  );
});

test('vocabSearchSort supports fuzzy typo/subsequence matching and sorts by error-proneness and mastery level', () => {
  assert.equal(damerauLevenshtein('freind', 'friend'), 1);
  assert.equal(damerauLevenshtein('enviroment', 'environment'), 1);

  const sampleWords: VocabularyWord[] = [
    {
      id: 'w-conv',
      word: 'conversation',
      ipa: '/ˌkɒnvəˈseɪʃn/',
      pos: 'n.',
      meaningZh: '谈话；交谈',
      bookId: '7a',
      unitId: '7a-starter-1',
      topic: '问候',
      exampleEn: 'Start a conversation.',
      exampleZh: '开始一段对话。',
      source: '教材原文',
    },
    {
      id: 'w-greet',
      word: 'greet',
      ipa: '/ɡriːt/',
      pos: 'v.',
      meaningZh: '招呼；问候',
      bookId: '7a',
      unitId: '7a-starter-1',
      topic: '问候',
      exampleEn: 'Greet your teacher.',
      exampleZh: '问候你的老师。',
      source: '教材原文',
    },
    {
      id: 'w-env',
      word: 'environment',
      ipa: '/ɪnˈvaɪrənmənt/',
      pos: 'n.',
      meaningZh: '环境',
      bookId: '8a',
      unitId: '8a-unit-1',
      topic: '环保',
      exampleEn: 'Protect the environment.',
      exampleZh: '保护环境。',
      source: '教材原文',
    },
  ];

  // Typo tolerance: "enviroment" -> "environment", "conversaton" -> "conversation"
  const typoEnv = scoreVocabularyFuzzyMatch(sampleWords[2], 'enviroment');
  assert.equal(typoEnv.matched, true);
  assert.equal(typoEnv.matchType, 'typo');

  const typoConv = scoreVocabularyFuzzyMatch(sampleWords[0], 'conversaton');
  assert.equal(typoConv.matched, true);
  assert.equal(typoConv.matchType, 'typo');

  // Ordered subsequence: "grt" -> "greet"
  const subGreet = scoreVocabularyFuzzyMatch(sampleWords[1], 'grt');
  assert.equal(subGreet.matched, true);
  assert.equal(subGreet.matchType, 'subsequence');

  // Unrelated query does not match
  assert.equal(scoreVocabularyFuzzyMatch(sampleWords[1], 'zzzzz').matched, false);

  const now = Date.now();
  const progress = {
    'w-conv': {
      ...createInitialVocabProgress('w-conv', now),
      reviewCount: 4,
      correctCount: 4,
      wrongCount: 0,
      masteryLevel: 4 as const,
    },
    'w-greet': {
      ...createInitialVocabProgress('w-greet', now),
      reviewCount: 3,
      correctCount: 1,
      wrongCount: 2,
      masteryLevel: 1 as const,
      isHardWord: true,
    },
    'w-env': {
      ...createInitialVocabProgress('w-env', now),
      reviewCount: 2,
      correctCount: 1,
      wrongCount: 1,
      masteryLevel: 2 as const,
    },
  };

  assert.ok(computeErrorPronenessScore(progress['w-greet']) > computeErrorPronenessScore(progress['w-env']));
  assert.ok(computeErrorPronenessScore(progress['w-env']) > computeErrorPronenessScore(progress['w-conv']));

  // Sort by error-proneness descending: w-greet (hard + 2 wrongs) > w-env (1 wrong) > w-conv (0 wrong)
  const byError = filterAndSortVocabulary({
    vocabulary: sampleWords,
    vocabProgress: progress,
    bookFilter: 'all',
    unitFilter: 'all',
    statusFilter: 'all',
    searchQuery: '',
    sortMode: 'error_desc',
    now,
  });
  assert.deepEqual(byError.map((i) => i.word.id), ['w-greet', 'w-env', 'w-conv']);

  // Sort by mastery ascending: w-greet (Lv.1) -> w-env (Lv.2) -> w-conv (Lv.4)
  const byMasteryAsc = filterAndSortVocabulary({
    vocabulary: sampleWords,
    vocabProgress: progress,
    bookFilter: 'all',
    unitFilter: 'all',
    statusFilter: 'all',
    searchQuery: '',
    sortMode: 'mastery_asc',
    now,
  });
  assert.deepEqual(byMasteryAsc.map((i) => i.word.id), ['w-greet', 'w-env', 'w-conv']);

  // Sort by mastery descending: w-conv (Lv.4) -> w-env (Lv.2) -> w-greet (Lv.1)
  const byMasteryDesc = filterAndSortVocabulary({
    vocabulary: sampleWords,
    vocabProgress: progress,
    bookFilter: 'all',
    unitFilter: 'all',
    statusFilter: 'all',
    searchQuery: '',
    sortMode: 'mastery_desc',
    now,
  });
  assert.deepEqual(byMasteryDesc.map((i) => i.word.id), ['w-conv', 'w-env', 'w-greet']);
});

test('buildLast7DaysVocabMasteryTrend tracks 7-day cumulative mastered and learned vocabulary progress', () => {
  const anchor = new Date(2026, 10, 26, 15, 0, 0).getTime(); // 2026-11-26 local
  const dayMs = 24 * 60 * 60 * 1000;

  // Empty progress returns 7 consecutive days at 0
  const emptyTrend = buildLast7DaysVocabMasteryTrend({}, anchor);
  assert.equal(emptyTrend.points.length, 7);
  assert.equal(emptyTrend.points[6].isToday, true);
  assert.equal(emptyTrend.points[6].dateKey, '2026-11-26');
  assert.equal(emptyTrend.points[0].dateKey, '2026-11-20');
  assert.equal(emptyTrend.summary.currentMastered, 0);
  assert.equal(emptyTrend.summary.weekMasteredGain, 0);

  // Verify updateVocabProgress stamps masteredAt at Lv.4 and clears it on drop
  let prog = updateVocabProgress(undefined, 'w-live', true, anchor - 2 * dayMs);
  prog = updateVocabProgress(prog, 'w-live', true, anchor - 2 * dayMs);
  prog = updateVocabProgress(prog, 'w-live', true, anchor - 1 * dayMs);
  assert.equal(prog.masteryLevel, 3);
  assert.equal(prog.masteredAt, undefined);

  prog = updateVocabProgress(prog, 'w-live', true, anchor);
  assert.equal(prog.masteryLevel, 4);
  assert.equal(prog.masteredAt, anchor);

  const dropped = updateVocabProgress(prog, 'w-live', false, anchor + 1000);
  assert.equal(dropped.masteryLevel, 3);
  assert.equal(dropped.masteredAt, undefined);

  const vocabProgress = {
    // Mastered 10 days ago -> contributes to pre-window baseline on all 7 days
    'w-old': {
      ...createInitialVocabProgress('w-old', anchor - 12 * dayMs),
      lastReviewedAt: anchor - 10 * dayMs,
      masteredAt: anchor - 10 * dayMs,
      reviewCount: 4,
      correctCount: 4,
      masteryLevel: 4 as const,
    },
    // Learned 4 days ago (11/22), mastered 3 days ago (11/23)
    'w-mid': {
      ...createInitialVocabProgress('w-mid', anchor - 4 * dayMs),
      lastReviewedAt: anchor - 3 * dayMs,
      masteredAt: anchor - 3 * dayMs,
      reviewCount: 4,
      correctCount: 4,
      masteryLevel: 4 as const,
    },
    // Learned 2 days ago (11/24), still consolidating at Lv.2
    'w-learning': {
      ...createInitialVocabProgress('w-learning', anchor - 2 * dayMs),
      lastReviewedAt: anchor - 1 * dayMs,
      reviewCount: 2,
      correctCount: 2,
      masteryLevel: 2 as const,
    },
    // Learned & mastered today (11/26) via updateVocabProgress
    'w-live': prog,
  };

  const trend = buildLast7DaysVocabMasteryTrend(vocabProgress, anchor);
  assert.equal(trend.points.length, 7);
  // Cumulative mastered: [11/20: 1, 11/21: 1, 11/22: 1, 11/23: 2, 11/24: 2, 11/25: 2, 11/26: 3]
  assert.deepEqual(
    trend.points.map((p) => p.cumulativeMastered),
    [1, 1, 1, 2, 2, 2, 3],
  );
  // Cumulative learned (Lv.1+): w-old (pre), w-mid (11/22), w-learning (11/24), w-live (11/24)
  assert.deepEqual(
    trend.points.map((p) => p.cumulativeLearned),
    [1, 1, 2, 2, 4, 4, 4],
  );
  // Daily new mastered
  assert.deepEqual(
    trend.points.map((p) => p.newMastered),
    [0, 0, 0, 1, 0, 0, 1],
  );
  assert.equal(trend.summary.currentMastered, 3);
  assert.equal(trend.summary.currentLearned, 4);
  assert.equal(trend.summary.weekMasteredGain, 2);
  assert.equal(trend.summary.weekLearnedGain, 3);
});

test('summarizeDueReviewWords calculates due words, overdue ordering, and upcoming schedule from nextReviewAt', () => {
  const now = new Date(2026, 10, 26, 18, 0, 0).getTime();
  const hourMs = 60 * 60 * 1000;
  const dayMs = 24 * hourMs;

  const sampleWords: VocabularyWord[] = [
    {
      id: 'w-overdue-2d',
      word: 'greet',
      ipa: '/ɡriːt/',
      pos: 'v.',
      meaningZh: '问候',
      bookId: '7a',
      unitId: '7a-starter-1',
      topic: '问候',
      exampleEn: 'Greet your friends.',
      exampleZh: '问候朋友。',
      source: '教材原文',
    },
    {
      id: 'w-overdue-3h',
      word: 'spell',
      ipa: '/spel/',
      pos: 'v.',
      meaningZh: '拼写',
      bookId: '7a',
      unitId: '7a-starter-1',
      topic: '问候',
      exampleEn: 'Spell your name.',
      exampleZh: '拼写你的名字。',
      source: '教材原文',
    },
    {
      id: 'w-upcoming-6h',
      word: 'tidy',
      ipa: '/ˈtaɪdi/',
      pos: 'adj.',
      meaningZh: '整洁的',
      bookId: '7a',
      unitId: '7a-starter-2',
      topic: '日常',
      exampleEn: 'Keep tidy.',
      exampleZh: '保持整洁。',
      source: '教材原文',
    },
    {
      id: 'w-max-lv5',
      word: 'friend',
      ipa: '/frend/',
      pos: 'n.',
      meaningZh: '朋友',
      bookId: '7a',
      unitId: '7a-unit-1',
      topic: '交友',
      exampleEn: 'My best friend.',
      exampleZh: '我最好的朋友。',
      source: '教材原文',
    },
  ];

  const progress = {
    'w-overdue-2d': {
      ...createInitialVocabProgress('w-overdue-2d', now - 4 * dayMs),
      reviewCount: 2,
      correctCount: 1,
      wrongCount: 1,
      masteryLevel: 1 as const,
      nextReviewAt: now - 2 * dayMs,
    },
    'w-overdue-3h': {
      ...createInitialVocabProgress('w-overdue-3h', now - 2 * dayMs),
      reviewCount: 1,
      correctCount: 1,
      wrongCount: 0,
      masteryLevel: 2 as const,
      nextReviewAt: now - 3 * hourMs,
    },
    'w-upcoming-6h': {
      ...createInitialVocabProgress('w-upcoming-6h', now - dayMs),
      reviewCount: 2,
      correctCount: 2,
      wrongCount: 0,
      masteryLevel: 2 as const,
      nextReviewAt: now + 6 * hourMs,
    },
    // Lv.5 is fully mastered and must NOT appear in due list even if nextReviewAt <= now
    'w-max-lv5': {
      ...createInitialVocabProgress('w-max-lv5', now - 40 * dayMs),
      reviewCount: 5,
      correctCount: 5,
      wrongCount: 0,
      masteryLevel: 5 as const,
      nextReviewAt: now - dayMs,
    },
  };

  const summary = summarizeDueReviewWords(sampleWords, progress, now);
  assert.equal(summary.dueCount, 2);
  assert.equal(summary.overdueMoreThan24hCount, 1);
  assert.equal(summary.upcomingIn24hCount, 1);
  assert.equal(summary.nextUpcomingAt, now + 6 * hourMs);
  assert.deepEqual(
    summary.dueWords.map((item) => item.word.id),
    ['w-overdue-2d', 'w-overdue-3h'],
  );

  assert.equal(formatOverdueDurationZh(30 * 1000), '刚刚到期');
  assert.equal(formatOverdueDurationZh(3 * hourMs), '已到期 3 小时');
  assert.equal(formatOverdueDurationZh(2 * dayMs), '已逾期 2 天');
});

test('preferred speech accent (en-US vs en-GB) prioritizes matching system TTS voice', () => {
  const sampleVoices = [
    { voiceURI: 'v-zh', name: 'Ting-Ting', lang: 'zh-CN', localService: true },
    { voiceURI: 'v-gb', name: 'Daniel', lang: 'en-GB', localService: true },
    { voiceURI: 'v-us', name: 'Samantha', lang: 'en-US', localService: true },
    { voiceURI: 'v-au', name: 'Karen', lang: 'en-AU', localService: true },
  ];

  // Switch to American English (en-US)
  setPreferredSpeechAccent('en-US');
  assert.equal(getPreferredSpeechAccent(), 'en-US');
  const usFirst = normalizeSpeechVoices(sampleVoices, 'en-US');
  assert.equal(usFirst[0].lang, 'en-US');
  assert.equal(usFirst[1].lang, 'en-GB');
  assert.equal(selectBestSpeechVoice(sampleVoices, '')?.voiceURI, 'v-us');

  // Switch back to British English (en-GB)
  setPreferredSpeechAccent('en-GB');
  assert.equal(getPreferredSpeechAccent(), 'en-GB');
  const gbFirst = normalizeSpeechVoices(sampleVoices, 'en-GB');
  assert.equal(gbFirst[0].lang, 'en-GB');
  assert.equal(gbFirst[1].lang, 'en-US');
  assert.equal(selectBestSpeechVoice(sampleVoices, '')?.voiceURI, 'v-gb');

  // Explicit voiceURI still overrides accent default
  assert.equal(selectBestSpeechVoice(sampleVoices, 'v-us', 'en-GB')?.voiceURI, 'v-us');
});

test('buildVocabChoiceOptions produces semantically close, non-repeating distractors with distinct meanings', () => {
  const bundle = getBaseBundle();
  const { vocabulary } = bundle;

  const recent: string[] = [];
  const distractorSets: string[] = [];

  for (let i = 0; i < 10; i += 1) {
    const target = vocabulary[i];
    const opts = buildVocabChoiceOptions({
      targetWord: target,
      vocabulary,
      mode: 'en_to_zh',
      recentWordIds: recent.slice(-16),
      seed: i,
    });

    assert.equal(opts.length, 4, `Expected 4 options for ${target.word}`);
    assert.ok(
      opts.some((o) => o.id === target.id),
      `Target word ${target.word} must be present in options`,
    );

    const uniqueIds = new Set(opts.map((o) => o.id));
    assert.equal(uniqueIds.size, 4, `Options for ${target.word} must have 4 unique IDs`);

    const uniqueMeanings = new Set(opts.map((o) => o.meaningZh.trim()));
    assert.equal(uniqueMeanings.size, 4, `Options for ${target.word} must have 4 distinct Chinese meanings`);

    const distractors = opts.filter((o) => o.id !== target.id);
    const targetPos = normalizePosTags(target.pos);
    const samePosCount = distractors.filter((d) =>
      normalizePosTags(d.pos).some((tag) => targetPos.includes(tag)),
    ).length;
    assert.ok(
      samePosCount >= 2,
      `Expected >=2 same-POS distractors for ${target.word} (${target.pos}), got ${samePosCount}`,
    );

    distractorSets.push(distractors.map((d) => d.id).sort().join(','));
    recent.push(target.id, ...distractors.map((d) => d.id));
  }

  // Every question across the 10-card run must have a distinct distractor set (no static top-3 repetition)
  assert.equal(new Set(distractorSets).size, 10);

  // formatChoiceMeaningLabel must not duplicate embedded POS prefixes
  assert.equal(
    formatChoiceMeaningLabel({ pos: 'v. & n.', meaningZh: 'v. 要紧 n. 问题' }),
    'v. 要紧 n. 问题',
  );
  assert.equal(
    formatChoiceMeaningLabel({ pos: 'n.', meaningZh: '书包' }),
    'n. 书包',
  );
});

test('aiTutorConfig provides role-specific system instructions, free-tier Gemini models, and safe history sanitization', () => {
  assert.equal(AI_TUTOR_ROLES.length, 3);
  const tutor = getAiTutorRole('tutor');
  assert.equal(tutor.geminiModel, 'gemini-4-hydrogen');
  const quick = getAiTutorRole('quick_qa');
  assert.equal(quick.geminiModel, 'gemini-3.1-flash-lite');
  const fallback = getAiTutorRole('unknown');
  assert.equal(fallback.id, 'tutor');

  const sys = buildTutorSystemInstruction(tutor, '八年级上册');
  assert.ok(sys.includes('八年级上册'));
  assert.ok(sys.includes('Chinese junior high school'));

  const sanitized = sanitizeChatHistory(
    [
      { role: 'user', text: '  Hello tutor!  ' },
      { role: 'invalid', text: 'ignored' },
      { role: 'model', text: '' },
      { role: 'model', text: 'Hi! How can I help you today?' },
    ],
    10,
    100,
  );
  assert.deepEqual(sanitized, [
    { role: 'user', text: 'Hello tutor!' },
    { role: 'model', text: 'Hi! How can I help you today?' },
  ]);
});

test('grammar learning center covers all 16 English tenses (4x4 matrix) and comprehensive English in Use categories', () => {
  const bundle = getBaseBundle();
  const { grammar, questions } = bundle;

  // 16 English Tenses in 时态体系
  const tensePoints = grammar.filter((g) => g.category === '时态体系');
  assert.equal(tensePoints.length, 16, `Expected all 16 English tenses in 时态体系, got ${tensePoints.length}`);

  // All 5 grammar categories are comprehensively populated (>= 4 topics each, >= 34 total)
  assert.ok(grammar.length >= 34, `Expected >= 34 comprehensive grammar points, got ${grammar.length}`);
  const categories = ['时态体系', '基础语法', '动词体系', '句子结构', '重要句型'] as const;
  for (const cat of categories) {
    const items = grammar.filter((g) => g.category === cat);
    const minExpected = cat === '时态体系' ? 16 : 4;
    assert.ok(
      items.length >= minExpected,
      `Expected >= ${minExpected} grammar items in category ${cat}, got ${items.length}`,
    );
  }

  const questionMap = new Map(questions.map((q) => [q.id, q]));

  // Every grammar point has >= 3 clear typical examples with highlights and valid linked quiz questions
  for (const gp of grammar) {
    assert.ok(
      gp.examples.length >= 3,
      `Grammar point ${gp.id} (${gp.title}) should have >= 3 typical examples, got ${gp.examples.length}`,
    );
    for (const ex of gp.examples) {
      assert.ok(ex.en.length > 10, `Example in ${gp.id} has empty/too short English sentence`);
      assert.ok(ex.zh.length > 4, `Example in ${gp.id} has empty/too short Chinese translation`);
      assert.ok(ex.highlight && ex.highlight.length > 0, `Example in ${gp.id} must have a tense/structure highlight`);
    }
    assert.ok(gp.structures.length >= 1, `${gp.id} missing structures`);
    assert.ok(gp.usageConditions.length >= 1, `${gp.id} missing usageConditions`);
    assert.ok(gp.commonMistakes.length >= 1, `${gp.id} missing commonMistakes`);
    assert.ok(gp.comparison.length >= 1, `${gp.id} missing comparison`);
    assert.ok(gp.exerciseIds.length >= 1, `${gp.id} missing exerciseIds`);

    if (gp.category === '时态体系') {
      assert.ok(
        gp.exerciseIds.length >= 3 && gp.exerciseIds.length <= 5,
        `Tense ${gp.id} (${gp.title}) must have 3-5 typical practice questions, got ${gp.exerciseIds.length}`,
      );
      assert.equal(
        new Set(gp.exerciseIds).size,
        gp.exerciseIds.length,
        `Tense ${gp.id} has duplicate exerciseIds`,
      );
    }

    for (const qId of gp.exerciseIds) {
      const q = questionMap.get(qId);
      assert.ok(q, `Grammar point ${gp.id} references missing question ID ${qId}`);
      assert.ok(q!.options && q!.options.length === 4, `Grammar question ${qId} must have 4 options`);
      const expected = Array.isArray(q!.correctAnswer) ? q!.correctAnswer[0] : q!.correctAnswer;
      assert.ok(
        q!.options!.includes(expected),
        `Grammar question ${qId} correctAnswer "${expected}" not in options`,
      );
      assert.ok(q!.explanationZh.length > 8, `Grammar question ${qId} missing detailed explanationZh`);
    }
  }
});

test('computeExamCountdown calculates remaining days, phases, and validates custom Zhongkao dates accurately', () => {
  const anchor = new Date(2026, 10, 29, 10, 0, 0).getTime(); // 2026-11-29 local

  // Default target date when past June 20th rolls over to next year June 20th
  assert.equal(getDefaultZhongkaoDate(anchor), '2027-06-20');
  assert.equal(
    getDefaultZhongkaoDate(new Date(2026, 2, 15, 9, 0, 0).getTime()),
    '2026-06-20',
  );

  // Upcoming date (2027-06-20 from 2026-11-29 = 203 days = 29 weeks 0 days)
  const upcoming = computeExamCountdown('2027-06-20', anchor);
  assert.equal(upcoming.valid, true);
  assert.equal(upcoming.status, 'upcoming');
  assert.equal(upcoming.remainingDays, 203);
  assert.equal(upcoming.weeks, 29);
  assert.equal(upcoming.extraDays, 0);
  assert.equal(upcoming.phaseLabel, '夯实基础期');

  // Urgent 20-day sprint phase
  const sprint = computeExamCountdown('2026-12-19', anchor);
  assert.equal(sprint.valid, true);
  assert.equal(sprint.remainingDays, 20);
  assert.equal(sprint.phaseLabel, '考前冲刺期');

  // Exact exam day
  const examDay = computeExamCountdown('2026-11-29', anchor);
  assert.equal(examDay.valid, true);
  assert.equal(examDay.status, 'today');
  assert.equal(examDay.remainingDays, 0);

  // Passed date
  const passed = computeExamCountdown('2026-11-20', anchor);
  assert.equal(passed.valid, true);
  assert.equal(passed.status, 'passed');
  assert.equal(passed.remainingDays, -9);

  // Invalid / impossible calendar dates are rejected
  assert.equal(parseLocalDateKey('2027-02-30'), null);
  assert.equal(parseLocalDateKey(''), null);
  assert.equal(computeExamCountdown('not-a-date', anchor).valid, false);
});

test('dashboardAnalytics builds 14-day Recharts study duration series, 7-module completion, and habit heatmap cells', () => {
  const anchor = new Date(2026, 10, 29, 14, 0, 0).getTime(); // 2026-11-29
  const dayMs = 24 * 60 * 60 * 1000;
  const logs = [
    {
      id: 'l1',
      dateKey: '2026-11-29',
      module: 'vocabulary' as const,
      title: '词汇复习',
      minutes: 25,
      timestamp: anchor,
    },
    {
      id: 'l2',
      dateKey: '2026-11-29',
      module: 'grammar' as const,
      title: '时态专项',
      minutes: 15,
      timestamp: anchor - 1000,
    },
    {
      id: 'l3',
      dateKey: '2026-11-27',
      module: 'listening' as const,
      title: '中考听力真题',
      minutes: 35,
      timestamp: anchor - 2 * dayMs,
    },
  ];

  // 14-day study duration line series
  const duration = buildStudyDurationSeries(logs, 30, 14, anchor);
  assert.equal(duration.points.length, 14);
  assert.equal(duration.totalMinutes, 75);
  assert.equal(duration.activeDays, 2);
  assert.equal(duration.goalMetDays, 2); // 40m on 11-29 & 35m on 11-27 both >= 30m
  const todayPt = duration.points[13];
  assert.equal(todayPt.dateKey, '2026-11-29');
  assert.equal(todayPt.minutes, 40);
  assert.equal(todayPt.sessions, 2);
  assert.equal(todayPt.topModuleLabel, '核心词汇');

  // 7-module completion breakdown
  const modules = buildModuleCompletionData({
    completedUnits: 10,
    totalUnits: 47,
    learnedOrMasteredVocab: 150,
    totalVocab: 1000,
    completedGrammar: 16,
    totalGrammar: 34,
    practicedPhonemes: 24,
    totalPhonemes: 48,
    completedListenings: 7,
    totalListenings: 21,
    completedReadings: 4,
    totalReadings: 20,
    savedWritingsCount: 2,
    totalWritingPrompts: 10,
    studyLogs: logs,
    now: anchor,
  });
  assert.equal(modules.length, 7);
  assert.equal(modules.find((m) => m.key === 'pronunciation')?.completionPct, 50);
  assert.equal(modules.find((m) => m.key === 'vocabulary')?.recentMinutes, 25);
  assert.equal(modules.find((m) => m.key === 'listening')?.recentMinutes, 35);

  // 14 x 7 habit heatmap
  const heatmap = buildModuleHabitHeatmapData(logs, 14, anchor);
  assert.equal(heatmap.cells.length, 14 * 7);
  assert.equal(heatmap.activeCellsCount, 3);
  assert.equal(heatmap.mostPracticedModule, '听力训练');
  const listenCell = heatmap.cells.find(
    (c) => c.dateKey === '2026-11-27' && c.moduleId === 'listening',
  );
  assert.equal(listenCell?.intensityLevel, 4); // 35m >= 30m
});

test('mistakeTags automatically classifies grammar, vocabulary, cloze, reading, listening, and pronunciation mistakes and filters by tag', () => {
  const sampleMistakes = [
    {
      id: 'm-grammar',
      questionId: 'q1',
      prompt: 'He ____ to Shanghai twice.',
      knowledgeId: 'g-present-perfect',
      knowledgeLabel: '语法：现在完成时',
      module: 'grammar' as const,
      correctAnswer: 'has been',
      lastUserAnswer: 'has gone',
      wrongCount: 2,
      firstWrongAt: 1000,
      lastWrongAt: 2000,
      mastered: false,
      isFavorite: false,
      explanationZh: '去过已回用 has been to。',
    },
    {
      id: 'm-vocab',
      questionId: 'q2',
      prompt: 'We should ____ making the same mistake.',
      knowledgeId: 'v-avoid',
      knowledgeLabel: '词汇：动词词义辨析与搭配',
      module: 'vocabulary' as const,
      correctAnswer: 'avoid',
      lastUserAnswer: 'refuse',
      wrongCount: 1,
      firstWrongAt: 1000,
      lastWrongAt: 2000,
      mastered: false,
      isFavorite: false,
      explanationZh: 'avoid doing sth.',
    },
    {
      id: 'm-cloze',
      questionId: 'q3',
      prompt: '【完形填空】She felt tired. ____, she kept running until the end.',
      knowledgeId: 'zk-cloze-1',
      knowledgeLabel: '完形填空：上下文转折连词',
      module: 'zhongkao' as const,
      correctAnswer: 'However',
      lastUserAnswer: 'So',
      wrongCount: 3,
      firstWrongAt: 1000,
      lastWrongAt: 2000,
      mastered: false,
      isFavorite: true,
      explanationZh: '前后语境转折用 However。',
    },
    {
      id: 'm-reading',
      questionId: 'q4',
      prompt: 'What is the main idea of Paragraph 2?',
      knowledgeId: 'rd-main-idea',
      knowledgeLabel: '阅读理解：主旨大意归纳',
      module: 'reading' as const,
      correctAnswer: 'Protecting wetland birds',
      lastUserAnswer: 'Building more parks',
      wrongCount: 1,
      firstWrongAt: 1000,
      lastWrongAt: 2000,
      mastered: false,
      isFavorite: false,
      explanationZh: '第二段围绕湿地鸟类保护展开。',
    },
  ];

  const gTags = deriveMistakeTags(sampleMistakes[0]);
  assert.equal(gTags.primaryTag, '语法');
  assert.ok(gTags.categoryTags.includes('语法'));
  assert.equal(gTags.topicTag, '现在完成时');

  const vTags = deriveMistakeTags(sampleMistakes[1]);
  assert.equal(vTags.primaryTag, '词汇');
  assert.ok(vTags.categoryTags.includes('词汇'));
  assert.equal(extractCleanTopicTag('词汇：动词词义辨析与搭配'), '动词词义辨析与搭配');

  const cTags = deriveMistakeTags(sampleMistakes[2]);
  assert.equal(cTags.primaryTag, '完形填空');
  assert.ok(cTags.categoryTags.includes('完形填空'));

  const rTags = deriveMistakeTags(sampleMistakes[3]);
  assert.equal(rTags.primaryTag, '阅读理解');
  assert.ok(rTags.categoryTags.includes('阅读理解'));

  const counts = countMistakesByTag(sampleMistakes);
  assert.equal(counts.all, 4);
  assert.ok(counts['语法'] >= 1);
  assert.ok(counts['词汇'] >= 1);
  assert.equal(counts['完形填空'], 1);
  assert.equal(counts['阅读理解'], 1);

  const clozeOnly = filterMistakesByTag(sampleMistakes, '完形填空');
  assert.equal(clozeOnly.length, 1);
  assert.equal(clozeOnly[0].id, 'm-cloze');

  const readingOnly = filterMistakesByTag(sampleMistakes, '阅读理解');
  assert.equal(readingOnly.length, 1);
  assert.equal(readingOnly[0].id, 'm-reading');
});

test('AdaptiveKnowledgeMasteryEngine classifies mastered/vague/not_mastered, decays memory over time, and plans next-stage content', () => {
  const engine = new AdaptiveKnowledgeMasteryEngine();
  const t0 = new Date('2026-11-01T08:00:00Z').getTime();
  const DAY = 24 * 60 * 60 * 1000;

  // 1. Clean correct answer without hints -> mastered
  const rMastered = engine.evaluateSignal(undefined, {
    knowledgeId: 'kp-1',
    isCorrect: true,
    hintUsed: false,
    timestamp: t0,
  });
  assert.equal(rMastered.status, 'mastered');
  assert.ok(rMastered.masteryScore >= 80);

  // 2. Correct answer WITH hint -> vague (not falsely marked mastered)
  const rVague = engine.evaluateSignal(undefined, {
    knowledgeId: 'kp-2',
    isCorrect: true,
    hintUsed: true,
    timestamp: t0,
  });
  assert.equal(rVague.status, 'vague');

  // 3. Wrong answer -> not_mastered; requires consecutive clean corrects to recover to mastered
  let rWeak = engine.evaluateSignal(undefined, {
    knowledgeId: 'kp-3',
    isCorrect: false,
    timestamp: t0,
  });
  assert.equal(rWeak.status, 'not_mastered');

  rWeak = engine.evaluateSignal(rWeak, {
    knowledgeId: 'kp-3',
    isCorrect: true,
    timestamp: t0 + 1000,
  });
  // Still vague after only 1 recovery correct because wrongCount > 0 and consecutiveCorrect < 2
  assert.equal(rWeak.status, 'vague');

  rWeak = engine.evaluateSignal(rWeak, {
    knowledgeId: 'kp-3',
    isCorrect: true,
    timestamp: t0 + 2000,
  });
  rWeak = engine.evaluateSignal(rWeak, {
    knowledgeId: 'kp-3',
    isCorrect: true,
    timestamp: t0 + 3000,
  });
  assert.equal(rWeak.status, 'mastered');

  // 4. Forgetting curve decay degrades mastered -> vague -> not_mastered over time
  const after2Days = engine.getEffectiveMastery(rMastered, t0 + 2 * DAY);
  assert.equal(after2Days.status, 'vague');
  assert.equal(after2Days.isDueForReview, true);

  const after10Days = engine.getEffectiveMastery(rMastered, t0 + 10 * DAY);
  assert.equal(after10Days.status, 'not_mastered');
  assert.ok(after10Days.retentionPct < 35);

  // 5. Next-stage learning plan prioritizes not_mastered > due_review > vague > new
  const catalog: KnowledgePointDescriptor[] = [
    { id: 'kp-1', label: '一般现在时', domain: 'grammar', unitId: 'u1', orderIndex: 0 },
    { id: 'kp-2', label: '现在进行时', domain: 'grammar', unitId: 'u1', orderIndex: 1 },
    { id: 'kp-3', label: '一般过去时', domain: 'grammar', unitId: 'u1', orderIndex: 2 },
    { id: 'kp-4', label: '现在完成时', domain: 'grammar', unitId: 'u1', orderIndex: 3, prerequisites: ['kp-3'] },
  ];

  const state = engine.evaluateBatch(
    {},
    [
      { knowledgeId: 'kp-1', isCorrect: true, timestamp: t0 }, // mastered at t0, due at t0 + 1.5d
      { knowledgeId: 'kp-2', isCorrect: true, hintUsed: true, timestamp: t0 }, // vague
      { knowledgeId: 'kp-3', isCorrect: false, timestamp: t0 }, // not_mastered
    ],
  );

  const plan = engine.getNextStagePlan(catalog, state, {
    unitId: 'u1',
    limit: 4,
    now: t0 + 6 * 60 * 60 * 1000, // 6 hours later
  });
  assert.equal(plan.canAdvanceToNextUnit, false);
  assert.equal(plan.statusCounts.not_mastered, 1);
  assert.equal(plan.statusCounts.vague, 1);
  assert.equal(plan.statusCounts.mastered, 1);
  assert.equal(plan.statusCounts.unlearned, 1);
  assert.equal(plan.items[0].knowledgeId, 'kp-3');
  assert.equal(plan.items[0].category, 'remediate_not_mastered');
});

test('createUnitTestMountAdapter decouples and mounts an arbitrary external textbook unit test seamlessly', () => {
  interface CustomTextbookItem {
    itemCode: string;
    conceptCode: string;
    conceptName: string;
    unitSlug: string;
  }
  interface CustomAttemptOutcome {
    conceptCode: string;
    passed: boolean;
    usedHint: boolean;
  }

  const customAdapter = createUnitTestMountAdapter<CustomTextbookItem, CustomAttemptOutcome>({
    adapterId: 'fltrp-unit-test-v1',
    name: '外研版自定义单元测试适配器',
    getKnowledgeDescriptor: (q, idx) => ({
      id: q.conceptCode,
      label: q.conceptName,
      domain: 'grammar',
      unitId: q.unitSlug,
      orderIndex: idx,
    }),
    getQuestionKnowledgeId: (q) => q.conceptCode,
    mapResultToSignal: (res, now) => ({
      knowledgeId: res.conceptCode,
      isCorrect: res.passed,
      hintUsed: res.usedHint,
      source: 'fltrp_unit_test',
      timestamp: now,
    }),
  });

  const bank: CustomTextbookItem[] = [
    { itemCode: 'T1', conceptCode: 'c-passive', conceptName: '一般过去时被动语态', unitSlug: '9a-u1' },
    { itemCode: 'T2', conceptCode: 'c-passive', conceptName: '一般过去时被动语态', unitSlug: '9a-u1' },
    { itemCode: 'T3', conceptCode: 'c-clause', conceptName: 'that引导的定语从句', unitSlug: '9a-u1' },
    { itemCode: 'T4', conceptCode: 'c-modal', conceptName: '情态动词表推测', unitSlug: '9a-u1' },
  ];

  const engine = new AdaptiveKnowledgeMasteryEngine();
  const catalog = customAdapter.extractCatalog(bank);
  assert.equal(catalog.length, 3);

  const signals = customAdapter.toPerformanceSignals([
    { conceptCode: 'c-passive', passed: false, usedHint: false },
    { conceptCode: 'c-clause', passed: true, usedHint: true },
  ]);
  const state = engine.evaluateBatch({}, signals);
  const plan = engine.getNextStagePlan(catalog, state, { unitId: '9a-u1', limit: 3 });
  const nextQuestions = customAdapter.selectNextTestItems(bank, plan, 3);

  assert.equal(nextQuestions.length, 3);
  // First two selected items target the not_mastered concept 'c-passive'
  assert.equal(nextQuestions[0].conceptCode, 'c-passive');
  assert.equal(nextQuestions[1].conceptCode, 'c-passive');
  assert.equal(nextQuestions[2].conceptCode, 'c-clause');
});

test('getRecommendedNextModule recommends matching textbook unit or special module based on not_mastered and vague points', () => {
  const engine = new AdaptiveKnowledgeMasteryEngine();
  const t0 = new Date('2026-11-30T10:00:00Z').getTime();
  const bundle = getBaseBundle();

  // Case 1: Multiple weak/vague points tied to a specific textbook unit -> recommend textbook_unit
  const unitCatalog: KnowledgePointDescriptor[] = [
    { id: 'u7a-1-kp1', label: '一般现在时 be 动词', domain: 'grammar', bookId: '7a', unitId: '7a-unit-1' },
    { id: 'u7a-1-kp2', label: '人称代词主格', domain: 'grammar', bookId: '7a', unitId: '7a-unit-1' },
    { id: 'u7a-2-kp1', label: '名词所有格', domain: 'grammar', bookId: '7a', unitId: '7a-unit-2' },
  ];

  const unitState = engine.evaluateBatch({}, [
    { knowledgeId: 'u7a-1-kp1', isCorrect: false, timestamp: t0 },
    { knowledgeId: 'u7a-1-kp2', isCorrect: true, hintUsed: true, timestamp: t0 },
    { knowledgeId: 'u7a-2-kp1', isCorrect: true, timestamp: t0 },
  ]);

  const unitRec = getRecommendedNextModule({
    knowledgeMastery: unitState,
    catalog: unitCatalog,
    units: bundle.units,
    now: t0,
  });
  assert.equal(unitRec.recommendationType, 'textbook_unit');
  assert.equal(unitRec.targetSection, 'curriculum');
  assert.equal(unitRec.targetUnitId, '7a-unit-1');
  assert.equal(unitRec.counts.notMastered, 1);
  assert.equal(unitRec.counts.vague, 1);
  assert.equal(unitRec.counts.mastered, 1);

  // Case 2: Cross-unit thematic weak points (no unitId) -> recommend corresponding special module
  const specialCatalog: KnowledgePointDescriptor[] = [
    { id: 'rd-inference', label: '阅读理解推理判断', domain: 'reading' },
    { id: 'rd-main', label: '阅读理解主旨大意', domain: 'reading' },
    { id: 'gr-tense', label: '一般过去时', domain: 'grammar' },
  ];
  const specialState = engine.evaluateBatch({}, [
    { knowledgeId: 'rd-inference', isCorrect: false, timestamp: t0 },
    { knowledgeId: 'rd-main', isCorrect: true, hintUsed: true, timestamp: t0 },
    { knowledgeId: 'gr-tense', isCorrect: true, timestamp: t0 },
  ]);
  const specialRec = getRecommendedNextModule({
    knowledgeMastery: specialState,
    catalog: specialCatalog,
    now: t0,
  });
  assert.equal(specialRec.recommendationType, 'special_module');
  assert.equal(specialRec.targetSection, 'reading');
  assert.equal(specialRec.focusKnowledgePoints.length, 2);

  // Case 3: All evaluated points mastered -> advance_next
  const cleanState = engine.evaluateBatch({}, [
    { knowledgeId: 'gr-tense', isCorrect: true, timestamp: t0 },
  ]);
  const advanceRec = getRecommendedNextModule({
    knowledgeMastery: cleanState,
    catalog: [{ id: 'gr-tense', label: '一般过去时', domain: 'grammar' }],
    now: t0,
  });
  assert.equal(advanceRec.recommendationType, 'advance_next');
});

test('buildLast30DaysKnowledgeMasteryTrend produces 30 daily points tracking mastered/vague/notMastered progression', () => {
  const engine = new AdaptiveKnowledgeMasteryEngine();
  const anchor = new Date(2026, 10, 30, 15, 0, 0).getTime(); // 2026-11-30
  const DAY = 24 * 60 * 60 * 1000;

  let state = engine.evaluateBatch({}, [
    // kp-a: wrong 10 days ago -> recovered 2 days ago (mastered)
    { knowledgeId: 'kp-a', isCorrect: false, timestamp: anchor - 10 * DAY },
    { knowledgeId: 'kp-a', isCorrect: true, timestamp: anchor - 3 * DAY },
    { knowledgeId: 'kp-a', isCorrect: true, timestamp: anchor - 2 * DAY },
    { knowledgeId: 'kp-a', isCorrect: true, timestamp: anchor - 1 * DAY },
    // kp-b: hintUsed today -> vague
    { knowledgeId: 'kp-b', isCorrect: true, hintUsed: true, timestamp: anchor },
    // kp-c: wrong today -> not_mastered
    { knowledgeId: 'kp-c', isCorrect: false, timestamp: anchor },
  ]);

  const trend = buildLast30DaysKnowledgeMasteryTrend(state, { days: 30, now: anchor, engine });
  assert.equal(trend.points.length, 30);
  assert.equal(trend.hasAnyHistory, true);
  assert.equal(trend.points[0].totalEvaluated, 0);
  // 10 days ago (index 19): kp-a was not_mastered
  assert.equal(trend.points[19].notMastered, 1);
  assert.equal(trend.points[19].mastered, 0);
  // Today (index 29): kp-a mastered, kp-b vague, kp-c not_mastered
  assert.equal(trend.latestMastered, 1);
  assert.equal(trend.latestVague, 1);
  assert.equal(trend.latestNotMastered, 1);
  assert.equal(trend.points[29].totalEvaluated, 3);
  assert.equal(trend.masteredDelta30d, 1);
});

test('calculateWordPopoverPosition places floating dictionary below clicked word with scroll offset and viewport clamping', () => {
  // Normal position with vertical scroll offset in long article
  const pos1 = calculateWordPopoverPosition(
    { left: 320, right: 390, top: 240, bottom: 266, width: 70, height: 26 },
    { scrollX: 0, scrollY: 450, viewportWidth: 1280 },
  );
  assert.equal(pos1.top, 266 + 450 + 8); // directly below anchor bottom + scrollY + gap
  assert.equal(pos1.left, 320);
  assert.equal(pos1.arrowLeft, 35); // centered under 70px wide word

  // Near right edge of viewport -> clamps left so popover doesn't overflow right edge
  const posRightEdge = calculateWordPopoverPosition(
    { left: 1180, right: 1240, top: 100, bottom: 124, width: 60, height: 24 },
    { scrollX: 0, scrollY: 200, viewportWidth: 1280 },
    288,
    8,
    12,
  );
  assert.equal(posRightEdge.top, 124 + 200 + 8);
  assert.equal(posRightEdge.left, 1280 - 288 - 12);
  assert.ok(posRightEdge.arrowLeft > 200);
});






