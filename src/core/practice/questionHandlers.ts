import type {
  BaseExercise,
  ClozeExercise,
  ExerciseAnswerValue,
  ExerciseGradeResult,
  ExerciseKind,
  ExerciseOption,
  FillBlankExercise,
  IQuestionTypeHandler,
  MultipleChoiceExercise,
  PracticeExercise,
  SingleChoiceExercise,
  SubBlankGradeResult,
} from './types';

/**
 * 文本归一化：去除首尾空白、折叠连续空格、统一弯引号与大小写，提升填空题判分宽容度
 */
export function normalizeTextAnswer(raw: string, caseSensitive = false): string {
  const cleaned = raw
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ');
  return caseSensitive ? cleaned : cleaned.toLowerCase();
}

function formatOptionDisplay(options: ExerciseOption[], key: string): string {
  if (!key) return '（未作答）';
  const matched = options.find((o) => o.key.toLowerCase() === key.toLowerCase());
  return matched ? `${matched.key}. ${matched.label}` : key;
}

/** 1. 单项选择题处理器 */
export const singleChoiceHandler: IQuestionTypeHandler<SingleChoiceExercise, string> = {
  kind: 'single_choice',
  labelZh: '单项选择题',

  isAnswered(_exercise, answer) {
    return typeof answer === 'string' && answer.trim().length > 0;
  },

  grade(exercise, answer) {
    const chosenKey = typeof answer === 'string' ? answer.trim() : '';
    const isCorrect =
      chosenKey.length > 0 &&
      normalizeTextAnswer(chosenKey) === normalizeTextAnswer(exercise.correctOptionKey);

    return {
      exerciseId: exercise.id,
      kind: exercise.kind,
      isCorrect,
      scoreRatio: isCorrect ? 1 : 0,
      earnedPoints: isCorrect ? exercise.points : 0,
      maxPoints: exercise.points,
      formattedUserAnswer: formatOptionDisplay(exercise.options, chosenKey),
      formattedCorrectAnswer: formatOptionDisplay(exercise.options, exercise.correctOptionKey),
      explanationZh: exercise.explanationZh,
    };
  },
};

/** 2. 多项选择题处理器 */
export const multipleChoiceHandler: IQuestionTypeHandler<MultipleChoiceExercise, string[]> = {
  kind: 'multiple_choice',
  labelZh: '多项选择题',

  isAnswered(_exercise, answer) {
    return Array.isArray(answer) && answer.length > 0;
  },

  grade(exercise, answer) {
    const chosenKeys = Array.isArray(answer)
      ? Array.from(new Set(answer.map((k) => k.trim()).filter(Boolean)))
      : [];
    const expectedNorm = Array.from(
      new Set(exercise.correctOptionKeys.map((k) => normalizeTextAnswer(k))),
    ).sort();
    const chosenNorm = chosenKeys.map((k) => normalizeTextAnswer(k)).sort();

    const isCorrect =
      expectedNorm.length > 0 &&
      expectedNorm.length === chosenNorm.length &&
      expectedNorm.every((v, idx) => v === chosenNorm[idx]);

    return {
      exerciseId: exercise.id,
      kind: exercise.kind,
      isCorrect,
      scoreRatio: isCorrect ? 1 : 0,
      earnedPoints: isCorrect ? exercise.points : 0,
      maxPoints: exercise.points,
      formattedUserAnswer:
        chosenKeys.length > 0
          ? chosenKeys.map((k) => formatOptionDisplay(exercise.options, k)).join(' / ')
          : '（未作答）',
      formattedCorrectAnswer: exercise.correctOptionKeys
        .map((k) => formatOptionDisplay(exercise.options, k))
        .join(' / '),
      explanationZh: exercise.explanationZh,
    };
  },
};

/** 3. 填空题处理器（支持单空与多空，自动按空计分） */
export const fillBlankHandler: IQuestionTypeHandler<
  FillBlankExercise,
  string | Record<string, string>
> = {
  kind: 'fill_blank',
  labelZh: '填空题',

  isAnswered(exercise, answer) {
    if (!answer) return false;
    if (typeof answer === 'string') return answer.trim().length > 0;
    if (typeof answer === 'object') {
      return exercise.blanks.some((b) => (answer[b.blankId] ?? '').trim().length > 0);
    }
    return false;
  },

  grade(exercise, answer) {
    const mapAnswer: Record<string, string> =
      typeof answer === 'string'
        ? { [exercise.blanks[0]?.blankId ?? '1']: answer }
        : answer && typeof answer === 'object'
          ? answer
          : {};

    const subResults: SubBlankGradeResult[] = exercise.blanks.map((blank, idx) => {
      const rawUser = (mapAnswer[blank.blankId] ?? '').trim();
      const normUser = normalizeTextAnswer(rawUser, blank.caseSensitive);
      const isBlankCorrect =
        rawUser.length > 0 &&
        blank.acceptedAnswers.some(
          (accepted) => normalizeTextAnswer(accepted, blank.caseSensitive) === normUser,
        );

      return {
        blankId: blank.blankId,
        label: `第 ${idx + 1} 空`,
        userAnswer: rawUser || '（未作答）',
        expectedAnswer: blank.acceptedAnswers.join(' / '),
        isCorrect: isBlankCorrect,
      };
    });

    const totalBlanks = Math.max(1, subResults.length);
    const correctBlanks = subResults.filter((s) => s.isCorrect).length;
    const scoreRatio = Number((correctBlanks / totalBlanks).toFixed(4));
    const isCorrect = correctBlanks === subResults.length && subResults.length > 0;
    const earnedPoints = Number((exercise.points * scoreRatio).toFixed(1));

    return {
      exerciseId: exercise.id,
      kind: exercise.kind,
      isCorrect,
      scoreRatio,
      earnedPoints,
      maxPoints: exercise.points,
      formattedUserAnswer: subResults.map((s) => `${s.label}: ${s.userAnswer}`).join('；'),
      formattedCorrectAnswer: subResults.map((s) => `${s.label}: ${s.expectedAnswer}`).join('；'),
      explanationZh: exercise.explanationZh,
      subResults,
    };
  },
};

/** 4. 完形填空处理器（语篇多空选择、逐空自动判分与比例得分） */
export const clozeHandler: IQuestionTypeHandler<ClozeExercise, Record<string, string>> = {
  kind: 'cloze',
  labelZh: '完形填空',

  isAnswered(exercise, answer) {
    if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return false;
    return exercise.blanks.some((b) => (answer[b.blankId] ?? '').trim().length > 0);
  },

  grade(exercise, answer) {
    const mapAnswer =
      answer && typeof answer === 'object' && !Array.isArray(answer) ? answer : {};

    const subResults: SubBlankGradeResult[] = exercise.blanks.map((blank) => {
      const chosenKey = (mapAnswer[blank.blankId] ?? '').trim();
      const isBlankCorrect =
        chosenKey.length > 0 &&
        normalizeTextAnswer(chosenKey) === normalizeTextAnswer(blank.correctOptionKey);

      return {
        blankId: blank.blankId,
        label: `(${blank.index})`,
        userAnswer: formatOptionDisplay(blank.options, chosenKey),
        expectedAnswer: formatOptionDisplay(blank.options, blank.correctOptionKey),
        isCorrect: isBlankCorrect,
        explanationZh: blank.explanationZh,
      };
    });

    const totalBlanks = Math.max(1, subResults.length);
    const correctBlanks = subResults.filter((s) => s.isCorrect).length;
    const scoreRatio = Number((correctBlanks / totalBlanks).toFixed(4));
    const isCorrect = correctBlanks === subResults.length && subResults.length > 0;
    const earnedPoints = Number((exercise.points * scoreRatio).toFixed(1));

    return {
      exerciseId: exercise.id,
      kind: exercise.kind,
      isCorrect,
      scoreRatio,
      earnedPoints,
      maxPoints: exercise.points,
      formattedUserAnswer: subResults.map((s) => `${s.label} ${s.userAnswer}`).join('；'),
      formattedCorrectAnswer: subResults.map((s) => `${s.label} ${s.expectedAnswer}`).join('；'),
      explanationZh: exercise.explanationZh,
      subResults,
    };
  },
};

/**
 * 题型处理器注册中心：支持热插拔新题型而不修改核心引擎
 */
export class QuestionTypeRegistry {
  private readonly handlers = new Map<ExerciseKind, IQuestionTypeHandler<BaseExercise, unknown>>();

  constructor(includeBuiltIns = true) {
    if (includeBuiltIns) {
      this.register(singleChoiceHandler);
      this.register(multipleChoiceHandler);
      this.register(fillBlankHandler);
      this.register(clozeHandler);
    }
  }

  register<TExercise extends BaseExercise, TAnswer = ExerciseAnswerValue>(
    handler: IQuestionTypeHandler<TExercise, TAnswer>,
  ): void {
    this.handlers.set(
      handler.kind,
      handler as unknown as IQuestionTypeHandler<BaseExercise, unknown>,
    );
  }

  get(kind: ExerciseKind): IQuestionTypeHandler<PracticeExercise, ExerciseAnswerValue> | undefined {
    return this.handlers.get(kind) as
      | IQuestionTypeHandler<PracticeExercise, ExerciseAnswerValue>
      | undefined;
  }

  listKinds(): Array<{ kind: ExerciseKind; labelZh: string }> {
    return Array.from(this.handlers.values()).map((h) => ({
      kind: h.kind,
      labelZh: h.labelZh,
    }));
  }
}
