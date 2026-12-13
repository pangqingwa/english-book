import curriculumRaw from '../data/curriculum.json';
import vocabularyRaw from '../data/vocabulary.json';
import grammarRaw from '../data/grammar.json';
import {
  ENGLISH_IN_USE_GRAMMAR_POINTS,
  ENGLISH_IN_USE_GRAMMAR_QUESTIONS,
} from '../data/englishInUseGrammar';
import phoneticsRaw from '../data/phonetics.json';
import skillsRaw from '../data/skills.json';
import questionsRaw from '../data/questions.json';
import book7aRaw from '../data/books/7a.json';
import book7bRaw from '../data/books/7b.json';
import book8aRaw from '../data/books/8a.json';
import book8bRaw from '../data/books/8b.json';
import book9aRaw from '../data/books/9a.json';
import book9bRaw from '../data/books/9b.json';
import { extractTextbookSpeakingScenarios } from './speakingBuilder';
import { ZHONGKAO_LISTENINGS, ZHONGKAO_LISTENING_QUESTIONS } from '../data/zhongkaoListenings';
import { attachQuestionContexts } from './quizMaterialResolver';

import type {
  AlphabetItem,
  BookId,
  CurriculumImportPayload,
  CurriculumUnit,
  DramaPiece,
  GrammarPoint,
  IrregularVerbEntry,
  ListeningExercise,
  PhonemeItem,
  PhonicsCombo,
  QuizQuestion,
  ReadingArticle,
  SpeakingScenario,
  SpeechFlowTopic,
  TextbookVolume,
  UnitProgressState,
  VocabularyWord,
  WritingPrompt,
} from '../types/learning';

export type CurriculumUnitPatch = Omit<Partial<CurriculumUnit>, 'sectionA' | 'sectionB'> & {
  sectionA?: Partial<CurriculumUnit['sectionA']>;
  sectionB?: Partial<CurriculumUnit['sectionB']>;
};

export interface TextbookBookDataPack {
  bookId: BookId;
  version: string;
  units?: CurriculumUnitPatch[];
  vocabulary?: VocabularyWord[];
  listenings?: ListeningExercise[];
  readings?: ReadingArticle[];
  speakings?: SpeakingScenario[];
  writingPrompts?: WritingPrompt[];
  questions?: QuizQuestion[];
  irregularVerbs?: IrregularVerbEntry[];
  dramas?: DramaPiece[];
}

export interface BaseCurriculumBundle {
  books: TextbookVolume[];
  units: CurriculumUnit[];
  vocabulary: VocabularyWord[];
  grammar: GrammarPoint[];
  alphabets: AlphabetItem[];
  phonemes: PhonemeItem[];
  phonics: PhonicsCombo[];
  speechFlow: SpeechFlowTopic[];
  listenings: ListeningExercise[];
  speakings: SpeakingScenario[];
  readings: ReadingArticle[];
  writingPrompts: WritingPrompt[];
  questions: QuizQuestion[];
}

export function getBaseBundle(): BaseCurriculumBundle {
  const bookPacks = [
    book7aRaw,
    book7bRaw,
    book8aRaw,
    book8bRaw,
    book9aRaw,
    book9bRaw,
  ] as unknown as TextbookBookDataPack[];

  const booksMap = new Map(
    (curriculumRaw.books as TextbookVolume[]).map((b) => [b.id, { ...b }]),
  );
  const unitsMap = new Map(
    (curriculumRaw.units as CurriculumUnit[]).map((u) => [u.id, { ...u }]),
  );
  const vocabMap = new Map(
    (vocabularyRaw as VocabularyWord[]).map((v) => [v.id, v]),
  );
  const listeningMap = new Map(
    (skillsRaw.listenings as ListeningExercise[]).map((l) => [l.id, l]),
  );
  const speakingMap = new Map(
    (skillsRaw.speakings as SpeakingScenario[]).map((s) => [s.id, s]),
  );
  const readingMap = new Map(
    (skillsRaw.readings as ReadingArticle[]).map((r) => [r.id, r]),
  );
  const writingMap = new Map(
    (skillsRaw.writingPrompts as WritingPrompt[]).map((w) => [w.id, w]),
  );
  const questionMap = new Map(
    (questionsRaw as QuizQuestion[]).map((q) => [q.id, q]),
  );

  for (const zl of ZHONGKAO_LISTENINGS) {
    listeningMap.set(zl.id, zl);
  }
  for (const zq of ZHONGKAO_LISTENING_QUESTIONS) {
    questionMap.set(zq.id, zq);
  }

  for (const pack of bookPacks) {
    const book = booksMap.get(pack.bookId);
    if (book) {
      if (pack.irregularVerbs && pack.irregularVerbs.length > 0) {
        book.irregularVerbs = pack.irregularVerbs;
      }
      if (pack.dramas && pack.dramas.length > 0) {
        book.dramas = pack.dramas;
      }
    }

    for (const uPatch of pack.units ?? []) {
      if (uPatch.id && unitsMap.has(uPatch.id)) {
        const prev = unitsMap.get(uPatch.id)!;
        unitsMap.set(uPatch.id, {
          ...prev,
          ...uPatch,
          sectionA: { ...prev.sectionA, ...(uPatch.sectionA ?? {}) },
          sectionB: { ...prev.sectionB, ...(uPatch.sectionB ?? {}) },
          contentStatus: uPatch.contentStatus ?? 'imported',
        });
      }
    }

    for (const v of pack.vocabulary ?? []) {
      vocabMap.set(v.id, v);
    }
    for (const l of pack.listenings ?? []) {
      listeningMap.set(l.id, l);
    }
    for (const s of pack.speakings ?? []) {
      speakingMap.set(s.id, s);
    }
    for (const r of pack.readings ?? []) {
      readingMap.set(r.id, r);
    }
    for (const w of pack.writingPrompts ?? []) {
      writingMap.set(w.id, w);
    }
    for (const q of pack.questions ?? []) {
      questionMap.set(q.id, q);
    }
  }

  const allBooks = Array.from(booksMap.values());
  const allUnits = Array.from(unitsMap.values());
  const textbookSpeakings = extractTextbookSpeakingScenarios(allUnits, allBooks);
  for (const ts of textbookSpeakings) {
    if (!speakingMap.has(ts.id)) {
      speakingMap.set(ts.id, ts);
    }
  }

  for (const gq of ENGLISH_IN_USE_GRAMMAR_QUESTIONS) {
    questionMap.set(gq.id, gq);
  }

  const grammarMap = new Map<string, GrammarPoint>();
  for (const gp of ENGLISH_IN_USE_GRAMMAR_POINTS) {
    grammarMap.set(gp.id, gp);
  }
  for (const rawGp of grammarRaw as GrammarPoint[]) {
    if (!grammarMap.has(rawGp.id)) {
      grammarMap.set(rawGp.id, rawGp);
    }
  }

  const allGrammar = Array.from(grammarMap.values());
  const allListenings = Array.from(listeningMap.values());
  const allReadings = Array.from(readingMap.values());
  const allPhonemes = phoneticsRaw.phonemes as PhonemeItem[];
  const allSpeechFlow = phoneticsRaw.speechFlow as SpeechFlowTopic[];
  const enrichedQuestions = attachQuestionContexts(Array.from(questionMap.values()), {
    books: allBooks,
    units: allUnits,
    grammar: allGrammar,
    readings: allReadings,
    listenings: allListenings,
    phonemes: allPhonemes,
    speechFlow: allSpeechFlow,
  });

  return {
    books: allBooks,
    units: allUnits,
    vocabulary: Array.from(vocabMap.values()),
    grammar: allGrammar,
    alphabets: phoneticsRaw.alphabets as AlphabetItem[],
    phonemes: allPhonemes,
    phonics: phoneticsRaw.phonics as PhonicsCombo[],
    speechFlow: allSpeechFlow,
    listenings: allListenings,
    speakings: Array.from(speakingMap.values()),
    readings: allReadings,
    writingPrompts: Array.from(writingMap.values()),
    questions: enrichedQuestions,
  };
}

export function mergeImportedPayloads(
  base: BaseCurriculumBundle,
  imports: CurriculumImportPayload[],
): BaseCurriculumBundle {
  if (imports.length === 0) return base;

  const unitsMap = new Map(base.units.map((u) => [u.id, { ...u }]));
  const vocabMap = new Map(base.vocabulary.map((v) => [v.id, v]));
  const questionMap = new Map(base.questions.map((q) => [q.id, q]));
  const readingMap = new Map(base.readings.map((r) => [r.id, r]));
  const listeningMap = new Map(base.listenings.map((l) => [l.id, l]));

  for (const pkg of imports) {
    for (const uPatch of pkg.units ?? []) {
      if (uPatch.id && unitsMap.has(uPatch.id)) {
        const prev = unitsMap.get(uPatch.id)!;
        unitsMap.set(uPatch.id, {
          ...prev,
          ...uPatch,
          sectionA: { ...prev.sectionA, ...(uPatch.sectionA ?? {}) },
          sectionB: { ...prev.sectionB, ...(uPatch.sectionB ?? {}) },
          contentStatus: 'pilot_ready',
        });
      } else if (uPatch.id && uPatch.title) {
        unitsMap.set(uPatch.id, {
          id: uPatch.id,
          bookId: (uPatch.bookId ?? pkg.bookId) as BookId,
          unitNumber: uPatch.unitNumber ?? '扩展单元',
          title: uPatch.title,
          page: uPatch.page ?? 1,
          themeZh: uPatch.themeZh ?? uPatch.title,
          objectives: uPatch.objectives ?? [],
          sectionA: {
            guidingQuestion: uPatch.sectionA?.guidingQuestion ?? '',
            listening: uPatch.sectionA?.listening ?? '',
            speaking: uPatch.sectionA?.speaking ?? '',
            ...uPatch.sectionA,
          },
          sectionB: {
            guidingQuestion: uPatch.sectionB?.guidingQuestion ?? '',
            reading: uPatch.sectionB?.reading ?? '',
            writing: uPatch.sectionB?.writing ?? '',
            ...uPatch.sectionB,
          },
          project: uPatch.project ?? '',
          projectSteps: uPatch.projectSteps ?? [],
          contentStatus: 'imported',
          source: uPatch.source ?? '教师补充',
        });
      }
    }
    for (const v of pkg.vocabulary ?? []) {
      vocabMap.set(v.id, v);
    }
    for (const q of pkg.questions ?? []) {
      questionMap.set(q.id, q);
    }
    for (const r of pkg.readings ?? []) {
      readingMap.set(r.id, r);
    }
    for (const l of pkg.listenings ?? []) {
      listeningMap.set(l.id, l);
    }
  }

  const mergedUnits = Array.from(unitsMap.values());
  const mergedReadings = Array.from(readingMap.values());
  const mergedListenings = Array.from(listeningMap.values());
  const mergedQuestions = attachQuestionContexts(Array.from(questionMap.values()), {
    books: base.books,
    units: mergedUnits,
    grammar: base.grammar,
    readings: mergedReadings,
    listenings: mergedListenings,
    phonemes: base.phonemes,
    speechFlow: base.speechFlow,
  });

  return {
    ...base,
    units: mergedUnits,
    vocabulary: Array.from(vocabMap.values()),
    questions: mergedQuestions,
    readings: mergedReadings,
    listenings: mergedListenings,
  };
}

export function validateImportPayload(raw: unknown): {
  valid: boolean;
  error?: string;
  payload?: CurriculumImportPayload;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: '导入文件必须是合法的 JSON 对象。' };
  }
  const obj = raw as Record<string, unknown>;
  const validBooks: BookId[] = ['7a', '7b', '8a', '8b', '9a', '9b'];
  if (!obj.bookId || typeof obj.bookId !== 'string' || !validBooks.includes(obj.bookId as BookId)) {
    return { valid: false, error: '缺少有效的 bookId 字段（需为 7a / 7b / 8a / 8b / 9a / 9b）。' };
  }
  if (!obj.version || typeof obj.version !== 'string') {
    return { valid: false, error: '缺少 version 版本号字段（例如 "1.0.0"）。' };
  }

  const payload: CurriculumImportPayload = {
    version: obj.version,
    bookId: obj.bookId as BookId,
    units: Array.isArray(obj.units) ? (obj.units as Partial<CurriculumUnit>[]) : undefined,
    vocabulary: Array.isArray(obj.vocabulary) ? (obj.vocabulary as VocabularyWord[]) : undefined,
    questions: Array.isArray(obj.questions) ? (obj.questions as QuizQuestion[]) : undefined,
    readings: Array.isArray(obj.readings) ? (obj.readings as ReadingArticle[]) : undefined,
    listenings: Array.isArray(obj.listenings) ? (obj.listenings as ListeningExercise[]) : undefined,
  };

  const totalItems =
    (payload.units?.length ?? 0) +
    (payload.vocabulary?.length ?? 0) +
    (payload.questions?.length ?? 0) +
    (payload.readings?.length ?? 0) +
    (payload.listenings?.length ?? 0);

  if (totalItems === 0) {
    return { valid: false, error: '导入包中未包含任何 units / vocabulary / questions / readings / listenings 数据。' };
  }

  return { valid: true, payload };
}

export function computeBookCompletionStats(
  bookId: BookId,
  units: CurriculumUnit[],
  progressMap: Record<string, UnitProgressState>,
) {
  const bookUnits = units.filter((u) => u.bookId === bookId);
  let completed = 0;
  let inProgress = 0;

  for (const unit of bookUnits) {
    const st = progressMap[unit.id]?.status ?? 'not_started';
    if (st === 'completed') completed += 1;
    else if (st === 'in_progress' || st === 'needs_review') inProgress += 1;
  }

  const total = bookUnits.length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    total,
    completed,
    inProgress,
    percent,
  };
}
