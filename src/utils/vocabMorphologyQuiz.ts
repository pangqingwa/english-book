import type { VocabularyWord } from '../types/learning';
import {
  analyzeVocabularyMorphology,
  type MorphemeSegment,
  type VocabMorphologyAnalysis,
} from './vocabMorphology';

export type MorphologyQuizMode = 'mixed' | 'choice' | 'fill';
export type MorphologyQuestionKind = 'choice' | 'fill';
export type MorphologyTaskType =
  | 'affix_meaning_choice'
  | 'morpheme_blank_choice'
  | 'morpheme_blank_fill'
  | 'word_synthesis_fill';

export interface MorphologyQuizQuestion {
  id: string;
  word: VocabularyWord;
  analysis: VocabMorphologyAnalysis;
  kind: MorphologyQuestionKind;
  taskType: MorphologyTaskType;
  promptZh: string;
  formulaParts: Array<{
    text: string;
    roleLabel: string;
    isBlank?: boolean;
  }>;
  options?: string[];
  correctAnswer: string;
  acceptedAnswers: string[];
  explanationZh: string;
}

const DISTRACTOR_MEANINGS_BY_ROLE: Record<string, string[]> = {
  prefix: [
    '再次；重新；回',
    '不；非；否定相反',
    '在……之间；相互',
    '提前；在……之前',
    '共同；一起',
    '向内；进入里面',
    '向外；前任',
    '在……下方；不足',
    '错误地；坏',
    '跨越；转移',
  ],
  suffix: [
    '名词后缀：行为、过程或结果',
    '形容词后缀：充满……的；有……的',
    '形容词后缀：没有……的；无……的',
    '名词后缀：做……的人或物',
    '副词后缀：……地；方式',
    '形容词后缀：能……的；可……的',
    '动词后缀：使……化；变成',
    '名词后缀：关系、身份或时期',
  ],
  root: [
    '引导；带领',
    '环绕；圈（周围）',
    '转；改变方向',
    '看；观察',
    '写；记录',
    '建造；结构',
    '拿；搬运',
    '说；断言',
    '送；发出',
    '心；勇气',
  ],
};

const DISTRACTOR_AFFIX_PARTS: Record<string, string[]> = {
  prefix: ['un-', 're-', 'dis-', 'pre-', 'inter-', 'en-', 'con-', 'sub-', 'ex-', 'im-'],
  suffix: ['-ment', '-tion', '-able', '-ful', '-less', '-ness', '-er', '-ly', '-al', '-ship'],
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const out = [...items];
  let rng = hashSeed(seedStr) || 1;
  for (let i = out.length - 1; i > 0; i -= 1) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const j = rng % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function normalizeMorphologyAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^-+|-+$/g, '')
    .replace(/\s+/g, ' ');
}

export function gradeMorphologyAnswer(
  question: Pick<MorphologyQuizQuestion, 'kind' | 'correctAnswer' | 'acceptedAnswers'>,
  rawUserAnswer: string,
): boolean {
  const trimmed = rawUserAnswer.trim();
  if (!trimmed) return false;

  if (question.kind === 'choice') {
    return trimmed === question.correctAnswer;
  }

  const normUser = normalizeMorphologyAnswer(trimmed);
  if (!normUser) return false;
  return question.acceptedAnswers.some(
    (ans) => normalizeMorphologyAnswer(ans) === normUser,
  );
}

interface AnalyzedCandidate {
  word: VocabularyWord;
  analysis: VocabMorphologyAnalysis;
  affixSegments: MorphemeSegment[];
  focusSegment: MorphemeSegment;
}

function collectMorphologyCandidates(vocabulary: VocabularyWord[]): AnalyzedCandidate[] {
  const candidates: AnalyzedCandidate[] = [];
  const seenHeadwords = new Set<string>();

  for (const word of vocabulary) {
    const clean = word.word.trim().toLowerCase();
    if (!clean || clean.includes(' ') || seenHeadwords.has(clean)) continue;
    const analysis = analyzeVocabularyMorphology(word);
    if (analysis.strategy !== 'affix_root' && analysis.strategy !== 'compound') continue;
    if (analysis.segments.length < 2) continue;

    const affixSegments = analysis.segments.filter(
      (s) => s.role === 'prefix' || s.role === 'suffix',
    );
    const focusSegment =
      affixSegments[0] ??
      analysis.segments.find((s) => s.role === 'root') ??
      analysis.segments[0];

    if (!focusSegment) continue;
    seenHeadwords.add(clean);
    candidates.push({ word, analysis, affixSegments, focusSegment });
  }

  return candidates;
}

function buildAffixMeaningChoiceQuestion(
  item: AnalyzedCandidate,
  index: number,
): MorphologyQuizQuestion {
  const targetSeg = item.focusSegment;
  const poolKey = targetSeg.role === 'prefix' || targetSeg.role === 'suffix' ? targetSeg.role : 'root';
  const distractors = (DISTRACTOR_MEANINGS_BY_ROLE[poolKey] ?? DISTRACTOR_MEANINGS_BY_ROLE.root)
    .filter((m) => m !== targetSeg.meaningZh && !m.includes(targetSeg.meaningZh.slice(0, 2)))
    .slice(0, 3);

  const options = deterministicShuffle(
    [targetSeg.meaningZh, ...distractors],
    `${item.word.id}:meaning:${index}`,
  );

  return {
    id: `mq-${item.word.id}-meaning-${index}`,
    word: item.word,
    analysis: item.analysis,
    kind: 'choice',
    taskType: 'affix_meaning_choice',
    promptZh: `在单词「${item.word.word}」（${item.word.meaningZh}）中，${targetSeg.roleLabel}「${targetSeg.part}」的核心含义或作用是什么？`,
    formulaParts: item.analysis.segments.map((s) => ({
      text: s.part,
      roleLabel: s.roleLabel,
      isBlank: s.part === targetSeg.part && s.role === targetSeg.role,
    })),
    options,
    correctAnswer: targetSeg.meaningZh,
    acceptedAnswers: [targetSeg.meaningZh],
    explanationZh: item.analysis.mnemonicEquation,
  };
}

function buildMorphemeBlankChoiceQuestion(
  item: AnalyzedCandidate,
  index: number,
): MorphologyQuizQuestion {
  const targetSeg = item.affixSegments[0] ?? item.focusSegment;
  const rolePool =
    targetSeg.role === 'prefix'
      ? DISTRACTOR_AFFIX_PARTS.prefix
      : targetSeg.role === 'suffix'
        ? DISTRACTOR_AFFIX_PARTS.suffix
        : ['viron', 'vers', 'duc', 'port', 'spect', 'struct', 'cycle', 'happy'];

  const normTarget = normalizeMorphologyAnswer(targetSeg.part);
  const distractors = deterministicShuffle(
    rolePool.filter((p) => normalizeMorphologyAnswer(p) !== normTarget),
    `${item.word.id}:blankpool:${index}`,
  ).slice(0, 3);

  const options = deterministicShuffle(
    [targetSeg.part, ...distractors],
    `${item.word.id}:blankopts:${index}`,
  );

  return {
    id: `mq-${item.word.id}-blankchoice-${index}`,
    word: item.word,
    analysis: item.analysis,
    kind: 'choice',
    taskType: 'morpheme_blank_choice',
    promptZh: `请根据词义「${item.word.meaningZh}」，选择正确的${targetSeg.roleLabel}补全单词「${item.word.word}」的构词拆解：`,
    formulaParts: item.analysis.segments.map((s) => ({
      text: s.part === targetSeg.part && s.role === targetSeg.role ? '___' : s.part,
      roleLabel: `${s.roleLabel} · ${s.part === targetSeg.part && s.role === targetSeg.role ? targetSeg.meaningZh : s.meaningZh}`,
      isBlank: s.part === targetSeg.part && s.role === targetSeg.role,
    })),
    options,
    correctAnswer: targetSeg.part,
    acceptedAnswers: [targetSeg.part, normalizeMorphologyAnswer(targetSeg.part)],
    explanationZh: item.analysis.mnemonicEquation,
  };
}

function buildMorphemeBlankFillQuestion(
  item: AnalyzedCandidate,
  index: number,
): MorphologyQuizQuestion {
  const targetSeg = item.affixSegments[0] ?? item.focusSegment;
  const stripped = normalizeMorphologyAnswer(targetSeg.part);

  return {
    id: `mq-${item.word.id}-blankfill-${index}`,
    word: item.word,
    analysis: item.analysis,
    kind: 'fill',
    taskType: 'morpheme_blank_fill',
    promptZh: `构词填空：请填入表示「${targetSeg.meaningZh}」的${targetSeg.roleLabel}，组成完整单词（词义：${item.word.meaningZh}）。`,
    formulaParts: item.analysis.segments.map((s) => ({
      text: s.part === targetSeg.part && s.role === targetSeg.role ? '___' : s.part,
      roleLabel: s.roleLabel,
      isBlank: s.part === targetSeg.part && s.role === targetSeg.role,
    })),
    correctAnswer: targetSeg.part,
    acceptedAnswers: [targetSeg.part, stripped],
    explanationZh: item.analysis.mnemonicEquation,
  };
}

function buildWordSynthesisFillQuestion(
  item: AnalyzedCandidate,
  index: number,
): MorphologyQuizQuestion {
  return {
    id: `mq-${item.word.id}-synthfill-${index}`,
    word: item.word,
    analysis: item.analysis,
    kind: 'fill',
    taskType: 'word_synthesis_fill',
    promptZh: `构词拼写：根据以下词素含义组合（${item.word.pos} ${item.word.meaningZh}），拼写出完整的英文单词：`,
    formulaParts: item.analysis.segments.map((s) => ({
      text: s.part,
      roleLabel: `${s.roleLabel}（${s.meaningZh.split('：').pop()?.split('；')[0] ?? s.meaningZh}）`,
      isBlank: false,
    })),
    correctAnswer: item.word.word,
    acceptedAnswers: [item.word.word.trim().toLowerCase()],
    explanationZh: item.analysis.mnemonicEquation,
  };
}

export function buildMorphologyQuizSession(params: {
  vocabulary: VocabularyWord[];
  mode?: MorphologyQuizMode;
  count?: number;
  seed?: number;
}): MorphologyQuizQuestion[] {
  const { vocabulary, mode = 'mixed', count = 10, seed = 1 } = params;
  const candidates = collectMorphologyCandidates(vocabulary);
  if (candidates.length === 0) return [];

  // Prioritize rich affix+root words first, then deterministic shuffle by seed
  const rich = candidates.filter((c) => c.analysis.strategy === 'affix_root' && c.affixSegments.length > 0);
  const rest = candidates.filter((c) => !(c.analysis.strategy === 'affix_root' && c.affixSegments.length > 0));
  const orderedPool = [
    ...deterministicShuffle(rich, `morph-rich-${seed}`),
    ...deterministicShuffle(rest, `morph-rest-${seed}`),
  ];

  const targetCount = Math.min(Math.max(1, count), orderedPool.length);
  const questions: MorphologyQuizQuestion[] = [];

  for (let i = 0; i < targetCount; i += 1) {
    const item = orderedPool[i];
    let q: MorphologyQuizQuestion;

    if (mode === 'choice') {
      q =
        i % 2 === 0 && item.affixSegments.length > 0
          ? buildMorphemeBlankChoiceQuestion(item, i)
          : buildAffixMeaningChoiceQuestion(item, i);
    } else if (mode === 'fill') {
      q =
        i % 2 === 0 && item.affixSegments.length > 0
          ? buildMorphemeBlankFillQuestion(item, i)
          : buildWordSynthesisFillQuestion(item, i);
    } else {
      const slot = i % 4;
      if (slot === 0) {
        q = buildAffixMeaningChoiceQuestion(item, i);
      } else if (slot === 1) {
        q = buildMorphemeBlankFillQuestion(item, i);
      } else if (slot === 2) {
        q = item.affixSegments.length > 0
          ? buildMorphemeBlankChoiceQuestion(item, i)
          : buildAffixMeaningChoiceQuestion(item, i);
      } else {
        q = buildWordSynthesisFillQuestion(item, i);
      }
    }

    questions.push(q);
  }

  return questions;
}
