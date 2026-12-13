/**
 * 初中英语智能学习与中考复习系统 — 后端业务逻辑层 RESTful API 路由（/api/v1/*）
 *
 * 架构特性：
 * - 前后端严格分离：所有题库检索、智能推题、即时判分、错题收集、进度追踪与中考复习计划均由本层提供标准 JSON API；
 * - 存储驱动解耦：默认采用受限目录 JSON 文件持久化（JsonFileStorageDriver），单测或无盘环境可无缝切换 InMemoryStorageDriver；
 * - 零硬编码教材：支持通过 POST /api/v1/knowledge-points/import 与 POST /api/v1/questions/import 运行时热加载教材包。
 */

import express, { type Request, type Response, type Router } from 'express';
import fs from 'fs';
import path from 'path';
import type {
  CoreModuleId,
  IStorageDriver,
  KnowledgeDimensionStats,
  TextbookUnitMeta,
  TextbookVolumeMeta,
} from '../contracts/modules';
import { SYSTEM_ARCHITECTURE_BLUEPRINT } from '../architecture/blueprintSpec';
import { InMemoryQuestionBankProvider } from '../practice/practiceEngine';
import type { ExerciseAnswerValue, ExerciseDifficulty, PracticeExercise } from '../practice/types';
import { recommendNextQuestions } from '../recommendation/questionRecommender';
import type { UnitCompletionStatus, UnitProgressSchemaRecord } from '../schemas/databaseSchema';
import { InMemoryStorageDriver } from '../storage/storageDrivers';
import { createEnglishLearningCore } from '../systemFacade';
import { generateZhongkaoReviewPlan } from '../zhongkao/reviewAlgorithm';
import {
  DynamicCatalogDatabaseProvider,
  INITIAL_SEED_PACK,
  type DynamicCurriculumPack,
  type EnrichedKnowledgeNode,
} from './coreSeedCatalog';

const SAFE_ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
const VALID_MODULES: ReadonlySet<CoreModuleId> = new Set([
  'vocabulary',
  'grammar',
  'pronunciation',
  'listening',
  'speaking',
  'reading',
  'writing',
  'quiz',
  'mistakes',
]);
const VALID_DIFFICULTIES: ReadonlySet<ExerciseDifficulty> = new Set([
  'basic',
  'intermediate',
  'advanced',
  'zhongkao',
]);
const VALID_UNIT_STATUSES: ReadonlySet<UnitCompletionStatus> = new Set([
  'not_started',
  'in_progress',
  'completed',
  'mastered',
]);

const CUSTOM_PACKS_STORAGE_KEY = 'ems_v1_dynamic_imported_packs';
const UNIT_PROGRESS_KEY_PREFIX = 'ems_v1_unit_progress_';

function isSafeId(val: unknown): val is string {
  return typeof val === 'string' && SAFE_ID_RE.test(val.trim());
}

function parseOptionalModule(raw: unknown): CoreModuleId | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const clean = raw.trim() as CoreModuleId;
  return VALID_MODULES.has(clean) ? clean : undefined;
}

function parseOptionalDifficulty(raw: unknown): ExerciseDifficulty | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const clean = raw.trim() as ExerciseDifficulty;
  return VALID_DIFFICULTIES.has(clean) ? clean : undefined;
}

/**
 * 服务端受限目录 JSON 文件持久化存储驱动
 * 文件路径严格限定在构造时指定的 baseDir 内，永不接受外部输入拼装路径。
 */
export class JsonFileStorageDriver implements IStorageDriver {
  private readonly filePath: string;
  private cache: Record<string, unknown>;

  constructor(baseDir: string, fileName = 'core-learning-store.json') {
    const safeName = path.basename(fileName);
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(resolvedBase, safeName);
    if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
      throw new Error('Invalid storage path outside base directory.');
    }
    this.filePath = resolvedTarget;
    this.cache = this.loadFromDisk();
  }

  private loadFromDisk(): Record<string, unknown> {
    try {
      if (!fs.existsSync(this.filePath)) return {};
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private persistToDisk(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.cache, null, 2), 'utf-8');
  }

  getItem<T>(key: string): T | null {
    if (!Object.prototype.hasOwnProperty.call(this.cache, key)) return null;
    return JSON.parse(JSON.stringify(this.cache[key])) as T;
  }

  setItem<T>(key: string, value: T): void {
    this.cache[key] = JSON.parse(JSON.stringify(value));
    this.persistToDisk();
  }

  removeItem(key: string): void {
    delete this.cache[key];
    this.persistToDisk();
  }
}

export interface CoreApiServerOptions {
  storage?: IStorageDriver;
  dataDir?: string;
  initialPack?: DynamicCurriculumPack;
}

export interface StudentProgressDashboardSnapshot {
  studentId: string;
  generatedAt: number;
  summary: {
    totalKnowledgeCount: number;
    practicedKnowledgeCount: number;
    masteredCount: number;
    vagueCount: number;
    notMasteredCount: number;
    unlearnedCount: number;
    overallAccuracyPct: number;
    totalStudyMinutes: number;
    activeMistakeCount: number;
    totalQuestionCount: number;
    mountedVolumesCount: number;
    mountedUnitsCount: number;
  };
  byModule: Array<{
    moduleId: CoreModuleId;
    totalCount: number;
    masteredCount: number;
    practicedCount: number;
    accuracyPct: number;
  }>;
  unitStatuses: Array<{
    unitId: string;
    bookId: string;
    unitNumber: string;
    title: string;
    status: UnitCompletionStatus;
    completionPct: number;
    practicedCount: number;
    correctCount: number;
    knowledgeCount: number;
    masteredKnowledgeCount: number;
    updatedAt: number;
  }>;
  weakKnowledgePoints: KnowledgeDimensionStats[];
}

export function createCoreApiRouter(options: CoreApiServerOptions = {}): Router {
  const router = express.Router();
  const storage: IStorageDriver =
    options.storage ??
    (options.dataDir
      ? new JsonFileStorageDriver(options.dataDir)
      : new InMemoryStorageDriver());

  const catalogProvider = new DynamicCatalogDatabaseProvider(
    options.initialPack ?? INITIAL_SEED_PACK,
  );
  const questionProvider = new InMemoryQuestionBankProvider({
    providerId: 'core_dynamic_question_bank',
    providerName: 'DynamicExtensibleQuestionBank',
    exercises: (options.initialPack ?? INITIAL_SEED_PACK).exercises,
  });

  // 恢复持久化存储中曾经动态导入过的扩展教材包
  const persistedPacks = storage.getItem<DynamicCurriculumPack[]>(CUSTOM_PACKS_STORAGE_KEY);
  if (Array.isArray(persistedPacks)) {
    for (const pack of persistedPacks) {
      catalogProvider.mergePack(pack);
      if (Array.isArray(pack.exercises) && pack.exercises.length > 0) {
        questionProvider.injectExercises(pack.exercises);
      }
    }
  }

  const core = createEnglishLearningCore({
    storage,
    textbookDatabase: catalogProvider,
    questionProviders: [questionProvider],
  });

  async function loadUnitOverrides(
    studentId: string,
  ): Promise<Record<string, UnitProgressSchemaRecord>> {
    const raw = await storage.getItem<Record<string, UnitProgressSchemaRecord>>(
      `${UNIT_PROGRESS_KEY_PREFIX}${studentId}`,
    );
    return raw && typeof raw === 'object' ? raw : {};
  }

  async function saveUnitOverride(
    studentId: string,
    record: UnitProgressSchemaRecord,
  ): Promise<UnitProgressSchemaRecord> {
    const existing = await loadUnitOverrides(studentId);
    existing[record.unit_id] = record;
    await storage.setItem(`${UNIT_PROGRESS_KEY_PREFIX}${studentId}`, existing);
    return record;
  }

  async function buildStudentDashboardSnapshot(
    studentId: string,
  ): Promise<StudentProgressDashboardSnapshot> {
    const [progressSummary, mistakeSummary, overrides] = await Promise.all([
      core.progressService.queryProgressByKnowledge(studentId, {
        includeUnlearnedFromCatalog: true,
        sortBy: 'accuracy_asc',
      }),
      core.mistakeBankService.summarizeMistakes(studentId),
      loadUnitOverrides(studentId),
    ]);

    const allExercises = questionProvider.queryExercises({});
    const volumes = catalogProvider.listVolumes();
    const units = catalogProvider.listAllUnits();

    // 按模块聚合进度
    const moduleBuckets = new Map<
      CoreModuleId,
      { total: number; mastered: number; practiced: number; correct: number; attempts: number }
    >();
    for (const item of progressSummary.items) {
      const bucket = moduleBuckets.get(item.moduleId) ?? {
        total: 0,
        mastered: 0,
        practiced: 0,
        correct: 0,
        attempts: 0,
      };
      bucket.total += 1;
      if (item.progressLevel === 'mastered') bucket.mastered += 1;
      if (item.attemptCount > 0) {
        bucket.practiced += 1;
        bucket.correct += item.correctCount;
        bucket.attempts += item.attemptCount;
      }
      moduleBuckets.set(item.moduleId, bucket);
    }

    const byModule = Array.from(moduleBuckets.entries()).map(([moduleId, b]) => ({
      moduleId,
      totalCount: b.total,
      masteredCount: b.mastered,
      practicedCount: b.practiced,
      accuracyPct: b.attempts > 0 ? Math.round((b.correct / b.attempts) * 100) : 0,
    }));

    // 聚合每个单元的完成状态（自动结合练习流水与手动状态标记）
    const statsByKnowledge = new Map(progressSummary.items.map((i) => [i.knowledgeId, i]));
    const unitStatuses = units.map((unit) => {
      const kNodes = unit.knowledgeIds;
      let practicedCount = 0;
      let correctCount = 0;
      let masteredKnowledgeCount = 0;
      let latestTs = 0;

      for (const kid of kNodes) {
        const st = statsByKnowledge.get(kid);
        if (!st) continue;
        practicedCount += st.attemptCount;
        correctCount += st.correctCount;
        if (st.progressLevel === 'mastered') masteredKnowledgeCount += 1;
        if (st.lastPracticedAt && st.lastPracticedAt > latestTs) {
          latestTs = st.lastPracticedAt;
        }
      }

      const autoPct =
        kNodes.length > 0 ? Math.round((masteredKnowledgeCount / kNodes.length) * 100) : 0;
      let autoStatus: UnitCompletionStatus = 'not_started';
      if (kNodes.length > 0 && masteredKnowledgeCount === kNodes.length) {
        autoStatus = 'mastered';
      } else if (practicedCount > 0) {
        autoStatus = autoPct >= 75 ? 'completed' : 'in_progress';
      }

      const override = overrides[unit.unitId];
      const status = override?.status ?? autoStatus;
      const completionPct =
        override !== undefined
          ? override.completion_pct
          : status === 'mastered' || status === 'completed'
            ? 100
            : Math.max(autoPct, practicedCount > 0 ? 35 : 0);

      return {
        unitId: unit.unitId,
        bookId: unit.bookId,
        unitNumber: unit.unitNumber,
        title: unit.title,
        status,
        completionPct,
        practicedCount,
        correctCount,
        knowledgeCount: kNodes.length,
        masteredKnowledgeCount,
        updatedAt: Math.max(latestTs, override?.updated_at ?? 0),
      };
    });

    const weakKnowledgePoints = [...progressSummary.items]
      .sort((a, b) => {
        const rank = { not_mastered: 0, vague: 1, unlearned: 2, mastered: 3 };
        return rank[a.progressLevel] - rank[b.progressLevel] || a.accuracyPct - b.accuracyPct;
      })
      .slice(0, 8);

    return {
      studentId,
      generatedAt: Date.now(),
      summary: {
        totalKnowledgeCount: progressSummary.totalKnowledgeCount,
        practicedKnowledgeCount: progressSummary.practicedKnowledgeCount,
        masteredCount: progressSummary.masteredCount,
        vagueCount: progressSummary.vagueCount,
        notMasteredCount: progressSummary.notMasteredCount,
        unlearnedCount: progressSummary.unlearnedCount,
        overallAccuracyPct: progressSummary.overallAccuracyPct,
        totalStudyMinutes: progressSummary.totalStudyMinutes,
        activeMistakeCount: mistakeSummary.activeCount,
        totalQuestionCount: allExercises.length,
        mountedVolumesCount: volumes.length,
        mountedUnitsCount: units.length,
      },
      byModule,
      unitStatuses,
      weakKnowledgePoints,
    };
  }

  // --------------------------------------------------------------------------
  // 1. 系统架构蓝图、Schema、流程图与 API 契约元信息
  // --------------------------------------------------------------------------
  router.get('/architecture/spec', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      blueprint: SYSTEM_ARCHITECTURE_BLUEPRINT,
      runtimeStats: {
        mountedVolumes: catalogProvider.listVolumes().length,
        mountedUnits: catalogProvider.listAllUnits().length,
        mountedKnowledgePoints: catalogProvider.listEnrichedKnowledgeNodes().length,
        mountedQuestions: questionProvider.queryExercises({}).length,
        registeredQuestionKinds: core.practiceEngine.listSupportedKinds(),
      },
    });
  });

  // --------------------------------------------------------------------------
  // 2. 知识点管理：按模块/册别/单元分类查询 + 动态导入扩展教材
  // --------------------------------------------------------------------------
  router.get('/knowledge-points', async (req: Request, res: Response) => {
    try {
      const moduleId = parseOptionalModule(req.query.moduleId);
      const bookId = isSafeId(req.query.bookId) ? req.query.bookId.trim() : undefined;
      const unitId = isSafeId(req.query.unitId) ? req.query.unitId.trim() : undefined;
      const studentId = isSafeId(req.query.studentId)
        ? req.query.studentId.trim()
        : 'student_demo_01';

      const nodes = catalogProvider.listEnrichedKnowledgeNodes({ moduleId, bookId, unitId });
      const progress = await core.progressService.queryProgressByKnowledge(studentId, {
        moduleId,
        bookId,
        unitId,
        includeUnlearnedFromCatalog: true,
      });
      const statMap = new Map(progress.items.map((item) => [item.knowledgeId, item]));
      const allExercises = questionProvider.queryExercises({});
      const questionCountByKp = new Map<string, number>();
      for (const ex of allExercises) {
        questionCountByKp.set(ex.knowledgeId, (questionCountByKp.get(ex.knowledgeId) ?? 0) + 1);
      }

      const items = nodes.map((node) => {
        const st = statMap.get(node.knowledgeId);
        return {
          ...node,
          questionCount: questionCountByKp.get(node.knowledgeId) ?? 0,
          attemptCount: st?.attemptCount ?? 0,
          correctCount: st?.correctCount ?? 0,
          accuracyPct: st?.accuracyPct ?? 0,
          progressLevel: st?.progressLevel ?? 'unlearned',
          lastPracticedAt: st?.lastPracticedAt ?? null,
        };
      });

      const moduleCounts: Record<string, number> = {};
      for (const n of catalogProvider.listEnrichedKnowledgeNodes()) {
        moduleCounts[n.moduleId] = (moduleCounts[n.moduleId] ?? 0) + 1;
      }

      res.json({
        ok: true,
        studentId,
        total: items.length,
        volumes: catalogProvider.listVolumes(),
        units: catalogProvider.listAllUnits(),
        moduleCounts,
        items,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '查询知识点失败' });
    }
  });

  router.post('/knowledge-points/import', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<DynamicCurriculumPack>;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ ok: false, error: '请求体必须为有效的 JSON 对象。' });
        return;
      }

      const volumes: TextbookVolumeMeta[] = [];
      for (const v of Array.isArray(body.volumes) ? body.volumes.slice(0, 20) : []) {
        if (!isSafeId(v?.bookId) || typeof v?.title !== 'string' || !v.title.trim()) continue;
        volumes.push({
          bookId: v.bookId.trim(),
          title: v.title.trim().slice(0, 120),
          grade: v.grade === 7 || v.grade === 8 || v.grade === 9 ? v.grade : 8,
          term: v.term === 'second' ? 'second' : 'first',
          orderIndex: Number.isFinite(v.orderIndex) ? Number(v.orderIndex) : 10,
        });
      }

      const units: TextbookUnitMeta[] = [];
      for (const u of Array.isArray(body.units) ? body.units.slice(0, 50) : []) {
        if (!isSafeId(u?.unitId) || !isSafeId(u?.bookId) || typeof u?.title !== 'string') continue;
        units.push({
          unitId: u.unitId.trim(),
          bookId: u.bookId.trim(),
          unitNumber: String(u.unitNumber ?? 'Unit').trim().slice(0, 32),
          title: u.title.trim().slice(0, 120),
          orderIndex: Number.isFinite(u.orderIndex) ? Number(u.orderIndex) : 10,
          knowledgeIds: Array.isArray(u.knowledgeIds)
            ? u.knowledgeIds.filter(isSafeId).map((k) => k.trim())
            : [],
        });
      }

      const knowledgePoints: EnrichedKnowledgeNode[] = [];
      for (const kp of Array.isArray(body.knowledgePoints) ? body.knowledgePoints.slice(0, 200) : []) {
        const mod = parseOptionalModule(kp?.moduleId);
        if (!isSafeId(kp?.knowledgeId) || typeof kp?.label !== 'string' || !kp.label.trim() || !mod) {
          continue;
        }
        knowledgePoints.push({
          knowledgeId: kp.knowledgeId.trim(),
          label: kp.label.trim().slice(0, 120),
          moduleId: mod,
          bookId: isSafeId(kp.bookId) ? kp.bookId.trim() : undefined,
          unitId: isSafeId(kp.unitId) ? kp.unitId.trim() : undefined,
          examWeight: Math.max(1, Math.min(5, Math.round(Number(kp.examWeight) || 3))),
          difficultyTier: parseOptionalDifficulty(kp.difficultyTier) ?? 'intermediate',
          summaryZh: String(kp.summaryZh ?? '动态导入知识点。').trim().slice(0, 300),
          tags: Array.isArray(kp.tags)
            ? kp.tags.filter((t): t is string => typeof t === 'string').slice(0, 8)
            : [],
        });
      }

      const exercises: PracticeExercise[] = [];
      for (const ex of Array.isArray(body.exercises) ? body.exercises.slice(0, 200) : []) {
        const mod = parseOptionalModule(ex?.moduleId);
        const diff = parseOptionalDifficulty(ex?.difficulty) ?? 'intermediate';
        if (
          !isSafeId(ex?.id) ||
          !isSafeId(ex?.knowledgeId) ||
          !mod ||
          typeof ex?.prompt !== 'string' ||
          !ex.prompt.trim()
        ) {
          continue;
        }
        exercises.push({
          ...ex,
          id: ex.id.trim(),
          knowledgeId: ex.knowledgeId.trim(),
          moduleId: mod,
          difficulty: diff,
          points: Math.max(1, Math.min(100, Math.round(Number(ex.points) || 10))),
        });
      }

      if (
        volumes.length === 0 &&
        units.length === 0 &&
        knowledgePoints.length === 0 &&
        exercises.length === 0
      ) {
        res.status(400).json({
          ok: false,
          error: '未检测到可导入的有效册别、单元、知识点或题目数据。',
        });
        return;
      }

      const cleanPack: DynamicCurriculumPack = {
        packName: String(body.packName ?? `DynamicPack_${Date.now()}`).trim().slice(0, 80),
        volumes,
        units,
        knowledgePoints,
        exercises,
      };

      const mergeStats = catalogProvider.mergePack(cleanPack);
      if (exercises.length > 0) {
        questionProvider.injectExercises(exercises);
      }

      // 持久化记录以便重启后仍可自动挂载
      const saved = (await storage.getItem<DynamicCurriculumPack[]>(CUSTOM_PACKS_STORAGE_KEY)) ?? [];
      const deduped = [...saved.filter((p) => p.packName !== cleanPack.packName), cleanPack];
      await storage.setItem(CUSTOM_PACKS_STORAGE_KEY, deduped);

      res.status(201).json({
        ok: true,
        packName: cleanPack.packName,
        imported: {
          ...mergeStats,
          exercisesCount: exercises.length,
        },
        totals: {
          volumes: catalogProvider.listVolumes().length,
          units: catalogProvider.listAllUnits().length,
          knowledgePoints: catalogProvider.listEnrichedKnowledgeNodes().length,
          questions: questionProvider.queryExercises({}).length,
        },
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '导入教材包失败' });
    }
  });

  // --------------------------------------------------------------------------
  // 3. 标准化题库查询 & 题目动态导入
  // --------------------------------------------------------------------------
  router.get('/questions', (req: Request, res: Response) => {
    const moduleId = parseOptionalModule(req.query.moduleId);
    const difficulty = parseOptionalDifficulty(req.query.difficulty);
    const knowledgeId = isSafeId(req.query.knowledgeId) ? req.query.knowledgeId.trim() : undefined;
    const bookId = isSafeId(req.query.bookId) ? req.query.bookId.trim() : undefined;
    const unitId = isSafeId(req.query.unitId) ? req.query.unitId.trim() : undefined;
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(100, Math.round(limitRaw)) : undefined;

    const items = questionProvider.queryExercises({
      moduleId,
      bookId,
      unitId,
      difficulties: difficulty ? [difficulty] : undefined,
      knowledgeIds: knowledgeId ? [knowledgeId] : undefined,
      limit,
    });

    res.json({
      ok: true,
      total: items.length,
      items,
    });
  });

  router.post('/questions/import', async (req: Request, res: Response) => {
    const rawItems = Array.isArray(req.body?.exercises) ? req.body.exercises : [];
    const valid: PracticeExercise[] = [];
    for (const ex of rawItems.slice(0, 200)) {
      const mod = parseOptionalModule(ex?.moduleId);
      const diff = parseOptionalDifficulty(ex?.difficulty) ?? 'intermediate';
      if (!isSafeId(ex?.id) || !isSafeId(ex?.knowledgeId) || !mod || typeof ex?.prompt !== 'string') {
        continue;
      }
      valid.push({
        ...ex,
        id: ex.id.trim(),
        knowledgeId: ex.knowledgeId.trim(),
        moduleId: mod,
        difficulty: diff,
      });
    }
    if (valid.length === 0) {
      res.status(400).json({ ok: false, error: '请提供至少一道格式合法的题目（exercises 数组）。' });
      return;
    }
    questionProvider.injectExercises(valid);
    res.status(201).json({
      ok: true,
      importedCount: valid.length,
      totalQuestions: questionProvider.queryExercises({}).length,
    });
  });

  // --------------------------------------------------------------------------
  // 4. 智能题目推送算法接口
  // --------------------------------------------------------------------------
  router.post('/recommendations/next', async (req: Request, res: Response) => {
    try {
      const studentId = isSafeId(req.body?.studentId)
        ? req.body.studentId.trim()
        : 'student_demo_01';
      const moduleId = parseOptionalModule(req.body?.moduleId);
      const knowledgeId = isSafeId(req.body?.knowledgeId) ? req.body.knowledgeId.trim() : undefined;
      const difficulty = parseOptionalDifficulty(req.body?.difficulty);
      const excludeExerciseIds = Array.isArray(req.body?.excludeExerciseIds)
        ? req.body.excludeExerciseIds.filter(isSafeId).map((id: string) => id.trim())
        : [];
      const limitRaw = Number(req.body?.limit);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(20, Math.round(limitRaw))) : 4;

      const [progressSummary, mistakes] = await Promise.all([
        core.progressService.queryProgressByKnowledge(studentId, {
          includeUnlearnedFromCatalog: true,
        }),
        core.mistakeBankService.listMistakes(studentId, { mastered: false }),
      ]);

      const candidates = questionProvider.queryExercises({});
      const recommendations = recommendNextQuestions({
        candidates,
        knowledgeStats: progressSummary.items,
        mistakes,
        moduleId,
        knowledgeId,
        difficulty,
        excludeExerciseIds,
        limit,
      });

      res.json({
        ok: true,
        studentId,
        algorithm: 'weakness_forgetting_mistake_zpd_v1',
        totalCandidates: candidates.length,
        recommendations,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '智能推题失败' });
    }
  });

  // --------------------------------------------------------------------------
  // 5. 核心“练习-反馈”闭环接口：即时判分 + 进度更新 + 错题收集/核销
  // --------------------------------------------------------------------------
  router.post('/practice/submit', async (req: Request, res: Response) => {
    try {
      const studentId = isSafeId(req.body?.studentId)
        ? req.body.studentId.trim()
        : 'student_demo_01';
      const exerciseId = req.body?.exerciseId;
      if (!isSafeId(exerciseId)) {
        res.status(400).json({ ok: false, error: '缺少合法的 exerciseId 参数。' });
        return;
      }

      const exercise = questionProvider.getExerciseById(exerciseId.trim());
      if (!exercise) {
        res.status(404).json({ ok: false, error: `题库中未找到题目：${exerciseId}` });
        return;
      }

      const answer = req.body?.answer as ExerciseAnswerValue;
      if (answer === undefined || answer === null || (typeof answer === 'string' && !answer.trim())) {
        res.status(400).json({ ok: false, error: '请先选择或填写答案后再提交。' });
        return;
      }

      const durationSeconds = Math.max(
        1,
        Math.min(1800, Math.round(Number(req.body?.durationSeconds) || 15)),
      );

      const grade = core.practiceEngine.gradeExercise(exercise, answer);

      // 1. 写入学习流水记录（自动驱动知识点掌握度重算）
      await core.progressService.saveRecord({
        studentId,
        moduleId: exercise.moduleId,
        activityType: exercise.difficulty === 'zhongkao' ? 'mock_exam' : 'practice',
        knowledgeId: exercise.knowledgeId,
        knowledgeLabel: exercise.knowledgeLabel,
        bookId: exercise.bookId,
        unitId: exercise.unitId,
        durationSeconds,
        isCorrect: grade.isCorrect,
        scoreRatio: grade.scoreRatio,
        metadata: {
          exerciseId: exercise.id,
          kind: exercise.kind,
          difficulty: exercise.difficulty,
        },
      });

      // 2. 错题本闭环同步：做错自动归档，重练做对自动标记已掌握
      let mistakeAction: 'archived' | 'mastered_on_retry' | 'none' = 'none';
      if (!grade.isCorrect) {
        await core.mistakeBankService.recordMistake({
          studentId,
          exerciseId: exercise.id,
          kind: exercise.kind,
          moduleId: exercise.moduleId,
          difficulty: exercise.difficulty,
          knowledgeId: exercise.knowledgeId,
          knowledgeLabel: exercise.knowledgeLabel,
          bookId: exercise.bookId,
          unitId: exercise.unitId,
          prompt: exercise.prompt,
          userAnswer: grade.formattedUserAnswer,
          correctAnswer: grade.formattedCorrectAnswer,
          explanationZh: grade.explanationZh,
          tags: exercise.tags,
        });
        mistakeAction = 'archived';
      } else {
        const existingMistakes = await core.mistakeBankService.listMistakes(studentId, {
          mastered: false,
        });
        if (existingMistakes.some((m) => m.exerciseId === exercise.id)) {
          await core.mistakeBankService.markMastered(studentId, exercise.id, true);
          mistakeAction = 'mastered_on_retry';
        }
      }

      const [dashboard, mistakeSummary] = await Promise.all([
        buildStudentDashboardSnapshot(studentId),
        core.mistakeBankService.summarizeMistakes(studentId),
      ]);

      const updatedKnowledgeStat =
        dashboard.weakKnowledgePoints.find((k) => k.knowledgeId === exercise.knowledgeId) ??
        (
          await core.progressService.queryProgressByKnowledge(studentId, {
            knowledgeIds: [exercise.knowledgeId],
          })
        ).items[0] ??
        null;

      res.json({
        ok: true,
        studentId,
        exerciseId: exercise.id,
        grade,
        mistakeAction,
        updatedKnowledgeStat,
        mistakeSummary,
        dashboard,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '提交答案评估失败' });
    }
  });

  // --------------------------------------------------------------------------
  // 6. 学习进度看板 & 单元状态更新
  // --------------------------------------------------------------------------
  router.get('/students/:studentId/progress', async (req: Request, res: Response) => {
    try {
      const studentId = req.params.studentId;
      if (!isSafeId(studentId)) {
        res.status(400).json({ ok: false, error: '无效的 studentId 格式。' });
        return;
      }
      const dashboard = await buildStudentDashboardSnapshot(studentId.trim());
      res.json({ ok: true, dashboard });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '读取学习进度失败' });
    }
  });

  router.patch('/students/:studentId/units/:unitId/status', async (req: Request, res: Response) => {
    try {
      const { studentId, unitId } = req.params;
      if (!isSafeId(studentId) || !isSafeId(unitId)) {
        res.status(400).json({ ok: false, error: '无效的 studentId 或 unitId。' });
        return;
      }
      const status = String(req.body?.status ?? '').trim() as UnitCompletionStatus;
      if (!VALID_UNIT_STATUSES.has(status)) {
        res.status(400).json({
          ok: false,
          error: 'status 必须为 not_started / in_progress / completed / mastered 之一。',
        });
        return;
      }
      const unit = catalogProvider.listAllUnits().find((u) => u.unitId === unitId.trim());
      if (!unit) {
        res.status(404).json({ ok: false, error: `未找到单元：${unitId}` });
        return;
      }

      const defaultPct =
        status === 'not_started' ? 0 : status === 'in_progress' ? 50 : 100;
      const completionPct = Number.isFinite(Number(req.body?.completionPct))
        ? Math.max(0, Math.min(100, Math.round(Number(req.body.completionPct))))
        : defaultPct;

      const saved = await saveUnitOverride(studentId.trim(), {
        progress_id: `${studentId.trim()}::${unit.unitId}`,
        student_id: studentId.trim(),
        book_id: unit.bookId,
        unit_id: unit.unitId,
        status,
        completion_pct: completionPct,
        practiced_count: 0,
        correct_count: 0,
        last_practiced_at: Date.now(),
        updated_at: Date.now(),
      });

      const dashboard = await buildStudentDashboardSnapshot(studentId.trim());
      res.json({ ok: true, unitProgress: saved, dashboard });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '更新单元状态失败' });
    }
  });

  // --------------------------------------------------------------------------
  // 7. 错题收集系统查询与掌握态更新
  // --------------------------------------------------------------------------
  router.get('/students/:studentId/mistakes', async (req: Request, res: Response) => {
    try {
      const studentId = req.params.studentId;
      if (!isSafeId(studentId)) {
        res.status(400).json({ ok: false, error: '无效的 studentId 格式。' });
        return;
      }
      const moduleId = parseOptionalModule(req.query.moduleId);
      const masteredParam = req.query.mastered;
      const mastered =
        masteredParam === 'true' ? true : masteredParam === 'false' ? false : undefined;

      const [items, summary] = await Promise.all([
        core.mistakeBankService.listMistakes(studentId.trim(), { moduleId, mastered }),
        core.mistakeBankService.summarizeMistakes(studentId.trim()),
      ]);
      res.json({ ok: true, studentId: studentId.trim(), summary, items });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '查询错题本失败' });
    }
  });

  router.patch('/students/:studentId/mistakes/:exerciseId', async (req: Request, res: Response) => {
    try {
      const { studentId, exerciseId } = req.params;
      if (!isSafeId(studentId) || !isSafeId(exerciseId)) {
        res.status(400).json({ ok: false, error: '无效的 studentId 或 exerciseId。' });
        return;
      }

      let updated = null;
      if (typeof req.body?.mastered === 'boolean') {
        updated = await core.mistakeBankService.markMastered(
          studentId.trim(),
          exerciseId.trim(),
          req.body.mastered,
        );
      }
      if (req.body?.toggleFavorite === true) {
        updated = await core.mistakeBankService.toggleFavorite(
          studentId.trim(),
          exerciseId.trim(),
        );
      }
      if (!updated) {
        res.status(404).json({ ok: false, error: '未找到对应的错题记录或缺少有效更新字段。' });
        return;
      }

      const [summary, dashboard] = await Promise.all([
        core.mistakeBankService.summarizeMistakes(studentId.trim()),
        buildStudentDashboardSnapshot(studentId.trim()),
      ]);
      res.json({ ok: true, item: updated, summary, dashboard });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '更新错题状态失败' });
    }
  });

  // --------------------------------------------------------------------------
  // 8. 中考三轮复习算法规划接口
  // --------------------------------------------------------------------------
  router.post('/zhongkao/review-plan', async (req: Request, res: Response) => {
    try {
      const studentId = isSafeId(req.body?.studentId)
        ? req.body.studentId.trim()
        : 'student_demo_01';
      const daysUntilExamRaw = Number(req.body?.daysUntilExam);
      const daysUntilExam = Number.isFinite(daysUntilExamRaw)
        ? Math.max(1, Math.min(1000, Math.round(daysUntilExamRaw)))
        : 90;
      const dailyGoalMinutesRaw = Number(req.body?.dailyGoalMinutes);
      const dailyGoalMinutes = Number.isFinite(dailyGoalMinutesRaw)
        ? Math.max(15, Math.min(180, Math.round(dailyGoalMinutesRaw)))
        : 35;

      const [progressSummary, mistakes] = await Promise.all([
        core.progressService.queryProgressByKnowledge(studentId, {
          includeUnlearnedFromCatalog: true,
        }),
        core.mistakeBankService.listMistakes(studentId, { mastered: false }),
      ]);

      const catalog = catalogProvider.listEnrichedKnowledgeNodes().map((n) => ({
        knowledgeId: n.knowledgeId,
        label: n.label,
        moduleId: n.moduleId,
        bookId: n.bookId,
        unitId: n.unitId,
        examWeight: n.examWeight,
      }));

      const plan = generateZhongkaoReviewPlan({
        studentId,
        daysUntilExam,
        dailyGoalMinutes,
        knowledgeCatalog: catalog,
        knowledgeStats: progressSummary.items,
        mistakes,
      });

      res.json({ ok: true, plan });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : '生成中考复习计划失败' });
    }
  });

  return router;
}
