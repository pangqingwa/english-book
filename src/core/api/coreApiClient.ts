/**
 * 前端核心业务 RESTful API 客户端（严格遵循前后端分离规范）
 * 所有数据获取与状态变更均通过 /api/v1/* 接口完成，前端组件零硬编码教材与算法。
 */

import type {
  CoreMistakeItem,
  CoreMistakeSummary,
  CoreModuleId,
  KnowledgeDimensionStats,
  KnowledgeProgressLevel,
  TextbookUnitMeta,
  TextbookVolumeMeta,
} from '../contracts/modules';
import type { SystemArchitectureBlueprint } from '../architecture/blueprintSpec';
import type { ExerciseAnswerValue, ExerciseDifficulty, ExerciseGradeResult } from '../practice/types';
import type { RecommendedQuestionItem } from '../recommendation/questionRecommender';
import type { UnitCompletionStatus } from '../schemas/databaseSchema';
import type { ZhongkaoReviewPlanResult } from '../zhongkao/reviewAlgorithm';
import type { DynamicCurriculumPack, EnrichedKnowledgeNode } from './coreSeedCatalog';
import type { StudentProgressDashboardSnapshot } from './coreApiServer';

export interface KnowledgePointWithProgress extends EnrichedKnowledgeNode {
  questionCount: number;
  attemptCount: number;
  correctCount: number;
  accuracyPct: number;
  progressLevel: KnowledgeProgressLevel;
  lastPracticedAt: number | null;
}

export interface ArchitectureSpecResponse {
  ok: true;
  blueprint: SystemArchitectureBlueprint;
  runtimeStats: {
    mountedVolumes: number;
    mountedUnits: number;
    mountedKnowledgePoints: number;
    mountedQuestions: number;
    registeredQuestionKinds: Array<{ kind: string; labelZh: string }>;
  };
}

export interface KnowledgePointsListResponse {
  ok: true;
  studentId: string;
  total: number;
  volumes: TextbookVolumeMeta[];
  units: TextbookUnitMeta[];
  moduleCounts: Record<string, number>;
  items: KnowledgePointWithProgress[];
}

export interface RecommendationsResponse {
  ok: true;
  studentId: string;
  algorithm: string;
  totalCandidates: number;
  recommendations: RecommendedQuestionItem[];
}

export interface PracticeSubmitResponse {
  ok: true;
  studentId: string;
  exerciseId: string;
  grade: ExerciseGradeResult;
  mistakeAction: 'archived' | 'mastered_on_retry' | 'none';
  updatedKnowledgeStat: KnowledgeDimensionStats | null;
  mistakeSummary: CoreMistakeSummary;
  dashboard: StudentProgressDashboardSnapshot;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `请求失败（HTTP ${resp.status}）`);
  }
  return data as T;
}

export const coreApiClient = {
  getArchitectureSpec(): Promise<ArchitectureSpecResponse> {
    return requestJson<ArchitectureSpecResponse>('/api/v1/architecture/spec');
  },

  listKnowledgePoints(params: {
    studentId: string;
    moduleId?: CoreModuleId;
    bookId?: string;
    unitId?: string;
  }): Promise<KnowledgePointsListResponse> {
    const qs = new URLSearchParams({ studentId: params.studentId });
    if (params.moduleId) qs.set('moduleId', params.moduleId);
    if (params.bookId) qs.set('bookId', params.bookId);
    if (params.unitId) qs.set('unitId', params.unitId);
    return requestJson<KnowledgePointsListResponse>(`/api/v1/knowledge-points?${qs.toString()}`);
  },

  importCurriculumPack(pack: DynamicCurriculumPack): Promise<{
    ok: true;
    packName: string;
    imported: {
      addedVolumes: number;
      addedUnits: number;
      addedKnowledgePoints: number;
      exercisesCount: number;
    };
  }> {
    return requestJson('/api/v1/knowledge-points/import', {
      method: 'POST',
      body: JSON.stringify(pack),
    });
  },

  recommendQuestions(params: {
    studentId: string;
    moduleId?: CoreModuleId;
    knowledgeId?: string;
    difficulty?: ExerciseDifficulty;
    excludeExerciseIds?: string[];
    limit?: number;
  }): Promise<RecommendationsResponse> {
    return requestJson<RecommendationsResponse>('/api/v1/recommendations/next', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  submitPracticeAnswer(params: {
    studentId: string;
    exerciseId: string;
    answer: ExerciseAnswerValue;
    durationSeconds?: number;
  }): Promise<PracticeSubmitResponse> {
    return requestJson<PracticeSubmitResponse>('/api/v1/practice/submit', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  getStudentProgress(studentId: string): Promise<{
    ok: true;
    dashboard: StudentProgressDashboardSnapshot;
  }> {
    return requestJson(`/api/v1/students/${encodeURIComponent(studentId)}/progress`);
  },

  updateUnitStatus(
    studentId: string,
    unitId: string,
    status: UnitCompletionStatus,
    completionPct?: number,
  ): Promise<{ ok: true; dashboard: StudentProgressDashboardSnapshot }> {
    return requestJson(
      `/api/v1/students/${encodeURIComponent(studentId)}/units/${encodeURIComponent(unitId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, completionPct }),
      },
    );
  },

  listMistakes(
    studentId: string,
    filter?: { moduleId?: CoreModuleId; mastered?: boolean },
  ): Promise<{
    ok: true;
    studentId: string;
    summary: CoreMistakeSummary;
    items: CoreMistakeItem[];
  }> {
    const qs = new URLSearchParams();
    if (filter?.moduleId) qs.set('moduleId', filter.moduleId);
    if (filter?.mastered !== undefined) qs.set('mastered', String(filter.mastered));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson(`/api/v1/students/${encodeURIComponent(studentId)}/mistakes${suffix}`);
  },

  updateMistakeStatus(
    studentId: string,
    exerciseId: string,
    patch: { mastered?: boolean; toggleFavorite?: boolean },
  ): Promise<{
    ok: true;
    item: CoreMistakeItem;
    summary: CoreMistakeSummary;
    dashboard: StudentProgressDashboardSnapshot;
  }> {
    return requestJson(
      `/api/v1/students/${encodeURIComponent(studentId)}/mistakes/${encodeURIComponent(exerciseId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  },

  generateZhongkaoReviewPlan(params: {
    studentId: string;
    daysUntilExam: number;
    dailyGoalMinutes: number;
  }): Promise<{ ok: true; plan: ZhongkaoReviewPlanResult }> {
    return requestJson('/api/v1/zhongkao/review-plan', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  probeGetEndpoint(pathUrl: string): Promise<unknown> {
    if (!pathUrl.startsWith('/api/v1/')) {
      return Promise.reject(new Error('仅允许调试 /api/v1/ 规范接口。'));
    }
    return requestJson(pathUrl);
  },
};
