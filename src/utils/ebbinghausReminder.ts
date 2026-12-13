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

export const DAY_MS = 24 * 60 * 60 * 1000;

export const EBBINGHAUS_REMINDER_STORAGE_KEY = 'ems_ebbinghaus_reminder_state_v1';

export type EbbinghausStageDays = 1 | 3 | 7 | 15 | 30;

export interface EbbinghausStageDefinition {
  stageDays: EbbinghausStageDays;
  shortLabel: string;
  phaseLabel: string;
  curveRetentionPct: number;
  purposeZh: string;
}

export const EBBINGHAUS_STAGES: readonly EbbinghausStageDefinition[] = [
  {
    stageDays: 1,
    shortLabel: '第1天',
    phaseLabel: '首次遗忘临界点',
    curveRetentionPct: 34,
    purposeZh: '学习后24小时记忆衰减最快，及时回看可稳住短时记忆',
  },
  {
    stageDays: 3,
    shortLabel: '第3天',
    phaseLabel: '短时转长时节点',
    curveRetentionPct: 48,
    purposeZh: '间隔3天二次提取，显著拉平遗忘斜率',
  },
  {
    stageDays: 7,
    shortLabel: '第7天',
    phaseLabel: '一周记忆加固期',
    curveRetentionPct: 62,
    purposeZh: '周期巩固易混词义与错题规律，减少考前返生',
  },
  {
    stageDays: 15,
    shortLabel: '第15天',
    phaseLabel: '半月稳定保持期',
    curveRetentionPct: 76,
    purposeZh: '低频唤醒已学主干，确保跨单元迁移不遗漏',
  },
  {
    stageDays: 30,
    shortLabel: '第30天',
    phaseLabel: '长时记忆定型期',
    curveRetentionPct: 88,
    purposeZh: '进入中考长期记忆库前的最终抽查闭环',
  },
] as const;

export type EbbinghausTaskKind = 'vocab_review' | 'mistake_repractice' | 'unit_consolidation';
export type EbbinghausUrgency = 'high' | 'medium' | 'low';

export interface EbbinghausPreviewItem {
  id: string;
  primary: string;
  secondary: string;
  stageDays: EbbinghausStageDays;
  retentionPct: number;
}

export interface EbbinghausReviewTask {
  id: string;
  kind: EbbinghausTaskKind;
  title: string;
  subtitle: string;
  stageDays: EbbinghausStageDays;
  stageLabel: string;
  itemCount: number;
  estimatedMinutes: number;
  retentionPct: number;
  urgency: EbbinghausUrgency;
  hasDueItems: boolean;
  actionLabel: string;
  targetSection: NavSectionId;
  targetUnitId?: string;
  previewItems: EbbinghausPreviewItem[];
  reasonZh: string;
}

export interface EbbinghausStageBucket {
  stageDays: EbbinghausStageDays;
  shortLabel: string;
  phaseLabel: string;
  curveRetentionPct: number;
  vocabCount: number;
  mistakeCount: number;
  unitCount: number;
  totalCount: number;
}

export interface EbbinghausReviewPlan {
  dateKey: string;
  totalDueItems: number;
  dueTaskCount: number;
  estimatedTotalMinutes: number;
  averageRetentionPct: number;
  tasks: EbbinghausReviewTask[];
  stageBuckets: EbbinghausStageBucket[];
}

export interface EbbinghausReminderState {
  version: 1;
  enabled: boolean;
  completedTaskIdsByDate: Record<string, string[]>;
  snoozedTaskIdsByDate: Record<string, string[]>;
  collapsedBannerDate: string | null;
  lastUpdatedAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface BuildEbbinghausPlanInput {
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  mistakes: MistakeRecord[];
  units: CurriculumUnit[];
  unitProgress: Record<string, UnitProgressState>;
  grammar: GrammarPoint[];
  completedGrammarIds: string[];
  currentBookId: BookId;
  nowMs?: number;
}

export function formatLocalDateKey(nowMs: number = Date.now()): string {
  const date = new Date(nowMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function matchEbbinghausStageDays(
  elapsedDays: number,
  intervalDays?: number
): EbbinghausStageDays {
  const basis =
    typeof intervalDays === 'number' && intervalDays > 0
      ? Math.max(elapsedDays, intervalDays)
      : elapsedDays;
  if (basis < 2.2) return 1;
  if (basis < 5.2) return 3;
  if (basis < 11.5) return 7;
  if (basis < 22.5) return 15;
  return 30;
}

/**
 * Estimates remaining memory retention (%) using an Ebbinghaus exponential decay model:
 * R(t) = exp(-t / S), where stability S scales with the review stage interval.
 */
export function computeEbbinghausRetentionPct(
  elapsedDays: number,
  stageDays: EbbinghausStageDays,
  extraPenaltyRatio = 0
): number {
  const safeElapsed = Math.max(0, elapsedDays);
  const stabilityMap: Record<EbbinghausStageDays, number> = {
    1: 1.35,
    3: 3.6,
    7: 8.5,
    15: 18.5,
    30: 38,
  };
  const stability = stabilityMap[stageDays] * Math.max(0.55, 1 - extraPenaltyRatio);
  const raw = Math.exp(-safeElapsed / Math.max(0.6, stability)) * 100;
  return Math.max(18, Math.min(98, Math.round(raw)));
}

export function formatElapsedDaysZh(elapsedDays: number): string {
  if (elapsedDays < 1) {
    const hours = Math.max(1, Math.round(elapsedDays * 24));
    return `${hours}小时前`;
  }
  const rounded = Math.round(elapsedDays);
  return `${rounded}天前`;
}

function getStageDefinition(stageDays: EbbinghausStageDays): EbbinghausStageDefinition {
  return (
    EBBINGHAUS_STAGES.find((stage) => stage.stageDays === stageDays) ?? EBBINGHAUS_STAGES[0]
  );
}

export function buildTodayEbbinghausReviewPlan(
  input: BuildEbbinghausPlanInput
): EbbinghausReviewPlan {
  const nowMs = input.nowMs ?? Date.now();
  const dateKey = formatLocalDateKey(nowMs);
  const endOfTodayMs = (() => {
    const d = new Date(nowMs);
    d.setHours(23, 59, 59, 999);
    return d.getTime();
  })();

  const stageCounters: Record<
    EbbinghausStageDays,
    { vocab: number; mistake: number; unit: number }
  > = {
    1: { vocab: 0, mistake: 0, unit: 0 },
    3: { vocab: 0, mistake: 0, unit: 0 },
    7: { vocab: 0, mistake: 0, unit: 0 },
    15: { vocab: 0, mistake: 0, unit: 0 },
    30: { vocab: 0, mistake: 0, unit: 0 },
  };

  // 1. Vocabulary Ebbinghaus analysis
  const vocabWordMap = new Map(input.vocabulary.map((w) => [w.id, w]));
  const dueVocabEntries: Array<{
    word: VocabularyWord;
    record: VocabProgressRecord;
    stageDays: EbbinghausStageDays;
    retentionPct: number;
    overdueDays: number;
  }> = [];

  for (const record of Object.values(input.vocabProgress)) {
    const word = vocabWordMap.get(record.wordId);
    if (!word) continue;
    const isDueToday = record.nextReviewAt <= endOfTodayMs;
    if (!isDueToday) continue;

    const elapsedDays = Math.max(0.2, (nowMs - record.lastReviewedAt) / DAY_MS);
    const overdueDays = Math.max(0, (nowMs - record.nextReviewAt) / DAY_MS);
    const stageDays = matchEbbinghausStageDays(elapsedDays, record.intervalDays);
    const errorPenalty =
      record.reviewCount > 0 ? Math.min(0.35, (record.wrongCount / record.reviewCount) * 0.4) : 0;
    const retentionPct = computeEbbinghausRetentionPct(elapsedDays, stageDays, errorPenalty);

    stageCounters[stageDays].vocab += 1;
    dueVocabEntries.push({
      word,
      record,
      stageDays,
      retentionPct,
      overdueDays,
    });
  }

  dueVocabEntries.sort((a, b) => {
    if (a.retentionPct !== b.retentionPct) return a.retentionPct - b.retentionPct;
    return b.overdueDays - a.overdueDays;
  });

  const currentBookWords = input.vocabulary.filter((w) => w.bookId === input.currentBookId);
  const learnedVocabCount = Object.keys(input.vocabProgress).length;

  let vocabTask: EbbinghausReviewTask;
  if (dueVocabEntries.length > 0) {
    const topStage = dueVocabEntries[0].stageDays;
    const stageDef = getStageDefinition(topStage);
    const avgRetention = Math.round(
      dueVocabEntries.reduce((sum, item) => sum + item.retentionPct, 0) / dueVocabEntries.length
    );
    const urgentCount = dueVocabEntries.filter((e) => e.retentionPct <= 50).length;
    vocabTask = {
      id: 'ebbinghaus-vocab-review',
      kind: 'vocab_review',
      title: '单词回顾',
      subtitle: `今日有 ${dueVocabEntries.length} 个到期词待复习`,
      stageDays: topStage,
      stageLabel: `${stageDef.shortLabel} · ${stageDef.phaseLabel}`,
      itemCount: dueVocabEntries.length,
      estimatedMinutes: Math.max(4, Math.min(20, Math.ceil(dueVocabEntries.length * 0.6))),
      retentionPct: avgRetention,
      urgency: urgentCount > 0 || avgRetention <= 55 ? 'high' : 'medium',
      hasDueItems: true,
      actionLabel: '去复习单词',
      targetSection: 'vocabulary',
      previewItems: dueVocabEntries.slice(0, 4).map((item) => ({
        id: item.word.id,
        primary: item.word.word,
        secondary: `${item.word.meaningZh} · ${getStageDefinition(item.stageDays).shortLabel}`,
        stageDays: item.stageDays,
        retentionPct: item.retentionPct,
      })),
      reasonZh: `按 1/3/7/15/30 天记忆节点筛选，优先提取保留率较低的 ${Math.min(
        dueVocabEntries.length,
        15
      )} 个核心词。`,
    };
  } else {
    const starterWords = (currentBookWords.length > 0 ? currentBookWords : input.vocabulary).slice(
      0,
      4
    );
    vocabTask = {
      id: 'ebbinghaus-vocab-review',
      kind: 'vocab_review',
      title: '单词回顾',
      subtitle:
        learnedVocabCount > 0
          ? `已学 ${learnedVocabCount} 词，今日暂未到期，可提前巩固`
          : '建立第 1 天词汇记忆锚点（建议先学 10 词）',
      stageDays: 1,
      stageLabel: '第1天 · 记忆锚点建立',
      itemCount: learnedVocabCount > 0 ? Math.min(10, learnedVocabCount) : Math.min(10, starterWords.length || 10),
      estimatedMinutes: 6,
      retentionPct: learnedVocabCount > 0 ? 84 : 34,
      urgency: learnedVocabCount > 0 ? 'low' : 'medium',
      hasDueItems: learnedVocabCount === 0,
      actionLabel: learnedVocabCount > 0 ? '提前抽查单词' : '开始首轮背词',
      targetSection: 'vocabulary',
      previewItems: starterWords.map((word) => ({
        id: word.id,
        primary: word.word,
        secondary: word.meaningZh,
        stageDays: 1,
        retentionPct: learnedVocabCount > 0 ? 84 : 34,
      })),
      reasonZh:
        learnedVocabCount > 0
          ? '当前已学词汇尚未跌破遗忘阈值，可抽查巩固或开启下一批新词。'
          : '完成首轮闪卡与拼写后，系统将自动按第 1/3/7/15/30 天推送到期复习。',
    };
  }

  // 2. Old mistakes Ebbinghaus re-practice analysis
  const activeMistakes = input.mistakes.filter((m) => !m.mastered);
  const mistakeEntries = activeMistakes.map((mistake) => {
    const elapsedDays = Math.max(0.15, (nowMs - mistake.lastWrongAt) / DAY_MS);
    const stageDays = matchEbbinghausStageDays(elapsedDays);
    const wrongPenalty = Math.min(0.35, Math.max(0, mistake.wrongCount - 1) * 0.12);
    const retentionPct = computeEbbinghausRetentionPct(elapsedDays, stageDays, wrongPenalty);
    stageCounters[stageDays].mistake += 1;
    return {
      mistake,
      elapsedDays,
      stageDays,
      retentionPct,
    };
  });

  mistakeEntries.sort((a, b) => {
    if (a.retentionPct !== b.retentionPct) return a.retentionPct - b.retentionPct;
    return b.mistake.wrongCount - a.mistake.wrongCount;
  });

  let mistakeTask: EbbinghausReviewTask;
  if (mistakeEntries.length > 0) {
    const topEntry = mistakeEntries[0];
    const stageDef = getStageDefinition(topEntry.stageDays);
    const avgRetention = Math.round(
      mistakeEntries.reduce((sum, item) => sum + item.retentionPct, 0) / mistakeEntries.length
    );
    const repeatedCount = mistakeEntries.filter((e) => e.mistake.wrongCount >= 2).length;
    mistakeTask = {
      id: 'ebbinghaus-mistake-repractice',
      kind: 'mistake_repractice',
      title: '旧错题重练',
      subtitle: `待攻克 ${mistakeEntries.length} 道错题${
        repeatedCount > 0 ? `（含 ${repeatedCount} 道高频易错）` : ''
      }`,
      stageDays: topEntry.stageDays,
      stageLabel: `${stageDef.shortLabel} · 错题抗遗忘重练`,
      itemCount: mistakeEntries.length,
      estimatedMinutes: Math.max(5, Math.min(20, mistakeEntries.length * 2)),
      retentionPct: avgRetention,
      urgency: repeatedCount > 0 || avgRetention <= 58 ? 'high' : 'medium',
      hasDueItems: true,
      actionLabel: '去重练错题',
      targetSection: 'mistakes',
      previewItems: mistakeEntries.slice(0, 4).map((entry) => ({
        id: entry.mistake.id,
        primary: entry.mistake.knowledgeLabel,
        secondary: `${formatElapsedDaysZh(entry.elapsedDays)} · 错${entry.mistake.wrongCount}次`,
        stageDays: entry.stageDays,
        retentionPct: entry.retentionPct,
      })),
      reasonZh: '错题在首次出错后第 1、3、7 天最易再次选错，重做通过后可显著降低中考失分率。',
    };
  } else {
    mistakeTask = {
      id: 'ebbinghaus-mistake-repractice',
      kind: 'mistake_repractice',
      title: '旧错题重练',
      subtitle: '当前无积压未订正错题，建议做 1 组诊断测验查漏补缺',
      stageDays: 3,
      stageLabel: '第3天 · 薄弱点排查',
      itemCount: 0,
      estimatedMinutes: 8,
      retentionPct: 92,
      urgency: 'low',
      hasDueItems: false,
      actionLabel: '前往错题本',
      targetSection: 'mistakes',
      previewItems: [],
      reasonZh: '练习与测验中答错的题目会自动进入艾宾浩斯错题回炉队列。',
    };
  }

  // 3. Unit & grammar spaced consolidation analysis
  const unitMap = new Map(input.units.map((u) => [u.id, u]));
  const dueUnitEntries: Array<{
    unit: CurriculumUnit;
    progress: UnitProgressState;
    elapsedDays: number;
    stageDays: EbbinghausStageDays;
    retentionPct: number;
  }> = [];

  for (const progress of Object.values(input.unitProgress)) {
    if (progress.status === 'not_started') continue;
    const unit = unitMap.get(progress.unitId);
    if (!unit) continue;
    const elapsedDays = Math.max(0.2, (nowMs - progress.updatedAt) / DAY_MS);
    const shouldReview = progress.status === 'needs_review' || elapsedDays >= 1;
    if (!shouldReview) continue;

    const stageDays = matchEbbinghausStageDays(elapsedDays);
    const penalty = progress.status === 'needs_review' ? 0.28 : 0;
    const retentionPct = computeEbbinghausRetentionPct(elapsedDays, stageDays, penalty);
    stageCounters[stageDays].unit += 1;
    dueUnitEntries.push({
      unit,
      progress,
      elapsedDays,
      stageDays,
      retentionPct,
    });
  }

  dueUnitEntries.sort((a, b) => a.retentionPct - b.retentionPct);

  const fallbackUnit =
    input.units.find(
      (u) =>
        u.bookId === input.currentBookId &&
        input.unitProgress[u.id]?.status !== 'completed'
    ) ??
    input.units.find((u) => u.bookId === input.currentBookId) ??
    input.units[0];

  const uncompletedGrammar = input.grammar.find(
    (g) => !input.completedGrammarIds.includes(g.id)
  );

  let unitTask: EbbinghausReviewTask;
  if (dueUnitEntries.length > 0) {
    const topUnit = dueUnitEntries[0];
    const stageDef = getStageDefinition(topUnit.stageDays);
    const avgRetention = Math.round(
      dueUnitEntries.reduce((sum, item) => sum + item.retentionPct, 0) / dueUnitEntries.length
    );
    unitTask = {
      id: 'ebbinghaus-unit-consolidation',
      kind: 'unit_consolidation',
      title: '已学单元与考点回看',
      subtitle: `${dueUnitEntries.length} 个已学单元进入间隔巩固节点`,
      stageDays: topUnit.stageDays,
      stageLabel: `${stageDef.shortLabel} · 单元知识复盘`,
      itemCount: dueUnitEntries.length,
      estimatedMinutes: Math.max(6, Math.min(18, dueUnitEntries.length * 5)),
      retentionPct: avgRetention,
      urgency: topUnit.progress.status === 'needs_review' || avgRetention <= 60 ? 'high' : 'medium',
      hasDueItems: true,
      actionLabel: `回看 ${topUnit.unit.unitNumber}`,
      targetSection: 'curriculum',
      targetUnitId: topUnit.unit.id,
      previewItems: dueUnitEntries.slice(0, 3).map((entry) => ({
        id: entry.unit.id,
        primary: `${entry.unit.unitNumber} ${entry.unit.title}`,
        secondary: `${formatElapsedDaysZh(entry.elapsedDays)} · ${entry.unit.themeZh}`,
        stageDays: entry.stageDays,
        retentionPct: entry.retentionPct,
      })),
      reasonZh: '结合课文核心句型与语法焦点做 5 分钟快速复盘，巩固单元整体语境。',
    };
  } else {
    unitTask = {
      id: 'ebbinghaus-unit-consolidation',
      kind: 'unit_consolidation',
      title: '同步单元与语法预巩固',
      subtitle: fallbackUnit
        ? `当前册次建议推进 ${fallbackUnit.unitNumber}《${fallbackUnit.title}》`
        : '进入同步教材单元开启学习与间隔回顾',
      stageDays: 7,
      stageLabel: '第7天 · 语法句型循环',
      itemCount: fallbackUnit ? 1 : 0,
      estimatedMinutes: 8,
      retentionPct: 72,
      urgency: 'low',
      hasDueItems: false,
      actionLabel: fallbackUnit ? `打开 ${fallbackUnit.unitNumber}` : '进入同步教材',
      targetSection: fallbackUnit ? 'curriculum' : 'grammar',
      targetUnitId: fallbackUnit?.id,
      previewItems: [
        ...(fallbackUnit
          ? [
              {
                id: fallbackUnit.id,
                primary: `${fallbackUnit.unitNumber} ${fallbackUnit.title}`,
                secondary: fallbackUnit.themeZh,
                stageDays: 1 as EbbinghausStageDays,
                retentionPct: 72,
              },
            ]
          : []),
        ...(uncompletedGrammar
          ? [
              {
                id: uncompletedGrammar.id,
                primary: uncompletedGrammar.title,
                secondary: `${uncompletedGrammar.category} · 推荐串联复习`,
                stageDays: 7 as EbbinghausStageDays,
                retentionPct: 68,
              },
            ]
          : []),
      ],
      reasonZh: '完成单元任务后，系统会自动在 1/3/7/15/30 天节点提醒二次复盘。',
    };
  }

  const tasks: EbbinghausReviewTask[] = [vocabTask, mistakeTask, unitTask];
  const stageBuckets: EbbinghausStageBucket[] = EBBINGHAUS_STAGES.map((stage) => {
    const counts = stageCounters[stage.stageDays];
    return {
      stageDays: stage.stageDays,
      shortLabel: stage.shortLabel,
      phaseLabel: stage.phaseLabel,
      curveRetentionPct: stage.curveRetentionPct,
      vocabCount: counts.vocab,
      mistakeCount: counts.mistake,
      unitCount: counts.unit,
      totalCount: counts.vocab + counts.mistake + counts.unit,
    };
  });

  const totalDueItems =
    dueVocabEntries.length + mistakeEntries.length + dueUnitEntries.length;
  const dueTasks = tasks.filter((t) => t.hasDueItems);
  const averageRetentionPct = Math.round(
    tasks.reduce((sum, t) => sum + t.retentionPct, 0) / tasks.length
  );
  const estimatedTotalMinutes = tasks
    .filter((t) => t.hasDueItems || t.kind === 'vocab_review')
    .reduce((sum, t) => sum + t.estimatedMinutes, 0);

  return {
    dateKey,
    totalDueItems,
    dueTaskCount: dueTasks.length,
    estimatedTotalMinutes,
    averageRetentionPct,
    tasks,
    stageBuckets,
  };
}

export function createDefaultEbbinghausReminderState(
  nowMs: number = Date.now()
): EbbinghausReminderState {
  return {
    version: 1,
    enabled: true,
    completedTaskIdsByDate: {},
    snoozedTaskIdsByDate: {},
    collapsedBannerDate: null,
    lastUpdatedAt: nowMs,
  };
}

function pruneDateRecord(
  record: Record<string, string[]>,
  maxKeys = 14
): Record<string, string[]> {
  const keys = Object.keys(record).sort().slice(-maxKeys);
  const pruned: Record<string, string[]> = {};
  for (const key of keys) {
    const items = record[key];
    if (Array.isArray(items) && items.length > 0) {
      pruned[key] = Array.from(new Set(items.filter((v) => typeof v === 'string')));
    }
  }
  return pruned;
}

function resolveBrowserStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadEbbinghausReminderState(
  storage?: StorageLike | null,
  nowMs: number = Date.now()
): EbbinghausReminderState {
  const fallback = createDefaultEbbinghausReminderState(nowMs);
  const store = resolveBrowserStorage(storage);
  if (!store) return fallback;
  try {
    const raw = store.getItem(EBBINGHAUS_REMINDER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<EbbinghausReminderState>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      version: 1,
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      completedTaskIdsByDate:
        parsed.completedTaskIdsByDate && typeof parsed.completedTaskIdsByDate === 'object'
          ? pruneDateRecord(parsed.completedTaskIdsByDate)
          : {},
      snoozedTaskIdsByDate:
        parsed.snoozedTaskIdsByDate && typeof parsed.snoozedTaskIdsByDate === 'object'
          ? pruneDateRecord(parsed.snoozedTaskIdsByDate)
          : {},
      collapsedBannerDate:
        typeof parsed.collapsedBannerDate === 'string' ? parsed.collapsedBannerDate : null,
      lastUpdatedAt:
        typeof parsed.lastUpdatedAt === 'number' ? parsed.lastUpdatedAt : nowMs,
    };
  } catch {
    return fallback;
  }
}

export function saveEbbinghausReminderState(
  state: EbbinghausReminderState,
  storage?: StorageLike | null
): boolean {
  const store = resolveBrowserStorage(storage);
  if (!store) return false;
  try {
    const normalized: EbbinghausReminderState = {
      version: 1,
      enabled: state.enabled,
      completedTaskIdsByDate: pruneDateRecord(state.completedTaskIdsByDate),
      snoozedTaskIdsByDate: pruneDateRecord(state.snoozedTaskIdsByDate),
      collapsedBannerDate: state.collapsedBannerDate,
      lastUpdatedAt: state.lastUpdatedAt,
    };
    store.setItem(EBBINGHAUS_REMINDER_STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function toggleEbbinghausReminderEnabled(
  state: EbbinghausReminderState,
  nowMs: number = Date.now()
): EbbinghausReminderState {
  return {
    ...state,
    enabled: !state.enabled,
    lastUpdatedAt: nowMs,
  };
}

export function toggleEbbinghausTaskCompleted(
  state: EbbinghausReminderState,
  dateKey: string,
  taskId: string,
  nowMs: number = Date.now()
): EbbinghausReminderState {
  const currentCompleted = state.completedTaskIdsByDate[dateKey] ?? [];
  const isAlreadyCompleted = currentCompleted.includes(taskId);
  const nextCompleted = isAlreadyCompleted
    ? currentCompleted.filter((id) => id !== taskId)
    : [...currentCompleted, taskId];

  const currentSnoozed = state.snoozedTaskIdsByDate[dateKey] ?? [];
  const nextSnoozed = isAlreadyCompleted
    ? currentSnoozed
    : currentSnoozed.filter((id) => id !== taskId);

  return {
    ...state,
    completedTaskIdsByDate: pruneDateRecord({
      ...state.completedTaskIdsByDate,
      [dateKey]: nextCompleted,
    }),
    snoozedTaskIdsByDate: pruneDateRecord({
      ...state.snoozedTaskIdsByDate,
      [dateKey]: nextSnoozed,
    }),
    lastUpdatedAt: nowMs,
  };
}

export function toggleEbbinghausTaskSnoozed(
  state: EbbinghausReminderState,
  dateKey: string,
  taskId: string,
  nowMs: number = Date.now()
): EbbinghausReminderState {
  const currentSnoozed = state.snoozedTaskIdsByDate[dateKey] ?? [];
  const isAlreadySnoozed = currentSnoozed.includes(taskId);
  const nextSnoozed = isAlreadySnoozed
    ? currentSnoozed.filter((id) => id !== taskId)
    : [...currentSnoozed, taskId];

  const currentCompleted = state.completedTaskIdsByDate[dateKey] ?? [];
  const nextCompleted = isAlreadySnoozed
    ? currentCompleted
    : currentCompleted.filter((id) => id !== taskId);

  return {
    ...state,
    snoozedTaskIdsByDate: pruneDateRecord({
      ...state.snoozedTaskIdsByDate,
      [dateKey]: nextSnoozed,
    }),
    completedTaskIdsByDate: pruneDateRecord({
      ...state.completedTaskIdsByDate,
      [dateKey]: nextCompleted,
    }),
    lastUpdatedAt: nowMs,
  };
}

export function setEbbinghausCollapsedForDate(
  state: EbbinghausReminderState,
  dateKey: string,
  collapsed: boolean,
  nowMs: number = Date.now()
): EbbinghausReminderState {
  return {
    ...state,
    collapsedBannerDate: collapsed ? dateKey : null,
    lastUpdatedAt: nowMs,
  };
}

export function resetTodayEbbinghausStatuses(
  state: EbbinghausReminderState,
  dateKey: string,
  nowMs: number = Date.now()
): EbbinghausReminderState {
  const nextCompleted = { ...state.completedTaskIdsByDate };
  const nextSnoozed = { ...state.snoozedTaskIdsByDate };
  delete nextCompleted[dateKey];
  delete nextSnoozed[dateKey];
  return {
    ...state,
    completedTaskIdsByDate: nextCompleted,
    snoozedTaskIdsByDate: nextSnoozed,
    collapsedBannerDate: state.collapsedBannerDate === dateKey ? null : state.collapsedBannerDate,
    lastUpdatedAt: nowMs,
  };
}
