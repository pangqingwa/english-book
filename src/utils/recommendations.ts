import type {
  BookId,
  CurriculumUnit,
  GrammarPoint,
  MistakeRecord,
  NavSectionId,
  QuizAttemptRecord,
  ReadingArticle,
  TextbookVolume,
  UnitProgressState,
} from '../types/learning';
import { analyzeWeaknesses } from './quizEngine';

export interface RecommendedStudyGoal {
  id: string;
  category: 'unit_task' | 'weak_point' | 'skill_boost';
  badgeLabel: string;
  title: string;
  reason: string;
  actionLabel: string;
  targetSection: NavSectionId;
  targetUnitId?: string;
}

export interface DailyRecommendationInput {
  currentBookId: BookId;
  books: TextbookVolume[];
  units: CurriculumUnit[];
  unitProgress: Record<string, UnitProgressState>;
  mistakes: MistakeRecord[];
  quizAttempts: QuizAttemptRecord[];
  completedGrammarIds: string[];
  grammar: GrammarPoint[];
  vocabDueCount: number;
  completedReadingIds: string[];
  readings: ReadingArticle[];
}

const UNIT_TASK_STEPS: { key: string; label: string }[] = [
  { key: 'intro', label: '单元导入与目标' },
  { key: 'sectionA', label: 'Section A 听说' },
  { key: 'sectionB', label: 'Section B 阅读与语法' },
  { key: 'project', label: 'Project 实践任务' },
  { key: 'review', label: '单元随堂检测' },
];

function getNextPendingTaskStep(progress?: UnitProgressState): {
  nextStepLabel: string;
  remainingCount: number;
} {
  const completed = progress?.completedTasks ?? [];
  const remaining = UNIT_TASK_STEPS.filter((step) => !completed.includes(step.key));
  return {
    nextStepLabel: remaining[0]?.label ?? '单元综合复习',
    remainingCount: remaining.length,
  };
}

function mapMistakeModuleToSection(module?: MistakeRecord['module']): NavSectionId {
  switch (module) {
    case 'grammar':
      return 'grammar';
    case 'vocabulary':
      return 'vocabulary';
    case 'pronunciation':
      return 'pronunciation';
    case 'listening':
      return 'listening';
    case 'reading':
      return 'reading';
    case 'zhongkao':
      return 'zhongkao';
    default:
      return 'mistakes';
  }
}

/**
 * Analyzes incomplete unit tasks and high-frequency error-prone knowledge points
 * to generate 3 concise, actionable daily study goals with direct module jump targets.
 */
export function generateDailyRecommendations(
  input: DailyRecommendationInput,
): RecommendedStudyGoal[] {
  const {
    currentBookId,
    books,
    units,
    unitProgress,
    mistakes,
    quizAttempts,
    completedGrammarIds,
    grammar,
    vocabDueCount,
    completedReadingIds,
    readings,
  } = input;

  const goals: RecommendedStudyGoal[] = [];
  const bookTitleMap = new Map(books.map((b) => [b.id, b.shortTitle]));

  // 1. Analyze incomplete unit tasks: prefer current book, prioritizing in-progress / needs_review units first
  const prioritizeUnits = (list: CurriculumUnit[]) => {
    const incomplete = list.filter((u) => unitProgress[u.id]?.status !== 'completed');
    return incomplete.sort((a, b) => {
      const rank = (u: CurriculumUnit) => {
        const st = unitProgress[u.id]?.status;
        if (st === 'needs_review') return 0;
        if (st === 'in_progress') return 1;
        return 2;
      };
      return rank(a) - rank(b);
    });
  };

  const currentBookIncomplete = prioritizeUnits(units.filter((u) => u.bookId === currentBookId));
  const otherBookIncomplete = prioritizeUnits(units.filter((u) => u.bookId !== currentBookId));
  const orderedIncompleteUnits = [...currentBookIncomplete, ...otherBookIncomplete];

  const primaryUnit = orderedIncompleteUnits[0];
  if (primaryUnit) {
    const progress = unitProgress[primaryUnit.id];
    const { nextStepLabel, remainingCount } = getNextPendingTaskStep(progress);
    const shortBook = bookTitleMap.get(primaryUnit.bookId) ?? primaryUnit.bookId.toUpperCase();
    const isStarted =
      progress?.status === 'in_progress' || progress?.status === 'needs_review';
    goals.push({
      id: `rec-unit-${primaryUnit.id}`,
      category: 'unit_task',
      badgeLabel: isStarted ? '续学未完成单元' : '同步单元任务',
      title: `完成 ${shortBook} ${primaryUnit.unitNumber}「${nextStepLabel}」`,
      reason: isStarted
        ? `《${primaryUnit.title}》尚有 ${remainingCount} 项单元清单未完成`
        : `开启《${primaryUnit.title}》同步学习，共 ${UNIT_TASK_STEPS.length} 项任务`,
      actionLabel: '进入单元',
      targetSection: 'curriculum',
      targetUnitId: primaryUnit.id,
    });
  }

  // 2. Analyze high-frequency error-prone knowledge points from mistakes & quiz history
  const activeMistakes = mistakes.filter((m) => !m.mastered);
  const weaknesses = analyzeWeaknesses(activeMistakes, quizAttempts);

  for (const [idx, w] of weaknesses.slice(0, 2).entries()) {
    if (goals.length >= 3) break;
    const hasMistakes = w.mistakeCount > 0 && activeMistakes.some((m) => m.knowledgeLabel === w.knowledgeLabel);
    const targetSection: NavSectionId = hasMistakes
      ? 'mistakes'
      : mapMistakeModuleToSection(w.module as MistakeRecord['module']);

    goals.push({
      id: `rec-weak-${w.module}-${idx}`,
      category: 'weak_point',
      badgeLabel: '高频易错突破',
      title: `攻克易错点：${w.knowledgeLabel}`,
      reason: hasMistakes
        ? `累计出错 ${w.mistakeCount} 次，${w.recommendedAction}`
        : w.recommendedAction,
      actionLabel: hasMistakes ? '去错题本' : '专项巩固',
      targetSection,
    });
  }

  // 3. If fewer than 3 goals (e.g. student has < 2 weakness items), fill smartly from remaining unit tasks, due vocab, 700L reading, or grammar
  if (goals.length < 3 && orderedIncompleteUnits[1]) {
    const secondUnit = orderedIncompleteUnits[1];
    const progress = unitProgress[secondUnit.id];
    const { nextStepLabel, remainingCount } = getNextPendingTaskStep(progress);
    const shortBook = bookTitleMap.get(secondUnit.bookId) ?? secondUnit.bookId.toUpperCase();
    goals.push({
      id: `rec-unit-${secondUnit.id}`,
      category: 'unit_task',
      badgeLabel: '下节单元预习',
      title: `推进 ${shortBook} ${secondUnit.unitNumber}「${nextStepLabel}」`,
      reason: `《${secondUnit.title}》待完成 ${remainingCount} 项同步任务`,
      actionLabel: '打开单元',
      targetSection: 'curriculum',
      targetUnitId: secondUnit.id,
    });
  }

  if (goals.length < 3 && vocabDueCount > 0) {
    goals.push({
      id: 'rec-vocab-due',
      category: 'skill_boost',
      badgeLabel: '遗忘曲线提醒',
      title: `复习 ${vocabDueCount} 个到期核心词`,
      reason: '按间隔重复节奏及时复习，避免拼写与词义遗忘',
      actionLabel: '背诵词库',
      targetSection: 'vocabulary',
    });
  }

  if (goals.length < 3) {
    const nextLexileReading = readings.find(
      (r) => Boolean(r.lexile) && !completedReadingIds.includes(r.id),
    );
    if (nextLexileReading) {
      goals.push({
        id: `rec-reading-${nextLexileReading.id}`,
        category: 'skill_boost',
        badgeLabel: `蓝思 ${nextLexileReading.lexile} 精读`,
        title: `精读科普短文并完成阅读检测`,
        reason: `推荐篇章：${nextLexileReading.title.split('（')[0]}`,
        actionLabel: '去阅读中心',
        targetSection: 'reading',
      });
    }
  }

  if (goals.length < 3) {
    const nextGrammar = grammar.find((g) => !completedGrammarIds.includes(g.id));
    if (nextGrammar) {
      goals.push({
        id: `rec-grammar-${nextGrammar.id}`,
        category: 'weak_point',
        badgeLabel: '核心语法防错',
        title: `巩固核心语法：${nextGrammar.title}`,
        reason: '结合易错辨析与随堂例句，减少中考语法丢分',
        actionLabel: '学语法',
        targetSection: 'grammar',
      });
    }
  }

  if (goals.length < 3) {
    goals.push({
      id: 'rec-quiz-check',
      category: 'skill_boost',
      badgeLabel: '综合自测诊断',
      title: '完成 1 次随堂诊断测验',
      reason: '通过实战做题自动定位你的薄弱易错知识点',
      actionLabel: '开始测验',
      targetSection: 'quiz',
    });
  }

  return goals.slice(0, 3);
}
