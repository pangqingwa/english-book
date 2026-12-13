import type { ILearningProgressService, IMistakeBankService } from '../contracts/modules';
import { QuestionTypeRegistry } from './questionHandlers';
import type {
  BaseExercise,
  ExerciseAnswerValue,
  ExerciseDifficulty,
  ExerciseGradeResult,
  ExerciseKind,
  ExerciseQueryFilter,
  IPracticeEngine,
  IQuestionBankProvider,
  IQuestionTypeHandler,
  PracticeExercise,
  PracticeSessionGradeReport,
  PracticeSessionState,
} from './types';

function generateSessionId(): string {
  return `psess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function deterministicOrRandomShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface CorePracticeEngineDeps {
  registry?: QuestionTypeRegistry;
  providers?: IQuestionBankProvider[];
  progressService?: ILearningProgressService;
  mistakeBankService?: IMistakeBankService;
}

/**
 * 内存通用题库提供者（轻量工具类，方便测试或从外部 JSON / API 响应快速封装为 IQuestionBankProvider）
 */
export class InMemoryQuestionBankProvider implements IQuestionBankProvider {
  readonly providerId: string;
  readonly providerName: string;
  private exercises: PracticeExercise[];

  constructor(options: {
    providerId: string;
    providerName: string;
    exercises?: PracticeExercise[];
  }) {
    this.providerId = options.providerId;
    this.providerName = options.providerName;
    this.exercises = [...(options.exercises ?? [])];
  }

  /** 动态注入或追加题目（例如分页拉取数据库题库后调用） */
  injectExercises(items: PracticeExercise[], replace = false): void {
    if (replace) {
      this.exercises = [...items];
      return;
    }
    const map = new Map<string, PracticeExercise>(this.exercises.map((e) => [e.id, e]));
    for (const item of items) {
      map.set(item.id, item);
    }
    this.exercises = Array.from(map.values());
  }

  queryExercises(filter: ExerciseQueryFilter = {}): PracticeExercise[] {
    let list = this.exercises.filter((ex) => {
      if (filter.bookId && ex.bookId !== filter.bookId) return false;
      if (filter.unitId && ex.unitId !== filter.unitId) return false;
      if (filter.moduleId && ex.moduleId !== filter.moduleId) return false;
      if (filter.kinds && filter.kinds.length > 0 && !filter.kinds.includes(ex.kind)) return false;
      if (
        filter.difficulties &&
        filter.difficulties.length > 0 &&
        !filter.difficulties.includes(ex.difficulty)
      ) {
        return false;
      }
      if (
        filter.knowledgeIds &&
        filter.knowledgeIds.length > 0 &&
        !filter.knowledgeIds.includes(ex.knowledgeId)
      ) {
        return false;
      }
      if (filter.tags && filter.tags.length > 0) {
        const exTags = ex.tags ?? [];
        if (!filter.tags.some((t) => exTags.includes(t))) return false;
      }
      if (
        filter.exerciseIds &&
        filter.exerciseIds.length > 0 &&
        !filter.exerciseIds.includes(ex.id)
      ) {
        return false;
      }
      return true;
    });

    if (filter.shuffle) {
      list = deterministicOrRandomShuffle(list);
    }
    if (filter.limit !== undefined && filter.limit > 0) {
      list = list.slice(0, filter.limit);
    }
    return list;
  }

  getExerciseById(exerciseId: string): PracticeExercise | null {
    return this.exercises.find((e) => e.id === exerciseId) ?? null;
  }
}

/**
 * 初中英语核心练习引擎
 *
 * 特性：
 * - 支持选择题（单选/多选）、填空题（单空/多空）、完形填空（语篇多空选择）开箱即用；
 * - 通过 QuestionTypeRegistry 插件化扩展任意新题型；
 * - 通过 IQuestionBankProvider 动态挂载多个外部题库数据源（如六册教材库、真题库、AI 变式库）；
 * - 交卷自动判分后，若存在 studentId 且已注入 progressService / mistakeBankService，
 *   自动回写学习进度流水并将答错题目归档至错题库。
 */
export class CorePracticeEngine implements IPracticeEngine {
  private readonly registry: QuestionTypeRegistry;
  private readonly providers = new Map<string, IQuestionBankProvider>();
  private readonly sessions = new Map<string, PracticeSessionState>();
  private readonly progressService?: ILearningProgressService;
  private readonly mistakeBankService?: IMistakeBankService;

  constructor(deps: CorePracticeEngineDeps = {}) {
    this.registry = deps.registry ?? new QuestionTypeRegistry(true);
    this.progressService = deps.progressService;
    this.mistakeBankService = deps.mistakeBankService;
    for (const provider of deps.providers ?? []) {
      this.registerQuestionProvider(provider);
    }
  }

  registerQuestionHandler<TExercise extends BaseExercise>(
    handler: IQuestionTypeHandler<TExercise>,
  ): void {
    this.registry.register(handler);
  }

  getQuestionHandler(kind: ExerciseKind): IQuestionTypeHandler | undefined {
    return this.registry.get(kind);
  }

  listSupportedKinds(): Array<{ kind: ExerciseKind; labelZh: string }> {
    return this.registry.listKinds();
  }

  registerQuestionProvider(provider: IQuestionBankProvider): void {
    this.providers.set(provider.providerId, provider);
  }

  unregisterQuestionProvider(providerId: string): void {
    this.providers.delete(providerId);
  }

  async loadExercises(filter: ExerciseQueryFilter = {}): Promise<PracticeExercise[]> {
    const merged = new Map<string, PracticeExercise>();
    for (const provider of this.providers.values()) {
      const items = await provider.queryExercises({
        ...filter,
        // 在聚合层统一执行 shuffle 与 limit，避免多源截断偏差
        limit: undefined,
        shuffle: false,
      });
      for (const item of items) {
        merged.set(item.id, item);
      }
    }

    let list = Array.from(merged.values());
    if (filter.shuffle) {
      list = deterministicOrRandomShuffle(list);
    }
    if (filter.limit !== undefined && filter.limit > 0) {
      list = list.slice(0, filter.limit);
    }
    return list;
  }

  createSession(params: {
    title?: string;
    studentId?: string;
    exercises: PracticeExercise[];
  }): PracticeSessionState {
    const session: PracticeSessionState = {
      sessionId: generateSessionId(),
      title: params.title?.trim() || '英语专项强化练习',
      studentId: params.studentId,
      exercises: [...params.exercises],
      answers: {},
      currentIndex: 0,
      startedAt: Date.now(),
      submittedAt: null,
      status: 'in_progress',
      result: null,
    };
    this.sessions.set(session.sessionId, session);
    return { ...session };
  }

  getSession(sessionId: string): PracticeSessionState | null {
    const found = this.sessions.get(sessionId);
    return found ? { ...found, answers: { ...found.answers } } : null;
  }

  isExerciseAnswered(
    exercise: PracticeExercise,
    answer: ExerciseAnswerValue | undefined,
  ): boolean {
    const handler = this.registry.get(exercise.kind);
    if (!handler) return answer !== undefined && answer !== '';
    return handler.isAnswered(exercise, answer);
  }

  submitAnswer(
    sessionId: string,
    exerciseId: string,
    answer: ExerciseAnswerValue,
  ): PracticeSessionState {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`练习会话不存在（sessionId=${sessionId}）。`);
    }
    if (session.status === 'submitted') {
      throw new Error('该练习会话已交卷，不能继续修改答案。');
    }

    const idx = session.exercises.findIndex((e) => e.id === exerciseId);
    const updated: PracticeSessionState = {
      ...session,
      answers: {
        ...session.answers,
        [exerciseId]: answer,
      },
      currentIndex: idx >= 0 ? idx : session.currentIndex,
    };
    this.sessions.set(sessionId, updated);
    return { ...updated, answers: { ...updated.answers } };
  }

  gradeExercise(
    exercise: PracticeExercise,
    answer: ExerciseAnswerValue | undefined,
  ): ExerciseGradeResult {
    const handler = this.registry.get(exercise.kind);
    if (!handler) {
      throw new Error(
        `未找到题型 "${exercise.kind}" 的处理器，请先通过 registerQuestionHandler 注册。`,
      );
    }
    return handler.grade(exercise, answer);
  }

  async submitSession(sessionId: string): Promise<PracticeSessionGradeReport> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`练习会话不存在（sessionId=${sessionId}）。`);
    }
    if (session.status === 'submitted' && session.result) {
      return session.result;
    }

    const now = Date.now();
    const durationSeconds = Math.max(1, Math.round((now - session.startedAt) / 1000));
    const perQuestionSeconds = Math.max(
      1,
      Math.round(durationSeconds / Math.max(1, session.exercises.length)),
    );

    let earnedPoints = 0;
    let totalPoints = 0;
    let correctQuestionCount = 0;
    const difficultyBreakdown: Partial<
      Record<ExerciseDifficulty, { correct: number; total: number }>
    > = {};
    const knowledgeBreakdown: Record<
      string,
      { knowledgeLabel: string; correct: number; total: number; scoreRatioSum: number }
    > = {};

    const items = session.exercises.map((exercise) => {
      const grade = this.gradeExercise(exercise, session.answers[exercise.id]);
      earnedPoints += grade.earnedPoints;
      totalPoints += grade.maxPoints;
      if (grade.isCorrect) correctQuestionCount += 1;

      const diffEntry = difficultyBreakdown[exercise.difficulty] ?? { correct: 0, total: 0 };
      diffEntry.total += 1;
      if (grade.isCorrect) diffEntry.correct += 1;
      difficultyBreakdown[exercise.difficulty] = diffEntry;

      const kpEntry = knowledgeBreakdown[exercise.knowledgeId] ?? {
        knowledgeLabel: exercise.knowledgeLabel,
        correct: 0,
        total: 0,
        scoreRatioSum: 0,
      };
      kpEntry.total += 1;
      if (grade.isCorrect) kpEntry.correct += 1;
      kpEntry.scoreRatioSum += grade.scoreRatio;
      knowledgeBreakdown[exercise.knowledgeId] = kpEntry;

      return { exercise, grade };
    });

    const totalQuestionCount = session.exercises.length;
    const accuracyPct =
      totalPoints > 0
        ? Math.round((earnedPoints / totalPoints) * 100)
        : totalQuestionCount > 0
          ? Math.round((correctQuestionCount / totalQuestionCount) * 100)
          : 0;

    const report: PracticeSessionGradeReport = {
      sessionId: session.sessionId,
      title: session.title,
      submittedAt: now,
      durationSeconds,
      earnedPoints: Number(earnedPoints.toFixed(1)),
      totalPoints: Number(totalPoints.toFixed(1)),
      correctQuestionCount,
      totalQuestionCount,
      accuracyPct,
      items,
      difficultyBreakdown,
      knowledgeBreakdown,
    };

    this.sessions.set(sessionId, {
      ...session,
      submittedAt: now,
      status: 'submitted',
      result: report,
    });

    // 若会话绑定了学生身份，则自动回写学习进度与错题库
    if (session.studentId) {
      if (this.progressService && items.length > 0) {
        await this.progressService.saveRecordsBatch(
          items.map(({ exercise, grade }) => ({
            studentId: session.studentId!,
            moduleId: exercise.moduleId,
            activityType: 'practice',
            knowledgeId: exercise.knowledgeId,
            knowledgeLabel: exercise.knowledgeLabel,
            bookId: exercise.bookId,
            unitId: exercise.unitId,
            durationSeconds: perQuestionSeconds,
            isCorrect: grade.isCorrect,
            scoreRatio: grade.scoreRatio,
            timestamp: now,
          })),
        );
      }

      if (this.mistakeBankService) {
        const wrongItems = items.filter(({ grade }) => !grade.isCorrect);
        if (wrongItems.length > 0) {
          await this.mistakeBankService.recordMistakesBatch(
            wrongItems.map(({ exercise, grade }) => ({
              studentId: session.studentId!,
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
              explanationZh: exercise.explanationZh,
              tags: exercise.tags,
              timestamp: now,
            })),
          );
        }
      }
    }

    return report;
  }
}
