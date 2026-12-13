/**
 * 通用知识点评估与自适应复习算法模型 — 核心领域类型与解耦契约接口
 *
 * 设计原则：
 * 1. 零 UI 依赖、零框架依赖、零特定教材结构耦合；
 * 2. 通过 KnowledgePointDescriptor + PerformanceSignal + TextbookUnitTestAdapter
 *    标准接口，后期任意教材（人教版/外研版/译林版/校本自编单元测试）均可低成本挂载。
 */

/** 知识点掌握程度核心状态枚举 */
export type KnowledgeMasteryStatus =
  | 'unlearned'    // 未学习
  | 'not_mastered' // 未掌握
  | 'vague'        // 模糊（一知半解 / 依赖提示 / 遗忘边缘）
  | 'mastered';    // 已掌握

export interface MasteryStatusMeta {
  status: KnowledgeMasteryStatus;
  labelZh: string;
  shortDescZh: string;
  badgeClass: string;
}

export const MASTERY_STATUS_META: Record<KnowledgeMasteryStatus, MasteryStatusMeta> = {
  mastered: {
    status: 'mastered',
    labelZh: '已掌握',
    shortDescZh: '正确率高且记忆稳固，按艾宾浩斯周期定期保鲜即可',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  vague: {
    status: 'vague',
    labelZh: '模糊',
    shortDescZh: '存在犹豫、依赖提示或遗忘衰减趋势，需针对性巩固',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  not_mastered: {
    status: 'not_mastered',
    labelZh: '未掌握',
    shortDescZh: '出现明显失误或核心概念薄弱，需优先补齐前置并重练',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  unlearned: {
    status: 'unlearned',
    labelZh: '未学习',
    shortDescZh: '尚未产生有效评测记录，等待进入新知学习阶段',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

/** 通用知识点元信息描述符（与具体教材数据结构完全解耦） */
export interface KnowledgePointDescriptor {
  id: string;
  label: string;
  /** 学科能力域，如 grammar / vocabulary / reading / listening / pronunciation / writing / zhongkao */
  domain: string;
  bookId?: string;
  unitId?: string;
  /** 教学大纲建议顺序，用于新知推进排序 */
  orderIndex?: number;
  /** 前置知识点 ID 列表，支持知识依赖回溯与解锁判定 */
  prerequisites?: string[];
  difficulty?: 1 | 2 | 3;
  tags?: string[];
}

/** 单次学习/测验表现信号（任何单元测试、随堂练、闪卡均可输出该标准结构） */
export interface PerformanceSignal {
  knowledgeId: string;
  isCorrect: boolean;
  /** 可选连续得分率 0~1（适用于完形/阅读/作文等部分得分题型），默认 isCorrect ? 1 : 0 */
  scoreRatio?: number;
  /** 作答耗时（毫秒），用于识别“勉强答对但严重犹豫” */
  responseTimeMs?: number;
  /** 是否查看了提示或解析后才作答 */
  hintUsed?: boolean;
  /** 可选学生自评信心度 */
  confidence?: 'high' | 'medium' | 'low';
  /** 题目难度 1~3 */
  difficulty?: 1 | 2 | 3;
  /** 信号来源标识（如 unit_test / quiz / grammar_drill / vocab_review） */
  source?: string;
  /** 评测发生时间戳（毫秒），默认 Date.now() */
  timestamp?: number;
}

/** 近期表现滑动窗口条目 */
export interface PerformanceWindowEntry {
  isCorrect: boolean;
  scoreRatio: number;
  hintUsed: boolean;
  timestamp: number;
}

/** 单个知识点的持久化评估状态记录 */
export interface KnowledgeMasteryRecord {
  knowledgeId: string;
  status: KnowledgeMasteryStatus;
  /** 0~100 综合掌握度分值 */
  masteryScore: number;
  /** 记忆稳定性 S（单位：天），用于艾宾浩斯遗忘曲线 R(t)=exp(-Δt/S) */
  stabilityDays: number;
  /** SM-2 变体难度因子 EF（1.3 ~ 2.8） */
  easeFactor: number;
  attemptCount: number;
  correctCount: number;
  wrongCount: number;
  consecutiveCorrect: number;
  consecutiveWrong: number;
  recentHistory: PerformanceWindowEntry[];
  lastPracticedAt: number;
  nextReviewAt: number;
  updatedAt: number;
}

/** 考虑时间遗忘衰减后的当前有效掌握评估快照 */
export interface EffectiveMasterySnapshot {
  status: KnowledgeMasteryStatus;
  /** 0~100 当前预估记忆保持率 */
  retentionPct: number;
  /** 衰减后的实时有效分数 0~100 */
  effectiveScore: number;
  isDueForReview: boolean;
  overdueDays: number;
}

export type NextStageCategory =
  | 'remediate_not_mastered' // 优先攻克未掌握
  | 'due_review'             // 到期防遗忘复习
  | 'consolidate_vague'      // 模糊点强化巩固
  | 'advance_new';           // 推进下一阶段新知

export type SuggestedLearningAction =
  | 'review_rule_and_retry'
  | 'targeted_drill'
  | 'spaced_review'
  | 'learn_new';

export interface NextStageRecommendationItem {
  knowledgeId: string;
  descriptor: KnowledgePointDescriptor;
  record: KnowledgeMasteryRecord;
  effective: EffectiveMasterySnapshot;
  category: NextStageCategory;
  priorityScore: number;
  reasonZh: string;
  suggestedAction: SuggestedLearningAction;
}

/** 下一阶段学习内容编排配置参数 */
export interface NextStagePlanOptions {
  /** 返回推荐知识点条数上限，默认 8 */
  limit?: number;
  bookId?: string;
  unitId?: string;
  domain?: string;
  tag?: string;
  now?: number;
  /** 是否在有余量时引入未学习的新知识点，默认 true */
  includeNew?: boolean;
  /** 四类队列的最大占比权重（系统会在某类不足时自动补位） */
  weights?: {
    remediate?: number;
    dueReview?: number;
    consolidate?: number;
    advanceNew?: number;
  };
}

/** 下一阶段学习计划输出结构 */
export interface NextStageLearningPlan {
  generatedAt: number;
  stageSummaryZh: string;
  /** 当前筛选范围内知识点综合就绪度 0~100 */
  readinessPct: number;
  /** 是否达到进入下一教材单元的过关标准 */
  canAdvanceToNextUnit: boolean;
  statusCounts: Record<KnowledgeMasteryStatus, number>;
  items: NextStageRecommendationItem[];
}

/** 评估算法可配置超参数 */
export interface MasteryAlgorithmConfig {
  /** 判定为“已掌握”的最低分数阈值，默认 80 */
  masteredScoreThreshold: number;
  /** 判定为“模糊”的最低分数阈值（低于该值判为“未掌握”），默认 45 */
  vagueScoreThreshold: number;
  /** 记忆保持率低于该值时，“已掌握”自动降级为“模糊”，默认 0.72 */
  retentionVagueThreshold: number;
  /** 记忆保持率低于该值时，自动降级为“未掌握”，默认 0.35 */
  retentionNotMasteredThreshold: number;
  /** 单题响应时间超过此毫秒数视为“犹豫”，默认 25000ms */
  hesitationThresholdMs: number;
  /** 滑动窗口最大保留条数，默认 6 */
  recentWindowSize: number;
  /** 允许进入下一单元的最低综合掌握度百分比，默认 75 */
  unitAdvanceReadinessThreshold: number;
}

/** 通用知识点评估与复习引擎抽象接口（便于依赖注入或替换算法实现） */
export interface IKnowledgeAssessmentEngine {
  readonly config: MasteryAlgorithmConfig;

  createInitialRecord(knowledgeId: string, now?: number): KnowledgeMasteryRecord;

  evaluateSignal(
    existing: KnowledgeMasteryRecord | undefined,
    signal: PerformanceSignal,
  ): KnowledgeMasteryRecord;

  evaluateBatch(
    state: Record<string, KnowledgeMasteryRecord>,
    signals: PerformanceSignal[],
  ): Record<string, KnowledgeMasteryRecord>;

  getEffectiveMastery(
    record: KnowledgeMasteryRecord | undefined,
    now?: number,
  ): EffectiveMasterySnapshot;

  getNextStagePlan(
    catalog: KnowledgePointDescriptor[],
    state: Record<string, KnowledgeMasteryRecord>,
    options?: NextStagePlanOptions,
  ): NextStageLearningPlan;
}

/**
 * 教材单元测试挂载适配器标准接口
 * 任意外部教材题库或单元测试模块只需实现此接口，即可无缝接入评估与推荐引擎。
 */
export interface ITextbookUnitTestAdapter<TQuestion, TResult> {
  readonly adapterId: string;
  readonly name: string;

  /** 将教材/单元测试题库提取为标准知识点目录 */
  extractCatalog(questions: TQuestion[]): KnowledgePointDescriptor[];

  /** 将单元测试作答结果转换为标准表现信号 */
  toPerformanceSignals(results: TResult[], now?: number): PerformanceSignal[];

  /** 根据引擎生成的下一阶段学习计划，反选最匹配的单元测试题集 */
  selectNextTestItems(
    questions: TQuestion[],
    plan: NextStageLearningPlan,
    maxQuestions?: number,
  ): TQuestion[];
}
