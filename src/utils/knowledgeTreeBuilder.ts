import type {
  BookId,
  CurriculumUnit,
  GrammarPoint,
  MistakeRecord,
  TextbookVolume,
  UnitProgressState,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning';
import {
  defaultKnowledgeMasteryEngine,
  hydrateKnowledgeMasteryState,
  type KnowledgeMasteryRecord,
  type KnowledgeMasteryStatus,
} from '../engine/knowledgeMastery';

export type KnowledgePriorityTier = 'P0' | 'P1' | 'P2' | 'P3';

export interface KnowledgeTreeLeafNode {
  id: string;
  label: string;
  subtitleZh: string;
  targetType: 'grammar' | 'unit';
  grammarId?: string;
  unitId?: string;
  bookId?: BookId;
  masteryStatus: KnowledgeMasteryStatus;
  masteryPct: number;
  priorityTier: KnowledgePriorityTier;
  priorityScore: number;
  priorityLabelZh: string;
  wrongCount: number;
  actionHintZh: string;
}

export interface KnowledgeTreeBranch {
  id: string;
  label: string;
  branchType: 'grammar_category' | 'textbook_book';
  descriptionZh: string;
  masteredCount: number;
  totalCount: number;
  masteryRatePct: number;
  highestPriority: KnowledgePriorityTier;
  urgentCount: number;
  nodes: KnowledgeTreeLeafNode[];
}

export interface KnowledgeTreeSummary {
  branches: KnowledgeTreeBranch[];
  totalNodes: number;
  masteredNodes: number;
  overallMasteryPct: number;
  countsByPriority: Record<KnowledgePriorityTier, number>;
  topPriorityNodes: KnowledgeTreeLeafNode[];
}

const PRIORITY_RANK: Record<KnowledgePriorityTier, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

export const PRIORITY_META: Record<
  KnowledgePriorityTier,
  { labelZh: string; shortLabelZh: string; textClass: string; bgClass: string; borderClass: string }
> = {
  P0: {
    labelZh: 'P0 急需突破',
    shortLabelZh: 'P0 紧急',
    textClass: 'text-red-700',
    bgClass: 'bg-red-50',
    borderClass: 'border-red-200',
  },
  P1: {
    labelZh: 'P1 重点巩固',
    shortLabelZh: 'P1 优先',
    textClass: 'text-amber-800',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  },
  P2: {
    labelZh: 'P2 稳步推进',
    shortLabelZh: 'P2 常规',
    textClass: 'text-blue-700',
    bgClass: 'bg-blue-50',
    borderClass: 'border-blue-200',
  },
  P3: {
    labelZh: 'P3 已掌握',
    shortLabelZh: 'P3 巩固',
    textClass: 'text-emerald-700',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
  },
};

function classifyPriorityTier(score: number, status: KnowledgeMasteryStatus): KnowledgePriorityTier {
  if (status === 'mastered' && score < 40) return 'P3';
  if (score >= 78) return 'P0';
  if (score >= 52) return 'P1';
  if (score >= 28) return 'P2';
  return 'P3';
}

export interface BuildKnowledgeTreeParams {
  books: TextbookVolume[];
  units: CurriculumUnit[];
  grammar: GrammarPoint[];
  vocabulary: VocabularyWord[];
  unitProgress: Record<string, UnitProgressState>;
  vocabProgress: Record<string, VocabProgressRecord>;
  completedGrammarIds: string[];
  mistakes: MistakeRecord[];
  knowledgeMastery?: Record<string, KnowledgeMasteryRecord>;
  currentBookId?: BookId;
  now?: number;
}

/**
 * 构建 DashboardView「知识点掌握度可视化知识树」：
 * - 第一树支：系统语法知识分支（按五大语法分类聚合，节点直达 GrammarView 对应语法精讲）
 * - 第二树支：六册同步单元知识分支（优先展示当前主修册别与其余册别单元，节点直达 CurriculumView 对应单元）
 * 每个节点均结合错题次数、遗忘衰减与单元状态计算学习优先级 (P0 > P1 > P2 > P3)。
 */
export function buildKnowledgeNavigationTree(
  params: BuildKnowledgeTreeParams,
): KnowledgeTreeSummary {
  const now = params.now ?? Date.now();
  const hydratedMastery = hydrateKnowledgeMasteryState({
    existingMastery: params.knowledgeMastery,
    mistakes: params.mistakes,
    completedGrammarIds: params.completedGrammarIds,
    vocabProgress: params.vocabProgress,
    now,
  });

  const activeMistakesByKnowledge = new Map<string, number>();
  const activeMistakesByUnit = new Map<string, number>();
  for (const m of params.mistakes) {
    if (m.mastered) continue;
    activeMistakesByKnowledge.set(
      m.knowledgeId,
      (activeMistakesByKnowledge.get(m.knowledgeId) ?? 0) + Math.max(1, m.wrongCount),
    );
    if (m.unitId) {
      activeMistakesByUnit.set(
        m.unitId,
        (activeMistakesByUnit.get(m.unitId) ?? 0) + Math.max(1, m.wrongCount),
      );
    }
  }

  const vocabWrongByUnit = new Map<string, { wrong: number; due: number; mastered: number; total: number }>();
  for (const word of params.vocabulary) {
    const bucket = vocabWrongByUnit.get(word.unitId) ?? { wrong: 0, due: 0, mastered: 0, total: 0 };
    bucket.total += 1;
    const vp = params.vocabProgress[word.id];
    if (vp) {
      if (vp.wrongCount > 0) bucket.wrong += vp.wrongCount;
      if (vp.nextReviewAt <= now && vp.masteryLevel < 5) bucket.due += 1;
      if (vp.masteryLevel >= 4) bucket.mastered += 1;
    }
    vocabWrongByUnit.set(word.unitId, bucket);
  }

  const completedGrammarSet = new Set(params.completedGrammarIds);
  const branches: KnowledgeTreeBranch[] = [];

  // 1. 语法知识树分支（按分类聚合）
  const grammarCategories: GrammarPoint['category'][] = [
    '时态体系',
    '动词体系',
    '句子结构',
    '重要句型',
    '基础语法',
  ];

  for (const cat of grammarCategories) {
    const catPoints = params.grammar.filter((g) => g.category === cat);
    if (catPoints.length === 0) continue;

    const leafNodes: KnowledgeTreeLeafNode[] = catPoints.map((gp) => {
      const rec = hydratedMastery[gp.id];
      const eff = defaultKnowledgeMasteryEngine.getEffectiveMastery(rec, now);
      const isDone = completedGrammarSet.has(gp.id);
      const wrongCount = activeMistakesByKnowledge.get(gp.id) ?? 0;

      let status: KnowledgeMasteryStatus = eff.status;
      if (status === 'unlearned' && isDone) status = 'mastered';

      const masteryPct =
        status === 'unlearned'
          ? 0
          : Math.max(0, Math.min(100, Math.round(eff.effectiveScore || (isDone ? 88 : 0))));

      let priorityScore = 36;
      if (status === 'not_mastered') {
        priorityScore = Math.min(100, 82 + wrongCount * 6);
      } else if (status === 'vague') {
        priorityScore = Math.min(84, 58 + wrongCount * 5 + (eff.isDueForReview ? 10 : 0));
      } else if (status === 'unlearned') {
        priorityScore = gp.isSystemExtension ? 34 : 44;
      } else {
        priorityScore = eff.isDueForReview ? 32 : 14;
      }

      const priorityTier = classifyPriorityTier(priorityScore, status);
      const priorityLabelZh = PRIORITY_META[priorityTier].labelZh;
      const actionHintZh =
        wrongCount > 0
          ? `含 ${wrongCount} 次未订正错题，建议立即回看规则与错因`
          : status === 'vague'
            ? '处于模糊或遗忘临界，点击前往语法精讲巩固'
            : status === 'mastered'
              ? '已掌握，可点击快速抽查核心句型'
              : '尚未学习，点击进入语法精讲与例句训练';

      return {
        id: `tree-grammar-${gp.id}`,
        label: gp.title,
        subtitleZh: gp.subtitle,
        targetType: 'grammar',
        grammarId: gp.id,
        unitId: gp.unitId,
        bookId: gp.bookId,
        masteryStatus: status,
        masteryPct,
        priorityTier,
        priorityScore,
        priorityLabelZh,
        wrongCount,
        actionHintZh,
      };
    });

    leafNodes.sort(
      (a, b) => b.priorityScore - a.priorityScore || a.label.localeCompare(b.label),
    );

    const masteredCount = leafNodes.filter((n) => n.masteryStatus === 'mastered').length;
    const urgentCount = leafNodes.filter(
      (n) => n.priorityTier === 'P0' || n.priorityTier === 'P1',
    ).length;
    const highestPriority = leafNodes.reduce<KnowledgePriorityTier>(
      (best, node) =>
        PRIORITY_RANK[node.priorityTier] < PRIORITY_RANK[best] ? node.priorityTier : best,
      'P3',
    );

    branches.push({
      id: `branch-grammar-${cat}`,
      label: `语法 · ${cat}`,
      branchType: 'grammar_category',
      descriptionZh: `覆盖 ${catPoints.length} 项核心语法点，点击节点直达语法精讲`,
      masteredCount,
      totalCount: leafNodes.length,
      masteryRatePct: Math.round((masteredCount / leafNodes.length) * 100),
      highestPriority,
      urgentCount,
      nodes: leafNodes,
    });
  }

  // 2. 教材单元知识树分支（按册别聚合，当前主修册别排在前面）
  const orderedBooks = [...params.books].sort((a, b) => {
    if (params.currentBookId) {
      if (a.id === params.currentBookId) return -1;
      if (b.id === params.currentBookId) return 1;
    }
    return 0;
  });

  for (const book of orderedBooks) {
    const bookUnits = params.units.filter((u) => u.bookId === book.id);
    if (bookUnits.length === 0) continue;

    const leafNodes: KnowledgeTreeLeafNode[] = bookUnits.map((unit) => {
      const up = params.unitProgress[unit.id];
      const unitMistakes = activeMistakesByUnit.get(unit.id) ?? 0;
      const vStats = vocabWrongByUnit.get(unit.id);
      const isCurrentBook = book.id === params.currentBookId;

      let status: KnowledgeMasteryStatus = 'unlearned';
      let masteryPct = 0;

      if (up?.status === 'completed') {
        status = unitMistakes > 0 ? 'vague' : 'mastered';
        masteryPct = unitMistakes > 0 ? Math.max(60, 90 - unitMistakes * 8) : 95;
      } else if (up?.status === 'needs_review' || unitMistakes >= 2) {
        status = 'not_mastered';
        masteryPct = Math.max(20, 45 - unitMistakes * 5);
      } else if (up?.status === 'in_progress' || (vStats && vStats.mastered > 0)) {
        status = 'vague';
        const taskPct = up ? Math.min(80, up.completedTasks.length * 16) : 30;
        const vocabPct =
          vStats && vStats.total > 0 ? Math.round((vStats.mastered / vStats.total) * 100) : 0;
        masteryPct = Math.max(25, Math.round((taskPct + vocabPct) / 2));
      } else if (unitMistakes > 0) {
        status = 'not_mastered';
        masteryPct = 25;
      }

      let priorityScore = isCurrentBook ? 45 : 30;
      if (status === 'not_mastered') {
        priorityScore = Math.min(100, 80 + unitMistakes * 5 + (isCurrentBook ? 6 : 0));
      } else if (status === 'vague') {
        priorityScore = Math.min(
          82,
          55 + unitMistakes * 4 + (vStats?.due ?? 0) * 2 + (isCurrentBook ? 6 : 0),
        );
      } else if (status === 'unlearned') {
        priorityScore = isCurrentBook ? 48 : 30;
      } else {
        priorityScore = unitMistakes > 0 ? 35 : 12;
      }

      const priorityTier = classifyPriorityTier(priorityScore, status);
      const actionHintZh =
        unitMistakes > 0
          ? `本单元有 ${unitMistakes} 次错题待巩固，点击直达单元`
          : status === 'mastered'
            ? '已完成同步训练，点击可复习课文与句型'
            : isCurrentBook
              ? '当前主修册别核心单元，点击直接开始同步学习'
              : '点击跳转至该册同步单元内容';

      return {
        id: `tree-unit-${unit.id}`,
        label: `${unit.unitNumber} · ${unit.title}`,
        subtitleZh: unit.themeZh,
        targetType: 'unit',
        unitId: unit.id,
        bookId: unit.bookId,
        masteryStatus: status,
        masteryPct,
        priorityTier,
        priorityScore,
        priorityLabelZh: PRIORITY_META[priorityTier].labelZh,
        wrongCount: unitMistakes,
        actionHintZh,
      };
    });

    const masteredCount = leafNodes.filter((n) => n.masteryStatus === 'mastered').length;
    const urgentCount = leafNodes.filter(
      (n) => n.priorityTier === 'P0' || n.priorityTier === 'P1',
    ).length;
    const highestPriority = leafNodes.reduce<KnowledgePriorityTier>(
      (best, node) =>
        PRIORITY_RANK[node.priorityTier] < PRIORITY_RANK[best] ? node.priorityTier : best,
      'P3',
    );

    branches.push({
      id: `branch-book-${book.id}`,
      label: `教材 · ${book.shortTitle}`,
      branchType: 'textbook_book',
      descriptionZh: `${book.title}（共 ${bookUnits.length} 个单元），点击节点直接跳转对应单元`,
      masteredCount,
      totalCount: leafNodes.length,
      masteryRatePct: Math.round((masteredCount / leafNodes.length) * 100),
      highestPriority,
      urgentCount,
      nodes: leafNodes,
    });
  }

  const allNodes = branches.flatMap((b) => b.nodes);
  const countsByPriority: Record<KnowledgePriorityTier, number> = {
    P0: 0,
    P1: 0,
    P2: 0,
    P3: 0,
  };
  let masteredNodes = 0;

  for (const node of allNodes) {
    countsByPriority[node.priorityTier] += 1;
    if (node.masteryStatus === 'mastered') masteredNodes += 1;
  }

  const topPriorityNodes = [...allNodes]
    .sort(
      (a, b) =>
        b.priorityScore - a.priorityScore ||
        PRIORITY_RANK[a.priorityTier] - PRIORITY_RANK[b.priorityTier],
    )
    .slice(0, 6);

  return {
    branches,
    totalNodes: allNodes.length,
    masteredNodes,
    overallMasteryPct: allNodes.length > 0 ? Math.round((masteredNodes / allNodes.length) * 100) : 0,
    countsByPriority,
    topPriorityNodes,
  };
}
