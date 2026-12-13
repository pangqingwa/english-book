import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTodayEbbinghausReviewPlan,
  computeEbbinghausRetentionPct,
  createDefaultEbbinghausReminderState,
  DAY_MS,
  EBBINGHAUS_REMINDER_STORAGE_KEY,
  formatLocalDateKey,
  loadEbbinghausReminderState,
  matchEbbinghausStageDays,
  resetTodayEbbinghausStatuses,
  saveEbbinghausReminderState,
  setEbbinghausCollapsedForDate,
  toggleEbbinghausReminderEnabled,
  toggleEbbinghausTaskCompleted,
  toggleEbbinghausTaskSnoozed,
  type StorageLike,
} from './ebbinghausReminder';
import type {
  CurriculumUnit,
  GrammarPoint,
  MistakeRecord,
  UnitProgressState,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning';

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
  };
}

const sampleVocabulary: VocabularyWord[] = [
  {
    id: 'w-1',
    word: 'habit',
    ipa: '/ˈhæbɪt/',
    pos: 'n.',
    meaningZh: '习惯',
    bookId: '7a',
    unitId: '7a-u1',
    topic: '日常生活',
    exampleEn: 'Reading is a good habit.',
    exampleZh: '阅读是一个好习惯。',
    source: '系统原创',
  },
  {
    id: 'w-2',
    word: 'improve',
    ipa: '/ɪmˈpruːv/',
    pos: 'v.',
    meaningZh: '提高；改善',
    bookId: '7a',
    unitId: '7a-u2',
    topic: '学习成长',
    exampleEn: 'Reviewing helps improve memory.',
    exampleZh: '复习有助于提升记忆力。',
    source: '系统原创',
  },
];

const sampleUnits: CurriculumUnit[] = [
  {
    id: '7a-u1',
    bookId: '7a',
    unitNumber: 'Unit 1',
    title: 'You and Me',
    page: 19,
    themeZh: '自我介绍与交友',
    objectives: ['介绍自己与朋友'],
    sectionA: {
      guidingQuestion: 'How do we get to know each other?',
      listening: '对话理解',
      speaking: '自我介绍',
    },
    sectionB: {
      guidingQuestion: 'What do we need to know about a new friend?',
      reading: '个人简介阅读',
      writing: '交友短文',
    },
    project: 'Make your personal profile',
    projectSteps: ['写出个人档案'],
    contentStatus: 'pilot_ready',
    source: '教材目录信息',
  },
];

const sampleGrammar: GrammarPoint[] = [
  {
    id: 'g-present-simple',
    category: '时态体系',
    title: '一般现在时',
    subtitle: '习惯与事实表达',
    bookId: '7a',
    unitId: '7a-u1',
    isSystemExtension: false,
    source: '系统原创',
    plainExplanation: '表示经常性、习惯性动作或客观事实。',
    structures: ['主语 + 动词原形/三单'],
    usageConditions: ['always, usually, often'],
    examples: [{ en: 'She reads every day.', zh: '她每天阅读。' }],
    sentenceForms: {
      affirmative: 'He plays football.',
      negative: 'He does not play football.',
      question: 'Does he play football?',
    },
    commonMistakes: [],
    comparison: [],
    memoryTip: '三单动词别忘加 s/es',
    animationType: 'tense_timeline',
    exerciseIds: [],
  },
];

test('matchEbbinghausStageDays maps elapsed days onto 1/3/7/15/30 nodes', () => {
  assert.equal(matchEbbinghausStageDays(0.8), 1);
  assert.equal(matchEbbinghausStageDays(3.1), 3);
  assert.equal(matchEbbinghausStageDays(7.5), 7);
  assert.equal(matchEbbinghausStageDays(15.2), 15);
  assert.equal(matchEbbinghausStageDays(31), 30);
});

test('computeEbbinghausRetentionPct decays smoothly with elapsed time and error penalty', () => {
  const fresh = computeEbbinghausRetentionPct(0.5, 1, 0);
  const delayed = computeEbbinghausRetentionPct(2.0, 1, 0);
  const penalized = computeEbbinghausRetentionPct(2.0, 1, 0.3);

  assert.ok(fresh > delayed, 'retention should drop over time');
  assert.ok(delayed >= penalized, 'repeated errors should reduce retention');
  assert.ok(penalized >= 18 && fresh <= 98, 'retention stays within [18, 98]');
});

test('buildTodayEbbinghausReviewPlan detects due vocab, old mistakes, and unit reviews across stages', () => {
  const now = new Date('2026-05-15T10:00:00').getTime();

  const vocabProgress: Record<string, VocabProgressRecord> = {
    'w-1': {
      wordId: 'w-1',
      firstLearnedAt: now - 3 * DAY_MS,
      lastReviewedAt: now - 1.2 * DAY_MS,
      nextReviewAt: now - 0.2 * DAY_MS,
      intervalDays: 1,
      reviewCount: 2,
      correctCount: 1,
      wrongCount: 1,
      masteryLevel: 1,
      isFavorite: false,
      isHardWord: true,
    },
    'w-2': {
      wordId: 'w-2',
      firstLearnedAt: now - 10 * DAY_MS,
      lastReviewedAt: now - 7.1 * DAY_MS,
      nextReviewAt: now - 0.1 * DAY_MS,
      intervalDays: 7,
      reviewCount: 4,
      correctCount: 4,
      wrongCount: 0,
      masteryLevel: 3,
      isFavorite: false,
      isHardWord: false,
    },
  };

  const mistakes: MistakeRecord[] = [
    {
      id: 'm-1',
      questionId: 'q-1',
      prompt: 'She ___ to school every day.',
      knowledgeId: 'g-present-simple',
      knowledgeLabel: '一般现在时三单',
      module: 'grammar',
      unitId: '7a-u1',
      correctAnswer: 'goes',
      lastUserAnswer: 'go',
      wrongCount: 2,
      firstWrongAt: now - 5 * DAY_MS,
      lastWrongAt: now - 3.2 * DAY_MS,
      mastered: false,
      isFavorite: false,
      explanationZh: '主语为第三人称单数。',
    },
    {
      id: 'm-mastered',
      questionId: 'q-2',
      prompt: 'Mastered question',
      knowledgeId: 'g-other',
      knowledgeLabel: '已掌握题',
      module: 'grammar',
      correctAnswer: 'A',
      lastUserAnswer: 'B',
      wrongCount: 1,
      firstWrongAt: now - 4 * DAY_MS,
      lastWrongAt: now - 2 * DAY_MS,
      mastered: true,
      isFavorite: false,
      explanationZh: 'ok',
    },
  ];

  const unitProgress: Record<string, UnitProgressState> = {
    '7a-u1': {
      unitId: '7a-u1',
      status: 'completed',
      completedTasks: ['a', 'b'],
      projectNote: '',
      updatedAt: now - 7.3 * DAY_MS,
    },
  };

  const plan = buildTodayEbbinghausReviewPlan({
    vocabulary: sampleVocabulary,
    vocabProgress,
    mistakes,
    units: sampleUnits,
    unitProgress,
    grammar: sampleGrammar,
    completedGrammarIds: [],
    currentBookId: '7a',
    nowMs: now,
  });

  assert.equal(plan.dateKey, formatLocalDateKey(now));
  assert.equal(plan.totalDueItems, 4); // 2 due words + 1 unmastered mistake + 1 due unit
  assert.equal(plan.dueTaskCount, 3);

  const vocabTask = plan.tasks.find((t) => t.kind === 'vocab_review');
  const mistakeTask = plan.tasks.find((t) => t.kind === 'mistake_repractice');
  const unitTask = plan.tasks.find((t) => t.kind === 'unit_consolidation');

  assert.ok(vocabTask && vocabTask.itemCount === 2 && vocabTask.hasDueItems);
  assert.ok(mistakeTask && mistakeTask.itemCount === 1 && mistakeTask.stageDays === 3);
  assert.ok(unitTask && unitTask.itemCount === 1 && unitTask.stageDays === 7);

  const stage1 = plan.stageBuckets.find((b) => b.stageDays === 1);
  const stage3 = plan.stageBuckets.find((b) => b.stageDays === 3);
  const stage7 = plan.stageBuckets.find((b) => b.stageDays === 7);
  assert.equal(stage1?.vocabCount, 1);
  assert.equal(stage3?.mistakeCount, 1);
  assert.equal(stage7?.vocabCount, 1);
  assert.equal(stage7?.unitCount, 1);
});

test('localStorage reminder state persists toggle, completion, snooze, collapse, and reset accurately', () => {
  const storage = createMemoryStorage();
  const dateKey = '2026-05-15';
  const now = new Date('2026-05-15T10:00:00').getTime();

  let state = createDefaultEbbinghausReminderState(now);
  assert.equal(state.enabled, true);

  // Mark vocab completed and mistake snoozed
  state = toggleEbbinghausTaskCompleted(state, dateKey, 'ebbinghaus-vocab-review', now + 1000);
  state = toggleEbbinghausTaskSnoozed(state, dateKey, 'ebbinghaus-mistake-repractice', now + 2000);
  state = setEbbinghausCollapsedForDate(state, dateKey, true, now + 3000);
  state = toggleEbbinghausReminderEnabled(state, now + 4000);

  assert.equal(saveEbbinghausReminderState(state, storage), true);
  assert.ok(storage.dump[EBBINGHAUS_REMINDER_STORAGE_KEY]);

  // Reload from storage
  const restored = loadEbbinghausReminderState(storage, now + 5000);
  assert.equal(restored.enabled, false);
  assert.deepEqual(restored.completedTaskIdsByDate[dateKey], ['ebbinghaus-vocab-review']);
  assert.deepEqual(restored.snoozedTaskIdsByDate[dateKey], ['ebbinghaus-mistake-repractice']);
  assert.equal(restored.collapsedBannerDate, dateKey);

  // Completing a snoozed task automatically removes it from snoozed
  const movedToCompleted = toggleEbbinghausTaskCompleted(
    restored,
    dateKey,
    'ebbinghaus-mistake-repractice',
    now + 6000
  );
  assert.deepEqual(movedToCompleted.snoozedTaskIdsByDate[dateKey] ?? [], []);
  assert.deepEqual(movedToCompleted.completedTaskIdsByDate[dateKey], [
    'ebbinghaus-vocab-review',
    'ebbinghaus-mistake-repractice',
  ]);

  // Resetting today clears today's statuses without affecting other days
  const withYesterday = toggleEbbinghausTaskCompleted(
    movedToCompleted,
    '2026-05-14',
    'ebbinghaus-vocab-review',
    now + 7000
  );
  const reset = resetTodayEbbinghausStatuses(withYesterday, dateKey, now + 8000);
  assert.equal(reset.completedTaskIdsByDate[dateKey], undefined);
  assert.deepEqual(reset.completedTaskIdsByDate['2026-05-14'], ['ebbinghaus-vocab-review']);
  assert.equal(reset.collapsedBannerDate, null);
});
