import type { MistakeRecord, QuizAttemptRecord, QuizQuestion } from '../types/learning';

export function normalizeAnswerText(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ');
}

export function normalizeSentenceText(val: string): string {
  return normalizeAnswerText(val).replace(/[.!?。！？]+$/g, '');
}

export function isQuestionCorrect(
  question: QuizQuestion,
  userAnswer: string | string[] | undefined,
): boolean {
  if (userAnswer === undefined) return false;

  if (question.type === 'multiple_choice') {
    const expected = Array.isArray(question.correctAnswer)
      ? [...question.correctAnswer].map(normalizeAnswerText).sort()
      : [normalizeAnswerText(question.correctAnswer)];
    const actual = Array.isArray(userAnswer)
      ? [...userAnswer].map(normalizeAnswerText).sort()
      : [normalizeAnswerText(userAnswer)];
    if (expected.length !== actual.length) return false;
    return expected.every((v, idx) => v === actual[idx]);
  }

  const actualStr = Array.isArray(userAnswer) ? userAnswer.join(' ') : userAnswer;
  if (!actualStr.trim()) return false;

  const expectedList = Array.isArray(question.correctAnswer)
    ? question.correctAnswer
    : [question.correctAnswer];

  if (question.type === 'word_order' || question.type === 'error_correction') {
    const normActual = normalizeSentenceText(actualStr);
    return expectedList.some((exp) => normalizeSentenceText(exp) === normActual);
  }

  const normActual = normalizeAnswerText(actualStr);
  return expectedList.some((exp) => normalizeAnswerText(exp) === normActual);
}

export interface GradedQuestionItem {
  question: QuizQuestion;
  userAnswer: string;
  isCorrect: boolean;
  earnedPoints: number;
}

export interface GradedQuizResult {
  score: number;
  totalPoints: number;
  correctCount: number;
  totalCount: number;
  accuracyPct: number;
  items: GradedQuestionItem[];
  moduleBreakdown: Record<string, { correct: number; total: number }>;
}

export function gradeQuizAttempt(
  questions: QuizQuestion[],
  answers: Record<string, string | string[]>,
): GradedQuizResult {
  let score = 0;
  let totalPoints = 0;
  let correctCount = 0;
  const moduleBreakdown: Record<string, { correct: number; total: number }> = {};

  const items: GradedQuestionItem[] = questions.map((question) => {
    const rawAns = answers[question.id];
    const userAnswer = Array.isArray(rawAns) ? rawAns.join(', ') : (rawAns ?? '');
    const correct = isQuestionCorrect(question, rawAns);
    totalPoints += question.points;

    if (!moduleBreakdown[question.module]) {
      moduleBreakdown[question.module] = { correct: 0, total: 0 };
    }
    moduleBreakdown[question.module].total += 1;

    if (correct) {
      score += question.points;
      correctCount += 1;
      moduleBreakdown[question.module].correct += 1;
    }

    return {
      question,
      userAnswer,
      isCorrect: correct,
      earnedPoints: correct ? question.points : 0,
    };
  });

  const totalCount = questions.length;
  const accuracyPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;

  return {
    score,
    totalPoints,
    correctCount,
    totalCount,
    accuracyPct,
    items,
    moduleBreakdown,
  };
}

export function mergeMistakeRecords(
  existingMistakes: MistakeRecord[],
  gradedItems: GradedQuestionItem[],
  now = Date.now(),
): MistakeRecord[] {
  const byQuestionId = new Map<string, MistakeRecord>();
  for (const m of existingMistakes) {
    byQuestionId.set(m.questionId, { ...m });
  }

  for (const item of gradedItems) {
    if (item.isCorrect) continue;
    const expectedStr = Array.isArray(item.question.correctAnswer)
      ? item.question.correctAnswer.join(' / ')
      : item.question.correctAnswer;

    const prev = byQuestionId.get(item.question.id);
    if (prev) {
      byQuestionId.set(item.question.id, {
        ...prev,
        lastUserAnswer: item.userAnswer || '（未作答）',
        wrongCount: prev.wrongCount + 1,
        lastWrongAt: now,
        mastered: false,
      });
    } else {
      byQuestionId.set(item.question.id, {
        id: `m-${item.question.id}`,
        questionId: item.question.id,
        prompt: item.question.prompt,
        knowledgeId: item.question.knowledgeId,
        knowledgeLabel: item.question.knowledgeLabel,
        module: item.question.module,
        unitId: item.question.unitId,
        correctAnswer: expectedStr,
        lastUserAnswer: item.userAnswer || '（未作答）',
        wrongCount: 1,
        firstWrongAt: now,
        lastWrongAt: now,
        mastered: false,
        isFavorite: false,
        explanationZh: item.question.explanationZh,
      });
    }
  }

  return Array.from(byQuestionId.values()).sort((a, b) => b.lastWrongAt - a.lastWrongAt);
}

export interface WeaknessInsight {
  module: string;
  knowledgeLabel: string;
  mistakeCount: number;
  recommendedAction: string;
}

export function analyzeWeaknesses(
  mistakes: MistakeRecord[],
  attempts: QuizAttemptRecord[],
): WeaknessInsight[] {
  const activeMistakes = mistakes.filter((m) => !m.mastered);
  const grouped = new Map<string, { module: string; label: string; count: number }>();

  for (const m of activeMistakes) {
    const key = `${m.module}::${m.knowledgeLabel}`;
    const prev = grouped.get(key);
    if (prev) {
      prev.count += m.wrongCount;
    } else {
      grouped.set(key, {
        module: m.module,
        label: m.knowledgeLabel,
        count: m.wrongCount,
      });
    }
  }

  const insights: WeaknessInsight[] = Array.from(grouped.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((g) => ({
      module: g.module,
      knowledgeLabel: g.label,
      mistakeCount: g.count,
      recommendedAction:
        g.module === 'grammar'
          ? '前往语法学习中心复习对应句型动画并重做错题'
          : g.module === 'pronunciation'
            ? '前往发音中心对比相似音标口型并听辨跟读'
            : g.module === 'vocabulary'
              ? '将该知识点词汇加入今日间隔复习队列'
              : '进入专项练习重做对应错题巩固',
    }));

  if (insights.length === 0 && attempts.length > 0) {
    const moduleStats: Record<string, { correct: number; total: number }> = {};
    for (const att of attempts) {
      for (const [mod, counts] of Object.entries(att.moduleBreakdown)) {
        if (!moduleStats[mod]) moduleStats[mod] = { correct: 0, total: 0 };
        moduleStats[mod].correct += counts.correct;
        moduleStats[mod].total += counts.total;
      }
    }
    for (const [mod, counts] of Object.entries(moduleStats)) {
      const rate = counts.total > 0 ? counts.correct / counts.total : 1;
      if (rate < 0.8) {
        insights.push({
          module: mod,
          knowledgeLabel: `${mod} 综合正确率偏低 (${Math.round(rate * 100)}%)`,
          mistakeCount: counts.total - counts.correct,
          recommendedAction: '建议完成一次该模块的10题专项巩固练习',
        });
      }
    }
  }

  return insights;
}
