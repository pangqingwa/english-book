import type {
  CurriculumUnit,
  GrammarPoint,
  NavSectionId,
  QuizQuestion,
  TextbookVolume,
  UnitProgressState,
  VocabProgressRecord,
} from '../types/learning';
import {
  defaultKnowledgeMasteryEngine,
  type IKnowledgeAssessmentEngine,
  type KnowledgeMasteryRecord,
  type KnowledgeMasteryStatus,
  type KnowledgePointDescriptor,
} from '../engine/knowledgeMastery';

export type BubbleScopeMode = 'mastered' | 'all_evaluated';

export interface KnowledgeDomainVisualMeta {
  domain: string;
  labelZh: string;
  moduleLabelZh: string;
  targetSection: NavSectionId;
  fill: string;
  fillHover: string;
  stroke: string;
  textColor: string;
}

export const KNOWLEDGE_DOMAIN_VISUALS: Record<string, KnowledgeDomainVisualMeta> = {
  grammar: {
    domain: 'grammar',
    labelZh: '语法体系',
    moduleLabelZh: '语法学习中心',
    targetSection: 'grammar',
    fill: '#DBEAFE',
    fillHover: '#BFDBFE',
    stroke: '#2563EB',
    textColor: '#1E3A8A',
  },
  vocabulary: {
    domain: 'vocabulary',
    labelZh: '核心词汇',
    moduleLabelZh: '单词学习中心',
    targetSection: 'vocabulary',
    fill: '#D1FAE5',
    fillHover: '#A7F3D0',
    stroke: '#059669',
    textColor: '#064E3B',
  },
  reading: {
    domain: 'reading',
    labelZh: '阅读理解',
    moduleLabelZh: '阅读理解中心',
    targetSection: 'reading',
    fill: '#E0E7FF',
    fillHover: '#C7D2FE',
    stroke: '#4F46E5',
    textColor: '#312E81',
  },
  listening: {
    domain: 'listening',
    labelZh: '听力理解',
    moduleLabelZh: '听力训练中心',
    targetSection: 'listening',
    fill: '#E0F2FE',
    fillHover: '#BAE6FD',
    stroke: '#0284C7',
    textColor: '#0C4A6E',
  },
  pronunciation: {
    domain: 'pronunciation',
    labelZh: '语音音标',
    moduleLabelZh: '发音与语音训练',
    targetSection: 'pronunciation',
    fill: '#FEF3C7',
    fillHover: '#FDE68A',
    stroke: '#D97706',
    textColor: '#78350F',
  },
  speaking: {
    domain: 'speaking',
    labelZh: '口语表达',
    moduleLabelZh: '口语训练中心',
    targetSection: 'speaking',
    fill: '#FCE7F3',
    fillHover: '#FBCFE8',
    stroke: '#DB2777',
    textColor: '#831843',
  },
  writing: {
    domain: 'writing',
    labelZh: '英语写作',
    moduleLabelZh: '英语写作中心',
    targetSection: 'writing',
    fill: '#F3E8FF',
    fillHover: '#E9D5FF',
    stroke: '#7C3AED',
    textColor: '#4C1D95',
  },
  zhongkao: {
    domain: 'zhongkao',
    labelZh: '中考专项',
    moduleLabelZh: '中考专项复习',
    targetSection: 'zhongkao',
    fill: '#FFEDD5',
    fillHover: '#FED7AA',
    stroke: '#EA580C',
    textColor: '#7C2D12',
  },
  curriculum: {
    domain: 'curriculum',
    labelZh: '教材同步',
    moduleLabelZh: '教材同步学习',
    targetSection: 'curriculum',
    fill: '#CCFBF1',
    fillHover: '#99F6E4',
    stroke: '#0D9488',
    textColor: '#134E4A',
  },
};

const DEFAULT_DOMAIN_VISUAL: KnowledgeDomainVisualMeta = {
  domain: 'quiz',
  labelZh: '综合练习',
  moduleLabelZh: '练习与测试中心',
  targetSection: 'quiz',
  fill: '#F1F5F9',
  fillHover: '#E2E8F0',
  stroke: '#475569',
  textColor: '#0F172A',
};

export function resolveDomainVisualMeta(domain: string): KnowledgeDomainVisualMeta {
  return KNOWLEDGE_DOMAIN_VISUALS[domain] ?? DEFAULT_DOMAIN_VISUAL;
}

export function resolveTargetPracticeSection(domain: string): NavSectionId {
  return resolveDomainVisualMeta(domain).targetSection;
}

/**
 * 将 0-100 的熟练度分值映射为 D3 pack 面积权重：
 * 严格单调递增，同时让 78–100 区间内不同熟练度的气泡半径具有清晰可辨的视觉层次。
 */
export function computeBubblePackValue(proficiency: number): number {
  const clamped = Math.max(10, Math.min(100, proficiency));
  return Number(Math.pow(clamped / 10, 2.25).toFixed(2));
}

export interface KnowledgeBubbleNode {
  id: string;
  label: string;
  domain: string;
  domainLabelZh: string;
  targetSection: NavSectionId;
  targetModuleLabelZh: string;
  unitId?: string;
  status: KnowledgeMasteryStatus;
  /** 熟练度（0-100 整数） */
  proficiency: number;
  /** 记忆保持率（0-100 整数） */
  retentionPct: number;
  /** 累计练习次数 */
  attemptCount: number;
  /** D3 d3.pack() 使用的面积权重（随熟练度严格单调增大） */
  packValue: number;
  fill: string;
  fillHover: string;
  stroke: string;
  textColor: string;
}

export interface BuildKnowledgeBubbleNodesParams {
  knowledgeMastery: Record<string, KnowledgeMasteryRecord>;
  catalog: KnowledgePointDescriptor[];
  vocabProgress?: Record<string, VocabProgressRecord>;
  unitProgress?: Record<string, UnitProgressState>;
  scope?: BubbleScopeMode;
  domainFilter?: string;
  maxNodes?: number;
  now?: number;
  engine?: IKnowledgeAssessmentEngine;
}

export interface KnowledgeBubbleMapDataset {
  nodes: KnowledgeBubbleNode[];
  masteredTotalCount: number;
  evaluatedTotalCount: number;
  averageProficiency: number;
  availableDomains: Array<{ domain: string; labelZh: string; count: number }>;
}

/**
 * 构建供 D3 气泡图消费的知识点熟练度图谱数据。
 * 默认仅提取用户「已掌握」的知识点，气泡大小严格对应熟练度，并绑定跳转目标练习模块。
 */
export function buildKnowledgeBubbleDataset(
  params: BuildKnowledgeBubbleNodesParams,
): KnowledgeBubbleMapDataset {
  const scope: BubbleScopeMode = params.scope ?? 'mastered';
  const domainFilter = params.domainFilter ?? 'all';
  const maxNodes = params.maxNodes ?? 36;
  const now = params.now ?? Date.now();
  const engine = params.engine ?? defaultKnowledgeMasteryEngine;

  const catalogById = new Map<string, KnowledgePointDescriptor>();
  for (const item of params.catalog) {
    catalogById.set(item.id, item);
  }

  const allEvaluatedNodes: KnowledgeBubbleNode[] = [];
  const seenIds = new Set<string>();

  for (const [id, rec] of Object.entries(params.knowledgeMastery)) {
    if (!rec || rec.attemptCount <= 0) continue;
    const eff = engine.getEffectiveMastery(rec, now);
    if (eff.status === 'unlearned') continue;

    const desc = catalogById.get(id);
    const domain = desc?.domain || 'grammar';
    const visual = resolveDomainVisualMeta(domain);
    const proficiency = Math.max(10, Math.min(100, Math.round(eff.effectiveScore)));

    seenIds.add(id);
    allEvaluatedNodes.push({
      id,
      label: desc?.label || id,
      domain,
      domainLabelZh: visual.labelZh,
      targetSection: visual.targetSection,
      targetModuleLabelZh: visual.moduleLabelZh,
      unitId: desc?.unitId,
      status: eff.status,
      proficiency,
      retentionPct: eff.retentionPct,
      attemptCount: rec.attemptCount,
      packValue: computeBubblePackValue(proficiency),
      fill: visual.fill,
      fillHover: visual.fillHover,
      stroke: visual.stroke,
      textColor: visual.textColor,
    });
  }

  // 若用户在单词学习中心已掌握词汇，但尚未在知识点评测中记录独立词汇考点，补充一个汇总词汇掌握气泡
  const vocabEntries = Object.values(params.vocabProgress ?? {});
  const masteredVocab = vocabEntries.filter((v) => v.masteryLevel >= 4);
  const hasVocabBubble = allEvaluatedNodes.some((n) => n.domain === 'vocabulary');
  if (masteredVocab.length > 0 && !hasVocabBubble && !seenIds.has('vocab-mastered-summary')) {
    const avgLevel =
      masteredVocab.reduce((sum, v) => sum + v.masteryLevel, 0) / masteredVocab.length;
    const vocabProficiency = Math.min(100, Math.round(78 + (avgLevel - 3) * 11));
    const visual = resolveDomainVisualMeta('vocabulary');
    allEvaluatedNodes.push({
      id: 'vocab-mastered-summary',
      label: `核心词汇 (${masteredVocab.length}词)`,
      domain: 'vocabulary',
      domainLabelZh: visual.labelZh,
      targetSection: 'vocabulary',
      targetModuleLabelZh: visual.moduleLabelZh,
      status: 'mastered',
      proficiency: vocabProficiency,
      retentionPct: 92,
      attemptCount: masteredVocab.reduce((sum, v) => sum + v.reviewCount, 0) || masteredVocab.length,
      packValue: computeBubblePackValue(vocabProficiency),
      fill: visual.fill,
      fillHover: visual.fillHover,
      stroke: visual.stroke,
      textColor: visual.textColor,
    });
  }

  // 若用户在教材同步中完成了单元，且没有 curriculum 气泡，补充教材同步掌握节点
  const completedUnits = Object.values(params.unitProgress ?? {}).filter(
    (u) => u.status === 'completed',
  );
  if (completedUnits.length > 0 && !allEvaluatedNodes.some((n) => n.domain === 'curriculum')) {
    const visual = resolveDomainVisualMeta('curriculum');
    const unitProficiency = Math.min(100, 80 + Math.min(20, completedUnits.length * 4));
    allEvaluatedNodes.push({
      id: 'curriculum-units-summary',
      label: `同步单元 (${completedUnits.length}单元)`,
      domain: 'curriculum',
      domainLabelZh: visual.labelZh,
      targetSection: 'curriculum',
      targetModuleLabelZh: visual.moduleLabelZh,
      unitId: completedUnits[0]?.unitId,
      status: 'mastered',
      proficiency: unitProficiency,
      retentionPct: 95,
      attemptCount: completedUnits.length,
      packValue: computeBubblePackValue(unitProficiency),
      fill: visual.fill,
      fillHover: visual.fillHover,
      stroke: visual.stroke,
      textColor: visual.textColor,
    });
  }

  const masteredNodes = allEvaluatedNodes.filter((n) => n.status === 'mastered');
  const scopedNodes = scope === 'mastered' ? masteredNodes : allEvaluatedNodes;

  // 统计当前范围内可用领域
  const domainCountMap = new Map<string, { domain: string; labelZh: string; count: number }>();
  for (const n of scopedNodes) {
    const prev = domainCountMap.get(n.domain);
    if (prev) {
      prev.count += 1;
    } else {
      domainCountMap.set(n.domain, {
        domain: n.domain,
        labelZh: n.domainLabelZh,
        count: 1,
      });
    }
  }

  const filteredNodes = (
    domainFilter === 'all' ? scopedNodes : scopedNodes.filter((n) => n.domain === domainFilter)
  )
    .sort((a, b) => {
      if (b.proficiency !== a.proficiency) return b.proficiency - a.proficiency;
      return a.label.localeCompare(b.label, 'zh-CN');
    })
    .slice(0, maxNodes);

  const averageProficiency =
    filteredNodes.length > 0
      ? Math.round(
          filteredNodes.reduce((sum, item) => sum + item.proficiency, 0) / filteredNodes.length,
        )
      : 0;

  return {
    nodes: filteredNodes,
    masteredTotalCount: masteredNodes.length,
    evaluatedTotalCount: allEvaluatedNodes.length,
    averageProficiency,
    availableDomains: Array.from(domainCountMap.values()).sort((a, b) => b.count - a.count),
  };
}

export interface RelatedTextbookUnitSummary {
  unitId: string;
  bookId: string;
  bookTitle: string;
  unitNumber: string;
  title: string;
  themeZh: string;
  page: number;
  keyFocus: string;
  isDirectMatch: boolean;
}

export interface MatchedGrammarPointSummary {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  plainExplanation: string;
  structures: string[];
  commonMistake?: {
    wrong: string;
    right: string;
    reason: string;
  };
  memoryTip?: string;
  unitId?: string;
  isDirectMatch: boolean;
}

/** 兼容 BaseCurriculumBundle 的最小数据结构，供知识图谱按 knowledgeId 精准匹配教材单元与语法考点 */
export interface KnowledgeBundleLike {
  books: TextbookVolume[];
  units: CurriculumUnit[];
  grammar: GrammarPoint[];
  questions: QuizQuestion[];
  readings?: Array<{ id: string; unitId?: string; title: string; questionIds: string[] }>;
  listenings?: Array<{ id: string; unitId?: string; title: string; questionIds: string[] }>;
  phonemes?: Array<{ id: string; symbol: string; category: string; methodZh: string }>;
  speechFlow?: Array<{ id: string; title: string; explanationZh: string }>;
}

export interface KnowledgePointDetailModalData {
  knowledgeId: string;
  node: KnowledgeBubbleNode;
  relatedUnits: RelatedTextbookUnitSummary[];
  /** 从 bundle.grammar 中匹配到的关联语法考点明细 */
  matchedGrammarPoints: MatchedGrammarPointSummary[];
  summaryZh: string;
  keyPoints: string[];
  commonMistake?: {
    wrong: string;
    right: string;
    reason: string;
  };
  memoryTip?: string;
  studyAdviceZh: string;
  relatedQuestionIds: string[];
}

export interface BuildKnowledgePointDetailParams {
  node: KnowledgeBubbleNode;
  books: TextbookVolume[];
  units: CurriculumUnit[];
  grammar: GrammarPoint[];
  questions: QuizQuestion[];
  bundle?: KnowledgeBundleLike;
}

const DOMAIN_STUDY_ADVICE: Record<string, string> = {
  grammar: '建议先回顾对应教材单元的 Grammar Focus 与核心句型结构，再结合专项随堂练习巩固易错变形。',
  vocabulary: '建议结合例句语境与音标跟读记忆，利用艾宾浩斯复习节奏在 1/3/7 天内复盘拼写与词组搭配。',
  reading: '建议先精读对应单元阅读文本，圈画时间、人物、因果等关键定位词，再练习主旨归纳与细节推理题。',
  listening: '建议先结合音频盲听抓取关键信息（时间、地点、态度），再对照英文脚本查漏连读与生词障碍。',
  pronunciation: '建议前往语音中心对比易混音标口型与发音部位，配合慢速跟读辨析清浊辅音与长短元音。',
  zhongkao: '该考点为中考高频考查点，建议先回看关联教材基础单元，再通过中考真题专练检验综合运用能力。',
  curriculum: '建议回到对应教材同步单元，依次完成词汇预习、课文精读、语法梳理与随堂检测闭环。',
};

function tokenizeLabel(text: string): string[] {
  return text
    .replace(/[（()）【】[\]：:·—\-,，。/]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !/^\d+\.?$/.test(t));
}

function toGrammarSummary(g: GrammarPoint, isDirectMatch: boolean): MatchedGrammarPointSummary {
  return {
    id: g.id,
    category: g.category,
    title: g.title,
    subtitle: g.subtitle,
    plainExplanation: g.plainExplanation,
    structures: g.structures.slice(0, 3),
    commonMistake: g.commonMistakes[0],
    memoryTip: g.memoryTip,
    unitId: g.unitId,
    isDirectMatch,
  };
}

/**
 * 利用现有 bundle 数据结构，根据选中的 knowledgeId 匹配其关联的核心教材单元链接与语法考点摘要。
 */
export function matchKnowledgePointFromBundle(
  knowledgeId: string,
  bundle: KnowledgeBundleLike,
  nodeFallback?: KnowledgeBubbleNode,
): KnowledgePointDetailModalData {
  const { books, units, grammar, questions } = bundle;
  const bookById = new Map(books.map((b) => [b.id, b]));
  const unitById = new Map(units.map((u) => [u.id, u]));

  const directGrammar =
    grammar.find((g) => g.id === knowledgeId) ??
    (nodeFallback ? grammar.find((g) => g.title === nodeFallback.label) : undefined);
  const matchedQuestions = questions.filter((q) => q.knowledgeId === knowledgeId);
  const matchedReading = bundle.readings?.find(
    (r) =>
      r.id === knowledgeId ||
      matchedQuestions.some((q) => r.questionIds.includes(q.id)),
  );
  const matchedListening = bundle.listenings?.find(
    (l) =>
      l.id === knowledgeId ||
      matchedQuestions.some((q) => l.questionIds.includes(q.id)),
  );
  const matchedPhoneme = bundle.phonemes?.find((p) => p.id === knowledgeId);
  const matchedSpeechFlow = bundle.speechFlow?.find((s) => s.id === knowledgeId);

  const inferredDomain =
    nodeFallback?.domain ??
    (directGrammar
      ? 'grammar'
      : matchedQuestions[0]?.module ??
        (matchedReading
          ? 'reading'
          : matchedListening
            ? 'listening'
            : matchedPhoneme || matchedSpeechFlow
              ? 'pronunciation'
              : 'grammar'));
  const inferredVisual = resolveDomainVisualMeta(inferredDomain);
  const node: KnowledgeBubbleNode = nodeFallback ?? {
    id: knowledgeId,
    label:
      directGrammar?.title ??
      matchedQuestions[0]?.knowledgeLabel ??
      matchedReading?.title ??
      matchedListening?.title ??
      matchedPhoneme?.symbol ??
      matchedSpeechFlow?.title ??
      knowledgeId,
    domain: inferredDomain,
    domainLabelZh: inferredVisual.labelZh,
    targetSection: inferredVisual.targetSection,
    targetModuleLabelZh: inferredVisual.moduleLabelZh,
    unitId: directGrammar?.unitId ?? matchedQuestions[0]?.unitId ?? matchedReading?.unitId ?? matchedListening?.unitId,
    status: 'not_mastered',
    proficiency: 0,
    retentionPct: 0,
    attemptCount: 0,
    packValue: computeBubblePackValue(10),
    fill: inferredVisual.fill,
    fillHover: inferredVisual.fillHover,
    stroke: inferredVisual.stroke,
    textColor: inferredVisual.textColor,
  };

  // 1. 匹配关联教材单元
  const unitMap = new Map<string, RelatedTextbookUnitSummary>();
  const addUnit = (unit: CurriculumUnit | undefined, isDirectMatch: boolean) => {
    if (!unit || unitMap.has(unit.id)) return;
    const book = bookById.get(unit.bookId);
    const keyFocus =
      unit.sectionA.grammar?.[0] ||
      unit.grammarSummary?.title ||
      unit.objectives[0] ||
      unit.themeZh;
    unitMap.set(unit.id, {
      unitId: unit.id,
      bookId: unit.bookId,
      bookTitle: book?.title ?? unit.bookId.toUpperCase(),
      unitNumber: unit.unitNumber,
      title: unit.title,
      themeZh: unit.themeZh,
      page: unit.page,
      keyFocus,
      isDirectMatch,
    });
  };

  if (node.unitId) addUnit(unitById.get(node.unitId), true);
  if (directGrammar?.unitId) addUnit(unitById.get(directGrammar.unitId), true);
  if (matchedReading?.unitId) addUnit(unitById.get(matchedReading.unitId), true);
  if (matchedListening?.unitId) addUnit(unitById.get(matchedListening.unitId), true);
  for (const q of matchedQuestions) {
    if (q.unitId) addUnit(unitById.get(q.unitId), true);
  }

  // 2. 匹配关联语法考点（直接 ID 匹配 -> 单元重合 -> 题号重合 -> 关键词模糊匹配）
  const grammarMap = new Map<string, MatchedGrammarPointSummary>();
  const addGrammar = (g: GrammarPoint | undefined, isDirectMatch: boolean) => {
    if (!g || grammarMap.has(g.id)) return;
    grammarMap.set(g.id, toGrammarSummary(g, isDirectMatch));
    // 同时补充该语法点绑定的重点教材单元
    if (g.unitId && unitMap.size < 3) {
      addUnit(unitById.get(g.unitId), isDirectMatch);
    }
  };

  if (directGrammar) {
    addGrammar(directGrammar, true);
  }

  const matchedQuestionIdSet = new Set(matchedQuestions.map((q) => q.id));
  const matchedUnitIdSet = new Set(unitMap.keys());
  const labelTokens = tokenizeLabel(node.label);

  for (const g of grammar) {
    if (grammarMap.size >= 3) break;
    if (g.unitId && matchedUnitIdSet.has(g.unitId)) {
      addGrammar(g, false);
      continue;
    }
    if (g.exerciseIds.some((eid) => matchedQuestionIdSet.has(eid))) {
      addGrammar(g, true);
      continue;
    }
  }

  if (grammarMap.size < 2 && labelTokens.length > 0) {
    for (const g of grammar) {
      if (grammarMap.size >= 3) break;
      const gHaystack = [g.title, g.subtitle, g.category, ...g.structures].join(' ');
      if (labelTokens.some((tok) => gHaystack.includes(tok))) {
        addGrammar(g, false);
      }
    }
  }

  // 3. 若单元仍不足 2 个，通过关键词在全套教材单元中补充高关联单元
  if (unitMap.size < 2 && labelTokens.length > 0) {
    for (const u of units) {
      if (unitMap.size >= 3) break;
      const haystack = [
        u.title,
        u.themeZh,
        ...(u.objectives ?? []),
        ...(u.sectionA.grammar ?? []),
        ...(u.sectionB.grammar ?? []),
        u.grammarSummary?.title ?? '',
      ].join(' ');
      if (labelTokens.some((tok) => haystack.includes(tok))) {
        addUnit(u, false);
      }
    }
  }

  // 4. 若仍未找到单元（跨册综合考点），按册别兜底补充核心教材单元
  if (unitMap.size === 0 && units.length > 0) {
    const preferredBookId =
      directGrammar?.bookId ??
      matchedQuestions.find((q) => q.bookId)?.bookId ??
      (node.domain === 'zhongkao' ? '9a' : '7a');
    const bookUnits = units.filter((u) => u.bookId === preferredBookId && !u.isStarter);
    const fallbackUnits = bookUnits.length > 0 ? bookUnits : units;
    fallbackUnits.slice(0, 2).forEach((u) => addUnit(u, false));
  }

  // 若已匹配出单元但尚未命中任何语法考点，补充同单元关联语法点
  if (grammarMap.size === 0 && unitMap.size > 0) {
    for (const uId of unitMap.keys()) {
      for (const g of grammar) {
        if (g.unitId === uId && grammarMap.size < 2) {
          addGrammar(g, false);
        }
      }
    }
  }

  const relatedUnits = Array.from(unitMap.values()).slice(0, 3);
  const matchedGrammarPoints = Array.from(grammarMap.values()).slice(0, 3);
  const primaryGrammar = directGrammar ?? (matchedGrammarPoints[0] ? grammar.find((g) => g.id === matchedGrammarPoints[0].id) : undefined);

  // 5. 构造考点摘要与核心要点
  let summaryZh = '';
  const keyPoints: string[] = [];
  let commonMistake: KnowledgePointDetailModalData['commonMistake'];
  let memoryTip: string | undefined;

  if (directGrammar) {
    summaryZh = directGrammar.plainExplanation;
    for (const st of directGrammar.structures.slice(0, 3)) {
      keyPoints.push(`核心结构：${st}`);
    }
    for (const cond of directGrammar.usageConditions.slice(0, 2)) {
      keyPoints.push(`考查场景：${cond}`);
    }
    if (directGrammar.commonMistakes.length > 0) {
      commonMistake = directGrammar.commonMistakes[0];
    }
    memoryTip = directGrammar.memoryTip;
  } else if (matchedPhoneme) {
    summaryZh = `目标音标 ${matchedPhoneme.symbol}（${matchedPhoneme.category}）：${matchedPhoneme.methodZh}`;
    keyPoints.push(`常考词汇辨析与听辨：请结合标准音标发音部位反复跟读对比。`);
  } else if (matchedSpeechFlow) {
    summaryZh = `${matchedSpeechFlow.title}：${matchedSpeechFlow.explanationZh}`;
  } else if (matchedQuestions.length > 0) {
    const distinctExplanations = Array.from(
      new Set(matchedQuestions.map((q) => q.explanationZh).filter(Boolean)),
    );
    summaryZh =
      distinctExplanations[0] ??
      `「${node.label}」属于${node.domainLabelZh}模块核心考点，当前共关联 ${matchedQuestions.length} 道专项练习题。`;
    for (const exp of distinctExplanations.slice(0, 3)) {
      keyPoints.push(exp);
    }
    if (primaryGrammar) {
      if (!commonMistake && primaryGrammar.commonMistakes.length > 0) {
        commonMistake = primaryGrammar.commonMistakes[0];
      }
      memoryTip = primaryGrammar.memoryTip;
    }
    if (keyPoints.length < 2 && relatedUnits[0]) {
      keyPoints.push(`对应教材重点：${relatedUnits[0].keyFocus}`);
    }
  } else {
    summaryZh = `「${node.label}」属于${node.domainLabelZh}核心考查内容，目前尚未达到稳定掌握阈值（当前熟练度 ${node.proficiency}%）。`;
    if (relatedUnits[0]) {
      keyPoints.push(
        `核心关联教材：${relatedUnits[0].bookTitle} ${relatedUnits[0].unitNumber}《${relatedUnits[0].title}》`,
      );
      keyPoints.push(`单元学习重点：${relatedUnits[0].keyFocus}`);
    }
    if (primaryGrammar) {
      commonMistake = primaryGrammar.commonMistakes[0];
      memoryTip = primaryGrammar.memoryTip;
    }
  }

  return {
    knowledgeId,
    node,
    relatedUnits,
    matchedGrammarPoints,
    summaryZh,
    keyPoints: keyPoints.slice(0, 4),
    commonMistake,
    memoryTip,
    studyAdviceZh:
      DOMAIN_STUDY_ADVICE[node.domain] ??
      '建议先巩固对应教材单元基础内容，再通过专项练习反复检验直至熟练度达到 78% 以上。',
    relatedQuestionIds: matchedQuestions.map((q) => q.id),
  };
}

/**
 * 为知识点掌握图谱中的未掌握气泡解析其相关的重点教材单元与详细考点说明。
 * 兼容旧入参签名，内部统一委托 matchKnowledgePointFromBundle 执行匹配。
 */
export function buildKnowledgePointDetail(
  params: BuildKnowledgePointDetailParams,
): KnowledgePointDetailModalData {
  const effectiveBundle: KnowledgeBundleLike = params.bundle ?? {
    books: params.books,
    units: params.units,
    grammar: params.grammar,
    questions: params.questions,
  };
  return matchKnowledgePointFromBundle(params.node.id, effectiveBundle, params.node);
}


