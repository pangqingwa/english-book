import type { QuizAttemptRecord, QuizQuestion } from '../types/learning';
import {
  gradeQuizAttempt,
  type GradedQuestionItem,
  type GradedQuizResult,
} from './quizEngine';
import {
  gradeZhongkao150Passage,
  type Zhongkao150GradeItem,
  type Zhongkao150PassageAnswerKey,
} from './zhongkao150AnswerParser';
import type { Zhongkao150Passage } from './zhongkao150Parser';

export type MockExamPresetId = 'quick' | 'standard' | 'sprint' | 'custom';
export type MockExamDifficultyMode = 'all' | 'foundation' | 'sprint';
export type MockExamSectionId = 'grammar' | 'cloze' | 'reading';

export interface MockExamConfig {
  presetId: MockExamPresetId;
  title: string;
  grammarCount: number;
  clozeCount: number;
  readingCount: number;
  timeLimitMin: number;
  difficultyMode: MockExamDifficultyMode;
}

export interface MockExamPresetMeta {
  id: Exclude<MockExamPresetId, 'custom'>;
  label: string;
  badge: string;
  description: string;
  grammarCount: number;
  clozeCount: number;
  readingCount: number;
  timeLimitMin: number;
}

export const MOCK_EXAM_PRESETS: MockExamPresetMeta[] = [
  {
    id: 'quick',
    label: '快速热身卷',
    badge: '15 分钟 · 轻量全题型',
    description: '适合碎片时间自测：语法单选 5 题 + 完形填空 1 篇 + 阅读理解 1 篇',
    grammarCount: 5,
    clozeCount: 1,
    readingCount: 1,
    timeLimitMin: 15,
  },
  {
    id: 'standard',
    label: '标准全真模拟卷',
    badge: '35 分钟 · 推荐节奏',
    description: '贴合日常模考节奏：语法综合 10 题 + 完形填空 1 篇 + 阅读理解 2 篇',
    grammarCount: 10,
    clozeCount: 1,
    readingCount: 2,
    timeLimitMin: 35,
  },
  {
    id: 'sprint',
    label: '中考冲刺大卷',
    badge: '55 分钟 · 高强度耐力',
    description: '高题量综合实战：语法综合 15 题 + 完形填空 2 篇 + 阅读理解 3 篇',
    grammarCount: 15,
    clozeCount: 2,
    readingCount: 3,
    timeLimitMin: 55,
  },
];

export interface MockExamPassageEntry {
  passage: Zhongkao150Passage;
  answerKey?: Zhongkao150PassageAnswerKey;
}

export interface ZhongkaoMockExamPaper {
  id: string;
  paperCode: string;
  createdAt: number;
  config: MockExamConfig;
  grammarQuestions: QuizQuestion[];
  clozeEntries: MockExamPassageEntry[];
  readingEntries: MockExamPassageEntry[];
  totalItemCount: number;
  totalPoints: number;
  pointsPerItem: number;
}

export interface MockSectionScoreSummary {
  section: MockExamSectionId;
  label: string;
  correctCount: number;
  totalCount: number;
  score: number;
  maxScore: number;
  accuracyPct: number;
}

export interface MockPassageGradedEntry {
  passage: Zhongkao150Passage;
  summaryZh: string;
  correctCount: number;
  totalCount: number;
  accuracyPct: number;
  items: Zhongkao150GradeItem[];
}

export interface ZhongkaoMockGradeReport {
  paperId: string;
  paperCode: string;
  title: string;
  submittedAt: number;
  elapsedSec: number;
  timeLimitSec: number;
  timedOut: boolean;
  totalScore: number;
  maxScore: number;
  correctCount: number;
  totalCount: number;
  accuracyPct: number;
  sections: {
    grammar: MockSectionScoreSummary;
    cloze: MockSectionScoreSummary;
    reading: MockSectionScoreSummary;
  };
  grammarItems: GradedQuestionItem[];
  clozeReports: MockPassageGradedEntry[];
  readingReports: MockPassageGradedEntry[];
  wrongGrammarItems: GradedQuestionItem[];
  quizAttempt: QuizAttemptRecord;
  gradedQuizResult: GradedQuizResult;
}

export interface MockExamHistoryRecord {
  id: string;
  paperCode: string;
  title: string;
  timestamp: number;
  elapsedSec: number;
  timeLimitSec: number;
  timedOut: boolean;
  totalScore: number;
  maxScore: number;
  correctCount: number;
  totalCount: number;
  accuracyPct: number;
  sectionSummary: Record<MockExamSectionId, { correct: number; total: number }>;
}

const MOCK_HISTORY_STORAGE_KEY = 'zk_mock_exam_history_v1';
export const POINTS_PER_MOCK_ITEM = 2;

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleRandomUnique<T>(
  items: readonly T[],
  count: number,
  rng: () => number = Math.random,
): T[] {
  if (count <= 0 || items.length === 0) return [];
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, Math.min(count, copy.length));
}

function pickGrammarPool(
  allQuestions: QuizQuestion[],
  difficultyMode: MockExamDifficultyMode,
): QuizQuestion[] {
  const basePool = allQuestions.filter(
    (q) => q.module === 'grammar' || q.module === 'zhongkao',
  );
  if (difficultyMode === 'all') return basePool;
  const preferred =
    difficultyMode === 'foundation'
      ? basePool.filter((q) => q.difficulty <= 2)
      : basePool.filter((q) => q.difficulty >= 2);
  return preferred.length > 0 ? preferred : basePool;
}

function pickPassagePool(
  passages: Zhongkao150Passage[],
  type: 'cloze' | 'reading',
  difficultyMode: MockExamDifficultyMode,
  answerKeys: Record<string, Zhongkao150PassageAnswerKey>,
): Zhongkao150Passage[] {
  const typed = passages.filter(
    (p) =>
      p.type === type &&
      p.questions.length > 0 &&
      Boolean(answerKeys[p.id]) &&
      Object.keys(answerKeys[p.id].answers).length > 0,
  );
  if (difficultyMode === 'all') return typed;
  const preferred =
    difficultyMode === 'foundation'
      ? typed.filter((p) => p.partId === 'basic' || p.partId === 'intermediate')
      : typed.filter((p) => p.partId === 'sprint' || p.partId === 'exam');
  return preferred.length > 0 ? preferred : typed;
}

function sampleWithPriorityFallback<T>(
  preferredPool: T[],
  fullPool: T[],
  count: number,
  getId: (item: T) => string,
  rng: () => number,
): T[] {
  if (count <= 0) return [];
  const picked = sampleRandomUnique(preferredPool, count, rng);
  if (picked.length >= count || fullPool.length <= preferredPool.length) {
    return picked;
  }
  const usedIds = new Set(picked.map(getId));
  const remaining = fullPool.filter((item) => !usedIds.has(getId(item)));
  const topUp = sampleRandomUnique(remaining, count - picked.length, rng);
  return [...picked, ...topUp];
}

export interface ComposeMockExamParams {
  questions: QuizQuestion[];
  passages150: Zhongkao150Passage[];
  answerKeys150: Record<string, Zhongkao150PassageAnswerKey>;
  config: MockExamConfig;
  seed?: number;
  now?: number;
}

export function composeZhongkaoMockExam({
  questions,
  passages150,
  answerKeys150,
  config,
  seed,
  now = Date.now(),
}: ComposeMockExamParams): ZhongkaoMockExamPaper {
  const rng = typeof seed === 'number' ? createSeededRng(seed) : Math.random;

  const fullGrammarPool = questions.filter(
    (q) => q.module === 'grammar' || q.module === 'zhongkao',
  );
  const preferredGrammarPool = pickGrammarPool(questions, config.difficultyMode);
  const grammarQuestions = sampleWithPriorityFallback(
    preferredGrammarPool,
    fullGrammarPool,
    Math.max(0, config.grammarCount),
    (q) => q.id,
    rng,
  );

  const fullClozePool = pickPassagePool(passages150, 'cloze', 'all', answerKeys150);
  const preferredClozePool = pickPassagePool(
    passages150,
    'cloze',
    config.difficultyMode,
    answerKeys150,
  );
  const pickedCloze = sampleWithPriorityFallback(
    preferredClozePool,
    fullClozePool,
    Math.max(0, config.clozeCount),
    (p) => p.id,
    rng,
  );

  const fullReadingPool = pickPassagePool(passages150, 'reading', 'all', answerKeys150);
  const preferredReadingPool = pickPassagePool(
    passages150,
    'reading',
    config.difficultyMode,
    answerKeys150,
  );
  const pickedReading = sampleWithPriorityFallback(
    preferredReadingPool,
    fullReadingPool,
    Math.max(0, config.readingCount),
    (p) => p.id,
    rng,
  );

  const clozeEntries: MockExamPassageEntry[] = pickedCloze.map((passage) => ({
    passage,
    answerKey: answerKeys150[passage.id],
  }));
  const readingEntries: MockExamPassageEntry[] = pickedReading.map((passage) => ({
    passage,
    answerKey: answerKeys150[passage.id],
  }));

  const clozeItemCount = clozeEntries.reduce(
    (sum, entry) => sum + entry.passage.questions.length,
    0,
  );
  const readingItemCount = readingEntries.reduce(
    (sum, entry) => sum + entry.passage.questions.length,
    0,
  );
  const totalItemCount = grammarQuestions.length + clozeItemCount + readingItemCount;
  const pointsPerItem = POINTS_PER_MOCK_ITEM;
  const totalPoints = totalItemCount * pointsPerItem;

  const dateObj = new Date(now);
  const codeSuffix = String(Math.floor(rng() * 9000) + 1000);
  const paperCode = `ZK-${String(dateObj.getMonth() + 1).padStart(2, '0')}${String(
    dateObj.getDate(),
  ).padStart(2, '0')}-${codeSuffix}`;

  return {
    id: `mock-${now}-${codeSuffix}`,
    paperCode,
    createdAt: now,
    config,
    grammarQuestions,
    clozeEntries,
    readingEntries,
    totalItemCount,
    totalPoints,
    pointsPerItem,
  };
}

export function gradeZhongkaoMockExam(params: {
  paper: ZhongkaoMockExamPaper;
  grammarAnswers: Record<string, string | string[]>;
  passageAnswers: Record<string, Record<number, string>>;
  elapsedSec: number;
  timedOut?: boolean;
  submittedAt?: number;
}): ZhongkaoMockGradeReport {
  const {
    paper,
    grammarAnswers,
    passageAnswers,
    elapsedSec,
    timedOut = false,
    submittedAt = Date.now(),
  } = params;

  const pts = paper.pointsPerItem;

  // 1. Grade Grammar Section (normalized to pointsPerItem)
  const grammarGradedRaw = gradeQuizAttempt(paper.grammarQuestions, grammarAnswers);
  const grammarItems: GradedQuestionItem[] = grammarGradedRaw.items.map((item) => ({
    ...item,
    earnedPoints: item.isCorrect ? pts : 0,
  }));
  const grammarCorrect = grammarGradedRaw.correctCount;
  const grammarTotal = grammarGradedRaw.totalCount;
  const grammarSection: MockSectionScoreSummary = {
    section: 'grammar',
    label: '语法专项',
    correctCount: grammarCorrect,
    totalCount: grammarTotal,
    score: grammarCorrect * pts,
    maxScore: grammarTotal * pts,
    accuracyPct: grammarTotal > 0 ? Math.round((grammarCorrect / grammarTotal) * 100) : 0,
  };

  // 2. Grade Cloze Passages
  const clozeReports: MockPassageGradedEntry[] = paper.clozeEntries.map((entry) => {
    const report = gradeZhongkao150Passage(
      entry.passage,
      entry.answerKey,
      passageAnswers[entry.passage.id] ?? {},
    );
    return {
      passage: entry.passage,
      summaryZh: entry.answerKey?.summaryZh ?? '',
      correctCount: report.correctCount,
      totalCount: report.totalCount,
      accuracyPct: report.accuracyPct,
      items: report.items,
    };
  });
  const clozeCorrect = clozeReports.reduce((s, r) => s + r.correctCount, 0);
  const clozeTotal = clozeReports.reduce((s, r) => s + r.totalCount, 0);
  const clozeSection: MockSectionScoreSummary = {
    section: 'cloze',
    label: '完形填空',
    correctCount: clozeCorrect,
    totalCount: clozeTotal,
    score: clozeCorrect * pts,
    maxScore: clozeTotal * pts,
    accuracyPct: clozeTotal > 0 ? Math.round((clozeCorrect / clozeTotal) * 100) : 0,
  };

  // 3. Grade Reading Passages
  const readingReports: MockPassageGradedEntry[] = paper.readingEntries.map((entry) => {
    const report = gradeZhongkao150Passage(
      entry.passage,
      entry.answerKey,
      passageAnswers[entry.passage.id] ?? {},
    );
    return {
      passage: entry.passage,
      summaryZh: entry.answerKey?.summaryZh ?? '',
      correctCount: report.correctCount,
      totalCount: report.totalCount,
      accuracyPct: report.accuracyPct,
      items: report.items,
    };
  });
  const readingCorrect = readingReports.reduce((s, r) => s + r.correctCount, 0);
  const readingTotal = readingReports.reduce((s, r) => s + r.totalCount, 0);
  const readingSection: MockSectionScoreSummary = {
    section: 'reading',
    label: '阅读理解',
    correctCount: readingCorrect,
    totalCount: readingTotal,
    score: readingCorrect * pts,
    maxScore: readingTotal * pts,
    accuracyPct: readingTotal > 0 ? Math.round((readingCorrect / readingTotal) * 100) : 0,
  };

  const correctCount = grammarCorrect + clozeCorrect + readingCorrect;
  const totalCount = grammarTotal + clozeTotal + readingTotal;
  const totalScore = correctCount * pts;
  const maxScore = totalCount * pts;
  const accuracyPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;

  const wrongGrammarItems = grammarItems.filter((item) => !item.isCorrect);

  const moduleBreakdown: Record<string, { correct: number; total: number }> = {};
  if (grammarTotal > 0) {
    moduleBreakdown.grammar = { correct: grammarCorrect, total: grammarTotal };
  }
  if (clozeTotal > 0) {
    moduleBreakdown.zhongkao_cloze = { correct: clozeCorrect, total: clozeTotal };
  }
  if (readingTotal > 0) {
    moduleBreakdown.reading = { correct: readingCorrect, total: readingTotal };
  }

  const timeLimitSec = Math.max(60, paper.config.timeLimitMin * 60);
  const safeElapsed = Math.max(1, Math.min(elapsedSec, timeLimitSec));

  const gradedQuizResult: GradedQuizResult = {
    score: totalScore,
    totalPoints: maxScore,
    correctCount,
    totalCount,
    accuracyPct,
    items: grammarItems,
    moduleBreakdown,
  };

  const quizAttempt: QuizAttemptRecord = {
    id: `mock-att-${submittedAt}`,
    mode: 'mock',
    title: `中考全真模拟 · ${paper.config.title}`,
    score: totalScore,
    totalPoints: maxScore,
    correctCount,
    totalCount,
    durationSec: safeElapsed,
    timestamp: submittedAt,
    moduleBreakdown,
  };

  return {
    paperId: paper.id,
    paperCode: paper.paperCode,
    title: paper.config.title,
    submittedAt,
    elapsedSec: safeElapsed,
    timeLimitSec,
    timedOut,
    totalScore,
    maxScore,
    correctCount,
    totalCount,
    accuracyPct,
    sections: {
      grammar: grammarSection,
      cloze: clozeSection,
      reading: readingSection,
    },
    grammarItems,
    clozeReports,
    readingReports,
    wrongGrammarItems,
    quizAttempt,
    gradedQuizResult,
  };
}

export function formatCountdownSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export type TimerUrgencyLevel = 'normal' | 'warning' | 'critical';

export function getTimerUrgencyLevel(
  remainingSec: number,
  totalSec: number,
): TimerUrgencyLevel {
  if (remainingSec <= 60) return 'critical';
  if (remainingSec <= Math.min(300, Math.max(120, Math.floor(totalSec * 0.2)))) {
    return 'warning';
  }
  return 'normal';
}

export function loadMockExamHistory(): MockExamHistoryRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(MOCK_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MockExamHistoryRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveMockExamHistory(records: MockExamHistoryRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      MOCK_HISTORY_STORAGE_KEY,
      JSON.stringify(records.slice(0, 20)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function toMockExamHistoryRecord(
  report: ZhongkaoMockGradeReport,
): MockExamHistoryRecord {
  return {
    id: report.paperId,
    paperCode: report.paperCode,
    title: report.title,
    timestamp: report.submittedAt,
    elapsedSec: report.elapsedSec,
    timeLimitSec: report.timeLimitSec,
    timedOut: report.timedOut,
    totalScore: report.totalScore,
    maxScore: report.maxScore,
    correctCount: report.correctCount,
    totalCount: report.totalCount,
    accuracyPct: report.accuracyPct,
    sectionSummary: {
      grammar: {
        correct: report.sections.grammar.correctCount,
        total: report.sections.grammar.totalCount,
      },
      cloze: {
        correct: report.sections.cloze.correctCount,
        total: report.sections.cloze.totalCount,
      },
      reading: {
        correct: report.sections.reading.correctCount,
        total: report.sections.reading.totalCount,
      },
    },
  };
}
