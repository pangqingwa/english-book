import type {
  BookId,
  CurriculumImportPayload,
  CurriculumUnit,
  GrammarPoint,
  QuizQuestion,
  TextbookVolume,
  VocabularyWord,
} from '../../types/learning';
import { validateImportPayload } from '../../utils/curriculumData';

export interface TextbookVolumeSlotStatus {
  bookId: BookId;
  title: string;
  gradeLabel: string;
  unitCount: number;
  vocabCount: number;
  grammarCount: number;
  importedUnitsCount: number;
  status: 'core_ready' | 'pending_full_import';
  statusLabelZh: string;
}

/**
 * 预留标准化教材数据接入接口（支持后续按册/按单元导入六册完整教材、地方版教材或校本题库）
 */
export interface ITextbookDataBridge {
  readonly interfaceVersion: string;
  readonly supportedBookIds: readonly BookId[];
  inspectVolumeSlots(params: {
    books: TextbookVolume[];
    units: CurriculumUnit[];
    vocabulary: VocabularyWord[];
    grammar: GrammarPoint[];
    importedPayloads: CurriculumImportPayload[];
  }): TextbookVolumeSlotStatus[];
  validatePackage(raw: unknown): {
    valid: boolean;
    errors: string[];
    payload?: CurriculumImportPayload;
  };
  createStarterTemplate(bookId: BookId): CurriculumImportPayload;
  createSampleExtensionPack(bookId?: BookId): CurriculumImportPayload;
}

export const SUPPORTED_BOOK_IDS: readonly BookId[] = ['7a', '7b', '8a', '8b', '9a', '9b'];

export class StandardTextbookDataBridge implements ITextbookDataBridge {
  readonly interfaceVersion = '1.0.0';
  readonly supportedBookIds = SUPPORTED_BOOK_IDS;

  inspectVolumeSlots(params: {
    books: TextbookVolume[];
    units: CurriculumUnit[];
    vocabulary: VocabularyWord[];
    grammar: GrammarPoint[];
    importedPayloads: CurriculumImportPayload[];
  }): TextbookVolumeSlotStatus[] {
    return params.books.map((book) => {
      const bookUnits = params.units.filter((u) => u.bookId === book.id);
      const bookVocab = params.vocabulary.filter((v) => v.bookId === book.id);
      const bookGrammar = params.grammar.filter((g) => g.bookId === book.id);
      const importedUnitsCount = params.importedPayloads
        .filter((p) => p.bookId === book.id)
        .reduce((sum, p) => sum + (p.units?.length ?? 0) + (p.vocabulary?.length ?? 0), 0);

      const readyCount = bookUnits.filter((u) => u.contentStatus !== 'pending_import').length;
      const isCoreReady = readyCount > 0 || importedUnitsCount > 0 || bookVocab.length > 0;

      return {
        bookId: book.id,
        title: book.title,
        gradeLabel: book.gradeLabel,
        unitCount: bookUnits.length,
        vocabCount: bookVocab.length,
        grammarCount: bookGrammar.length,
        importedUnitsCount,
        status: isCoreReady ? 'core_ready' : 'pending_full_import',
        statusLabelZh:
          importedUnitsCount > 0
            ? `已挂载扩展数据 (${importedUnitsCount} 项)`
            : isCoreReady
              ? '基础框架就绪（支持增量导入）'
              : '预留接口 · 待导入全册数据',
      };
    });
  }

  validatePackage(raw: unknown): {
    valid: boolean;
    errors: string[];
    payload?: CurriculumImportPayload;
  } {
    const res = validateImportPayload(raw);
    return {
      valid: res.valid,
      errors: res.error ? [res.error] : [],
      payload: res.payload,
    };
  }

  createStarterTemplate(bookId: BookId): CurriculumImportPayload {
    return {
      version: this.interfaceVersion,
      bookId,
      units: [
        {
          id: `${bookId}-custom-u1`,
          bookId,
          unitNumber: '扩展单元 01',
          title: 'Sample Extension Unit',
          page: 1,
          themeZh: '预留教材数据接口示例单元',
          objectives: ['掌握扩展词汇与核心句型', '验证教材数据包热挂载流程'],
          sectionA: {
            guidingQuestion: 'How do we import a new textbook unit?',
            listening: 'Listen to the unit introduction dialogue.',
            speaking: 'Practice asking and answering with key structures.',
          },
          sectionB: {
            guidingQuestion: 'What can we learn from this extension passage?',
            reading: 'Read the short passage and summarize the main idea.',
            writing: 'Write 3–5 sentences using the target vocabulary.',
          },
          project: 'Create a mini study card for this unit.',
          projectSteps: ['List 5 core words', 'Write 2 example sentences'],
          contentStatus: 'imported',
          source: '教师补充',
        },
      ],
      vocabulary: [
        {
          id: `v-${bookId}-ext-achieve`,
          word: 'achieve',
          ipa: '/əˈtʃiːv/',
          pos: 'v.',
          meaningZh: '实现；取得（成绩）',
          bookId,
          unitId: `${bookId}-custom-u1`,
          topic: '中考核心冲刺词汇',
          exampleEn: 'You can achieve your goal if you keep practicing every day.',
          exampleZh: '只要坚持每天练习，你就能实现自己的目标。',
          source: '教师补充',
        },
      ],
      questions: [
        {
          id: `q-${bookId}-ext-1`,
          module: 'zhongkao',
          type: 'single_choice',
          bookId,
          unitId: `${bookId}-custom-u1`,
          knowledgeId: `vocab:v-${bookId}-ext-achieve`,
          knowledgeLabel: '词汇辨析：achieve',
          difficulty: 2,
          prompt: 'With hard work and good habits, every student can ________ great progress.',
          options: ['achieve', 'forget', 'borrow', 'repair'],
          correctAnswer: 'achieve',
          explanationZh: 'achieve progress/goals 表示“取得进步/实现目标”，符合句意。',
          points: 10,
          source: '教师补充',
        } satisfies QuizQuestion,
      ],
    };
  }

  createSampleExtensionPack(bookId: BookId = '8b'): CurriculumImportPayload {
    const base = this.createStarterTemplate(bookId);
    const extraVocab: VocabularyWord[] = [
      ...(base.vocabulary ?? []),
      {
        id: `v-${bookId}-ext-improve`,
        word: 'improve',
        ipa: '/ɪmˈpruːv/',
        pos: 'v.',
        meaningZh: '改进；提高',
        bookId,
        unitId: `${bookId}-custom-u1`,
        topic: '中考核心冲刺词汇',
        exampleEn: 'Reading aloud helps improve your pronunciation.',
        exampleZh: '大声朗读有助于提高你的发音水平。',
        source: '教师补充',
      },
      {
        id: `v-${bookId}-ext-challenge`,
        word: 'challenge',
        ipa: '/ˈtʃælɪndʒ/',
        pos: 'n. / v.',
        meaningZh: '挑战；向……挑战',
        bookId,
        unitId: `${bookId}-custom-u1`,
        topic: '中考核心冲刺词汇',
        exampleEn: 'Face every challenge with confidence.',
        exampleZh: '自信地面对每一个挑战。',
        source: '教师补充',
      },
    ];
    return {
      ...base,
      vocabulary: extraVocab,
    };
  }
}

export const defaultTextbookDataBridge = new StandardTextbookDataBridge();
