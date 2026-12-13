import type {
  CoreModuleId,
  ILearningProgressService,
  IStorageDriver,
  ITextbookDatabaseProvider,
  KnowledgeDimensionStats,
  KnowledgeNodeRef,
  KnowledgeProgressLevel,
  KnowledgeProgressQueryOptions,
  LearningRecordEntry,
  LearningRecordQueryFilter,
  SaveLearningRecordInput,
  StudentKnowledgeProgressSummary,
} from '../contracts/modules';

const RECORDS_KEY_PREFIX = 'ems_core_learning_records_v1_';

function toDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function generateRecordId(): string {
  return `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 根据聚合历史判定知识点掌握分级（mastered / vague / not_mastered / unlearned）
 */
function resolveKnowledgeProgressLevel(params: {
  attemptCount: number;
  accuracyPct: number;
  averageScoreRatio: number;
  lastHintUsed: boolean;
  lastIsCorrect: boolean;
}): KnowledgeProgressLevel {
  if (params.attemptCount <= 0) return 'unlearned';

  if (params.accuracyPct < 50 || params.averageScoreRatio < 0.5) {
    return 'not_mastered';
  }
  if (!params.lastIsCorrect && params.accuracyPct < 70) {
    return 'not_mastered';
  }
  if (params.lastHintUsed || params.accuracyPct < 80 || params.averageScoreRatio < 0.78) {
    return 'vague';
  }
  return 'mastered';
}

/**
 * 学习进度记录保存与基于知识点维度的统计查询服务
 *
 * 设计特点：
 * 1. 按 studentId 隔离存储每位学生的学习流水；
 * 2. 支持无教材库冷启动，也支持通过 bindTextbookDatabase() 无缝对接六册教材数据库；
 * 3. 提供基于 knowledgeId 维度的多维度聚合查询接口。
 */
export class LearningProgressService implements ILearningProgressService {
  private textbookDb: ITextbookDatabaseProvider | null;

  constructor(
    private readonly storage: IStorageDriver,
    textbookDb: ITextbookDatabaseProvider | null = null,
  ) {
    this.textbookDb = textbookDb;
  }

  bindTextbookDatabase(provider: ITextbookDatabaseProvider | null): void {
    this.textbookDb = provider;
  }

  private getRecordsKey(studentId: string): string {
    return `${RECORDS_KEY_PREFIX}${studentId}`;
  }

  private async loadStudentRecords(studentId: string): Promise<LearningRecordEntry[]> {
    const cleanId = studentId.trim();
    if (!cleanId) {
      throw new Error('缺少有效的 studentId 参数。');
    }
    const list = await this.storage.getItem<LearningRecordEntry[]>(this.getRecordsKey(cleanId));
    return Array.isArray(list) ? list : [];
  }

  private normalizeInput(input: SaveLearningRecordInput): LearningRecordEntry {
    const studentId = input.studentId.trim();
    const knowledgeId = input.knowledgeId.trim();
    if (!studentId) throw new Error('保存学习记录失败：缺少 studentId。');
    if (!knowledgeId) throw new Error('保存学习记录失败：缺少 knowledgeId。');

    const timestamp = input.timestamp ?? Date.now();
    const durationSeconds = Math.max(0, Math.round(Number(input.durationSeconds) || 0));
    const scoreRatio =
      typeof input.scoreRatio === 'number' && Number.isFinite(input.scoreRatio)
        ? Math.max(0, Math.min(1, input.scoreRatio))
        : input.isCorrect === undefined
          ? 1
          : input.isCorrect
            ? 1
            : 0;

    return {
      ...input,
      studentId,
      knowledgeId,
      knowledgeLabel: input.knowledgeLabel?.trim() || knowledgeId,
      durationSeconds,
      scoreRatio,
      isCorrect: input.isCorrect ?? scoreRatio >= 0.6,
      hintUsed: Boolean(input.hintUsed),
      recordId: generateRecordId(),
      timestamp,
      dateKey: toDateKey(timestamp),
    };
  }

  async saveRecord(input: SaveLearningRecordInput): Promise<LearningRecordEntry> {
    const entry = this.normalizeInput(input);
    const existing = await this.loadStudentRecords(entry.studentId);
    const updated = [entry, ...existing];
    await this.storage.setItem(this.getRecordsKey(entry.studentId), updated);
    return entry;
  }

  async saveRecordsBatch(inputs: SaveLearningRecordInput[]): Promise<LearningRecordEntry[]> {
    if (inputs.length === 0) return [];
    const grouped = new Map<string, LearningRecordEntry[]>();
    const created: LearningRecordEntry[] = [];

    for (const raw of inputs) {
      const entry = this.normalizeInput(raw);
      created.push(entry);
      const bucket = grouped.get(entry.studentId) ?? [];
      bucket.push(entry);
      grouped.set(entry.studentId, bucket);
    }

    for (const [studentId, entries] of grouped.entries()) {
      const existing = await this.loadStudentRecords(studentId);
      await this.storage.setItem(this.getRecordsKey(studentId), [...entries.reverse(), ...existing]);
    }

    return created;
  }

  async queryRecords(
    studentId: string,
    filter: LearningRecordQueryFilter = {},
  ): Promise<LearningRecordEntry[]> {
    const records = await this.loadStudentRecords(studentId);
    const filtered = records.filter((rec) => {
      if (filter.moduleId && rec.moduleId !== filter.moduleId) return false;
      if (filter.bookId && rec.bookId !== filter.bookId) return false;
      if (filter.unitId && rec.unitId !== filter.unitId) return false;
      if (filter.knowledgeId && rec.knowledgeId !== filter.knowledgeId) return false;
      if (filter.fromTimestamp !== undefined && rec.timestamp < filter.fromTimestamp) return false;
      if (filter.toTimestamp !== undefined && rec.timestamp > filter.toTimestamp) return false;
      return true;
    });

    filtered.sort((a, b) => b.timestamp - a.timestamp);
    if (filter.limit !== undefined && filter.limit > 0) {
      return filtered.slice(0, filter.limit);
    }
    return filtered;
  }

  async queryProgressByKnowledge(
    studentId: string,
    options: KnowledgeProgressQueryOptions = {},
  ): Promise<StudentKnowledgeProgressSummary> {
    const now = Date.now();
    const records = await this.loadStudentRecords(studentId);
    const includeUnlearned = options.includeUnlearnedFromCatalog ?? true;

    // 1. 若已挂载六册教材数据库，提取作用域内的标准知识点目录
    const catalogMap = new Map<string, KnowledgeNodeRef>();
    if (this.textbookDb) {
      const nodes = await this.textbookDb.listKnowledgeNodes({
        bookId: options.bookId,
        unitId: options.unitId,
        moduleId: options.moduleId,
      });
      for (const n of nodes) {
        catalogMap.set(n.knowledgeId, n);
      }
    }

    const knowledgeIdFilterSet =
      options.knowledgeIds && options.knowledgeIds.length > 0
        ? new Set(options.knowledgeIds)
        : null;

    // 2. 按 knowledgeId 聚合学习记录
    interface Aggregator {
      knowledgeId: string;
      knowledgeLabel: string;
      moduleId: CoreModuleId;
      bookId?: string;
      unitId?: string;
      attemptCount: number;
      correctCount: number;
      wrongCount: number;
      scoreRatioSum: number;
      totalDurationSeconds: number;
      lastPracticedAt: number;
      lastHintUsed: boolean;
      lastIsCorrect: boolean;
    }

    const aggMap = new Map<string, Aggregator>();

    // 若从教材库初始化，先放入全部未学习节点（保证后期对接六册教材时可直接统计未学覆盖率）
    if (includeUnlearned) {
      for (const node of catalogMap.values()) {
        if (knowledgeIdFilterSet && !knowledgeIdFilterSet.has(node.knowledgeId)) continue;
        aggMap.set(node.knowledgeId, {
          knowledgeId: node.knowledgeId,
          knowledgeLabel: node.label,
          moduleId: node.moduleId,
          bookId: node.bookId,
          unitId: node.unitId,
          attemptCount: 0,
          correctCount: 0,
          wrongCount: 0,
          scoreRatioSum: 0,
          totalDurationSeconds: 0,
          lastPracticedAt: 0,
          lastHintUsed: false,
          lastIsCorrect: false,
        });
      }
    }

    // 3. 将真实学习流水合入聚合器
    for (const rec of records) {
      const catNode = catalogMap.get(rec.knowledgeId);
      const effectiveBookId = rec.bookId ?? catNode?.bookId;
      const effectiveUnitId = rec.unitId ?? catNode?.unitId;
      const effectiveModuleId = catNode?.moduleId ?? rec.moduleId;

      if (options.bookId && effectiveBookId !== options.bookId) continue;
      if (options.unitId && effectiveUnitId !== options.unitId) continue;
      if (
        options.moduleId &&
        rec.moduleId !== options.moduleId &&
        catNode?.moduleId !== options.moduleId
      ) {
        continue;
      }
      if (knowledgeIdFilterSet && !knowledgeIdFilterSet.has(rec.knowledgeId)) continue;

      const prev = aggMap.get(rec.knowledgeId) ?? {
        knowledgeId: rec.knowledgeId,
        knowledgeLabel: catNode?.label || rec.knowledgeLabel || rec.knowledgeId,
        moduleId: effectiveModuleId,
        bookId: effectiveBookId,
        unitId: effectiveUnitId,
        attemptCount: 0,
        correctCount: 0,
        wrongCount: 0,
        scoreRatioSum: 0,
        totalDurationSeconds: 0,
        lastPracticedAt: 0,
        lastHintUsed: false,
        lastIsCorrect: false,
      };

      const isLatest = prev.attemptCount === 0 || rec.timestamp > prev.lastPracticedAt;
      const isOk = Boolean(rec.isCorrect);
      const ratio = rec.scoreRatio ?? (isOk ? 1 : 0);

      aggMap.set(rec.knowledgeId, {
        ...prev,
        knowledgeLabel: catNode?.label || prev.knowledgeLabel,
        bookId: prev.bookId ?? effectiveBookId,
        unitId: prev.unitId ?? effectiveUnitId,
        attemptCount: prev.attemptCount + 1,
        correctCount: prev.correctCount + (isOk ? 1 : 0),
        wrongCount: prev.wrongCount + (isOk ? 0 : 1),
        scoreRatioSum: prev.scoreRatioSum + ratio,
        totalDurationSeconds: prev.totalDurationSeconds + rec.durationSeconds,
        lastPracticedAt: Math.max(prev.lastPracticedAt, rec.timestamp),
        lastHintUsed: isLatest ? Boolean(rec.hintUsed) : prev.lastHintUsed,
        lastIsCorrect: isLatest ? isOk : prev.lastIsCorrect,
      });
    }

    // 4. 计算知识点维度最终统计项并汇总
    let masteredCount = 0;
    let vagueCount = 0;
    let notMasteredCount = 0;
    let unlearnedCount = 0;
    let practicedKnowledgeCount = 0;
    let totalCorrect = 0;
    let totalAttempts = 0;
    let totalDurationSec = 0;

    const allItems: KnowledgeDimensionStats[] = [];

    for (const agg of aggMap.values()) {
      const accuracyPct =
        agg.attemptCount > 0 ? Math.round((agg.correctCount / agg.attemptCount) * 100) : 0;
      const averageScoreRatio =
        agg.attemptCount > 0 ? Number((agg.scoreRatioSum / agg.attemptCount).toFixed(2)) : 0;

      const progressLevel = resolveKnowledgeProgressLevel({
        attemptCount: agg.attemptCount,
        accuracyPct,
        averageScoreRatio,
        lastHintUsed: agg.lastHintUsed,
        lastIsCorrect: agg.lastIsCorrect,
      });

      if (agg.attemptCount > 0) {
        practicedKnowledgeCount += 1;
        totalCorrect += agg.correctCount;
        totalAttempts += agg.attemptCount;
        totalDurationSec += agg.totalDurationSeconds;
      }

      if (progressLevel === 'mastered') masteredCount += 1;
      else if (progressLevel === 'vague') vagueCount += 1;
      else if (progressLevel === 'not_mastered') notMasteredCount += 1;
      else unlearnedCount += 1;

      if (
        options.progressLevels &&
        options.progressLevels.length > 0 &&
        !options.progressLevels.includes(progressLevel)
      ) {
        continue;
      }

      allItems.push({
        knowledgeId: agg.knowledgeId,
        knowledgeLabel: agg.knowledgeLabel,
        moduleId: agg.moduleId,
        bookId: agg.bookId,
        unitId: agg.unitId,
        attemptCount: agg.attemptCount,
        correctCount: agg.correctCount,
        wrongCount: agg.wrongCount,
        accuracyPct,
        averageScoreRatio,
        totalDurationSeconds: agg.totalDurationSeconds,
        lastPracticedAt: agg.lastPracticedAt > 0 ? agg.lastPracticedAt : null,
        progressLevel,
      });
    }

    // 5. 排序输出
    const sortBy = options.sortBy ?? 'accuracy_asc';
    allItems.sort((a, b) => {
      if (sortBy === 'accuracy_asc') return a.accuracyPct - b.accuracyPct;
      if (sortBy === 'accuracy_desc') return b.accuracyPct - a.accuracyPct;
      if (sortBy === 'attempts_desc') return b.attemptCount - a.attemptCount;
      return (b.lastPracticedAt ?? 0) - (a.lastPracticedAt ?? 0);
    });

    return {
      studentId,
      generatedAt: now,
      totalKnowledgeCount: aggMap.size,
      practicedKnowledgeCount,
      masteredCount,
      vagueCount,
      notMasteredCount,
      unlearnedCount,
      overallAccuracyPct:
        totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0,
      totalStudyMinutes: Math.round(totalDurationSec / 60),
      items: allItems,
    };
  }
}
