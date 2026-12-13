/**
 * 初中英语智能推题算法（核心逻辑解耦模块）
 *
 * 综合 4 个可量化维度对候选题目进行打分排序：
 * 1. 薄弱点权重 (weaknessScore, 0..38)：知识点未掌握 / 模糊 / 低正确率越高越优先；
 * 2. 遗忘衰减权重 (forgettingDecayScore, 0..24)：基于艾宾浩斯遗忘半衰期，距上次练习越久越需要巩固；
 * 3. 错题紧急度 (mistakeUrgencyScore, 0..26)：未掌握历史错题按累计错误次数加权优先复现；
 * 4. 难度最近发展区适配 (difficultyFitScore, 0..12)：根据当前掌握水平动态匹配 basic → intermediate → advanced → zhongkao。
 */

import type {
  CoreMistakeItem,
  CoreModuleId,
  KnowledgeDimensionStats,
  KnowledgeProgressLevel,
} from '../contracts/modules';
import type { ExerciseDifficulty, PracticeExercise } from '../practice/types';

export interface QuestionRecommendationRequest {
  candidates: PracticeExercise[];
  knowledgeStats: KnowledgeDimensionStats[];
  mistakes: CoreMistakeItem[];
  moduleId?: CoreModuleId;
  knowledgeId?: string;
  difficulty?: ExerciseDifficulty;
  excludeExerciseIds?: string[];
  limit?: number;
  now?: number;
}

export interface RecommendationScoreBreakdown {
  weaknessScore: number;
  forgettingDecayScore: number;
  mistakeUrgencyScore: number;
  difficultyFitScore: number;
  totalScore: number;
}

export interface RecommendedQuestionItem {
  exercise: PracticeExercise;
  priorityScore: number;
  primaryReasonZh: string;
  reasonTags: string[];
  breakdown: RecommendationScoreBreakdown;
  knowledgeLevel: KnowledgeProgressLevel;
}

const DIFFICULTY_RANK: Record<ExerciseDifficulty, number> = {
  basic: 1,
  intermediate: 2,
  advanced: 3,
  zhongkao: 4,
};

const LEVEL_HALF_LIFE_DAYS: Record<KnowledgeProgressLevel, number> = {
  unlearned: 1,
  not_mastered: 1.5,
  vague: 4,
  mastered: 12,
};

/**
 * 计算艾宾浩斯遗忘衰减紧迫分 (0..24)
 */
export function computeForgettingDecayScore(
  lastPracticedAt: number | null,
  level: KnowledgeProgressLevel,
  now: number,
): number {
  if (!lastPracticedAt) {
    // 尚未练习过的新知识点给予中等探索分，避免永远压过待复习的错题
    return 12;
  }
  const elapsedDays = Math.max(0, (now - lastPracticedAt) / (24 * 60 * 60 * 1000));
  const halfLife = LEVEL_HALF_LIFE_DAYS[level];
  const retention = Math.pow(0.5, elapsedDays / halfLife); // 1 -> 0
  const decayUrgency = 1 - retention;
  return Number((decayUrgency * 24).toFixed(1));
}

/**
 * 根据知识点掌握状态计算“最近发展区”目标难度秩 (1..4)
 */
export function resolveTargetDifficultyRank(
  stats: KnowledgeDimensionStats | undefined,
): number {
  if (!stats || stats.attemptCount === 0) return 1.5; // 新知识先推基础/进阶衔接
  if (stats.progressLevel === 'not_mastered' || stats.accuracyPct < 55) return 1; // 回归基础夯实
  if (stats.progressLevel === 'vague' || stats.accuracyPct < 80) return 2; // 巩固进阶题
  if (stats.attemptCount < 4) return 3; // 已掌握但题量少，推提升题
  return 4; // 熟练掌握，直推中考真题难度
}

/**
 * 基础智能题目推送算法主函数
 */
export function recommendNextQuestions(
  request: QuestionRecommendationRequest,
): RecommendedQuestionItem[] {
  const now = request.now ?? Date.now();
  const limit = Math.max(1, Math.min(50, request.limit ?? 5));
  const excludeSet = new Set(request.excludeExerciseIds ?? []);

  const statsMap = new Map<string, KnowledgeDimensionStats>();
  for (const s of request.knowledgeStats) {
    statsMap.set(s.knowledgeId, s);
  }

  const activeMistakeByExercise = new Map<string, CoreMistakeItem>();
  const activeMistakeCountByKnowledge = new Map<string, number>();
  for (const m of request.mistakes) {
    if (m.mastered) continue;
    activeMistakeByExercise.set(m.exerciseId, m);
    activeMistakeCountByKnowledge.set(
      m.knowledgeId,
      (activeMistakeCountByKnowledge.get(m.knowledgeId) ?? 0) + m.wrongCount,
    );
  }

  const filtered = request.candidates.filter((ex) => {
    if (excludeSet.has(ex.id)) return false;
    if (request.moduleId && ex.moduleId !== request.moduleId) return false;
    if (request.knowledgeId && ex.knowledgeId !== request.knowledgeId) return false;
    if (request.difficulty && ex.difficulty !== request.difficulty) return false;
    return true;
  });

  const scored: RecommendedQuestionItem[] = filtered.map((exercise) => {
    const stat = statsMap.get(exercise.knowledgeId);
    const level: KnowledgeProgressLevel = stat?.progressLevel ?? 'unlearned';
    const exactMistake = activeMistakeByExercise.get(exercise.id);
    const knowledgeWrongTotal = activeMistakeCountByKnowledge.get(exercise.knowledgeId) ?? 0;

    // 1. 薄弱点得分 (0..38)
    let weaknessScore = 20;
    if (level === 'not_mastered') {
      weaknessScore = 32 + Math.round(((100 - (stat?.accuracyPct ?? 0)) / 100) * 6);
    } else if (level === 'vague') {
      weaknessScore = 24 + Math.round(((100 - (stat?.accuracyPct ?? 65)) / 100) * 6);
    } else if (level === 'unlearned') {
      weaknessScore = 22;
    } else {
      // mastered
      weaknessScore = Math.max(6, Math.round(((100 - (stat?.accuracyPct ?? 90)) / 100) * 16));
    }

    // 2. 遗忘衰减得分 (0..24)
    const forgettingDecayScore = computeForgettingDecayScore(
      stat?.lastPracticedAt ?? null,
      level,
      now,
    );

    // 3. 错题复现紧迫得分 (0..26)
    let mistakeUrgencyScore = 0;
    if (exactMistake) {
      mistakeUrgencyScore = Math.min(26, 16 + exactMistake.wrongCount * 3);
    } else if (knowledgeWrongTotal > 0) {
      mistakeUrgencyScore = Math.min(14, 6 + knowledgeWrongTotal * 2);
    }

    // 4. 难度最近发展区适配分 (0..12)
    const targetRank = resolveTargetDifficultyRank(stat);
    const exRank = DIFFICULTY_RANK[exercise.difficulty] ?? 2;
    const distance = Math.abs(targetRank - exRank);
    const difficultyFitScore = Number(Math.max(2, 12 - distance * 3.5).toFixed(1));

    const totalScore = Number(
      Math.min(
        100,
        weaknessScore + forgettingDecayScore + mistakeUrgencyScore + difficultyFitScore,
      ).toFixed(1),
    );

    const reasonTags: string[] = [];
    let primaryReasonZh = '巩固核心考点与梯度进阶';

    if (exactMistake) {
      primaryReasonZh = `历史错题复现（累计出错 ${exactMistake.wrongCount} 次，优先消灭）`;
      reasonTags.push('错题重练');
    } else if (level === 'not_mastered') {
      primaryReasonZh = `薄弱知识点攻坚（当前正确率 ${stat?.accuracyPct ?? 0}%）`;
      reasonTags.push('薄弱攻坚');
    } else if (forgettingDecayScore >= 16) {
      primaryReasonZh = '遗忘曲线进入临界期，建议及时巩固';
      reasonTags.push('遗忘巩固');
    } else if (level === 'unlearned') {
      primaryReasonZh = '未学新考点首轮摸底诊断';
      reasonTags.push('新知摸底');
    } else if (level === 'vague') {
      primaryReasonZh = `概念仍较模糊（正确率 ${stat?.accuracyPct ?? 0}%），强化变式训练`;
      reasonTags.push('模糊强化');
    } else {
      primaryReasonZh = '已掌握考点保持手感与中考难度衔接';
      reasonTags.push('拔高衔接');
    }

    if (difficultyFitScore >= 9) {
      reasonTags.push('难度自适配');
    }
    if (knowledgeWrongTotal > 0 && !exactMistake) {
      reasonTags.push('同类错因巩固');
    }

    return {
      exercise,
      priorityScore: totalScore,
      primaryReasonZh,
      reasonTags,
      breakdown: {
        weaknessScore,
        forgettingDecayScore,
        mistakeUrgencyScore,
        difficultyFitScore,
        totalScore,
      },
      knowledgeLevel: level,
    };
  });

  scored.sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      b.breakdown.mistakeUrgencyScore - a.breakdown.mistakeUrgencyScore ||
      a.exercise.id.localeCompare(b.exercise.id),
  );

  return scored.slice(0, limit);
}
