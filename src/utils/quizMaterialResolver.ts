import type {
  CurriculumUnit,
  GrammarPoint,
  ListeningExercise,
  PhonemeItem,
  QuestionContextPayload,
  QuestionListeningScriptLine,
  QuestionReadingSentence,
  QuizQuestion,
  ReadingArticle,
  SpeechFlowTopic,
  TextbookVolume,
} from '../types/learning';
import type { BaseExercise, ExerciseOption } from '../core/practice/types';

export interface PlayablePronunciationItem {
  label: string;
  speakText: string;
  ipa?: string;
  meaningZh?: string;
}

export interface PronunciationMaterialBundle {
  phoneme?: PhonemeItem;
  speechFlow?: SpeechFlowTopic;
  playableItems: PlayablePronunciationItem[];
  guideHintZh: string;
}

export interface ResolvedQuizQuestionMaterial {
  kind: 'reading' | 'listening' | 'pronunciation' | 'none';
  reading?: ReadingArticle;
  listening?: ListeningExercise;
  pronunciation?: PronunciationMaterialBundle;
}

export interface QuizMaterialSources {
  readings: ReadingArticle[];
  listenings: ListeningExercise[];
  phonemes: PhonemeItem[];
  speechFlow: SpeechFlowTopic[];
  books?: TextbookVolume[];
  units?: CurriculumUnit[];
  grammar?: GrammarPoint[];
}

/** 兼容 QuizQuestion 与 CorePracticeEngine 的 BaseExercise，供 ContextContent 统一读取 */
export type ContextContentQuestionLike =
  | QuizQuestion
  | (BaseExercise & {
      options?: string[] | ExerciseOption[];
      module?: string;
      type?: string;
    });

export interface NormalizedQuestionContext {
  hasContent: boolean;
  reading?: {
    title: string;
    meta?: string;
    sentences: QuestionReadingSentence[];
  };
  listening?: {
    title: string;
    meta?: string;
    scriptLines: QuestionListeningScriptLine[];
  };
  pronunciation?: {
    symbol?: string;
    title: string;
    guideHintZh: string;
    meta?: string;
    playableItems: PlayablePronunciationItem[];
    examples?: Array<{ sentence: string; markedText: string }>;
  };
  background?: {
    title: string;
    text: string;
  };
}

function getOptionStrings(question: ContextContentQuestionLike): string[] {
  if (!('options' in question) || !Array.isArray(question.options)) return [];
  return question.options
    .map((o) => (typeof o === 'string' ? o : o?.label ?? ''))
    .filter(Boolean);
}

/**
 * 从语音辨析题干与选项中提取可直接语音朗读的英文单词或例句。
 */
export function extractPlayablePronunciationItems(
  question: ContextContentQuestionLike,
  phoneme?: PhonemeItem,
): PlayablePronunciationItem[] {
  const items: PlayablePronunciationItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (label: string, speakText: string, ipa?: string, meaningZh?: string) => {
    const cleanSpeak = speakText.replace(/\s+/g, ' ').trim();
    if (!cleanSpeak || !/[a-zA-Z]/.test(cleanSpeak)) return;
    const key = cleanSpeak.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ label: label.trim() || cleanSpeak, speakText: cleanSpeak, ipa, meaningZh });
  };

  // 1. 提取题干中双引号内的英文示范句（如 "Do you like tea or coffee?"）
  const quoteMatches = question.prompt.matchAll(/[“"]([^”"]+[a-zA-Z][^”"]*)[”"]/g);
  for (const m of quoteMatches) {
    const sentence = m[1].trim();
    if (sentence.length >= 2) {
      pushUnique(`题干例句：${sentence}`, sentence);
    }
  }

  // 2. 提取选项中的英文单词（去除括号高亮与选项前缀 A. / B.）
  for (const opt of getOptionStrings(question)) {
    const chineseCount = (opt.match(/[\u4e00-\u9fa5]/g) ?? []).length;
    if (chineseCount >= 4) continue;

    const strippedPrefix = opt.replace(/^[A-D][.、]\s*/i, '').trim();
    const parts = strippedPrefix.split(/\s*[/|,]\s*/);
    for (const rawPart of parts) {
      const cleanedWord = rawPart.replace(/[()[\]]/g, '').trim();
      if (/^[a-zA-Z][a-zA-Z\s'-]{0,28}$/.test(cleanedWord)) {
        pushUnique(rawPart.trim(), cleanedWord);
      }
    }
  }

  // 3. 若关联到具体音标且可听项仍较少，补充音标标准例词供对比听辨
  if (phoneme && items.length < 2) {
    for (const sw of phoneme.sampleWords.slice(0, 3)) {
      pushUnique(sw.word, sw.word, sw.ipa, sw.meaningZh);
    }
  }

  return items;
}

/**
 * 为练习与测试中心的题目解析关联的上下文材料（阅读原文 / 听力对话与脚本 / 语音辨析发音材料）。
 */
export function resolveQuizQuestionMaterial(
  question: QuizQuestion,
  sources: QuizMaterialSources,
): ResolvedQuizQuestionMaterial {
  if (question.module === 'reading') {
    const reading =
      sources.readings.find((r) => r.questionIds.includes(question.id)) ??
      sources.readings.find((r) => r.id === question.knowledgeId) ??
      (question.unitId ? sources.readings.find((r) => r.unitId === question.unitId) : undefined);
    if (reading) {
      return { kind: 'reading', reading };
    }
  }

  if (question.module === 'listening') {
    const listening =
      sources.listenings.find((l) => l.questionIds.includes(question.id)) ??
      sources.listenings.find((l) => l.id === question.knowledgeId) ??
      (question.unitId ? sources.listenings.find((l) => l.unitId === question.unitId) : undefined);
    if (listening) {
      return { kind: 'listening', listening };
    }
  }

  if (question.module === 'pronunciation' || question.type === 'phonetic_match') {
    const phoneme = sources.phonemes.find((p) => p.id === question.knowledgeId);
    const speechFlow = sources.speechFlow.find((s) => s.id === question.knowledgeId);
    const playableItems = extractPlayablePronunciationItems(question, phoneme);
    const guideHintZh = phoneme
      ? `目标音标 ${phoneme.symbol}（${phoneme.category}）：${phoneme.methodZh}`
      : speechFlow
        ? `${speechFlow.title}：${speechFlow.explanationZh}`
        : '点击下方英文单词或句子按钮试听标准发音，结合语音规则完成辨析作答。';

    return {
      kind: 'pronunciation',
      pronunciation: {
        phoneme,
        speechFlow,
        playableItems,
        guideHintZh,
      },
    };
  }

  const crossReading = sources.readings.find((r) => r.questionIds.includes(question.id));
  if (crossReading) {
    return { kind: 'reading', reading: crossReading };
  }
  const crossListening = sources.listenings.find((l) => l.questionIds.includes(question.id));
  if (crossListening) {
    return { kind: 'listening', listening: crossListening };
  }

  return { kind: 'none' };
}

/**
 * 将 bundle 中关联的阅读文本、听力脚本、语音材料或单元/考点情境背景注入到 question.context 上，
 * 使 ContextContent 可以直接从传入的 question 对象中读取并渲染前置背景内容。
 */
export function attachContextToQuestion(
  question: QuizQuestion,
  sources: QuizMaterialSources,
): QuizQuestion {
  // 若题目已显式携带 context，保留用户/题库自定义字段，仅补全缺失部分
  const existing = question.context ?? {};
  const nextContext: QuestionContextPayload = { ...existing };

  const resolved = resolveQuizQuestionMaterial(question, sources);

  if (resolved.kind === 'reading' && resolved.reading && !nextContext.readingSentences) {
    const r = resolved.reading;
    const metaParts = [r.level, r.genre, r.lexile ? `蓝思 ${r.lexile}` : ''].filter(Boolean);
    nextContext.readingTitle = nextContext.readingTitle ?? r.title;
    nextContext.readingMeta = nextContext.readingMeta ?? metaParts.join(' · ');
    nextContext.readingSentences = r.sentences.map((s) => ({
      id: s.id,
      en: s.en,
      zh: s.zh,
    }));
  } else if (resolved.kind === 'listening' && resolved.listening && !nextContext.listeningScript) {
    const l = resolved.listening;
    const regionYear = l.examRegion
      ? `${l.examRegion}${l.examYear ? ` ${l.examYear}` : ''}`
      : '';
    const metaParts = [l.level, l.type, regionYear].filter(Boolean);
    nextContext.listeningTitle = nextContext.listeningTitle ?? l.title;
    nextContext.listeningMeta = nextContext.listeningMeta ?? metaParts.join(' · ');
    nextContext.listeningScript = l.scriptLines.map((line) => ({
      speaker: line.speaker,
      text: line.text,
      zh: line.zh,
    }));
  } else if (resolved.kind === 'pronunciation' && resolved.pronunciation) {
    const p = resolved.pronunciation;
    nextContext.pronunciationSymbol = nextContext.pronunciationSymbol ?? p.phoneme?.symbol;
    nextContext.scenarioTitle =
      nextContext.scenarioTitle ??
      (p.phoneme
        ? `目标音标 ${p.phoneme.symbol}（${p.phoneme.category}）`
        : p.speechFlow?.title ?? '语音辨析听读材料');
    nextContext.pronunciationGuideZh = nextContext.pronunciationGuideZh ?? p.guideHintZh;
    if (p.phoneme && !nextContext.pronunciationMeta) {
      nextContext.pronunciationMeta = [
        `发音部位：${p.phoneme.placeOfArticulation}`,
        `发音方式：${p.phoneme.mannerOfArticulation}`,
        `声带：${p.phoneme.voiced ? '振动（浊音）' : '不振动（清音）'}`,
      ].join(' · ');
    }
    if (p.speechFlow && p.speechFlow.examples.length > 0 && !nextContext.pronunciationExamples) {
      nextContext.pronunciationExamples = p.speechFlow.examples.slice(0, 2).map((ex) => ({
        sentence: ex.sentence,
        markedText: ex.markedText,
      }));
    }
  } else if (!nextContext.contextBackground) {
    // 词汇 / 语法 / 中考综合：自动挂载关联教材单元情境或考点背景（不泄露答案）
    const unit = question.unitId
      ? sources.units?.find((u) => u.id === question.unitId)
      : undefined;
    const book = unit ? sources.books?.find((b) => b.id === unit.bookId) : undefined;
    const matchedGrammar = sources.grammar?.find((g) => g.id === question.knowledgeId);

    if (unit) {
      const bookLabel = book?.title ?? unit.bookId.toUpperCase();
      nextContext.scenarioTitle = `${bookLabel} ${unit.unitNumber}《${unit.title}》`;
      const guiding = unit.bigQuestion || unit.sectionA.guidingQuestion;
      nextContext.contextBackground = guiding
        ? `单元主题「${unit.themeZh}」· 引导问题：${guiding}`
        : `单元主题「${unit.themeZh}」· 考查考点：${question.knowledgeLabel}`;
    } else if (matchedGrammar) {
      nextContext.scenarioTitle = `${matchedGrammar.category} · ${matchedGrammar.title}`;
      nextContext.contextBackground = matchedGrammar.subtitle
        ? `考查语境与专题：${matchedGrammar.subtitle}。请结合句意与语法搭配判断最佳答案。`
        : `聚焦语法专题「${matchedGrammar.title}」，请根据题干语境与标志词完成作答。`;
    } else if (question.module === 'zhongkao') {
      nextContext.scenarioTitle = `中考综合情境 · ${question.knowledgeLabel}`;
      nextContext.contextBackground =
        '本题模拟中考真题语境考查综合语言运用能力，请结合上下文逻辑、时态标志词与固定搭配作答。';
    }
  }

  const hasPayload = Object.keys(nextContext).length > 0;
  return hasPayload ? { ...question, context: nextContext } : question;
}

export function attachQuestionContexts(
  questions: QuizQuestion[],
  sources: QuizMaterialSources,
): QuizQuestion[] {
  return questions.map((q) => attachContextToQuestion(q, sources));
}

function parseRawListeningScript(
  raw: QuestionListeningScriptLine[] | string,
): QuestionListeningScriptLine[] {
  if (Array.isArray(raw)) {
    return raw.filter((l) => Boolean(l && l.text));
  }
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0 && colonIdx < 24) {
        return {
          speaker: line.slice(0, colonIdx).trim(),
          text: line.slice(colonIdx + 1).trim(),
        };
      }
      return { speaker: `Sentence ${idx + 1}`, text: line };
    });
}

function parseRawReadingSentences(
  sentences?: QuestionReadingSentence[],
  passage?: string | string[],
): QuestionReadingSentence[] {
  if (sentences && sentences.length > 0) return sentences;
  if (!passage) return [];
  const arr = Array.isArray(passage)
    ? passage
    : passage
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
  return arr.map((en, idx) => ({ id: `ctx-rd-${idx}`, en }));
}

/**
 * ContextContent 组件的纯数据读取器：
 * 优先直接从传入的 question 对象读取（question.context / readingText / listeningScript / contextBackground），
 * 若 question 未预注入上下文且传入了 fallbackSources，则按 ID 自动从 bundle 回查补充。
 */
export function extractContextContentFromQuestion(
  question: ContextContentQuestionLike,
  fallbackSources?: Partial<QuizMaterialSources>,
): NormalizedQuestionContext {
  const ctx: QuestionContextPayload = {
    ...(question.context ?? {}),
  };

  // 若未预注入且提供了 bundle 回查源，先补全
  const hasDirectInline = Boolean(
    ctx.readingSentences?.length ||
      ctx.readingPassage ||
      question.readingText ||
      ctx.listeningScript ||
      question.listeningScript ||
      ctx.pronunciationGuideZh ||
      ctx.contextBackground ||
      question.contextBackground,
  );

  let hydratedQuestion: ContextContentQuestionLike = question;
  if (!hasDirectInline && fallbackSources && 'module' in question && question.module) {
    hydratedQuestion = attachContextToQuestion(question as QuizQuestion, {
      readings: fallbackSources.readings ?? [],
      listenings: fallbackSources.listenings ?? [],
      phonemes: fallbackSources.phonemes ?? [],
      speechFlow: fallbackSources.speechFlow ?? [],
      books: fallbackSources.books,
      units: fallbackSources.units,
      grammar: fallbackSources.grammar,
    });
  }

  const finalCtx = hydratedQuestion.context ?? {};
  const result: NormalizedQuestionContext = { hasContent: false };

  // 1. 阅读文本
  const readingSentences = parseRawReadingSentences(
    finalCtx.readingSentences,
    finalCtx.readingPassage ?? hydratedQuestion.readingText,
  );
  if (readingSentences.length > 0) {
    result.reading = {
      title: finalCtx.readingTitle || '阅读理解材料',
      meta: finalCtx.readingMeta,
      sentences: readingSentences,
    };
    result.hasContent = true;
  }

  // 2. 听力脚本
  const rawListening = finalCtx.listeningScript ?? hydratedQuestion.listeningScript;
  if (rawListening) {
    const scriptLines = parseRawListeningScript(rawListening);
    if (scriptLines.length > 0) {
      result.listening = {
        title: finalCtx.listeningTitle || '听力对话/短文材料',
        meta: finalCtx.listeningMeta,
        scriptLines,
      };
      result.hasContent = true;
    }
  }

  // 3. 语音辨析材料
  const isPronunciation =
    Boolean(finalCtx.pronunciationGuideZh) ||
    ('module' in hydratedQuestion && hydratedQuestion.module === 'pronunciation') ||
    ('type' in hydratedQuestion && hydratedQuestion.type === 'phonetic_match');
  if (isPronunciation) {
    const fallbackPhoneme = fallbackSources?.phonemes?.find(
      (p) => p.id === hydratedQuestion.knowledgeId,
    );
    const playableItems = extractPlayablePronunciationItems(hydratedQuestion, fallbackPhoneme);
    result.pronunciation = {
      symbol: finalCtx.pronunciationSymbol ?? fallbackPhoneme?.symbol,
      title:
        finalCtx.scenarioTitle ||
        (finalCtx.pronunciationSymbol
          ? `目标音标 ${finalCtx.pronunciationSymbol}`
          : '语音辨析听读材料'),
      guideHintZh:
        finalCtx.pronunciationGuideZh ||
        '点击下方英文单词或例句试听标准发音，结合语音规则完成辨析作答。',
      meta: finalCtx.pronunciationMeta,
      playableItems,
      examples: finalCtx.pronunciationExamples,
    };
    result.hasContent = true;
  }

  // 4. 情境背景（用于词汇/语法/填空/完形/中考等无独立阅读或听力正文时的语境说明）
  const bgText = finalCtx.contextBackground ?? hydratedQuestion.contextBackground;
  if (bgText && bgText.trim().length > 0) {
    result.background = {
      title: finalCtx.scenarioTitle || '题目情境背景',
      text: bgText.trim(),
    };
    result.hasContent = true;
  }

  return result;
}
