import type {
  EffectiveMasterySnapshot,
  IKnowledgeAssessmentEngine,
  KnowledgeMasteryRecord,
  KnowledgeMasteryStatus,
  KnowledgePointDescriptor,
  MasteryAlgorithmConfig,
  NextStageCategory,
  NextStageLearningPlan,
  NextStagePlanOptions,
  NextStageRecommendationItem,
  PerformanceSignal,
  PerformanceWindowEntry,
  SuggestedLearningAction,
} from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const DEFAULT_MASTERY_ALGORITHM_CONFIG: MasteryAlgorithmConfig = {
  masteredScoreThreshold: 80,
  vagueScoreThreshold: 45,
  retentionVagueThreshold: 0.72,
  retentionNotMasteredThreshold: 0.35,
  hesitationThresholdMs: 25_000,
  recentWindowSize: 6,
  unitAdvanceReadinessThreshold: 75,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * 计算艾宾浩斯指数记忆保持率 R(t) = 0.72^(Δt / S)
 * - Δt <= 0 时返回 1
 * - 当 Δt = stabilityDays（恰好到达计划复习日）时，R(S) = 72%，平滑触发“复习提醒/模糊态”
 * - 当 Δt >= 3.2 * stabilityDays（长期逾期未复习）时，R(t) < 35%，降级为“未掌握”
 */
export function computeMemoryRetention(
  elapsedDays: number,
  stabilityDays: number,
): number {
  if (elapsedDays <= 0) return 1;
  const safeStability = Math.max(0.5, stabilityDays);
  return clamp(Math.pow(0.72, elapsedDays / safeStability), 0, 1);
}

/**
 * 综合表现质量计算（0..1）
 * 融合正确性、部分得分、是否依赖提示、自评信心与作答耗时
 */
export function computeNormalizedSignalQuality(
  signal: PerformanceSignal,
  config: MasteryAlgorithmConfig = DEFAULT_MASTERY_ALGORITHM_CONFIG,
): number {
  const rawBase =
    typeof signal.scoreRatio === 'number' && Number.isFinite(signal.scoreRatio)
      ? clamp(signal.scoreRatio, 0, 1)
      : signal.isCorrect
        ? 1
        : 0;

  let quality = rawBase;

  if (signal.hintUsed && quality > 0.62) {
    // 借助提示答对，最多记为“模糊”水平，避免误标为已掌握
    quality = 0.62;
  }

  if (signal.confidence === 'low') {
    quality = Math.max(0, quality - 0.16);
  } else if (signal.confidence === 'medium' && signal.isCorrect) {
    quality = Math.max(0, quality - 0.06);
  }

  if (
    typeof signal.responseTimeMs === 'number' &&
    signal.responseTimeMs > config.hesitationThresholdMs &&
    signal.isCorrect
  ) {
    // 超过阈值视为思考犹豫，轻度扣减置信度
    quality = Math.max(0.45, quality - 0.1);
  }

  return clamp(quality, 0, 1);
}

/**
 * 静态掌握状态分类函数（不计遗忘衰减，基于当前累计表现与最近一次信号）
 */
export function classifyMasteryStatus(
  record: Pick<
    KnowledgeMasteryRecord,
    'attemptCount' | 'masteryScore' | 'wrongCount' | 'consecutiveCorrect' | 'consecutiveWrong' | 'recentHistory'
  >,
  config: MasteryAlgorithmConfig = DEFAULT_MASTERY_ALGORITHM_CONFIG,
): KnowledgeMasteryStatus {
  if (record.attemptCount <= 0) return 'unlearned';

  const latest = record.recentHistory[record.recentHistory.length - 1];

  // 刚答错且分数偏低或连续出错 -> 未掌握
  if (record.consecutiveWrong >= 2 || record.masteryScore < config.vagueScoreThreshold) {
    return 'not_mastered';
  }
  if (latest && !latest.isCorrect && record.masteryScore < 62) {
    return 'not_mastered';
  }

  // 最近一次使用了提示或仅部分得分 -> 至少停留在模糊态
  if (latest && (latest.hintUsed || latest.scoreRatio < 0.78)) {
    return record.masteryScore < config.vagueScoreThreshold ? 'not_mastered' : 'vague';
  }

  // 达到掌握门槛：分数达标，且若曾有过历史错误，需至少连续答对 2 次以验证真正稳固
  const requiresReverification = record.wrongCount > 0 && record.consecutiveCorrect < 2;
  if (record.masteryScore >= config.masteredScoreThreshold && !requiresReverification) {
    return 'mastered';
  }

  return 'vague';
}

/**
 * 通用知识点评估与自适应复习引擎默认实现
 * 特点：纯函数式状态演进、可注入配置、无任何外部副作用
 */
export class AdaptiveKnowledgeMasteryEngine implements IKnowledgeAssessmentEngine {
  readonly config: MasteryAlgorithmConfig;

  constructor(partialConfig?: Partial<MasteryAlgorithmConfig>) {
    this.config = {
      ...DEFAULT_MASTERY_ALGORITHM_CONFIG,
      ...(partialConfig ?? {}),
    };
  }

  createInitialRecord(knowledgeId: string, now = Date.now()): KnowledgeMasteryRecord {
    return {
      knowledgeId,
      status: 'unlearned',
      masteryScore: 0,
      stabilityDays: 0,
      easeFactor: 2.3,
      attemptCount: 0,
      correctCount: 0,
      wrongCount: 0,
      consecutiveCorrect: 0,
      consecutiveWrong: 0,
      recentHistory: [],
      lastPracticedAt: 0,
      nextReviewAt: now,
      updatedAt: now,
    };
  }

  evaluateSignal(
    existing: KnowledgeMasteryRecord | undefined,
    signal: PerformanceSignal,
  ): KnowledgeMasteryRecord {
    const now = signal.timestamp ?? Date.now();
    const base = existing ?? this.createInitialRecord(signal.knowledgeId, now);
    const quality = computeNormalizedSignalQuality(signal, this.config);
    const difficultyWeight = signal.difficulty === 3 ? 1.12 : signal.difficulty === 1 ? 0.92 : 1;

    // 1. 若距上次练习已有较长时间，先对旧分数做轻微遗忘贴现
    let priorScore = base.masteryScore;
    if (base.attemptCount > 0 && base.lastPracticedAt > 0 && now > base.lastPracticedAt) {
      const elapsedDays = (now - base.lastPracticedAt) / MS_PER_DAY;
      const retention = computeMemoryRetention(elapsedDays, Math.max(1, base.stabilityDays));
      priorScore = base.masteryScore * (0.45 + 0.55 * retention);
    }

    // 2. 更新综合掌握度分数 (0..100)
    const targetScore = quality * 100;
    let nextScore: number;

    if (base.attemptCount === 0) {
      // 首次评估：答对无提示直接给 82（或按难度/质量微调），借助提示给 62，答错给 25
      if (signal.isCorrect && !signal.hintUsed && quality >= 0.85) {
        nextScore = clamp(Math.round(80 + (quality - 0.85) * 80 * difficultyWeight), 80, 95);
      } else if (signal.isCorrect) {
        nextScore = clamp(Math.round(targetScore), 48, 76);
      } else {
        nextScore = clamp(Math.round(22 + targetScore * 0.35), 10, 40);
      }
    } else if (signal.isCorrect) {
      const alpha = signal.hintUsed ? 0.35 : 0.48;
      const streakBonus = Math.min(8, (base.consecutiveCorrect + 1) * 2.5);
      const blended = priorScore * (1 - alpha) + targetScore * alpha + (signal.hintUsed ? 0 : streakBonus);
      nextScore = signal.hintUsed
        ? clamp(Math.round(blended), 45, 76)
        : clamp(Math.round(blended), Math.min(100, Math.round(priorScore + 4)), 100);
    } else {
      // 答错时快速暴露薄弱点，防止高历史分掩盖遗忘
      const penaltyFactor = base.consecutiveWrong >= 1 ? 0.52 : 0.62;
      const penalized = Math.min(54, priorScore * penaltyFactor + targetScore * 0.25);
      nextScore = clamp(Math.round(penalized), 5, 54);
    }

    // 3. 更新 SM-2 难度因子 EF 与记忆稳定性天数 S
    const nextConsecutiveCorrect = signal.isCorrect ? base.consecutiveCorrect + 1 : 0;
    const nextConsecutiveWrong = signal.isCorrect ? 0 : base.consecutiveWrong + 1;

    let nextEase = base.easeFactor;
    if (signal.isCorrect && !signal.hintUsed && quality >= 0.85) {
      nextEase = clamp(Number((base.easeFactor + 0.12).toFixed(2)), 1.3, 2.8);
    } else if (signal.isCorrect) {
      nextEase = clamp(Number((base.easeFactor - 0.05).toFixed(2)), 1.3, 2.8);
    } else {
      nextEase = clamp(Number((base.easeFactor - 0.25).toFixed(2)), 1.3, 2.8);
    }

    let nextStabilityDays: number;
    if (!signal.isCorrect) {
      // 未掌握：12 小时后即可进入强化重练
      nextStabilityDays = 0.5;
    } else if (signal.hintUsed || quality < 0.78) {
      // 模糊态：短期 1~2 天巩固
      nextStabilityDays = base.stabilityDays > 0 ? clamp(Number((base.stabilityDays * 0.85).toFixed(2)), 1, 2) : 1;
    } else {
      // 清晰答对：间隔按稳定性递增 (1 -> 3 -> 7 -> 15 -> 30 -> ...)
      if (base.stabilityDays < 1) {
        nextStabilityDays = 1.5;
      } else if (base.stabilityDays < 3) {
        nextStabilityDays = 3.5;
      } else {
        nextStabilityDays = clamp(
          Number((base.stabilityDays * nextEase).toFixed(2)),
          3.5,
          60,
        );
      }
    }

    const windowEntry: PerformanceWindowEntry = {
      isCorrect: signal.isCorrect,
      scoreRatio: Number(quality.toFixed(2)),
      hintUsed: Boolean(signal.hintUsed),
      timestamp: now,
    };
    const nextHistory = [...base.recentHistory, windowEntry].slice(-this.config.recentWindowSize);

    const draft: KnowledgeMasteryRecord = {
      knowledgeId: signal.knowledgeId,
      status: 'unlearned',
      masteryScore: nextScore,
      stabilityDays: nextStabilityDays,
      easeFactor: nextEase,
      attemptCount: base.attemptCount + 1,
      correctCount: base.correctCount + (signal.isCorrect ? 1 : 0),
      wrongCount: base.wrongCount + (signal.isCorrect ? 0 : 1),
      consecutiveCorrect: nextConsecutiveCorrect,
      consecutiveWrong: nextConsecutiveWrong,
      recentHistory: nextHistory,
      lastPracticedAt: now,
      nextReviewAt: Math.round(now + nextStabilityDays * MS_PER_DAY),
      updatedAt: now,
    };

    draft.status = classifyMasteryStatus(draft, this.config);
    return draft;
  }

  evaluateBatch(
    state: Record<string, KnowledgeMasteryRecord>,
    signals: PerformanceSignal[],
  ): Record<string, KnowledgeMasteryRecord> {
    if (signals.length === 0) return state;
    const nextState: Record<string, KnowledgeMasteryRecord> = { ...state };
    for (const signal of signals) {
      nextState[signal.knowledgeId] = this.evaluateSignal(nextState[signal.knowledgeId], signal);
    }
    return nextState;
  }

  getEffectiveMastery(
    record: KnowledgeMasteryRecord | undefined,
    now = Date.now(),
  ): EffectiveMasterySnapshot {
    if (!record || record.attemptCount <= 0) {
      return {
        status: 'unlearned',
        retentionPct: 0,
        effectiveScore: 0,
        isDueForReview: false,
        overdueDays: 0,
      };
    }

    const elapsedDays = Math.max(0, (now - record.lastPracticedAt) / MS_PER_DAY);
    const retention = computeMemoryRetention(elapsedDays, Math.max(0.5, record.stabilityDays));
    const retentionPct = Math.round(retention * 100);
    const effectiveScore = Math.round(record.masteryScore * (0.35 + 0.65 * retention));
    const overdueDays = Math.max(0, Number(((now - record.nextReviewAt) / MS_PER_DAY).toFixed(2)));
    const isDueForReview = record.nextReviewAt <= now;

    let effectiveStatus: KnowledgeMasteryStatus = record.status;

    if (record.status === 'mastered') {
      if (retention < this.config.retentionNotMasteredThreshold) {
        effectiveStatus = 'not_mastered';
      } else if (retention < this.config.retentionVagueThreshold || isDueForReview) {
        effectiveStatus = 'vague';
      }
    } else if (record.status === 'vague') {
      if (retention < this.config.retentionNotMasteredThreshold) {
        effectiveStatus = 'not_mastered';
      }
    }

    return {
      status: effectiveStatus,
      retentionPct,
      effectiveScore,
      isDueForReview,
      overdueDays,
    };
  }

  getNextStagePlan(
    catalog: KnowledgePointDescriptor[],
    state: Record<string, KnowledgeMasteryRecord>,
    options: NextStagePlanOptions = {},
  ): NextStageLearningPlan {
    const now = options.now ?? Date.now();
    const limit = Math.max(1, options.limit ?? 8);
    const includeNew = options.includeNew ?? true;

    // 1. 按教材/单元/领域/标签过滤知识点范围
    const scopedCatalog = catalog.filter((kp) => {
      if (options.bookId && kp.bookId && kp.bookId !== options.bookId) return false;
      if (options.bookId && !kp.bookId) return false;
      if (options.unitId && kp.unitId !== options.unitId) return false;
      if (options.domain && kp.domain !== options.domain) return false;
      if (options.tag && !(kp.tags ?? []).includes(options.tag)) return false;
      return true;
    });

    const statusCounts: Record<KnowledgeMasteryStatus, number> = {
      mastered: 0,
      vague: 0,
      not_mastered: 0,
      unlearned: 0,
    };

    const effectiveById = new Map<string, EffectiveMasterySnapshot>();
    const recordById = new Map<string, KnowledgeMasteryRecord>();

    for (const kp of scopedCatalog) {
      const rec = state[kp.id] ?? this.createInitialRecord(kp.id, now);
      const eff = this.getEffectiveMastery(state[kp.id], now);
      recordById.set(kp.id, rec);
      effectiveById.set(kp.id, eff);
      statusCounts[eff.status] += 1;
    }

    // 2. 将候选知识点分类到四大优先级队列
    const remediateQueue: NextStageRecommendationItem[] = [];
    const dueReviewQueue: NextStageRecommendationItem[] = [];
    const consolidateQueue: NextStageRecommendationItem[] = [];
    const advanceNewQueue: NextStageRecommendationItem[] = [];

    for (let idx = 0; idx < scopedCatalog.length; idx++) {
      const kp = scopedCatalog[idx];
      const rec = recordById.get(kp.id)!;
      const eff = effectiveById.get(kp.id)!;

      // 检查是否存在未掌握的前置依赖
      const missingPrereqs = (kp.prerequisites ?? []).filter((preId) => {
        const preEff = this.getEffectiveMastery(state[preId], now);
        return preEff.status === 'unlearned' || preEff.status === 'not_mastered';
      });

      let category: NextStageCategory | null = null;
      let priorityScore = 0;
      let reasonZh = '';
      let suggestedAction: SuggestedLearningAction = 'targeted_drill';

      if (eff.status === 'not_mastered') {
        category = 'remediate_not_mastered';
        priorityScore = 100 - eff.effectiveScore + rec.wrongCount * 8 + rec.consecutiveWrong * 10;
        reasonZh =
          rec.wrongCount > 0
            ? `累计答错 ${rec.wrongCount} 次（当前有效分 ${eff.effectiveScore}），建议优先回看规则并针对性重练。`
            : `记忆保持率已降至 ${eff.retentionPct}%，需立即进行强化唤醒。`;
        suggestedAction = 'review_rule_and_retry';
      } else if (eff.isDueForReview && rec.attemptCount > 0) {
        category = 'due_review';
        priorityScore = 80 + eff.overdueDays * 12 + (100 - eff.retentionPct) * 0.6;
        reasonZh =
          eff.overdueDays >= 1
            ? `已超过艾宾浩斯复习节点 ${Math.floor(eff.overdueDays)} 天（记忆保持率 ${eff.retentionPct}%），趁未完全遗忘及时巩固。`
            : `已到达计划复习节点（记忆保持率 ${eff.retentionPct}%），快速复测即可延长记忆周期。`;
        suggestedAction = 'spaced_review';
      } else if (eff.status === 'vague') {
        category = 'consolidate_vague';
        priorityScore = 70 - eff.effectiveScore * 0.4 + (100 - eff.retentionPct) * 0.3;
        reasonZh = `当前处于“模糊”状态（掌握度 ${rec.masteryScore} 分），再完成 1~2 次无提示准确作答即可稳固掌握。`;
        suggestedAction = 'targeted_drill';
      } else if (eff.status === 'unlearned' && includeNew) {
        // 若前置知识点尚未达标，降低该新知识点优先级，先学前置
        const prereqPenalty = missingPrereqs.length > 0 ? 40 : 0;
        const orderRank = kp.orderIndex ?? idx;
        category = 'advance_new';
        priorityScore = Math.max(1, 50 - orderRank * 0.25 - prereqPenalty);
        reasonZh =
          missingPrereqs.length > 0
            ? `新知识点（建议先完成前置知识点），随后可平滑进阶学习。`
            : `尚未学习的新知识点，当前前置基础已就绪，可进入下一阶段学习。`;
        suggestedAction = 'learn_new';
      }

      if (!category) continue;

      const item: NextStageRecommendationItem = {
        knowledgeId: kp.id,
        descriptor: kp,
        record: rec,
        effective: eff,
        category,
        priorityScore: Number(priorityScore.toFixed(2)),
        reasonZh,
        suggestedAction,
      };

      if (category === 'remediate_not_mastered') remediateQueue.push(item);
      else if (category === 'due_review') dueReviewQueue.push(item);
      else if (category === 'consolidate_vague') consolidateQueue.push(item);
      else advanceNewQueue.push(item);
    }

    const byPriorityDesc = (a: NextStageRecommendationItem, b: NextStageRecommendationItem) =>
      b.priorityScore - a.priorityScore;

    remediateQueue.sort(byPriorityDesc);
    dueReviewQueue.sort(byPriorityDesc);
    consolidateQueue.sort(byPriorityDesc);
    advanceNewQueue.sort(byPriorityDesc);

    // 3. 按配额均衡编排下一阶段内容（缺额自动顺延补齐，保证不浪费配额）
    const weights = {
      remediate: options.weights?.remediate ?? 0.4,
      dueReview: options.weights?.dueReview ?? 0.25,
      consolidate: options.weights?.consolidate ?? 0.2,
      advanceNew: options.weights?.advanceNew ?? 0.15,
    };

    const queues = [
      { list: remediateQueue, quota: Math.max(1, Math.round(limit * weights.remediate)) },
      { list: dueReviewQueue, quota: Math.max(1, Math.round(limit * weights.dueReview)) },
      { list: consolidateQueue, quota: Math.max(1, Math.round(limit * weights.consolidate)) },
      { list: advanceNewQueue, quota: Math.max(1, Math.round(limit * weights.advanceNew)) },
    ];

    const selected: NextStageRecommendationItem[] = [];
    const selectedIds = new Set<string>();

    // 第一轮：按每类配额抽取
    for (const q of queues) {
      for (const item of q.list.slice(0, q.quota)) {
        if (selected.length >= limit) break;
        if (!selectedIds.has(item.knowledgeId)) {
          selected.push(item);
          selectedIds.add(item.knowledgeId);
        }
      }
    }

    // 第二轮：若有空余名额，按严格优先级顺序（未掌握 > 到期复习 > 模糊巩固 > 新知）补齐
    if (selected.length < limit) {
      const overflowPool = [
        ...remediateQueue,
        ...dueReviewQueue,
        ...consolidateQueue,
        ...advanceNewQueue,
      ];
      for (const item of overflowPool) {
        if (selected.length >= limit) break;
        if (!selectedIds.has(item.knowledgeId)) {
          selected.push(item);
          selectedIds.add(item.knowledgeId);
        }
      }
    }

    // 4. 计算当前范围整体就绪度与“是否可进阶下一单元”判定
    const totalCount = scopedCatalog.length;
    const weightedMasteredPoints =
      statusCounts.mastered * 100 + statusCounts.vague * 58 + statusCounts.not_mastered * 18;
    const readinessPct = totalCount > 0 ? Math.round(weightedMasteredPoints / totalCount) : 0;

    const canAdvanceToNextUnit =
      totalCount > 0 &&
      statusCounts.not_mastered === 0 &&
      readinessPct >= this.config.unitAdvanceReadinessThreshold;

    let stageSummaryZh = '暂无待评估知识点，请先挂载教材或单元测试目录。';
    if (totalCount > 0) {
      if (statusCounts.not_mastered > 0) {
        stageSummaryZh = `发现 ${statusCounts.not_mastered} 个“未掌握”薄弱考点，建议优先完成补救重练，再推进后续新课。`;
      } else if (statusCounts.vague > 0 || dueReviewQueue.length > 0) {
        stageSummaryZh = `无严重薄弱项，当前有 ${statusCounts.vague} 个“模糊”点与 ${dueReviewQueue.length} 个到期复习点，巩固后即可稳步进阶。`;
      } else if (canAdvanceToNextUnit) {
        stageSummaryZh = `当前阶段知识点已达标（综合掌握度 ${readinessPct}%），可直接进入下一单元新知学习！`;
      } else {
        stageSummaryZh = `基础稳固，建议按顺序学习接下来的 ${Math.min(limit, statusCounts.unlearned)} 个新知识点。`;
      }
    }

    return {
      generatedAt: now,
      stageSummaryZh,
      readinessPct,
      canAdvanceToNextUnit,
      statusCounts,
      items: selected,
    };
  }
}

/** 系统默认全局知识点评估与复习引擎实例 */
export const defaultKnowledgeMasteryEngine = new AdaptiveKnowledgeMasteryEngine();
