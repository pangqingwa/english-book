/**
 * 初中英语中考复习算法逻辑框架（纯函数模块，零教材硬编码）
 *
 * 三轮复习自适应调度框架：
 * - 第一轮（距中考 > 120 天）：教材夯基与词汇语法扫盲（优先未学单元 + 基础高频词句）
 * - 第二轮（45 < 距中考 <= 120 天）：专题突破与错题清零（语法/完形/阅读/听力按薄弱权重集中攻坚）
 * - 第三轮（距中考 <= 45 天）：真题模拟与高频考点保分冲刺（优先考纲高权重 + 错题防复发 + 限时套卷）
 */

import type {
  CoreMistakeItem,
  CoreModuleId,
  KnowledgeDimensionStats,
} from '../contracts/modules';

export type ZhongkaoReviewStageId = 'round1_foundation' | 'round2_special' | 'round3_sprint';

export interface ZhongkaoKnowledgeMetadata {
  knowledgeId: string;
  label: string;
  moduleId: CoreModuleId;
  bookId?: string;
  unitId?: string;
  examWeight: number; // 1..5
}

export interface ZhongkaoReviewPlanInput {
  studentId: string;
  daysUntilExam: number;
  dailyGoalMinutes: number;
  knowledgeCatalog: ZhongkaoKnowledgeMetadata[];
  knowledgeStats: KnowledgeDimensionStats[];
  mistakes: CoreMistakeItem[];
  now?: number;
}

export interface ZhongkaoPriorityTarget {
  knowledgeId: string;
  label: string;
  moduleId: CoreModuleId;
  bookId?: string;
  unitId?: string;
  examWeight: number;
  accuracyPct: number;
  activeMistakeCount: number;
  priorityScore: number; // 0..100
  recommendedActionZh: string;
}

export interface ZhongkaoDailyTask {
  dayIndex: number; // 1..7
  dayLabel: string;
  focusModuleId: CoreModuleId;
  focusModuleLabelZh: string;
  titleZh: string;
  targetKnowledgeIds: string[];
  estimatedMinutes: number;
  difficultyTarget: 'basic' | 'intermediate' | 'advanced' | 'zhongkao';
  rationaleZh: string;
}

export interface ZhongkaoReviewPlanResult {
  studentId: string;
  generatedAt: number;
  daysUntilExam: number;
  dailyGoalMinutes: number;
  stage: {
    id: ZhongkaoReviewStageId;
    titleZh: string;
    strategyZh: string;
    allocation: {
      vocabularyPct: number;
      grammarPct: number;
      readingClozePct: number;
      listeningWritingPct: number;
    };
  };
  readinessScore: number; // 0..100 综合备考就绪度
  weakTargets: ZhongkaoPriorityTarget[];
  sevenDaySchedule: ZhongkaoDailyTask[];
}

const MODULE_LABELS_ZH: Record<CoreModuleId, string> = {
  vocabulary: '词汇记忆',
  grammar: '语法专项',
  pronunciation: '语音辨析',
  listening: '听力理解',
  speaking: '口语表达',
  reading: '阅读与完形',
  writing: '写作表达',
  quiz: '真题模考',
  mistakes: '错题清零',
};

export function resolveZhongkaoStage(daysUntilExam: number): ZhongkaoReviewPlanResult['stage'] {
  if (daysUntilExam > 120) {
    return {
      id: 'round1_foundation',
      titleZh: '第一轮：六册教材夯基与核心词汇扫盲',
      strategyZh: '按七上至九下单元主线稳步推进，优先补齐未学知识点与高频基础语法，夯实词汇底座。',
      allocation: {
        vocabularyPct: 35,
        grammarPct: 30,
        readingClozePct: 20,
        listeningWritingPct: 15,
      },
    };
  }
  if (daysUntilExam > 45) {
    return {
      id: 'round2_special',
      titleZh: '第二轮：语法专题突破与完形阅读提分',
      strategyZh: '围绕中考高频语法与阅读/完形失分点定向强化，配合错题周期复现实现薄弱项清零。',
      allocation: {
        vocabularyPct: 20,
        grammarPct: 30,
        readingClozePct: 35,
        listeningWritingPct: 15,
      },
    };
  }
  return {
    id: 'round3_sprint',
    titleZh: '第三轮：中考真题模拟与高权重考点冲刺',
    strategyZh: '以限时真题套卷与高权重易错点复盘为核心，保持做题节奏并消除高频失误。',
    allocation: {
      vocabularyPct: 15,
      grammarPct: 20,
      readingClozePct: 40,
      listeningWritingPct: 25,
    },
  };
}

export function generateZhongkaoReviewPlan(
  input: ZhongkaoReviewPlanInput,
): ZhongkaoReviewPlanResult {
  const now = input.now ?? Date.now();
  const daysUntilExam = Math.max(1, Math.round(input.daysUntilExam));
  const dailyGoalMinutes = Math.max(15, Math.min(180, Math.round(input.dailyGoalMinutes || 30)));
  const stage = resolveZhongkaoStage(daysUntilExam);

  const statsMap = new Map<string, KnowledgeDimensionStats>();
  for (const st of input.knowledgeStats) {
    statsMap.set(st.knowledgeId, st);
  }

  const activeMistakeByKnowledge = new Map<string, number>();
  for (const m of input.mistakes) {
    if (m.mastered) continue;
    activeMistakeByKnowledge.set(
      m.knowledgeId,
      (activeMistakeByKnowledge.get(m.knowledgeId) ?? 0) + m.wrongCount,
    );
  }

  // 计算各知识点中考复习优先级得分 (0..100)
  const scoredTargets: ZhongkaoPriorityTarget[] = input.knowledgeCatalog.map((meta) => {
    const stat = statsMap.get(meta.knowledgeId);
    const accuracyPct = stat && stat.attemptCount > 0 ? stat.accuracyPct : 0;
    const activeMistakeCount = activeMistakeByKnowledge.get(meta.knowledgeId) ?? 0;
    const examWeight = Math.max(1, Math.min(5, meta.examWeight || 3));

    // 考纲权重分 (0..35)
    const examScore = (examWeight / 5) * 35;

    // 薄弱缺口分 (0..40)
    let gapScore = 24;
    if (!stat || stat.attemptCount === 0) {
      gapScore = stage.id === 'round1_foundation' ? 34 : 26;
    } else if (stat.progressLevel === 'not_mastered') {
      gapScore = 36 + ((100 - accuracyPct) / 100) * 4;
    } else if (stat.progressLevel === 'vague') {
      gapScore = 24 + ((100 - accuracyPct) / 100) * 8;
    } else {
      gapScore = Math.max(4, ((100 - accuracyPct) / 100) * 14);
    }

    // 错题积压分 (0..25)
    const mistakeScore = Math.min(25, activeMistakeCount * 7);

    const priorityScore = Number(Math.min(100, examScore + gapScore + mistakeScore).toFixed(1));

    let recommendedActionZh = '保持巩固并衔接中考难度变式题';
    if (activeMistakeCount > 0) {
      recommendedActionZh = `优先复盘 ${activeMistakeCount} 次历史错题并完成同类变式巩固`;
    } else if (!stat || stat.attemptCount === 0) {
      recommendedActionZh = '完成首轮知识点精讲与基础诊断测验';
    } else if (stat.progressLevel === 'not_mastered') {
      recommendedActionZh = `正确率仅 ${accuracyPct}%，回溯核心规则后进行专项强化`;
    } else if (stat.progressLevel === 'vague') {
      recommendedActionZh = '针对易混辨析点开展 5 题微专题训练';
    }

    return {
      knowledgeId: meta.knowledgeId,
      label: meta.label,
      moduleId: meta.moduleId,
      bookId: meta.bookId,
      unitId: meta.unitId,
      examWeight,
      accuracyPct,
      activeMistakeCount,
      priorityScore,
      recommendedActionZh,
    };
  });

  scoredTargets.sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      b.examWeight - a.examWeight ||
      a.knowledgeId.localeCompare(b.knowledgeId),
  );

  // 计算综合备考就绪度 (0..100)
  let readinessScore = 0;
  if (input.knowledgeCatalog.length > 0) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const meta of input.knowledgeCatalog) {
      const w = Math.max(1, Math.min(5, meta.examWeight || 3));
      const stat = statsMap.get(meta.knowledgeId);
      const levelScore =
        !stat || stat.attemptCount === 0
          ? 0
          : stat.progressLevel === 'mastered'
            ? 100
            : stat.progressLevel === 'vague'
              ? 60
              : Math.max(20, stat.accuracyPct * 0.5);
      weightedSum += levelScore * w;
      totalWeight += w;
    }
    const baseReadiness = totalWeight > 0 ? weightedSum / totalWeight : 0;
    const totalActiveMistakes = Array.from(activeMistakeByKnowledge.values()).reduce(
      (sum, v) => sum + v,
      0,
    );
    readinessScore = Math.max(0, Math.min(100, Math.round(baseReadiness - totalActiveMistakes * 2)));
  }

  // 生成 7 天动态复习排程（根据阶段自动调整模块与难度梯度）
  const stageModuleCycle: CoreModuleId[] =
    stage.id === 'round1_foundation'
      ? ['vocabulary', 'grammar', 'reading', 'listening', 'vocabulary', 'grammar', 'quiz']
      : stage.id === 'round2_special'
        ? ['grammar', 'reading', 'mistakes', 'listening', 'grammar', 'reading', 'quiz']
        : ['reading', 'mistakes', 'quiz', 'listening', 'grammar', 'mistakes', 'quiz'];

  const difficultyByStage: Record<
    ZhongkaoReviewStageId,
    'basic' | 'intermediate' | 'advanced' | 'zhongkao'
  > = {
    round1_foundation: 'basic',
    round2_special: 'intermediate',
    round3_sprint: 'zhongkao',
  };

  const dayNames = ['第 1 天', '第 2 天', '第 3 天', '第 4 天', '第 5 天', '第 6 天', '第 7 天'];
  const sevenDaySchedule: ZhongkaoDailyTask[] = stageModuleCycle.map((mod, idx) => {
    const matchingTargets = scoredTargets
      .filter((t) => (mod === 'mistakes' || mod === 'quiz' ? true : t.moduleId === mod))
      .slice(0, 2);
    const fallbackTargets = matchingTargets.length > 0 ? matchingTargets : scoredTargets.slice(0, 2);

    const targetLabels = fallbackTargets.map((t) => t.label).join('、') || '综合核心考点';
    const titleZh =
      mod === 'quiz'
        ? stage.id === 'round3_sprint'
          ? '中考全真限时模拟检测与失分复盘'
          : '阶段综合小测与薄弱点再诊断'
        : mod === 'mistakes'
          ? `错题本清零专项：${targetLabels}`
          : `${MODULE_LABELS_ZH[mod]}强化：${targetLabels}`;

    const rationaleZh =
      mod === 'mistakes'
        ? '依据错题频次降序重练，防止同类考点在考场反复失分。'
        : mod === 'quiz'
          ? '以周为单位检验掌握度变化，动态更新下周推题权重。'
          : `聚焦当前阶段高优先级考点（最高权重 ${fallbackTargets[0]?.priorityScore ?? 60} 分）。`;

    return {
      dayIndex: idx + 1,
      dayLabel: dayNames[idx],
      focusModuleId: mod,
      focusModuleLabelZh: MODULE_LABELS_ZH[mod],
      titleZh,
      targetKnowledgeIds: fallbackTargets.map((t) => t.knowledgeId),
      estimatedMinutes: mod === 'quiz' ? Math.min(60, dailyGoalMinutes + 10) : dailyGoalMinutes,
      difficultyTarget: mod === 'quiz' && stage.id !== 'round1_foundation'
        ? 'zhongkao'
        : difficultyByStage[stage.id],
      rationaleZh,
    };
  });

  return {
    studentId: input.studentId,
    generatedAt: now,
    daysUntilExam,
    dailyGoalMinutes,
    stage,
    readinessScore,
    weakTargets: scoredTargets.slice(0, 8),
    sevenDaySchedule,
  };
}

export type KnowledgeMasteryFeedback =
  | '掌握'
  | '模糊'
  | '遗忘'
  | 'mastered'
  | 'vague'
  | 'forgotten';

export interface KnowledgeReviewScheduleInput {
  knowledgeId: string;
  feedback: KnowledgeMasteryFeedback;
  /** 当前所处艾宾浩斯巩固阶段 0..5（默认 0） */
  currentStage?: number;
  /** 当前难度调节因子 1.3..2.8（默认 2.5） */
  easeFactor?: number;
  /** 连续掌握次数（默认 0） */
  streak?: number;
  /** 历史遗忘/答错累计次数（默认 0） */
  forgetCount?: number;
  /** 中考考纲权重 1..5（默认 3） */
  examWeight?: number;
  /** 距中考剩余天数（可选，用于考前压缩封顶复习间隔） */
  daysUntilExam?: number;
  /** 当前参考时间戳 ms（默认 Date.now()） */
  nowMs?: number;
}

export interface KnowledgeReviewScheduleResult {
  knowledgeId: string;
  normalizedFeedback: '掌握' | '模糊' | '遗忘';
  /** 更新后的复习优先级得分 (0..100，分值越高越优先) */
  updatedPriority: number;
  priorityTier: 'P0-紧急重学' | 'P1-重点巩固' | 'P2-常规推进' | 'P3-考前保持';
  /** 推荐下一次复习时间（Epoch 毫秒） */
  recommendedReviewAt: number;
  /** 推荐下一次复习时间（ISO 字符串） */
  recommendedReviewIso: string;
  /** 推荐复习间隔（天数，遗忘场景小于 1 天表示当天内短间隔强化） */
  recommendedIntervalDays: number;
  /** 易读推荐时间描述 */
  recommendedTimeLabelZh: string;
  nextStage: number;
  updatedEaseFactor: number;
  updatedStreak: number;
  updatedForgetCount: number;
  rationaleZh: string;
}

const EBBINGHAUS_STAGE_DAYS = [1, 2, 4, 7, 15, 30] as const;

function normalizeMasteryFeedback(
  feedback: KnowledgeMasteryFeedback,
): '掌握' | '模糊' | '遗忘' {
  if (feedback === '掌握' || feedback === 'mastered') return '掌握';
  if (feedback === '模糊' || feedback === 'vague') return '模糊';
  return '遗忘';
}

/**
 * 智能复习调度核心函数：
 * 根据学生对单知识点的反馈（掌握 / 模糊 / 遗忘），融合艾宾浩斯遗忘阶梯、SM-2 记忆因子、
 * 历史遗忘惩罚与中考考纲权重，动态计算更新后的复习优先级与下一次推荐学习时间。
 */
export function scheduleKnowledgeReview(
  input: KnowledgeReviewScheduleInput,
): KnowledgeReviewScheduleResult {
  const nowMs = input.nowMs ?? Date.now();
  const normalized = normalizeMasteryFeedback(input.feedback);
  const currentStage = Math.max(0, Math.min(5, Math.round(input.currentStage ?? 0)));
  const currentEase = Math.max(1.3, Math.min(2.8, input.easeFactor ?? 2.5));
  const currentStreak = Math.max(0, Math.round(input.streak ?? 0));
  const currentForgetCount = Math.max(0, Math.round(input.forgetCount ?? 0));
  const examWeight = Math.max(1, Math.min(5, Math.round(input.examWeight ?? 3)));
  const examBonus = (examWeight - 1) * 2.5; // 0..10

  let nextStage = currentStage;
  let updatedEaseFactor = currentEase;
  let updatedStreak = currentStreak;
  let updatedForgetCount = currentForgetCount;
  let intervalDays = 1;
  let basePriority = 50;
  let timeLabelZh = '1 天后巩固复习';
  let rationaleZh = '';

  if (normalized === '遗忘') {
    nextStage = 0;
    updatedStreak = 0;
    updatedForgetCount = currentForgetCount + 1;
    updatedEaseFactor = Number(Math.max(1.3, currentEase - 0.25).toFixed(2));
    // 当天内 12 小时或短间隔快速召回，防止记忆彻底流失
    intervalDays = 0.5;
    basePriority = Math.min(100, 82 + updatedForgetCount * 4 + examBonus);
    timeLabelZh = '12 小时内立即巩固（高优重练）';
    rationaleZh = `检测到知识点已遗忘（累计遗忘 ${updatedForgetCount} 次），记忆阶段重置为第 0 阶并提升至 P0 紧急队列。`;
  } else if (normalized === '模糊') {
    nextStage = currentStage > 1 ? currentStage - 1 : 0;
    updatedStreak = 0;
    updatedEaseFactor = Number(Math.max(1.5, currentEase - 0.1).toFixed(2));
    intervalDays = nextStage === 0 ? 1 : 2;
    basePriority = Math.min(92, 62 + currentForgetCount * 3 + examBonus);
    timeLabelZh = `${intervalDays} 天后针对性辨析巩固`;
    rationaleZh = `知识点掌握尚模糊，回退至第 ${nextStage} 阶并安排 ${intervalDays} 天内短周期二次验证。`;
  } else {
    nextStage = Math.min(5, currentStage + 1);
    updatedStreak = currentStreak + 1;
    updatedEaseFactor = Number(Math.min(2.8, currentEase + 0.08).toFixed(2));
    const baseDays = EBBINGHAUS_STAGE_DAYS[nextStage];
    const scaledDays = Math.round(baseDays * (updatedEaseFactor / 2.5));
    intervalDays = Math.max(1, scaledDays);

    if (typeof input.daysUntilExam === 'number' && input.daysUntilExam > 0) {
      const sprintCap = Math.max(1, Math.floor(input.daysUntilExam * 0.45));
      intervalDays = Math.min(intervalDays, sprintCap);
    }

    basePriority = Math.max(12, 42 - nextStage * 5 - updatedStreak * 2 + examBonus * 0.5);
    timeLabelZh = `${intervalDays} 天后抗遗忘抽查`;
    rationaleZh = `知识点已掌握（连续掌握 ${updatedStreak} 次），推进至第 ${nextStage} 阶，间隔拉长至 ${intervalDays} 天。`;
  }

  const updatedPriority = Number(Math.max(0, Math.min(100, basePriority)).toFixed(1));
  const priorityTier: KnowledgeReviewScheduleResult['priorityTier'] =
    updatedPriority >= 80
      ? 'P0-紧急重学'
      : updatedPriority >= 60
        ? 'P1-重点巩固'
        : updatedPriority >= 35
          ? 'P2-常规推进'
          : 'P3-考前保持';

  const recommendedReviewAt = Math.round(nowMs + intervalDays * 86_400_000);

  return {
    knowledgeId: input.knowledgeId,
    normalizedFeedback: normalized,
    updatedPriority,
    priorityTier,
    recommendedReviewAt,
    recommendedReviewIso: new Date(recommendedReviewAt).toISOString(),
    recommendedIntervalDays: intervalDays,
    recommendedTimeLabelZh: timeLabelZh,
    nextStage,
    updatedEaseFactor,
    updatedStreak,
    updatedForgetCount,
    rationaleZh,
  };
}

