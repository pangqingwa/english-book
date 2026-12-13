import type {
  CoreMistakeItem,
  CoreMistakeQueryFilter,
  CoreMistakeSummary,
  IMistakeBankService,
  IStorageDriver,
  RecordMistakeInput,
} from '../contracts/modules';

const MISTAKES_KEY_PREFIX = 'ems_core_mistakes_v1_';

function generateMistakeId(exerciseId: string): string {
  return `mk_${exerciseId}`;
}

/**
 * 错题库管理核心服务
 *
 * 职责：
 * 1. 按学生 ID 隔离持久化错题，重复做错自动累加 wrongCount 并重置掌握态；
 * 2. 支持按模块、册别、单元、知识点、难度、标签、掌握态检索与筛选；
 * 3. 一键生成错题重练题目 ID 队列与薄弱知识点汇总。
 */
export class MistakeBankService implements IMistakeBankService {
  constructor(private readonly storage: IStorageDriver) {}

  private getKey(studentId: string): string {
    const clean = studentId.trim();
    if (!clean) throw new Error('错题库操作失败：缺少有效的 studentId。');
    return `${MISTAKES_KEY_PREFIX}${clean}`;
  }

  private async loadList(studentId: string): Promise<CoreMistakeItem[]> {
    const data = await this.storage.getItem<CoreMistakeItem[]>(this.getKey(studentId));
    return Array.isArray(data) ? data : [];
  }

  private async saveList(studentId: string, items: CoreMistakeItem[]): Promise<void> {
    const sorted = [...items].sort((a, b) => b.lastWrongAt - a.lastWrongAt);
    await this.storage.setItem(this.getKey(studentId), sorted);
  }

  async recordMistake(input: RecordMistakeInput): Promise<CoreMistakeItem> {
    const list = await this.loadList(input.studentId);
    const now = input.timestamp ?? Date.now();
    const idx = list.findIndex((item) => item.exerciseId === input.exerciseId);

    let result: CoreMistakeItem;
    if (idx >= 0) {
      const prev = list[idx];
      result = {
        ...prev,
        prompt: input.prompt || prev.prompt,
        lastUserAnswer: input.userAnswer || '（未作答）',
        correctAnswer: input.correctAnswer || prev.correctAnswer,
        explanationZh: input.explanationZh || prev.explanationZh,
        wrongCount: prev.wrongCount + 1,
        lastWrongAt: now,
        mastered: false,
        tags: Array.from(new Set([...prev.tags, ...(input.tags ?? [])])),
      };
      list[idx] = result;
    } else {
      result = {
        mistakeId: generateMistakeId(input.exerciseId),
        studentId: input.studentId.trim(),
        exerciseId: input.exerciseId,
        kind: input.kind,
        moduleId: input.moduleId,
        difficulty: input.difficulty,
        knowledgeId: input.knowledgeId,
        knowledgeLabel: input.knowledgeLabel,
        bookId: input.bookId,
        unitId: input.unitId,
        prompt: input.prompt,
        lastUserAnswer: input.userAnswer || '（未作答）',
        correctAnswer: input.correctAnswer,
        explanationZh: input.explanationZh,
        tags: Array.from(new Set(input.tags ?? [])),
        wrongCount: 1,
        firstWrongAt: now,
        lastWrongAt: now,
        mastered: false,
        isFavorite: false,
      };
      list.unshift(result);
    }

    await this.saveList(input.studentId, list);
    return result;
  }

  async recordMistakesBatch(inputs: RecordMistakeInput[]): Promise<CoreMistakeItem[]> {
    const results: CoreMistakeItem[] = [];
    for (const input of inputs) {
      results.push(await this.recordMistake(input));
    }
    return results;
  }

  async listMistakes(
    studentId: string,
    filter: CoreMistakeQueryFilter = {},
  ): Promise<CoreMistakeItem[]> {
    const list = await this.loadList(studentId);
    return list.filter((item) => {
      if (filter.moduleId && item.moduleId !== filter.moduleId) return false;
      if (filter.bookId && item.bookId !== filter.bookId) return false;
      if (filter.unitId && item.unitId !== filter.unitId) return false;
      if (filter.knowledgeId && item.knowledgeId !== filter.knowledgeId) return false;
      if (filter.difficulty && item.difficulty !== filter.difficulty) return false;
      if (filter.tag && !item.tags.includes(filter.tag)) return false;
      if (filter.mastered !== undefined && item.mastered !== filter.mastered) return false;
      if (filter.isFavorite !== undefined && item.isFavorite !== filter.isFavorite) return false;
      return true;
    });
  }

  async markMastered(
    studentId: string,
    exerciseId: string,
    mastered: boolean,
  ): Promise<CoreMistakeItem | null> {
    const list = await this.loadList(studentId);
    const idx = list.findIndex((item) => item.exerciseId === exerciseId);
    if (idx < 0) return null;
    const updated: CoreMistakeItem = {
      ...list[idx],
      mastered,
      masteredAt: mastered ? Date.now() : undefined,
    };
    list[idx] = updated;
    await this.saveList(studentId, list);
    return updated;
  }

  async toggleFavorite(studentId: string, exerciseId: string): Promise<CoreMistakeItem | null> {
    const list = await this.loadList(studentId);
    const idx = list.findIndex((item) => item.exerciseId === exerciseId);
    if (idx < 0) return null;
    const updated: CoreMistakeItem = {
      ...list[idx],
      isFavorite: !list[idx].isFavorite,
    };
    list[idx] = updated;
    await this.saveList(studentId, list);
    return updated;
  }

  async removeMistake(studentId: string, exerciseId: string): Promise<boolean> {
    const list = await this.loadList(studentId);
    const next = list.filter((item) => item.exerciseId !== exerciseId);
    if (next.length === list.length) return false;
    await this.saveList(studentId, next);
    return true;
  }

  async buildRepracticeQueue(studentId: string, limit = 10): Promise<string[]> {
    const active = await this.listMistakes(studentId, { mastered: false });
    return [...active]
      .sort((a, b) => b.wrongCount - a.wrongCount || b.lastWrongAt - a.lastWrongAt)
      .slice(0, Math.max(1, limit))
      .map((item) => item.exerciseId);
  }

  async summarizeMistakes(studentId: string): Promise<CoreMistakeSummary> {
    const list = await this.loadList(studentId);
    const activeCount = list.filter((i) => !i.mastered).length;
    const masteredCount = list.length - activeCount;

    const byTag: Record<string, number> = {};
    const byKnowledgeMap = new Map<
      string,
      { knowledgeId: string; knowledgeLabel: string; activeCount: number; totalWrongCount: number }
    >();

    for (const item of list) {
      for (const tag of item.tags) {
        byTag[tag] = (byTag[tag] ?? 0) + 1;
      }
      if (!item.mastered) {
        const prev = byKnowledgeMap.get(item.knowledgeId) ?? {
          knowledgeId: item.knowledgeId,
          knowledgeLabel: item.knowledgeLabel,
          activeCount: 0,
          totalWrongCount: 0,
        };
        byKnowledgeMap.set(item.knowledgeId, {
          ...prev,
          activeCount: prev.activeCount + 1,
          totalWrongCount: prev.totalWrongCount + item.wrongCount,
        });
      }
    }

    const topWeakKnowledge = Array.from(byKnowledgeMap.values())
      .sort((a, b) => b.totalWrongCount - a.totalWrongCount)
      .slice(0, 5);

    return {
      studentId,
      totalCount: list.length,
      activeCount,
      masteredCount,
      byTag,
      topWeakKnowledge,
    };
  }
}
