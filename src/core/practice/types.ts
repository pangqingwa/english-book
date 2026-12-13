/**
 * 核心练习引擎 — 题型契约、作答模型与自动判分接口定义
 *
 * 扩展性设计：
 * 1. 内置 single_choice（单选）、multiple_choice（多选）、fill_blank（填空）、cloze（完形填空）；
 * 2. 通过 BaseExercise<TKind, TAnswer> + IQuestionTypeHandler 插件注册机制，
 *    未来可从任意数据库无缝注入阅读理解、听力、改错、句型转换等新题型与不同难度题目。
 */

import type { CoreModuleId } from '../contracts/modules';

/** 统一题目难度分级（面向初中七~九年级与中考冲刺） */
export type ExerciseDifficulty = 'basic' | 'intermediate' | 'advanced' | 'zhongkao';

export const EXERCISE_DIFFICULTY_LABELS: Record<ExerciseDifficulty, string> = {
  basic: '基础巩固',
  intermediate: '同步进阶',
  advanced: '拔高拓展',
  zhongkao: '中考冲刺',
};

/** 内置题型标识 + 支持自定义扩展字符串 */
export type BuiltInExerciseKind = 'single_choice' | 'multiple_choice' | 'fill_blank' | 'cloze';
export type ExerciseKind = BuiltInExerciseKind | (string & {});

export interface ExerciseOption {
  /** 选项键（如 'A' | 'B' | 'C' | 'D'） */
  key: string;
  /** 选项展示文本 */
  label: string;
}

/** 题目上下文材料（阅读文本、听力脚本或情境背景），可由 ContextContent 在展示题干前统一渲染 */
export interface ExerciseContextPayload {
  readingTitle?: string;
  readingPassage?: string | string[];
  readingSentences?: Array<{ id?: string; en: string; zh?: string }>;
  readingMeta?: string;
  listeningTitle?: string;
  listeningScript?: Array<{ speaker: string; text: string; zh?: string }> | string;
  listeningMeta?: string;
  pronunciationSymbol?: string;
  pronunciationGuideZh?: string;
  pronunciationMeta?: string;
  pronunciationExamples?: Array<{ sentence: string; markedText: string }>;
  scenarioTitle?: string;
  contextBackground?: string;
}

/** 所有题型共享的基础元数据（不耦合具体教材，通过可选 ID 与外部教材库关联） */
export interface BaseExercise {
  id: string;
  kind: ExerciseKind;
  moduleId: CoreModuleId;
  difficulty: ExerciseDifficulty;
  points: number;
  knowledgeId: string;
  knowledgeLabel: string;
  bookId?: string;
  unitId?: string;
  tags?: string[];
  prompt: string;
  explanationZh: string;
  source?: string;
  context?: ExerciseContextPayload;
  readingText?: string | string[];
  listeningScript?: Array<{ speaker: string; text: string; zh?: string }> | string;
  contextBackground?: string;
  metadata?: Record<string, unknown>;
}

/** 1. 单项选择题 */
export interface SingleChoiceExercise extends BaseExercise {
  kind: 'single_choice';
  options: ExerciseOption[];
  /** 正确选项 key（如 'B'） */
  correctOptionKey: string;
}

/** 2. 多项选择题 */
export interface MultipleChoiceExercise extends BaseExercise {
  kind: 'multiple_choice';
  options: ExerciseOption[];
  /** 正确选项 key 列表（如 ['A', 'C']） */
  correctOptionKeys: string[];
}

/** 填空题单个空位定义 */
export interface FillBlankSlot {
  /** 空位标识（对应题干中的 {{1}} / {{slotId}}） */
  blankId: string;
  /** 位置标签或提示（如 '词形提示: go'） */
  hint?: string;
  /** 可接受的正确答案集合（支持同义表达或缩写如 don't / do not） */
  acceptedAnswers: string[];
  /** 是否区分大小写，默认 false */
  caseSensitive?: boolean;
}

/** 3. 填空题（支持单空或多空内嵌句型） */
export interface FillBlankExercise extends BaseExercise {
  kind: 'fill_blank';
  /** 含占位符的句子模板，例如 "She {{1}} to school by bike every day." */
  sentenceTemplate: string;
  blanks: FillBlankSlot[];
}

/** 完形填空单个空位定义 */
export interface ClozeBlank {
  /** 空位序号或标识（对应文章中的 {{1}}, {{2}} ...） */
  blankId: string;
  /** 展示编号（如 1, 2, 3） */
  index: number;
  options: ExerciseOption[];
  correctOptionKey: string;
  knowledgeLabel?: string;
  explanationZh?: string;
}

/** 4. 完形填空题 */
export interface ClozeExercise extends BaseExercise {
  kind: 'cloze';
  title?: string;
  /** 含 {{1}}、{{2}} 占位符的完整英文短文 */
  passageTemplate: string;
  blanks: ClozeBlank[];
}

/** 5. 自定义扩展题型（供未来从数据库注入新题型使用） */
export interface CustomExercise<TPayload = Record<string, unknown>> extends BaseExercise {
  kind: Exclude<string, BuiltInExerciseKind>;
  payload: TPayload;
}

export type PracticeExercise =
  | SingleChoiceExercise
  | MultipleChoiceExercise
  | FillBlankExercise
  | ClozeExercise
  | CustomExercise;

/** 题目对应作答值：单选为 string，多选为 string[]，填空/完形为 Record<blankId, string> */
export type ExerciseAnswerValue = string | string[] | Record<string, string>;

/** 单空/子项判分明细（用于填空题与完形填空逐空反馈） */
export interface SubBlankGradeResult {
  blankId: string;
  label?: string;
  userAnswer: string;
  expectedAnswer: string;
  isCorrect: boolean;
  explanationZh?: string;
}

/** 单题自动判分结果 */
export interface ExerciseGradeResult {
  exerciseId: string;
  kind: ExerciseKind;
  isCorrect: boolean;
  /** 0..1 连续得分率（支持多空填空与完形填空按空比例计分） */
  scoreRatio: number;
  earnedPoints: number;
  maxPoints: number;
  formattedUserAnswer: string;
  formattedCorrectAnswer: string;
  explanationZh: string;
  subResults?: SubBlankGradeResult[];
}

/**
 * 题型处理器插件契约（策略模式）
 * 每种题型实现独立的校验、格式化与自动判分逻辑，核心引擎通过注册表动态分派。
 */
export interface IQuestionTypeHandler<
  TExercise extends BaseExercise = PracticeExercise,
  TAnswer = ExerciseAnswerValue,
> {
  readonly kind: TExercise['kind'];
  readonly labelZh: string;
  /** 判断用户是否已作答（用于答题卡进度与交卷前提醒） */
  isAnswered(exercise: TExercise, answer: TAnswer | undefined): boolean;
  /** 自动判断正误并计算得分与逐项反馈 */
  grade(exercise: TExercise, answer: TAnswer | undefined): ExerciseGradeResult;
}

/** 动态题库查询条件（对接外部数据库时直接透传过滤） */
export interface ExerciseQueryFilter {
  bookId?: string;
  unitId?: string;
  moduleId?: CoreModuleId;
  kinds?: ExerciseKind[];
  difficulties?: ExerciseDifficulty[];
  knowledgeIds?: string[];
  tags?: string[];
  exerciseIds?: string[];
  limit?: number;
  shuffle?: boolean;
}

/** 可插拔题库数据提供者契约（未来可无缝对接 SQL / Firestore / REST / 六册教材库） */
export interface IQuestionBankProvider {
  readonly providerId: string;
  readonly providerName: string;
  queryExercises(filter?: ExerciseQueryFilter): Promise<PracticeExercise[]> | PracticeExercise[];
  getExerciseById(exerciseId: string): Promise<PracticeExercise | null> | PracticeExercise | null;
}

/** 练习会话状态 */
export interface PracticeSessionState {
  sessionId: string;
  title: string;
  studentId?: string;
  exercises: PracticeExercise[];
  answers: Record<string, ExerciseAnswerValue>;
  currentIndex: number;
  startedAt: number;
  submittedAt: number | null;
  status: 'in_progress' | 'submitted';
  result: PracticeSessionGradeReport | null;
}

/** 整套练习提交后的汇总报告 */
export interface PracticeSessionGradeReport {
  sessionId: string;
  title: string;
  submittedAt: number;
  durationSeconds: number;
  earnedPoints: number;
  totalPoints: number;
  correctQuestionCount: number;
  totalQuestionCount: number;
  accuracyPct: number;
  items: Array<{
    exercise: PracticeExercise;
    grade: ExerciseGradeResult;
  }>;
  difficultyBreakdown: Partial<Record<ExerciseDifficulty, { correct: number; total: number }>>;
  knowledgeBreakdown: Record<
    string,
    { knowledgeLabel: string; correct: number; total: number; scoreRatioSum: number }
  >;
}

/** 核心练习引擎对外契约 */
export interface IPracticeEngine {
  registerQuestionHandler<TExercise extends BaseExercise>(
    handler: IQuestionTypeHandler<TExercise>,
  ): void;
  getQuestionHandler(kind: ExerciseKind): IQuestionTypeHandler | undefined;
  listSupportedKinds(): Array<{ kind: ExerciseKind; labelZh: string }>;
  registerQuestionProvider(provider: IQuestionBankProvider): void;
  unregisterQuestionProvider(providerId: string): void;
  loadExercises(filter?: ExerciseQueryFilter): Promise<PracticeExercise[]>;
  createSession(params: {
    title?: string;
    studentId?: string;
    exercises: PracticeExercise[];
  }): PracticeSessionState;
  getSession(sessionId: string): PracticeSessionState | null;
  submitAnswer(
    sessionId: string,
    exerciseId: string,
    answer: ExerciseAnswerValue,
  ): PracticeSessionState;
  gradeExercise(
    exercise: PracticeExercise,
    answer: ExerciseAnswerValue | undefined,
  ): ExerciseGradeResult;
  submitSession(sessionId: string): Promise<PracticeSessionGradeReport>;
}
