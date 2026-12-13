/**
 * 运行时无关的核心 RESTful API 控制器（/api/v1/*）
 *
 * 严格零 Node 原生模块依赖（不引入 fs / path / express），
 * 可同时在 Express (server.ts) 与 Cloudflare Pages Functions (functions/api/[[path]].ts) 中运行。
 */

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

function safeDecodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export interface CoreApiControllerOptions {
  storage?: IStorageDriver;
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

export interface CoreApiRequest {
  method: string;
  /** Path relative to `/api/v1`, e.g. `/knowledge-points/import` */
  path: string;
  query?: Record<string, string | undefined>;
  body?: unknown;
}

export interface CoreApiResponse {
  status: number;
  data: unknown;
}

export function createCoreApiController(options: CoreApiControllerOptions = {}) {
  const storage: IStorageDriver = options.storage ?? new InMemoryStorageDriver();

  const catalogProvider = new DynamicCatalogDatabaseProvider(
    options.initialPack ?? INITIAL_SEED_PACK,
  );
  const questionProvider = new InMemoryQuestionBankProvider({
    providerId: 'core_dynamic_question_bank',
    providerName: 'DynamicExtensibleQuestionBank',
    exercises: (options.initialPack ?? INITIAL_SEED_PACK).exercises,
  });

  let hydrated = false;
  let hydrationPromise: Promise<void> | null = null;

  async function ensureHydrated(): Promise<void> {
    if (hydrated) return;
    if (!hydrationPromise) {
      hydrationPromise = (async () => {
        const persistedPacks = await storage.getItem<DynamicCurriculumPack[]>(
          CUSTOM_PACKS_STORAGE_KEY,
        );
        if (Array.isArray(persistedPacks)) {
          for (const pack of persistedPacks) {
            catalogProvider.mergePack(pack);
            if (Array.isArray(pack.exercises) && pack.exercises.length > 0) {
              questionProvider.injectExercises(pack.exercises);
            }
          }
        }
        hydrated = true;
      })().finally(() => {
        hydrationPromise = null;
      });
    }
    await hydrationPromise;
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

  async function handleRequest(req: CoreApiRequest): Promise<CoreApiResponse> {
    await ensureHydrated();

    const method = req.method.toUpperCase();
    const rawPath = req.path.startsWith('/') ? req.path : `/${req.path}`;
    const cleanPath = rawPath.replace(/\/+$/, '') || '/';
    const query = req.query ?? {};
    const bodyObj =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};

    // 1. GET /architecture/spec
    if (method === 'GET' && cleanPath === '/architecture/spec') {
      return {
        status: 200,
        data: {
          ok: true,
          blueprint: SYSTEM_ARCHITECTURE_BLUEPRINT,
          runtimeStats: {
            mountedVolumes: catalogProvider.listVolumes().length,
            mountedUnits: catalogProvider.listAllUnits().length,
            mountedKnowledgePoints: catalogProvider.listEnrichedKnowledgeNodes().length,
            mountedQuestions: questionProvider.queryExercises({}).length,
            registeredQuestionKinds: core.practiceEngine.listSupportedKinds(),
          },
        },
      };
    }

    // 2. GET /knowledge-points
    if (method === 'GET' && cleanPath === '/knowledge-points') {
      try {
        const moduleId = parseOptionalModule(query.moduleId);
        const bookId = isSafeId(query.bookId) ? query.bookId.trim() : undefined;
        const unitId = isSafeId(query.unitId) ? query.unitId.trim() : undefined;
        const studentId = isSafeId(query.studentId)
          ? query.studentId.trim()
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

        return {
          status: 200,
          data: {
            ok: true,
            studentId,
            total: items.length,
            volumes: catalogProvider.listVolumes(),
            units: catalogProvider.listAllUnits(),
            moduleCounts,
            items,
          },
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '查询知识点失败' },
        };
      }
    }

    // 3. POST /knowledge-points/import
    if (method === 'POST' && cleanPath === '/knowledge-points/import') {
      try {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
          return {
            status: 400,
            data: { ok: false, error: '请求体必须为有效的 JSON 对象。' },
          };
        }

        const packBody = bodyObj as Partial<DynamicCurriculumPack> & {
          volume?: Partial<TextbookVolumeMeta>;
          unit?: Partial<TextbookUnitMeta>;
        };

        const rawVolumes = Array.isArray(packBody.volumes)
          ? packBody.volumes
          : packBody.volume && typeof packBody.volume === 'object'
            ? [packBody.volume]
            : [];

        const volumes: TextbookVolumeMeta[] = [];
        for (const v of rawVolumes.slice(0, 20)) {
          if (!isSafeId(v?.bookId) || typeof v?.title !== 'string' || !v.title.trim()) continue;
          volumes.push({
            bookId: v.bookId.trim(),
            title: v.title.trim().slice(0, 120),
            grade: v.grade === 7 || v.grade === 8 || v.grade === 9 ? v.grade : 8,
            term: v.term === 'second' ? 'second' : 'first',
            orderIndex: Number.isFinite(v.orderIndex) ? Number(v.orderIndex) : 10,
          });
        }

        const rawUnits = Array.isArray(packBody.units)
          ? packBody.units
          : packBody.unit && typeof packBody.unit === 'object'
            ? [packBody.unit]
            : [];

        const units: TextbookUnitMeta[] = [];
        for (const u of rawUnits.slice(0, 50)) {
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
        for (const kp of Array.isArray(packBody.knowledgePoints)
          ? packBody.knowledgePoints.slice(0, 200)
          : []) {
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
        for (const ex of Array.isArray(packBody.exercises)
          ? packBody.exercises.slice(0, 200)
          : []) {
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
          return {
            status: 400,
            data: {
              ok: false,
              error: '未检测到可导入的有效册别、单元、知识点或题目数据。',
            },
          };
        }

        const cleanPack: DynamicCurriculumPack = {
          packName: String(packBody.packName ?? `DynamicPack_${Date.now()}`).trim().slice(0, 80),
          volumes,
          units,
          knowledgePoints,
          exercises,
        };

        const mergeStats = catalogProvider.mergePack(cleanPack);
        if (exercises.length > 0) {
          questionProvider.injectExercises(exercises);
        }

        const saved =
          (await storage.getItem<DynamicCurriculumPack[]>(CUSTOM_PACKS_STORAGE_KEY)) ?? [];
        const deduped = [...saved.filter((p) => p.packName !== cleanPack.packName), cleanPack];
        await storage.setItem(CUSTOM_PACKS_STORAGE_KEY, deduped);

        return {
          status: 201,
          data: {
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
          },
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '导入教材包失败' },
        };
      }
    }

    // 4. GET /questions
    if (method === 'GET' && cleanPath === '/questions') {
      const moduleId = parseOptionalModule(query.moduleId);
      const difficulty = parseOptionalDifficulty(query.difficulty);
      const knowledgeId = isSafeId(query.knowledgeId) ? query.knowledgeId.trim() : undefined;
      const bookId = isSafeId(query.bookId) ? query.bookId.trim() : undefined;
      const unitId = isSafeId(query.unitId) ? query.unitId.trim() : undefined;
      const limitRaw = Number(query.limit);
      const limit =
        Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(100, Math.round(limitRaw)) : undefined;

      const items = questionProvider.queryExercises({
        moduleId,
        bookId,
        unitId,
        difficulties: difficulty ? [difficulty] : undefined,
        knowledgeIds: knowledgeId ? [knowledgeId] : undefined,
        limit,
      });

      return {
        status: 200,
        data: {
          ok: true,
          total: items.length,
          items,
        },
      };
    }

    // 5. POST /questions/import
    if (method === 'POST' && cleanPath === '/questions/import') {
      const rawItems = Array.isArray(bodyObj.exercises) ? bodyObj.exercises : [];
      const valid: PracticeExercise[] = [];
      for (const ex of rawItems.slice(0, 200)) {
        const mod = parseOptionalModule((ex as Partial<PracticeExercise>)?.moduleId);
        const diff =
          parseOptionalDifficulty((ex as Partial<PracticeExercise>)?.difficulty) ?? 'intermediate';
        if (
          !isSafeId((ex as Partial<PracticeExercise>)?.id) ||
          !isSafeId((ex as Partial<PracticeExercise>)?.knowledgeId) ||
          !mod ||
          typeof (ex as Partial<PracticeExercise>)?.prompt !== 'string'
        ) {
          continue;
        }
        const typedEx = ex as PracticeExercise;
        valid.push({
          ...typedEx,
          id: typedEx.id.trim(),
          knowledgeId: typedEx.knowledgeId.trim(),
          moduleId: mod,
          difficulty: diff,
        });
      }
      if (valid.length === 0) {
        return {
          status: 400,
          data: { ok: false, error: '请提供至少一道格式合法的题目（exercises 数组）。' },
        };
      }
      questionProvider.injectExercises(valid);
      return {
        status: 201,
        data: {
          ok: true,
          importedCount: valid.length,
          totalQuestions: questionProvider.queryExercises({}).length,
        },
      };
    }

    // 6. POST /recommendations/next
    if (method === 'POST' && cleanPath === '/recommendations/next') {
      try {
        const studentId = isSafeId(bodyObj.studentId)
          ? bodyObj.studentId.trim()
          : 'student_demo_01';
        const moduleId = parseOptionalModule(bodyObj.moduleId);
        const knowledgeId = isSafeId(bodyObj.knowledgeId) ? bodyObj.knowledgeId.trim() : undefined;
        const difficulty = parseOptionalDifficulty(bodyObj.difficulty);
        const excludeExerciseIds = Array.isArray(bodyObj.excludeExerciseIds)
          ? bodyObj.excludeExerciseIds.filter(isSafeId).map((id: string) => id.trim())
          : [];
        const limitRaw = Number(bodyObj.limit);
        const limit = Number.isFinite(limitRaw)
          ? Math.max(1, Math.min(20, Math.round(limitRaw)))
          : 4;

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

        return {
          status: 200,
          data: {
            ok: true,
            studentId,
            algorithm: 'weakness_forgetting_mistake_zpd_v1',
            totalCandidates: candidates.length,
            recommendations,
          },
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '智能推题失败' },
        };
      }
    }

    // 7. POST /practice/submit
    if (method === 'POST' && cleanPath === '/practice/submit') {
      try {
        const studentId = isSafeId(bodyObj.studentId)
          ? bodyObj.studentId.trim()
          : 'student_demo_01';
        const exerciseId = bodyObj.exerciseId;
        if (!isSafeId(exerciseId)) {
          return {
            status: 400,
            data: { ok: false, error: '缺少合法的 exerciseId 参数。' },
          };
        }

        const exercise = questionProvider.getExerciseById(exerciseId.trim());
        if (!exercise) {
          return {
            status: 404,
            data: { ok: false, error: `题库中未找到题目：${exerciseId}` },
          };
        }

        const answer = bodyObj.answer as ExerciseAnswerValue;
        if (
          answer === undefined ||
          answer === null ||
          (typeof answer === 'string' && !answer.trim())
        ) {
          return {
            status: 400,
            data: { ok: false, error: '请先选择或填写答案后再提交。' },
          };
        }

        const durationSeconds = Math.max(
          1,
          Math.min(1800, Math.round(Number(bodyObj.durationSeconds) || 15)),
        );

        const grade = core.practiceEngine.gradeExercise(exercise, answer);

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

        return {
          status: 200,
          data: {
            ok: true,
            studentId,
            exerciseId: exercise.id,
            grade,
            mistakeAction,
            updatedKnowledgeStat,
            mistakeSummary,
            dashboard,
          },
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '提交答案评估失败' },
        };
      }
    }

    // 8. GET /students/:studentId/progress
    const progressMatch = /^\/students\/([^/]+)\/progress$/.exec(cleanPath);
    if (method === 'GET' && progressMatch) {
      try {
        const studentId = safeDecodeSegment(progressMatch[1]);
        if (!isSafeId(studentId)) {
          return {
            status: 400,
            data: { ok: false, error: '无效的 studentId 格式。' },
          };
        }
        const dashboard = await buildStudentDashboardSnapshot(studentId.trim());
        return { status: 200, data: { ok: true, dashboard } };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '读取学习进度失败' },
        };
      }
    }

    // 9. PATCH /students/:studentId/units/:unitId/status
    const unitStatusMatch = /^\/students\/([^/]+)\/units\/([^/]+)\/status$/.exec(cleanPath);
    if (method === 'PATCH' && unitStatusMatch) {
      try {
        const studentId = safeDecodeSegment(unitStatusMatch[1]);
        const unitId = safeDecodeSegment(unitStatusMatch[2]);
        if (!isSafeId(studentId) || !isSafeId(unitId)) {
          return {
            status: 400,
            data: { ok: false, error: '无效的 studentId 或 unitId。' },
          };
        }
        const status = String(bodyObj.status ?? '').trim() as UnitCompletionStatus;
        if (!VALID_UNIT_STATUSES.has(status)) {
          return {
            status: 400,
            data: {
              ok: false,
              error: 'status 必须为 not_started / in_progress / completed / mastered 之一。',
            },
          };
        }
        const unit = catalogProvider.listAllUnits().find((u) => u.unitId === unitId.trim());
        if (!unit) {
          return {
            status: 404,
            data: { ok: false, error: `未找到单元：${unitId}` },
          };
        }

        const defaultPct =
          status === 'not_started' ? 0 : status === 'in_progress' ? 50 : 100;
        const completionPct =
          bodyObj.completionPct !== undefined && Number.isFinite(Number(bodyObj.completionPct))
            ? Math.max(0, Math.min(100, Math.round(Number(bodyObj.completionPct))))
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
        return {
          status: 200,
          data: { ok: true, unitProgress: saved, dashboard },
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '更新单元状态失败' },
        };
      }
    }

    // 10. GET /students/:studentId/mistakes
    const mistakesListMatch = /^\/students\/([^/]+)\/mistakes$/.exec(cleanPath);
    if (method === 'GET' && mistakesListMatch) {
      try {
        const studentId = safeDecodeSegment(mistakesListMatch[1]);
        if (!isSafeId(studentId)) {
          return {
            status: 400,
            data: { ok: false, error: '无效的 studentId 格式。' },
          };
        }
        const moduleId = parseOptionalModule(query.moduleId);
        const masteredParam = query.mastered;
        const mastered =
          masteredParam === 'true' ? true : masteredParam === 'false' ? false : undefined;

        const [items, summary] = await Promise.all([
          core.mistakeBankService.listMistakes(studentId.trim(), { moduleId, mastered }),
          core.mistakeBankService.summarizeMistakes(studentId.trim()),
        ]);
        return {
          status: 200,
          data: { ok: true, studentId: studentId.trim(), summary, items },
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '查询错题本失败' },
        };
      }
    }

    // 11. PATCH /students/:studentId/mistakes/:exerciseId
    const mistakePatchMatch = /^\/students\/([^/]+)\/mistakes\/([^/]+)$/.exec(cleanPath);
    if (method === 'PATCH' && mistakePatchMatch) {
      try {
        const studentId = safeDecodeSegment(mistakePatchMatch[1]);
        const exerciseId = safeDecodeSegment(mistakePatchMatch[2]);
        if (!isSafeId(studentId) || !isSafeId(exerciseId)) {
          return {
            status: 400,
            data: { ok: false, error: '无效的 studentId 或 exerciseId。' },
          };
        }

        let updated = null;
        if (typeof bodyObj.mastered === 'boolean') {
          updated = await core.mistakeBankService.markMastered(
            studentId.trim(),
            exerciseId.trim(),
            bodyObj.mastered,
          );
        }
        if (bodyObj.toggleFavorite === true) {
          updated = await core.mistakeBankService.toggleFavorite(
            studentId.trim(),
            exerciseId.trim(),
          );
        }
        if (!updated) {
          return {
            status: 404,
            data: { ok: false, error: '未找到对应的错题记录或缺少有效更新字段。' },
          };
        }

        const [summary, dashboard] = await Promise.all([
          core.mistakeBankService.summarizeMistakes(studentId.trim()),
          buildStudentDashboardSnapshot(studentId.trim()),
        ]);
        return {
          status: 200,
          data: { ok: true, item: updated, summary, dashboard },
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '更新错题状态失败' },
        };
      }
    }

    // 12. POST /zhongkao/review-plan
    if (method === 'POST' && cleanPath === '/zhongkao/review-plan') {
      try {
        const studentId = isSafeId(bodyObj.studentId)
          ? bodyObj.studentId.trim()
          : 'student_demo_01';
        const daysUntilExamRaw = Number(bodyObj.daysUntilExam);
        const daysUntilExam = Number.isFinite(daysUntilExamRaw)
          ? Math.max(1, Math.min(1000, Math.round(daysUntilExamRaw)))
          : 90;
        const dailyGoalMinutesRaw = Number(bodyObj.dailyGoalMinutes);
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

        return {
          status: 200,
          data: { ok: true, plan },
        };
      } catch (err) {
        return {
          status: 500,
          data: { ok: false, error: err instanceof Error ? err.message : '生成中考复习计划失败' },
        };
      }
    }

    return {
      status: 404,
      data: { ok: false, error: `Unknown API route: /api/v1${cleanPath}` },
    };
  }

  return {
    handleRequest,
  };
}
