import type {
  BookId,
  QuizQuestion,
  VocabularyWord,
} from '../types/learning';
import type { GradedQuizResult } from './quizEngine';

export type FoundationDimension = 'mixed' | 'vocabulary' | 'grammar' | 'spelling';

export interface FoundationDimensionBreakdown {
  label: string;
  correct: number;
  total: number;
  accuracyPct: number;
}

export interface FoundationDiagnosticSummary {
  totalQuestions: number;
  correctCount: number;
  accuracyPct: number;
  masteryTierLabel: string;
  adviceZh: string;
  breakdown: FoundationDimensionBreakdown[];
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const nextRand = () => {
    seed += 0x6d2b79f5;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function synthesizeVocabChoiceQuestion(
  word: VocabularyWord,
  distractors: VocabularyWord[],
  seedStr: string,
): QuizQuestion {
  const options = deterministicShuffle(
    [
      `${word.pos} ${word.meaningZh}`,
      ...distractors.slice(0, 3).map((d) => `${d.pos} ${d.meaningZh}`),
    ],
    `${seedStr}-${word.id}`,
  );

  return {
    id: `zk-fd-voc-${word.id}`,
    module: 'vocabulary',
    type: 'single_choice',
    bookId: word.bookId,
    unitId: word.unitId,
    knowledgeId: `vocab:${word.id}`,
    knowledgeLabel: `词汇基础：${word.word}`,
    difficulty: 1,
    prompt: `词汇基础辨析：单词 "${word.word}" (${word.ipa}) 的核心中文释义是哪一项？`,
    options,
    correctAnswer: `${word.pos} ${word.meaningZh}`,
    explanationZh: `"${word.word}"（${word.ipa}）为 ${word.pos}，意为“${word.meaningZh}”。例句：${word.exampleEn}（${word.exampleZh}）`,
    points: 10,
    source: '系统原创',
  };
}

function synthesizeSpellingQuestion(word: VocabularyWord): QuizQuestion {
  const raw = word.word.trim();
  const hint =
    raw.length <= 2
      ? `${raw[0] ?? ''}_`
      : `${raw[0]}${'_'.repeat(Math.max(1, raw.length - 2))}${raw[raw.length - 1]}`;

  return {
    id: `zk-fd-spl-${word.id}`,
    module: 'vocabulary',
    type: 'spelling',
    bookId: word.bookId,
    unitId: word.unitId,
    knowledgeId: `vocab:${word.id}`,
    knowledgeLabel: `核心词拼写：${word.word}`,
    difficulty: 2,
    prompt: `基础拼写填空：根据释义“${word.pos} ${word.meaningZh}”及首尾字母提示 (${hint}，共 ${raw.length} 字母) 写出完整英文单词。`,
    correctAnswer: raw,
    explanationZh: `正确拼写为 "${raw}"（${word.ipa}），释义：${word.pos} ${word.meaningZh}。`,
    points: 10,
    source: '系统原创',
  };
}

export function buildFoundationTestQuestions(params: {
  questions: QuizQuestion[];
  vocabulary: VocabularyWord[];
  dimension: FoundationDimension;
  count: number;
  currentBookId?: BookId;
  seed?: string;
}): QuizQuestion[] {
  const count = Math.max(3, Math.min(20, params.count));
  const seed = params.seed ?? String(Date.now());

  const grammarPool = deterministicShuffle(
    params.questions.filter(
      (q) =>
        (q.module === 'grammar' || q.module === 'zhongkao') &&
        (q.type === 'single_choice' || q.type === 'fill_blank' || q.type === 'true_false'),
    ),
    `${seed}-gram`,
  );

  const vocabBankQuestions = deterministicShuffle(
    params.questions.filter(
      (q) =>
        q.module === 'vocabulary' &&
        (q.type === 'single_choice' || q.type === 'fill_blank' || q.type === 'spelling'),
    ),
    `${seed}-vbank`,
  );

  // Build clean synthesized vocabulary pool (single-word entries preferred for spelling)
  const cleanVocabPool = deterministicShuffle(
    params.vocabulary.filter((v) => v.word && v.meaningZh),
    `${seed}-vocab`,
  );

  const synthChoiceQuestions: QuizQuestion[] = [];
  for (let i = 0; i < Math.min(cleanVocabPool.length, 25); i++) {
    const target = cleanVocabPool[i];
    const distractors = cleanVocabPool
      .filter((w) => w.id !== target.id && w.meaningZh !== target.meaningZh)
      .slice(0, 3);
    if (distractors.length === 3) {
      synthChoiceQuestions.push(synthesizeVocabChoiceQuestion(target, distractors, seed));
    }
  }

  const synthSpellingQuestions: QuizQuestion[] = cleanVocabPool
    .filter((w) => /^[A-Za-z]{3,14}$/.test(w.word.trim()))
    .slice(0, 25)
    .map((w) => synthesizeSpellingQuestion(w));

  const pickUnique = (sources: QuizQuestion[], limit: number): QuizQuestion[] => {
    const out: QuizQuestion[] = [];
    const seen = new Set<string>();
    for (const q of sources) {
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      out.push(q);
      if (out.length >= limit) break;
    }
    return out;
  };

  if (params.dimension === 'grammar') {
    return pickUnique([...grammarPool, ...params.questions], count);
  }

  if (params.dimension === 'vocabulary') {
    return pickUnique([...vocabBankQuestions, ...synthChoiceQuestions], count);
  }

  if (params.dimension === 'spelling') {
    const bankSpelling = params.questions.filter(
      (q) => q.type === 'spelling' || q.type === 'fill_blank',
    );
    return pickUnique([...synthSpellingQuestions, ...bankSpelling], count);
  }

  // mixed: balanced blend of grammar + vocabulary choice + spelling
  const mixedPool: QuizQuestion[] = [];
  const gramQuota = Math.ceil(count * 0.4);
  const vocQuota = Math.ceil(count * 0.35);
  const spellQuota = Math.max(1, count - gramQuota - vocQuota);

  mixedPool.push(...pickUnique(grammarPool, gramQuota));
  mixedPool.push(...pickUnique([...vocabBankQuestions, ...synthChoiceQuestions], vocQuota));
  mixedPool.push(...pickUnique(synthSpellingQuestions, spellQuota));

  return pickUnique(
    [...mixedPool, ...grammarPool, ...synthChoiceQuestions, ...synthSpellingQuestions],
    count,
  );
}

export function summarizeFoundationDiagnostics(
  graded: GradedQuizResult,
): FoundationDiagnosticSummary {
  const buckets = new Map<string, { correct: number; total: number }>();

  for (const item of graded.items) {
    const label =
      item.question.type === 'spelling'
        ? '词汇拼写'
        : item.question.module === 'vocabulary'
          ? '词汇辨析'
          : '语法与句型';
    const prev = buckets.get(label) ?? { correct: 0, total: 0 };
    buckets.set(label, {
      correct: prev.correct + (item.isCorrect ? 1 : 0),
      total: prev.total + 1,
    });
  }

  const breakdown: FoundationDimensionBreakdown[] = Array.from(buckets.entries()).map(
    ([label, stat]) => ({
      label,
      correct: stat.correct,
      total: stat.total,
      accuracyPct: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0,
    }),
  );

  let masteryTierLabel = '基础扎实';
  let adviceZh = '基础题正确率表现稳定，可进入「模拟考试模式」挑战限时综合套卷。';
  if (graded.accuracyPct < 60) {
    masteryTierLabel = '急需夯实';
    adviceZh = '基础薄弱点较多，建议先使用「单词消除挑战」巩固核心词，并前往错题本复盘。';
  } else if (graded.accuracyPct < 85) {
    masteryTierLabel = '稳步提升中';
    adviceZh = '核心概念基本掌握，建议针对本次答错的题型做一轮专项巩固测试。';
  }

  return {
    totalQuestions: graded.totalCount,
    correctCount: graded.correctCount,
    accuracyPct: graded.accuracyPct,
    masteryTierLabel,
    adviceZh,
    breakdown,
  };
}
