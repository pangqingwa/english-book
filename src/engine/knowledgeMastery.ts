import type { BookId, CurriculumUnit, NavSectionId } from '../types/learning';
import {
  AdaptiveKnowledgeMasteryEngine,
  DEFAULT_MASTERY_ALGORITHM_CONFIG,
  classifyMasteryStatus,
  computeMemoryRetention,
  computeNormalizedSignalQuality,
  defaultKnowledgeMasteryEngine,
} from './knowledgeMastery/masteryEngine';
import type {
  IKnowledgeAssessmentEngine,
  KnowledgeMasteryRecord,
  KnowledgeMasteryStatus,
  KnowledgePointDescriptor,
} from './knowledgeMastery/types';

export {
  MASTERY_STATUS_META,
  type EffectiveMasterySnapshot,
  type IKnowledgeAssessmentEngine,
  type ITextbookUnitTestAdapter,
  type KnowledgeMasteryRecord,
  type KnowledgeMasteryStatus,
  type KnowledgePointDescriptor,
  type MasteryAlgorithmConfig,
  type MasteryStatusMeta,
  type NextStageCategory,
  type NextStageLearningPlan,
  type NextStagePlanOptions,
  type NextStageRecommendationItem,
  type PerformanceSignal,
  type PerformanceWindowEntry,
  type SuggestedLearningAction,
} from './knowledgeMastery/types';

export {
  AdaptiveKnowledgeMasteryEngine,
  DEFAULT_MASTERY_ALGORITHM_CONFIG,
  classifyMasteryStatus,
  computeMemoryRetention,
  computeNormalizedSignalQuality,
  defaultKnowledgeMasteryEngine,
};

export {
  buildUnifiedKnowledgeCatalog,
  builtInQuizUnitTestAdapter,
  createUnitTestMountAdapter,
  hydrateKnowledgeMasteryState,
} from './knowledgeMastery/adapters';

const DOMAIN_TO_SECTION: Record<string, NavSectionId> = {
  grammar: 'grammar',
  vocabulary: 'vocabulary',
  pronunciation: 'pronunciation',
  listening: 'listening',
  speaking: 'speaking',
  reading: 'reading',
  writing: 'writing',
  zhongkao: 'zhongkao',
};

const DOMAIN_LABEL_ZH: Record<string, string> = {
  grammar: '语法学习中心',
  vocabulary: '单词学习中心',
  pronunciation: '发音与语音训练',
  listening: '听力训练中心',
  speaking: '口语训练中心',
  reading: '阅读理解中心',
  writing: '英语写作中心',
  zhongkao: '中考专项复习',
};

export interface FocusKnowledgePointItem {
  knowledgeId: string;
  label: string;
  domain: string;
  status: KnowledgeMasteryStatus;
  effectiveScore: number;
  unitId?: string;
}

export interface RecommendedNextModuleResult {
  /** 推荐类型：优先回到具体教材单元 / 进入专项强化模块 / 推进下一阶段新知 */
  recommendationType: 'textbook_unit' | 'special_module' | 'advance_next';
  /** 对应的系统导航模块 */
  targetSection: NavSectionId;
  /** 若推荐具体教材单元，附带 unitId 与 bookId */
  targetUnitId?: string;
  targetBookId?: BookId;
  /** 主要薄弱领域标识 */
  domain: string;
  /** 推荐标题（中文） */
  titleZh: string;
  /** 详细诊断与推荐依据（中文） */
  reasonZh: string;
  /** 引导按钮文案 */
  actionLabelZh: string;
  /** 触发该推荐的未掌握/模糊知识点明细（按紧急度排序，最多 5 项） */
  focusKnowledgePoints: FocusKnowledgePointItem[];
  /** 当前全局/范围内三态汇总 */
  counts: {
    notMastered: number;
    vague: number;
    mastered: number;
    unlearned: number;
  };
}

export interface GetRecommendedNextModuleParams {
  knowledgeMastery: Record<string, KnowledgeMasteryRecord>;
  catalog: KnowledgePointDescriptor[];
  units?: CurriculumUnit[];
  engine?: IKnowledgeAssessmentEngine;
  now?: number;
}

/**
 * 根据 knowledgeMastery 状态中标记为“未掌握”或“模糊”的知识点，
 * 智能推荐用户优先学习对应的教材单元，或进入对应的专项强化模块练习。
 */
export function getRecommendedNextModule(
  params: GetRecommendedNextModuleParams,
): RecommendedNextModuleResult {
  const engine = params.engine ?? defaultKnowledgeMasteryEngine;
  const now = params.now ?? Date.now();
  const unitsById = new Map<string, CurriculumUnit>();
  for (const u of params.units ?? []) {
    unitsById.set(u.id, u);
  }

  const catalogById = new Map<string, KnowledgePointDescriptor>();
  for (const item of params.catalog) {
    catalogById.set(item.id, item);
  }

  // 合并 catalog 与 knowledgeMastery 中可能存在但不在 catalog 的键（保证解耦调用也能正常工作）
  const allIds = new Set<string>([
    ...params.catalog.map((c) => c.id),
    ...Object.keys(params.knowledgeMastery),
  ]);

  const counts = {
    notMastered: 0,
    vague: 0,
    mastered: 0,
    unlearned: 0,
  };

  interface WeakCandidate extends FocusKnowledgePointItem {
    urgency: number;
    bookId?: BookId;
  }

  const weakCandidates: WeakCandidate[] = [];

  for (const id of allIds) {
    const desc = catalogById.get(id) ?? {
      id,
      label: id,
      domain: 'grammar',
    };
    const rec = params.knowledgeMastery[id];
    const eff = engine.getEffectiveMastery(rec, now);

    if (eff.status === 'not_mastered') counts.notMastered += 1;
    else if (eff.status === 'vague') counts.vague += 1;
    else if (eff.status === 'mastered') counts.mastered += 1;
    else counts.unlearned += 1;

    if (eff.status === 'not_mastered' || eff.status === 'vague') {
      const baseWeight = eff.status === 'not_mastered' ? 120 : 65;
      const urgency =
        baseWeight +
        (100 - eff.effectiveScore) * 0.8 +
        (rec?.wrongCount ?? 0) * 10 +
        (eff.isDueForReview ? 18 : 0);

      weakCandidates.push({
        knowledgeId: id,
        label: desc.label,
        domain: desc.domain || 'grammar',
        status: eff.status,
        effectiveScore: eff.effectiveScore,
        unitId: desc.unitId,
        bookId: desc.bookId as BookId | undefined,
        urgency,
      });
    }
  }

  weakCandidates.sort((a, b) => b.urgency - a.urgency);

  // 情况 A：存在未掌握或模糊的知识点 -> 评估是按具体教材单元补课更集中，还是按专项模块强化更高效
  if (weakCandidates.length > 0) {
    // 1. 按教材单元聚合紧急度
    const unitClusters = new Map<
      string,
      { unitId: string; totalUrgency: number; notMasteredCount: number; items: WeakCandidate[] }
    >();

    for (const c of weakCandidates) {
      if (!c.unitId) continue;
      const prev = unitClusters.get(c.unitId) ?? {
        unitId: c.unitId,
        totalUrgency: 0,
        notMasteredCount: 0,
        items: [],
      };
      prev.totalUrgency += c.urgency;
      if (c.status === 'not_mastered') prev.notMasteredCount += 1;
      prev.items.push(c);
      unitClusters.set(c.unitId, prev);
    }

    // 2. 按专项领域聚合紧急度
    const domainClusters = new Map<
      string,
      { domain: string; totalUrgency: number; notMasteredCount: number; items: WeakCandidate[] }
    >();

    for (const c of weakCandidates) {
      const domainKey = c.domain || 'grammar';
      const prev = domainClusters.get(domainKey) ?? {
        domain: domainKey,
        totalUrgency: 0,
        notMasteredCount: 0,
        items: [],
      };
      prev.totalUrgency += c.urgency;
      if (c.status === 'not_mastered') prev.notMasteredCount += 1;
      prev.items.push(c);
      domainClusters.set(domainKey, prev);
    }

    const topUnit = Array.from(unitClusters.values()).sort((a, b) => {
      if (b.notMasteredCount !== a.notMasteredCount) return b.notMasteredCount - a.notMasteredCount;
      return b.totalUrgency - a.totalUrgency;
    })[0];

    const topDomain = Array.from(domainClusters.values()).sort((a, b) => {
      if (b.notMasteredCount !== a.notMasteredCount) return b.notMasteredCount - a.notMasteredCount;
      return b.totalUrgency - a.totalUrgency;
    })[0];

    // 当最高紧急度薄弱项明确绑定在教材单元，且该单元集中了 >= 2 个薄弱点或覆盖了最紧急的未掌握项时，优先推荐回归教材单元
    const topWeak = weakCandidates[0];
    const shouldRecommendUnit =
      Boolean(topUnit) &&
      (topUnit.items.length >= 2 ||
        (Boolean(topWeak.unitId) &&
          topWeak.unitId === topUnit.unitId &&
          topUnit.totalUrgency >= (topDomain?.totalUrgency ?? 0) * 0.6));

    if (shouldRecommendUnit && topUnit) {
      const unitObj = unitsById.get(topUnit.unitId);
      const unitDisplayName = unitObj
        ? `${unitObj.bookId.toUpperCase()} ${unitObj.unitNumber}《${unitObj.title}》`
        : `教材单元 ${topUnit.unitId}`;
      const nmCount = topUnit.items.filter((i) => i.status === 'not_mastered').length;
      const vgCount = topUnit.items.filter((i) => i.status === 'vague').length;
      const topLabels = topUnit.items
        .slice(0, 2)
        .map((i) => `「${i.label}」`)
        .join('、');

      return {
        recommendationType: 'textbook_unit',
        targetSection: 'curriculum',
        targetUnitId: topUnit.unitId,
        targetBookId: unitObj?.bookId ?? topUnit.items[0]?.bookId,
        domain: topUnit.items[0]?.domain ?? 'curriculum',
        titleZh: `优先回归教材同步单元：${unitDisplayName}`,
        reasonZh: `检测到该单元存在 ${nmCount} 个“未掌握”与 ${vgCount} 个“模糊”知识点（重点如 ${topLabels}），建议先回到单元精讲梳理课文与语法核心，再进行随堂复测。`,
        actionLabelZh: '前往对应教材单元复习',
        focusKnowledgePoints: topUnit.items.slice(0, 5).map(({ urgency: _u, bookId: _b, ...rest }) => rest),
        counts,
      };
    }

    // 否则推荐对应的专项强化模块
    const domainKey = topDomain?.domain ?? 'grammar';
    const targetSection = DOMAIN_TO_SECTION[domainKey] ?? 'quiz';
    const moduleLabel = DOMAIN_LABEL_ZH[domainKey] ?? '练习与测试中心';
    const domainItems = topDomain?.items ?? weakCandidates;
    const nmCount = domainItems.filter((i) => i.status === 'not_mastered').length;
    const vgCount = domainItems.filter((i) => i.status === 'vague').length;
    const topLabels = domainItems
      .slice(0, 2)
      .map((i) => `「${i.label}」`)
      .join('、');

    return {
      recommendationType: 'special_module',
      targetSection,
      domain: domainKey,
      titleZh: `优先进行专项强化：${moduleLabel}`,
      reasonZh: `你在【${moduleLabel}】相关考点中有 ${nmCount} 个“未掌握”与 ${vgCount} 个“模糊”知识点（如 ${topLabels}），建议立即进入专项模块针对性突破。`,
      actionLabelZh: `进入${moduleLabel}专项强化`,
      focusKnowledgePoints: domainItems.slice(0, 5).map(({ urgency: _u, bookId: _b, ...rest }) => rest),
      counts,
    };
  }

  // 情况 B：当前无未掌握/模糊知识点 -> 推荐推进下一个未学教材单元或综合测验
  const firstUnlearned = params.catalog.find((c) => !params.knowledgeMastery[c.id]);
  if (firstUnlearned?.unitId) {
    const unitObj = unitsById.get(firstUnlearned.unitId);
    const unitDisplayName = unitObj
      ? `${unitObj.bookId.toUpperCase()} ${unitObj.unitNumber}《${unitObj.title}》`
      : firstUnlearned.label;
    return {
      recommendationType: 'advance_next',
      targetSection: 'curriculum',
      targetUnitId: firstUnlearned.unitId,
      targetBookId: unitObj?.bookId ?? (firstUnlearned.bookId as BookId | undefined),
      domain: firstUnlearned.domain,
      titleZh: `状态良好！建议推进下一单元：${unitDisplayName}`,
      reasonZh:
        counts.mastered > 0
          ? `已评测的 ${counts.mastered} 个知识点均保持“已掌握”状态，当前基础稳固，可顺畅进入下一单元新知学习。`
          : `尚未产生薄弱项记录，建议从 ${unitDisplayName} 开启同步学习或完成一次诊断测验以建立掌握度画像。`,
      actionLabelZh: '进入下一单元学习',
      focusKnowledgePoints: [],
      counts,
    };
  }

  return {
    recommendationType: 'advance_next',
    targetSection: counts.mastered > 0 ? 'quiz' : 'grammar',
    domain: counts.mastered > 0 ? 'quiz' : 'grammar',
    titleZh:
      counts.mastered > 0
        ? '已评测知识点全部稳固！建议开启综合测评检验'
        : '开启首轮知识点评估，建立你的专属掌握度画像',
    reasonZh:
      counts.mastered > 0
        ? `当前已有 ${counts.mastered} 个知识点处于“已掌握”状态且无模糊/未掌握告警，可进入练习与测试中心挑战新考点。`
        : '完成任意语法练习、同步单元检测或综合测验后，系统将自动标记掌握/模糊/未掌握并动态规划下一步路径。',
    actionLabelZh: counts.mastered > 0 ? '前往练习与测试中心' : '前往语法学习中心',
    focusKnowledgePoints: [],
    counts,
  };
}

export interface DailyKnowledgeMasteryTrendPoint {
  dateKey: string;
  label: string;
  mastered: number;
  vague: number;
  notMastered: number;
  totalEvaluated: number;
  masteryRatePct: number;
  isToday: boolean;
}

export interface KnowledgeMastery30DayTrendSummary {
  points: DailyKnowledgeMasteryTrendPoint[];
  latestMastered: number;
  latestVague: number;
  latestNotMastered: number;
  masteredDelta30d: number;
  peakEvaluated: number;
  hasAnyHistory: boolean;
}

function formatLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * 构建最近 N 天（默认 30 天）知识点三态掌握度（掌握 / 模糊 / 未掌握）演变趋势数据，
 * 供 ReportView 中 Recharts 折线图 / 堆叠面积图直接消费。
 */
export function buildLast30DaysKnowledgeMasteryTrend(
  knowledgeMastery: Record<string, KnowledgeMasteryRecord>,
  options?: {
    days?: number;
    now?: number;
    engine?: IKnowledgeAssessmentEngine;
  },
): KnowledgeMastery30DayTrendSummary {
  const days = Math.max(7, options?.days ?? 30);
  const now = options?.now ?? Date.now();
  const engine = options?.engine ?? defaultKnowledgeMasteryEngine;
  const baseDate = new Date(now);
  const records = Object.values(knowledgeMastery).filter((r) => r && r.attemptCount > 0);

  // 为每个知识点准备按时间排序的历史事件序列（用于精确回放任意历史日期的掌握状态）
  const replaySeriesByKp = records.map((rec) => {
    const events =
      rec.recentHistory && rec.recentHistory.length > 0
        ? [...rec.recentHistory].sort((a, b) => a.timestamp - b.timestamp)
        : [
            {
              isCorrect: rec.status === 'mastered' || rec.status === 'vague',
              scoreRatio: rec.masteryScore / 100,
              hintUsed: rec.status === 'vague',
              timestamp: rec.lastPracticedAt || rec.updatedAt || now,
            },
          ];
    return {
      knowledgeId: rec.knowledgeId,
      finalRecord: rec,
      events,
    };
  });

  const points: DailyKnowledgeMasteryTrendPoint[] = [];
  let peakEvaluated = 0;

  for (let delta = -(days - 1); delta <= 0; delta++) {
    const dayDate = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate() + delta,
    );
    const endOfDayMs =
      delta === 0
        ? now
        : new Date(
            dayDate.getFullYear(),
            dayDate.getMonth(),
            dayDate.getDate(),
            23,
            59,
            59,
            999,
          ).getTime();

    let mastered = 0;
    let vague = 0;
    let notMastered = 0;

    for (const kp of replaySeriesByKp) {
      if (delta === 0) {
        // 今日直接使用当前真实记录 + 遗忘衰减评估，确保与顶部 KPI 数值完全一致
        const eff = engine.getEffectiveMastery(kp.finalRecord, endOfDayMs);
        if (eff.status === 'mastered') mastered += 1;
        else if (eff.status === 'vague') vague += 1;
        else if (eff.status === 'not_mastered') notMastered += 1;
        continue;
      }

      const eventsUpToDay = kp.events.filter((ev) => ev.timestamp <= endOfDayMs);
      if (eventsUpToDay.length === 0) continue;

      let simulated: KnowledgeMasteryRecord | undefined;
      for (const ev of eventsUpToDay) {
        simulated = engine.evaluateSignal(simulated, {
          knowledgeId: kp.knowledgeId,
          isCorrect: ev.isCorrect,
          scoreRatio: ev.scoreRatio,
          hintUsed: ev.hintUsed,
          timestamp: ev.timestamp,
        });
      }

      const eff = engine.getEffectiveMastery(simulated, endOfDayMs);
      if (eff.status === 'mastered') mastered += 1;
      else if (eff.status === 'vague') vague += 1;
      else if (eff.status === 'not_mastered') notMastered += 1;
    }

    const totalEvaluated = mastered + vague + notMastered;
    if (totalEvaluated > peakEvaluated) peakEvaluated = totalEvaluated;

    points.push({
      dateKey: formatLocalDateKey(dayDate),
      label: `${dayDate.getMonth() + 1}/${dayDate.getDate()}`,
      mastered,
      vague,
      notMastered,
      totalEvaluated,
      masteryRatePct: totalEvaluated > 0 ? Math.round((mastered / totalEvaluated) * 100) : 0,
      isToday: delta === 0,
    });
  }

  const first = points[0];
  const latest = points[points.length - 1];

  return {
    points,
    latestMastered: latest?.mastered ?? 0,
    latestVague: latest?.vague ?? 0,
    latestNotMastered: latest?.notMastered ?? 0,
    masteredDelta30d: (latest?.mastered ?? 0) - (first?.mastered ?? 0),
    peakEvaluated,
    hasAnyHistory: peakEvaluated > 0,
  };
}
