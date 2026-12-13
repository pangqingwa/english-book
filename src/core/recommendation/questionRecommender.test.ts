import test from 'node:test';
import assert from 'node:assert/strict';
import type { CoreMistakeItem, KnowledgeDimensionStats } from '../contracts/modules';
import type { PracticeExercise } from '../practice/types';
import {
  computeForgettingDecayScore,
  recommendNextQuestions,
  resolveTargetDifficultyRank,
} from './questionRecommender';

const NOW = 1_760_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const SAMPLE_CANDIDATES: PracticeExercise[] = [
  {
    id: 'ex_mastered_basic',
    kind: 'single_choice',
    moduleId: 'grammar',
    difficulty: 'basic',
    points: 10,
    knowledgeId: 'kp_mastered',
    knowledgeLabel: '一般现在时',
    prompt: 'He ____ to school.',
    options: [
      { key: 'A', label: 'go' },
      { key: 'B', label: 'goes' },
    ],
    correctOptionKey: 'B',
    explanationZh: '三单用 goes。',
  },
  {
    id: 'ex_weak_mistake',
    kind: 'single_choice',
    moduleId: 'grammar',
    difficulty: 'basic',
    points: 10,
    knowledgeId: 'kp_weak',
    knowledgeLabel: '现在完成时',
    prompt: 'How long have you ____ the book?',
    options: [
      { key: 'A', label: 'borrowed' },
      { key: 'B', label: 'kept' },
    ],
    correctOptionKey: 'B',
    explanationZh: '延续性动词 kept。',
  },
  {
    id: 'ex_forgotten_vague',
    kind: 'single_choice',
    moduleId: 'grammar',
    difficulty: 'intermediate',
    points: 10,
    knowledgeId: 'kp_vague_old',
    knowledgeLabel: '被动语态',
    prompt: 'The bridge ____ last year.',
    options: [
      { key: 'A', label: 'was built' },
      { key: 'B', label: 'built' },
    ],
    correctOptionKey: 'A',
    explanationZh: '一般过去时被动语态。',
  },
  {
    id: 'ex_reading_unlearned',
    kind: 'single_choice',
    moduleId: 'reading',
    difficulty: 'intermediate',
    points: 15,
    knowledgeId: 'kp_reading_new',
    knowledgeLabel: '细节推理',
    prompt: 'What is the main idea?',
    options: [
      { key: 'A', label: 'Option A' },
      { key: 'B', label: 'Option B' },
    ],
    correctOptionKey: 'A',
    explanationZh: '细节定位 A。',
  },
];

const SAMPLE_STATS: KnowledgeDimensionStats[] = [
  {
    knowledgeId: 'kp_mastered',
    knowledgeLabel: '一般现在时',
    moduleId: 'grammar',
    attemptCount: 6,
    correctCount: 6,
    wrongCount: 0,
    accuracyPct: 100,
    averageScoreRatio: 1,
    totalDurationSeconds: 90,
    lastPracticedAt: NOW - 1 * DAY_MS,
    progressLevel: 'mastered',
  },
  {
    knowledgeId: 'kp_weak',
    knowledgeLabel: '现在完成时',
    moduleId: 'grammar',
    attemptCount: 4,
    correctCount: 1,
    wrongCount: 3,
    accuracyPct: 25,
    averageScoreRatio: 0.25,
    totalDurationSeconds: 80,
    lastPracticedAt: NOW - 2 * DAY_MS,
    progressLevel: 'not_mastered',
  },
  {
    knowledgeId: 'kp_vague_old',
    knowledgeLabel: '被动语态',
    moduleId: 'grammar',
    attemptCount: 3,
    correctCount: 2,
    wrongCount: 1,
    accuracyPct: 67,
    averageScoreRatio: 0.67,
    totalDurationSeconds: 60,
    lastPracticedAt: NOW - 14 * DAY_MS,
    progressLevel: 'vague',
  },
];

const SAMPLE_MISTAKES: CoreMistakeItem[] = [
  {
    mistakeId: 'mk_ex_weak_mistake',
    studentId: 'stu_1',
    exerciseId: 'ex_weak_mistake',
    kind: 'single_choice',
    moduleId: 'grammar',
    difficulty: 'basic',
    knowledgeId: 'kp_weak',
    knowledgeLabel: '现在完成时',
    prompt: 'How long have you ____ the book?',
    lastUserAnswer: 'A',
    correctAnswer: 'B',
    explanationZh: '延续性动词 kept。',
    tags: ['语法'],
    wrongCount: 3,
    firstWrongAt: NOW - 5 * DAY_MS,
    lastWrongAt: NOW - 1 * DAY_MS,
    mastered: false,
    isFavorite: false,
  },
];

test('forgetting decay score increases monotonically with elapsed days', () => {
  const recent = computeForgettingDecayScore(NOW - 0.5 * DAY_MS, 'vague', NOW);
  const older = computeForgettingDecayScore(NOW - 10 * DAY_MS, 'vague', NOW);
  assert.ok(older > recent, `expected older decay (${older}) > recent (${recent})`);
});

test('target difficulty adapts to mastery level from basic to zhongkao', () => {
  assert.equal(resolveTargetDifficultyRank(SAMPLE_STATS[1]), 1); // not_mastered -> basic
  assert.equal(resolveTargetDifficultyRank(SAMPLE_STATS[2]), 2); // vague -> intermediate
  assert.equal(resolveTargetDifficultyRank(SAMPLE_STATS[0]), 4); // mastered with >=4 attempts -> zhongkao
});

test('recommendNextQuestions ranks active weak mistakes ahead of forgotten vague items and mastered items', () => {
  const ranked = recommendNextQuestions({
    candidates: SAMPLE_CANDIDATES,
    knowledgeStats: SAMPLE_STATS,
    mistakes: SAMPLE_MISTAKES,
    moduleId: 'grammar',
    limit: 5,
    now: NOW,
  });

  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].exercise.id, 'ex_weak_mistake');
  assert.ok(ranked[0].reasonTags.includes('错题重练'));
  assert.equal(ranked[1].exercise.id, 'ex_forgotten_vague');
  assert.equal(ranked[2].exercise.id, 'ex_mastered_basic');
  assert.ok(ranked[0].priorityScore > ranked[1].priorityScore);
  assert.ok(ranked[1].priorityScore > ranked[2].priorityScore);
});

test('recommendNextQuestions honors excludeExerciseIds and module filters', () => {
  const ranked = recommendNextQuestions({
    candidates: SAMPLE_CANDIDATES,
    knowledgeStats: SAMPLE_STATS,
    mistakes: SAMPLE_MISTAKES,
    excludeExerciseIds: ['ex_weak_mistake'],
    moduleId: 'reading',
    now: NOW,
  });
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].exercise.id, 'ex_reading_unlearned');
});
