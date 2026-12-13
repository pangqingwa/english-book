import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeeklyStudyOverviewData,
  classifyStudyIntensity,
} from './weeklyStudyOverview.ts';
import { buildKnowledgeNavigationTree } from './knowledgeTreeBuilder.ts';
import type {
  CurriculumUnit,
  GrammarPoint,
  MistakeRecord,
  StudySessionLog,
  TextbookVolume,
  UnitProgressState,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning.ts';

function dayKeyOffset(baseMs: number, offsetDays: number): string {
  const base = new Date(baseMs);
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

test('classifyStudyIntensity categorizes rest, light, moderate, and high intensity properly', () => {
  assert.equal(classifyStudyIntensity(0, 30), 'rest');
  assert.equal(classifyStudyIntensity(10, 30), 'light');
  assert.equal(classifyStudyIntensity(20, 30), 'moderate');
  assert.equal(classifyStudyIntensity(30, 30), 'high');
  assert.equal(classifyStudyIntensity(45, 30), 'high');
});

test('buildWeeklyStudyOverviewData aggregates 7 days, trend line, and intensity distribution', () => {
  const fixedNow = new Date(2026, 11, 7, 12, 0, 0).getTime(); // 2026-12-07
  const logs: StudySessionLog[] = [
    {
      id: 'l1',
      dateKey: dayKeyOffset(fixedNow, -6),
      module: 'vocabulary',
      title: '单词记忆',
      minutes: 35,
      timestamp: fixedNow - 6 * 86400000,
    },
    {
      id: 'l2',
      dateKey: dayKeyOffset(fixedNow, -4),
      module: 'grammar',
      title: '时态精讲',
      minutes: 20,
      timestamp: fixedNow - 4 * 86400000,
    },
    {
      id: 'l3',
      dateKey: dayKeyOffset(fixedNow, -1),
      module: 'reading',
      title: '阅读理解',
      minutes: 8,
      timestamp: fixedNow - 1 * 86400000,
    },
    {
      id: 'l4',
      dateKey: dayKeyOffset(fixedNow, 0),
      module: 'curriculum',
      title: 'Unit 1 同步',
      minutes: 40,
      timestamp: fixedNow,
    },
  ];

  const summary = buildWeeklyStudyOverviewData(logs, 30, fixedNow);
  assert.equal(summary.days.length, 7);
  assert.equal(summary.totalMinutes, 103);
  assert.equal(summary.activeDays, 4);
  assert.equal(summary.goalMetDays, 2);
  assert.equal(summary.peakMinutes, 40);
  assert.equal(summary.days[6].isToday, true);
  assert.equal(summary.days[6].intensityTier, 'high');
  assert.equal(summary.days[5].intensityTier, 'light');
  assert.equal(summary.days[2].intensityTier, 'moderate');
  assert.equal(summary.days[1].intensityTier, 'rest');

  const distMap = new Map(summary.intensityDistribution.map((d) => [d.tier, d.daysCount]));
  assert.equal(distMap.get('high'), 2);
  assert.equal(distMap.get('moderate'), 1);
  assert.equal(distMap.get('light'), 1);
  assert.equal(distMap.get('rest'), 3);
  const totalDistDays = summary.intensityDistribution.reduce((s, i) => s + i.daysCount, 0);
  assert.equal(totalDistDays, 7);
});

test('buildKnowledgeNavigationTree prioritizes wrong/vague grammar and unit nodes and sorts P0 first', () => {
  const fixedNow = new Date(2026, 11, 7, 12, 0, 0).getTime();

  const books: TextbookVolume[] = [
    {
      id: '7a',
      title: '七年级上册',
      shortTitle: '七上',
      gradeLabel: '七年级',
      termLabel: '上学期',
      hasUnitPronunciation: true,
      unitCountLabel: '3个Starter + 7个正式单元',
      appendices: [],
    },
  ];

  const units: CurriculumUnit[] = [
    {
      id: '7a-unit-1',
      bookId: '7a',
      unitNumber: 'Unit 1',
      title: 'You and Me',
      page: 19,
      themeZh: '交友与自我介绍',
      objectives: [],
      sectionA: { guidingQuestion: '', listening: '', speaking: '' },
      sectionB: { guidingQuestion: '', reading: '', writing: '' },
      project: '',
      projectSteps: [],
      contentStatus: 'pilot_ready',
      source: '教材原文',
    },
    {
      id: '7a-unit-2',
      bookId: '7a',
      unitNumber: 'Unit 2',
      title: "We're Family!",
      page: 27,
      themeZh: '家庭成员与关系',
      objectives: [],
      sectionA: { guidingQuestion: '', listening: '', speaking: '' },
      sectionB: { guidingQuestion: '', reading: '', writing: '' },
      project: '',
      projectSteps: [],
      contentStatus: 'pilot_ready',
      source: '教材原文',
    },
  ];

  const grammar: GrammarPoint[] = [
    {
      id: 'g-simple-present',
      category: '时态体系',
      title: '一般现在时',
      subtitle: '经常发生的动作或客观事实',
      bookId: '7a',
      unitId: '7a-unit-1',
      isSystemExtension: false,
      source: '教材目录信息',
      plainExplanation: '',
      structures: [],
      usageConditions: [],
      examples: [],
      sentenceForms: { affirmative: '', negative: '', question: '' },
      commonMistakes: [],
      comparison: [],
      memoryTip: '',
      animationType: 'tense_timeline',
      exerciseIds: [],
    },
    {
      id: 'g-present-continuous',
      category: '时态体系',
      title: '现在进行时',
      subtitle: '正在进行的动作',
      bookId: '7b',
      unitId: '7b-unit-5',
      isSystemExtension: false,
      source: '教材目录信息',
      plainExplanation: '',
      structures: [],
      usageConditions: [],
      examples: [],
      sentenceForms: { affirmative: '', negative: '', question: '' },
      commonMistakes: [],
      comparison: [],
      memoryTip: '',
      animationType: 'present_continuous',
      exerciseIds: [],
    },
  ];

  const vocabulary: VocabularyWord[] = [];
  const unitProgress: Record<string, UnitProgressState> = {
    '7a-unit-1': {
      unitId: '7a-unit-1',
      status: 'needs_review',
      completedTasks: [],
      projectNote: '',
      updatedAt: fixedNow,
    },
    '7a-unit-2': {
      unitId: '7a-unit-2',
      status: 'completed',
      completedTasks: ['a', 'b'],
      projectNote: '',
      updatedAt: fixedNow,
    },
  };
  const vocabProgress: Record<string, VocabProgressRecord> = {};
  const mistakes: MistakeRecord[] = [
    {
      id: 'm1',
      questionId: 'q1',
      prompt: 'She ___ English every morning.',
      knowledgeId: 'g-simple-present',
      knowledgeLabel: '一般现在时',
      module: 'grammar',
      unitId: '7a-unit-1',
      correctAnswer: 'reads',
      lastUserAnswer: 'read',
      wrongCount: 2,
      firstWrongAt: fixedNow - 3600000,
      lastWrongAt: fixedNow,
      mastered: false,
      isFavorite: false,
      explanationZh: '三单动词加 s',
    },
  ];

  const tree = buildKnowledgeNavigationTree({
    books,
    units,
    grammar,
    vocabulary,
    unitProgress,
    vocabProgress,
    completedGrammarIds: ['g-present-continuous'],
    mistakes,
    currentBookId: '7a',
    now: fixedNow,
  });

  const tenseBranch = tree.branches.find((b) => b.id === 'branch-grammar-时态体系');
  assert.ok(tenseBranch, 'Expected tense grammar branch');
  assert.equal(tenseBranch.nodes[0].grammarId, 'g-simple-present');
  assert.equal(tenseBranch.nodes[0].priorityTier, 'P0');
  assert.equal(tenseBranch.nodes[1].grammarId, 'g-present-continuous');
  assert.equal(tenseBranch.nodes[1].priorityTier, 'P3');

  const bookBranch = tree.branches.find((b) => b.id === 'branch-book-7a');
  assert.ok(bookBranch, 'Expected 7a textbook branch');
  const unit1 = bookBranch.nodes.find((n) => n.unitId === '7a-unit-1');
  const unit2 = bookBranch.nodes.find((n) => n.unitId === '7a-unit-2');
  assert.equal(unit1?.priorityTier, 'P0');
  assert.equal(unit2?.priorityTier, 'P3');
  assert.ok(tree.countsByPriority.P0 >= 2);
});
