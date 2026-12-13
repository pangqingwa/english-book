import type {
  BookId,
  CurriculumUnit,
  GrammarPoint,
  MistakeRecord,
  NavSectionId,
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

export type SmartReviewItemKind = 'knowledge' | 'vocabulary';
export type SmartReviewUrgencyTier = 'critical' | 'due' | 'suggested';

export interface SmartReviewRecommendationItem {
  id: string;
  kind: SmartReviewItemKind;
  title: string;
  subtitleZh: string;
  masteryStatus: KnowledgeMasteryStatus;
  masteryPct: number;
  urgencyScore: number;
  urgencyTier: SmartReviewUrgencyTier;
  statusLabelZh: string;
  reasonZh: string;
  targetSection: NavSectionId;
  grammarId?: string;
  unitId?: string;
  wordId?: string;
  wrongCount: number;
  isDueForReview: boolean;
}

export interface SmartReviewSummary {
  items: SmartReviewRecommendationItem[];
  criticalCount: number;
  dueCount: number;
  knowledgeCount: number;
  vocabularyCount: number;
  avgMasteryPct: number;
  hasPersonalizedData: boolean;
}

export interface BuildSmartReviewParams {
  grammar: GrammarPoint[];
  units: CurriculumUnit[];
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  mistakes: MistakeRecord[];
  completedGrammarIds: string[];
  unitProgress: Record<string, UnitProgressState>;
  knowledgeMastery?: Record<string, KnowledgeMasteryRecord>;
  currentBookId?: BookId;
  limit?: number;
  now?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function inferSectionFromModule(
  mod: string | undefined,
): NavSectionId {
  switch (mod) {
    case 'grammar':
      return 'grammar';
    case 'vocabulary':
      return 'vocabulary';
    case 'reading':
      return 'reading';
    case 'listening':
      return 'listening';
    case 'pronunciation':
      return 'pronunciation';
    case 'zhongkao':
      return 'zhongkao';
    default:
      return 'mistakes';
  }
}

export function buildSmartReviewRecommendations(
  params: BuildSmartReviewParams,
): SmartReviewSummary {
  const now = params.now ?? Date.now();
  const limit = Math.max(1, params.limit ?? 10);

  const hydratedMastery = hydrateKnowledgeMasteryState({
    existingMastery: params.knowledgeMastery,
    mistakes: params.mistakes,
    completedGrammarIds: params.completedGrammarIds,
    vocabProgress: params.vocabProgress,
    now,
  });

  const grammarById = new Map<string, GrammarPoint>();
  for (const g of params.grammar) {
    grammarById.set(g.id, g);
  }

  const unitById = new Map<string, CurriculumUnit>();
  for (const u of params.units) {
    unitById.set(u.id, u);
  }

  const mistakesByKnowledge = new Map<string, MistakeRecord[]>();
  for (const m of params.mistakes) {
    if (m.mastered) continue;
    const list = mistakesByKnowledge.get(m.knowledgeId) ?? [];
    list.push(m);
    mistakesByKnowledge.set(m.knowledgeId, list);
  }

  const completedGrammarSet = new Set(params.completedGrammarIds);
  const candidates: SmartReviewRecommendationItem[] = [];
  const seenKnowledgeIds = new Set<string>();

  // 1. Evaluate all Grammar knowledge points
  for (const g of params.grammar) {
    seenKnowledgeIds.add(g.id);
    const rec = hydratedMastery[g.id];
    const eff = defaultKnowledgeMasteryEngine.getEffectiveMastery(rec, now);
    const activeMistakes = mistakesByKnowledge.get(g.id) ?? [];
    const wrongCount = activeMistakes.reduce((s, m) => s + Math.max(1, m.wrongCount), 0);
    const isCompleted = completedGrammarSet.has(g.id);

    let status: KnowledgeMasteryStatus = eff.status;
    let masteryPct = eff.effectiveScore;

    if (status === 'unlearned') {
      if (wrongCount > 0) {
        status = wrongCount >= 2 ? 'not_mastered' : 'vague';
        masteryPct = Math.max(15, 55 - wrongCount * 15);
      } else if (isCompleted) {
        status = 'mastered';
        masteryPct = 88;
      }
    }

    let urgencyScore = 0;
    let urgencyTier: SmartReviewUrgencyTier = 'suggested';
    let statusLabelZh = '待学习';
    let reasonZh = `${g.category}核心语法`;

    if (status === 'not_mastered') {
      urgencyScore =
        92 +
        (100 - masteryPct) * 0.45 +
        wrongCount * 8 +
        (eff.isDueForReview ? 10 : 0);
      urgencyTier = 'critical';
      statusLabelZh = '未掌握';
      reasonZh =
        wrongCount > 0
          ? `错题 ${wrongCount} 次 · 掌握度仅 ${masteryPct}%`
          : `测试掌握度偏低（${masteryPct}%），建议重学巩固`;
    } else if (status === 'vague') {
      urgencyScore =
        70 +
        (100 - masteryPct) * 0.4 +
        wrongCount * 6 +
        (eff.isDueForReview ? 12 : 0);
      urgencyTier = 'due';
      statusLabelZh = '模糊待巩固';
      reasonZh = eff.isDueForReview
        ? `处于模糊态且记忆衰减至 ${eff.retentionPct}%`
        : `理解尚不稳固（掌握度 ${masteryPct}%）`;
    } else if (status === 'mastered' && eff.isDueForReview) {
      urgencyScore = 48 + (100 - eff.retentionPct) * 0.5;
      urgencyTier = 'due';
      statusLabelZh = '复习到期';
      reasonZh = `记忆保持率降至 ${eff.retentionPct}%，建议巩固防遗忘`;
    } else if (status === 'unlearned') {
      const bookBonus = g.bookId && g.bookId === params.currentBookId ? 14 : 4;
      urgencyScore = 18 + bookBonus;
      urgencyTier = 'suggested';
      statusLabelZh = '待学习';
      reasonZh =
        g.bookId && g.bookId === params.currentBookId
          ? `当前主修册别核心语法（${g.category}）`
          : `${g.category}必考语法节点`;
    } else {
      continue;
    }

    candidates.push({
      id: `kp:${g.id}`,
      kind: 'knowledge',
      title: g.title,
      subtitleZh: g.subtitle || g.category,
      masteryStatus: status,
      masteryPct,
      urgencyScore,
      urgencyTier,
      statusLabelZh,
      reasonZh,
      targetSection: 'grammar',
      grammarId: g.id,
      unitId: g.unitId,
      wrongCount,
      isDueForReview: eff.isDueForReview,
    });
  }

  // 2. Evaluate non-grammar knowledge points present in knowledgeMastery or active mistakes
  for (const [kid, rec] of Object.entries(hydratedMastery)) {
    if (seenKnowledgeIds.has(kid)) continue;
    // Skip pure vocabulary word IDs here; vocabulary words are scored in Step 4
    if (kid.startsWith('vocab:')) continue;

    const eff = defaultKnowledgeMasteryEngine.getEffectiveMastery(rec, now);
    const activeMistakes = mistakesByKnowledge.get(kid) ?? [];
    const wrongCount = Math.max(
      rec.wrongCount,
      activeMistakes.reduce((s, m) => s + Math.max(1, m.wrongCount), 0),
    );

    if (eff.status !== 'not_mastered' && eff.status !== 'vague' && !eff.isDueForReview) {
      continue;
    }

    const firstMistake = activeMistakes[0];
    const unitObj = firstMistake?.unitId ? unitById.get(firstMistake.unitId) : undefined;
    const label = firstMistake?.knowledgeLabel ?? kid;
    const mod = firstMistake?.module;

    const urgencyScore =
      (eff.status === 'not_mastered' ? 90 : eff.status === 'vague' ? 68 : 46) +
      (100 - eff.effectiveScore) * 0.4 +
      wrongCount * 7 +
      (eff.isDueForReview ? 10 : 0);

    candidates.push({
      id: `kp:${kid}`,
      kind: 'knowledge',
      title: label,
      subtitleZh: unitObj ? `${unitObj.bookId.toUpperCase()} ${unitObj.unitNumber}` : '专项考点',
      masteryStatus: eff.status,
      masteryPct: eff.effectiveScore,
      urgencyScore,
      urgencyTier: eff.status === 'not_mastered' ? 'critical' : 'due',
      statusLabelZh:
        eff.status === 'not_mastered'
          ? '未掌握'
          : eff.status === 'vague'
            ? '模糊待巩固'
            : '复习到期',
      reasonZh:
        wrongCount > 0
          ? `错题累计 ${wrongCount} 次 · 掌握度 ${eff.effectiveScore}%`
          : `掌握度 ${eff.effectiveScore}% · 建议专项复练`,
      targetSection: unitObj ? 'curriculum' : inferSectionFromModule(mod),
      unitId: unitObj?.id,
      wrongCount,
      isDueForReview: eff.isDueForReview,
    });
    seenKnowledgeIds.add(kid);
  }

  // 3. Evaluate Curriculum Units explicitly flagged needs_review (if not already prioritized)
  for (const unit of params.units) {
    const up = params.unitProgress[unit.id];
    if (up?.status !== 'needs_review') continue;
    const unitKey = `unit:${unit.id}`;
    if (seenKnowledgeIds.has(unitKey)) continue;

    candidates.push({
      id: unitKey,
      kind: 'knowledge',
      title: `${unit.unitNumber} ${unit.title}`,
      subtitleZh: `${unit.bookId.toUpperCase()} · ${unit.themeZh}`,
      masteryStatus: 'vague',
      masteryPct: 45,
      urgencyScore: 78 + (unit.bookId === params.currentBookId ? 8 : 0),
      urgencyTier: 'due',
      statusLabelZh: '单元待复习',
      reasonZh: '该单元已标记为「需复习」，建议回看课文与重点句型',
      targetSection: 'curriculum',
      unitId: unit.id,
      wrongCount: 0,
      isDueForReview: true,
    });
  }

  // 4. Evaluate Vocabulary Words (from vocabProgress + fallback core words)
  for (const word of params.vocabulary) {
    const vp = params.vocabProgress[word.id];
    if (vp) {
      const isDue = vp.nextReviewAt <= now && vp.masteryLevel < 5;
      const overdueDays = isDue
        ? Math.max(0, (now - vp.nextReviewAt) / DAY_MS)
        : 0;
      const isWeak = vp.wrongCount > 0 || vp.isHardWord;
      const masteryPct = Math.min(100, Math.round((vp.masteryLevel / 5) * 100));

      if (!isWeak && !isDue && vp.masteryLevel >= 4) {
        continue;
      }

      let urgencyScore = 0;
      let urgencyTier: SmartReviewUrgencyTier = 'suggested';
      let statusLabelZh = '待巩固';
      let reasonZh = `${word.pos} ${word.meaningZh}`;
      let status: KnowledgeMasteryStatus = 'vague';

      if (vp.wrongCount >= 2 || (vp.isHardWord && vp.masteryLevel <= 2)) {
        status = 'not_mastered';
        urgencyTier = 'critical';
        urgencyScore =
          88 +
          vp.wrongCount * 8 +
          (vp.isHardWord ? 10 : 0) +
          (isDue ? 12 : 0) +
          (5 - vp.masteryLevel) * 4;
        statusLabelZh = vp.isHardWord ? '重点难词' : '易错词汇';
        reasonZh = `答错 ${vp.wrongCount} 次 · 熟练度 ${vp.masteryLevel}/5`;
      } else if (isDue || isWeak) {
        status = 'vague';
        urgencyTier = 'due';
        urgencyScore =
          64 +
          Math.min(20, overdueDays * 5) +
          vp.wrongCount * 7 +
          (vp.isHardWord ? 8 : 0) +
          (5 - vp.masteryLevel) * 4;
        statusLabelZh = isDue ? '复习到期' : '需巩固';
        reasonZh = isDue
          ? overdueDays >= 1
            ? `已超复习时间 ${Math.floor(overdueDays)} 天 · 熟练度 ${vp.masteryLevel}/5`
            : `已到艾宾浩斯复习时间点 · 熟练度 ${vp.masteryLevel}/5`
          : `标记为易错词 · 熟练度 ${vp.masteryLevel}/5`;
      } else {
        status = 'vague';
        urgencyTier = 'suggested';
        urgencyScore = 38 + (4 - vp.masteryLevel) * 6;
        statusLabelZh = '巩固提升';
        reasonZh = `当前熟练度 ${vp.masteryLevel}/5，建议再次强化记忆`;
      }

      candidates.push({
        id: `vocab:${word.id}`,
        kind: 'vocabulary',
        title: word.word,
        subtitleZh: `${word.ipa} · ${word.pos} ${word.meaningZh}`,
        masteryStatus: status,
        masteryPct,
        urgencyScore,
        urgencyTier,
        statusLabelZh,
        reasonZh,
        targetSection: 'vocabulary',
        wordId: word.id,
        unitId: word.unitId,
        wrongCount: vp.wrongCount,
        isDueForReview: isDue,
      });
    } else {
      // Unlearned fallback word (prioritize current book)
      const isCurrentBook = params.currentBookId
        ? word.bookId === params.currentBookId
        : false;
      candidates.push({
        id: `vocab:${word.id}`,
        kind: 'vocabulary',
        title: word.word,
        subtitleZh: `${word.ipa} · ${word.pos} ${word.meaningZh}`,
        masteryStatus: 'unlearned',
        masteryPct: 0,
        urgencyScore: isCurrentBook ? 30 : 12,
        urgencyTier: 'suggested',
        statusLabelZh: '待记忆',
        reasonZh: isCurrentBook ? '当前册别核心高频词，建议加入今日记忆' : '课标基础核心词',
        targetSection: 'vocabulary',
        wordId: word.id,
        unitId: word.unitId,
        wrongCount: 0,
        isDueForReview: false,
      });
    }
  }

  // Sort strictly by urgency descending, with stable tie-breaking
  candidates.sort((a, b) => {
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore;
    if (a.wrongCount !== b.wrongCount) return b.wrongCount - a.wrongCount;
    return a.id.localeCompare(b.id);
  });

  // Check if user has personalized weak/due signals
  const personalizedCandidates = candidates.filter((c) => c.urgencyTier !== 'suggested');
  const hasPersonalizedData = personalizedCandidates.length > 0;

  let selected: SmartReviewRecommendationItem[];
  if (hasPersonalizedData) {
    // Take top items strictly by urgency, while ensuring if there are fallback slots they mix nicely
    selected = candidates.slice(0, limit);
  } else {
    // Cold-start balanced mix: interleave top grammar points and top current-book words up to limit
    const topKnowledge = candidates.filter((c) => c.kind === 'knowledge');
    const topVocab = candidates.filter((c) => c.kind === 'vocabulary');
    const mixed: SmartReviewRecommendationItem[] = [];
    let ki = 0;
    let vi = 0;
    while (mixed.length < limit && (ki < topKnowledge.length || vi < topVocab.length)) {
      if (ki < topKnowledge.length) mixed.push(topKnowledge[ki++]);
      if (mixed.length < limit && vi < topVocab.length) mixed.push(topVocab[vi++]);
    }
    selected = mixed;
  }

  const criticalCount = selected.filter((i) => i.urgencyTier === 'critical').length;
  const dueCount = selected.filter((i) => i.urgencyTier === 'due').length;
  const knowledgeCount = selected.filter((i) => i.kind === 'knowledge').length;
  const vocabularyCount = selected.filter((i) => i.kind === 'vocabulary').length;
  const avgMasteryPct =
    selected.length > 0
      ? Math.round(selected.reduce((sum, i) => sum + i.masteryPct, 0) / selected.length)
      : 0;

  return {
    items: selected,
    criticalCount,
    dueCount,
    knowledgeCount,
    vocabularyCount,
    avgMasteryPct,
    hasPersonalizedData,
  };
}
