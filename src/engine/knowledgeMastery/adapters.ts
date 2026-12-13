import type {
  GrammarPoint,
  MistakeRecord,
  QuizQuestion,
  VocabProgressRecord,
} from '../../types/learning';
import type { GradedQuestionItem } from '../../utils/quizEngine';
import { defaultKnowledgeMasteryEngine } from './masteryEngine';
import type {
  IKnowledgeAssessmentEngine,
  ITextbookUnitTestAdapter,
  KnowledgeMasteryRecord,
  KnowledgePointDescriptor,
  NextStageLearningPlan,
  PerformanceSignal,
} from './types';

/**
 * 通用教材单元测试挂载工厂函数（完全解耦）
 *
 * 后期接入任意新教材单元测试（例如人教版 Unit 1 检测、外研版模块测试、自定义 JSON 题库）时，
 * 只需传入字段映射器，无需修改评估引擎核心代码。
 */
export function createUnitTestMountAdapter<TQuestion, TResult>(config: {
  adapterId: string;
  name: string;
  getKnowledgeDescriptor: (question: TQuestion, index: number) => KnowledgePointDescriptor;
  getQuestionKnowledgeId: (question: TQuestion) => string;
  mapResultToSignal: (result: TResult, now: number) => PerformanceSignal;
}): ITextbookUnitTestAdapter<TQuestion, TResult> {
  return {
    adapterId: config.adapterId,
    name: config.name,

    extractCatalog(questions: TQuestion[]): KnowledgePointDescriptor[] {
      const byId = new Map<string, KnowledgePointDescriptor>();
      questions.forEach((q, idx) => {
        const desc = config.getKnowledgeDescriptor(q, idx);
        if (!byId.has(desc.id)) {
          byId.set(desc.id, desc);
        }
      });
      return Array.from(byId.values());
    },

    toPerformanceSignals(results: TResult[], now = Date.now()): PerformanceSignal[] {
      return results.map((res) => config.mapResultToSignal(res, now));
    },

    selectNextTestItems(
      questions: TQuestion[],
      plan: NextStageLearningPlan,
      maxQuestions = 10,
    ): TQuestion[] {
      if (questions.length === 0 || plan.items.length === 0) return [];

      // 按推荐计划顺序将每个知识点的题目池分组
      const questionsByKnowledge = new Map<string, TQuestion[]>();
      for (const q of questions) {
        const kpId = config.getQuestionKnowledgeId(q);
        const list = questionsByKnowledge.get(kpId) ?? [];
        list.push(q);
        questionsByKnowledge.set(kpId, list);
      }

      const selected: TQuestion[] = [];
      const seenSet = new Set<TQuestion>();

      // 第一轮：按推荐优先级，每个知识点优先抽取 1~2 道题（未掌握多抽1题）
      for (const item of plan.items) {
        if (selected.length >= maxQuestions) break;
        const pool = questionsByKnowledge.get(item.knowledgeId) ?? [];
        const takeCount = item.category === 'remediate_not_mastered' ? 2 : 1;
        let taken = 0;
        for (const q of pool) {
          if (selected.length >= maxQuestions || taken >= takeCount) break;
          if (!seenSet.has(q)) {
            selected.push(q);
            seenSet.add(q);
            taken += 1;
          }
        }
      }

      // 第二轮：若未填满 maxQuestions，继续从推荐列表对应题池中补足
      if (selected.length < maxQuestions) {
        for (const item of plan.items) {
          const pool = questionsByKnowledge.get(item.knowledgeId) ?? [];
          for (const q of pool) {
            if (selected.length >= maxQuestions) break;
            if (!seenSet.has(q)) {
              selected.push(q);
              seenSet.add(q);
            }
          }
        }
      }

      return selected;
    },
  };
}

/**
 * 当前系统内置题库（QuizQuestion + GradedQuestionItem）标准挂载适配器
 */
export const builtInQuizUnitTestAdapter = createUnitTestMountAdapter<
  QuizQuestion,
  GradedQuestionItem
>({
  adapterId: 'builtin-junior-english-quiz',
  name: '初中英语内置题库与单元测试适配器',
  getKnowledgeDescriptor: (q, idx) => ({
    id: q.knowledgeId,
    label: q.knowledgeLabel,
    domain: q.module,
    bookId: q.bookId,
    unitId: q.unitId,
    orderIndex: idx,
    difficulty: q.difficulty,
    tags: [q.module, q.type],
  }),
  getQuestionKnowledgeId: (q) => q.knowledgeId,
  mapResultToSignal: (item, now) => ({
    knowledgeId: item.question.knowledgeId,
    isCorrect: item.isCorrect,
    scoreRatio: item.isCorrect ? 1 : 0,
    difficulty: item.question.difficulty,
    source: 'quiz',
    timestamp: now,
  }),
});

/**
 * 综合当前系统的题库与语法大纲，生成完整的知识点目录（去重并保持顺序）
 */
export function buildUnifiedKnowledgeCatalog(params: {
  questions: QuizQuestion[];
  grammar?: GrammarPoint[];
}): KnowledgePointDescriptor[] {
  const byId = new Map<string, KnowledgePointDescriptor>();
  let order = 0;

  // 1. 优先挂载语法知识体系
  for (const g of params.grammar ?? []) {
    byId.set(g.id, {
      id: g.id,
      label: g.title,
      domain: 'grammar',
      bookId: g.bookId,
      unitId: g.unitId,
      orderIndex: order++,
      tags: ['grammar', g.category],
    });
  }

  // 2. 合并题库中所有单元测试与专项题的知识点
  const quizDescriptors = builtInQuizUnitTestAdapter.extractCatalog(params.questions);
  for (const desc of quizDescriptors) {
    if (!byId.has(desc.id)) {
      byId.set(desc.id, {
        ...desc,
        orderIndex: order++,
      });
    } else {
      // 补全 bookId / unitId 等元信息
      const prev = byId.get(desc.id)!;
      byId.set(desc.id, {
        ...prev,
        bookId: prev.bookId ?? desc.bookId,
        unitId: prev.unitId ?? desc.unitId,
      });
    }
  }

  return Array.from(byId.values());
}

/**
 * 从系统既有持久化数据（错题本、已完成语法、词汇记忆记录）冷启动水合知识点掌握状态，
 * 保证旧用户升级后即可无缝获得准确的掌握度标记与下一阶段推荐。
 */
export function hydrateKnowledgeMasteryState(params: {
  existingMastery?: Record<string, KnowledgeMasteryRecord>;
  mistakes?: MistakeRecord[];
  completedGrammarIds?: string[];
  vocabProgress?: Record<string, VocabProgressRecord>;
  engine?: IKnowledgeAssessmentEngine;
  now?: number;
}): Record<string, KnowledgeMasteryRecord> {
  const engine = params.engine ?? defaultKnowledgeMasteryEngine;
  const now = params.now ?? Date.now();
  const state: Record<string, KnowledgeMasteryRecord> = {
    ...(params.existingMastery ?? {}),
  };

  // 1. 同步已完成语法知识点（仅在无精细记录时初始化为已掌握）
  for (const gid of params.completedGrammarIds ?? []) {
    if (!state[gid]) {
      state[gid] = engine.evaluateSignal(undefined, {
        knowledgeId: gid,
        isCorrect: true,
        scoreRatio: 1,
        source: 'grammar_completed',
        timestamp: now,
      });
    }
  }

  // 2. 同步历史错题本中的考点状态
  for (const m of params.mistakes ?? []) {
    if (state[m.knowledgeId]) continue;
    let rec: KnowledgeMasteryRecord | undefined;
    const wrongLoops = Math.min(3, Math.max(1, m.wrongCount));
    for (let i = 0; i < wrongLoops; i++) {
      rec = engine.evaluateSignal(rec, {
        knowledgeId: m.knowledgeId,
        isCorrect: false,
        source: 'legacy_mistake',
        timestamp: m.lastWrongAt || now,
      });
    }
    if (m.mastered) {
      rec = engine.evaluateSignal(rec, {
        knowledgeId: m.knowledgeId,
        isCorrect: true,
        source: 'mistake_mastered',
        timestamp: now,
      });
      rec = engine.evaluateSignal(rec, {
        knowledgeId: m.knowledgeId,
        isCorrect: true,
        source: 'mistake_mastered',
        timestamp: now,
      });
    }
    if (rec) {
      state[m.knowledgeId] = rec;
    }
  }

  return state;
}
