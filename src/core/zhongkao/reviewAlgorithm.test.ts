import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateZhongkaoReviewPlan,
  resolveZhongkaoStage,
  scheduleKnowledgeReview,
  type ZhongkaoKnowledgeMetadata,
} from './reviewAlgorithm';
import type { CoreMistakeItem, KnowledgeDimensionStats } from '../contracts/modules';

const CATALOG: ZhongkaoKnowledgeMetadata[] = [
  { knowledgeId: 'kp_passive', label: '被动语态', moduleId: 'grammar', examWeight: 5 },
  { knowledgeId: 'kp_vocab', label: '高频动词搭配', moduleId: 'vocabulary', examWeight: 4 },
  { knowledgeId: 'kp_reading', label: '阅读细节推理', moduleId: 'reading', examWeight: 5 },
  { knowledgeId: 'kp_listening', label: '听力意图理解', moduleId: 'listening', examWeight: 3 },
];

const STATS: KnowledgeDimensionStats[] = [
  {
    knowledgeId: 'kp_passive',
    knowledgeLabel: '被动语态',
    moduleId: 'grammar',
    attemptCount: 4,
    correctCount: 1,
    wrongCount: 3,
    accuracyPct: 25,
    averageScoreRatio: 0.25,
    totalDurationSeconds: 100,
    lastPracticedAt: Date.now() - 10000,
    progressLevel: 'not_mastered',
  },
  {
    knowledgeId: 'kp_vocab',
    knowledgeLabel: '高频动词搭配',
    moduleId: 'vocabulary',
    attemptCount: 5,
    correctCount: 5,
    wrongCount: 0,
    accuracyPct: 100,
    averageScoreRatio: 1,
    totalDurationSeconds: 80,
    lastPracticedAt: Date.now() - 5000,
    progressLevel: 'mastered',
  },
];

const MISTAKES: CoreMistakeItem[] = [
  {
    mistakeId: 'mk_1',
    studentId: 'stu_1',
    exerciseId: 'ex_1',
    kind: 'single_choice',
    moduleId: 'grammar',
    difficulty: 'zhongkao',
    knowledgeId: 'kp_passive',
    knowledgeLabel: '被动语态',
    prompt: 'More trees ____ next year.',
    lastUserAnswer: 'A',
    correctAnswer: 'D',
    explanationZh: '将来时被动。',
    tags: ['语法'],
    wrongCount: 2,
    firstWrongAt: Date.now() - 20000,
    lastWrongAt: Date.now() - 10000,
    mastered: false,
    isFavorite: false,
  },
];

test('resolveZhongkaoStage maps daysUntilExam to round 1, round 2, and round 3 accurately', () => {
  assert.equal(resolveZhongkaoStage(180).id, 'round1_foundation');
  assert.equal(resolveZhongkaoStage(90).id, 'round2_special');
  assert.equal(resolveZhongkaoStage(30).id, 'round3_sprint');
});

test('generateZhongkaoReviewPlan prioritizes high-weight weak knowledge with active mistakes and produces a 7-day schedule', () => {
  const plan = generateZhongkaoReviewPlan({
    studentId: 'stu_1',
    daysUntilExam: 30,
    dailyGoalMinutes: 40,
    knowledgeCatalog: CATALOG,
    knowledgeStats: STATS,
    mistakes: MISTAKES,
  });

  assert.equal(plan.stage.id, 'round3_sprint');
  assert.equal(plan.sevenDaySchedule.length, 7);
  assert.equal(plan.weakTargets[0].knowledgeId, 'kp_passive');
  assert.ok(plan.weakTargets[0].priorityScore > plan.weakTargets[plan.weakTargets.length - 1].priorityScore);
  assert.equal(plan.sevenDaySchedule[0].difficultyTarget, 'zhongkao');
  assert.ok(plan.readinessScore >= 0 && plan.readinessScore <= 100);
});

test('scheduleKnowledgeReview dynamically updates priority and review timestamp for 掌握 / 模糊 / 遗忘', () => {
  const baseNow = 1_700_000_000_000;

  // 1. 遗忘 -> high priority P0 + 0.5 day immediate re-practice
  const forgotten = scheduleKnowledgeReview({
    knowledgeId: 'kp_passive',
    feedback: '遗忘',
    currentStage: 3,
    forgetCount: 1,
    examWeight: 5,
    nowMs: baseNow,
  });
  assert.equal(forgotten.nextStage, 0);
  assert.equal(forgotten.updatedForgetCount, 2);
  assert.equal(forgotten.priorityTier, 'P0-紧急重学');
  assert.ok(forgotten.updatedPriority >= 90);
  assert.equal(forgotten.recommendedIntervalDays, 0.5);
  assert.equal(forgotten.recommendedReviewAt, baseNow + 0.5 * 86_400_000);

  // 2. 模糊 -> medium-high priority P1 + short consolidation interval
  const vague = scheduleKnowledgeReview({
    knowledgeId: 'kp_passive',
    feedback: '模糊',
    currentStage: 2,
    examWeight: 4,
    nowMs: baseNow,
  });
  assert.equal(vague.nextStage, 1);
  assert.equal(vague.priorityTier, 'P1-重点巩固');
  assert.equal(vague.recommendedIntervalDays, 2);

  // 3. 掌握 -> lower priority + longer Ebbinghaus interval (capped during sprint)
  const mastered = scheduleKnowledgeReview({
    knowledgeId: 'kp_vocab',
    feedback: '掌握',
    currentStage: 3,
    streak: 2,
    examWeight: 3,
    daysUntilExam: 20,
    nowMs: baseNow,
  });
  assert.equal(mastered.nextStage, 4);
  assert.equal(mastered.updatedStreak, 3);
  assert.ok(mastered.updatedPriority < vague.updatedPriority);
  assert.ok(mastered.recommendedIntervalDays <= 9);
});

