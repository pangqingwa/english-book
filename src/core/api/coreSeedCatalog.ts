/**
 * 动态可插拔教材与题库种子提供者（仅作为外部内容数据源注入核心引擎，不耦合任何核心业务逻辑）
 *
 * 后期接入完整六册教材或第三方题库时，只需实现相同的 ITextbookDatabaseProvider / IQuestionBankProvider
 * 或直接调用 POST /api/v1/knowledge-points/import 与 POST /api/v1/questions/import 即可分阶段扩展。
 */

import type {
  CoreModuleId,
  ITextbookDatabaseProvider,
  KnowledgeNodeRef,
  TextbookUnitMeta,
  TextbookVolumeMeta,
} from '../contracts/modules';
import type { ExerciseDifficulty, PracticeExercise } from '../practice/types';

export interface EnrichedKnowledgeNode extends KnowledgeNodeRef {
  examWeight: number; // 1..5
  difficultyTier: ExerciseDifficulty;
  summaryZh: string;
}

export interface DynamicCurriculumPack {
  packName: string;
  volumes?: TextbookVolumeMeta[];
  units?: TextbookUnitMeta[];
  knowledgePoints: EnrichedKnowledgeNode[];
  exercises: PracticeExercise[];
}

export const INITIAL_SEED_PACK: DynamicCurriculumPack = {
  packName: 'JuniorEnglish_CoreSeed_v1',
  volumes: [
    { bookId: '7a', title: '七年级上册（基础入门接口包）', grade: 7, term: 'first', orderIndex: 1 },
    { bookId: '8a', title: '八年级上册（进阶拓展接口包）', grade: 8, term: 'first', orderIndex: 3 },
    { bookId: '9a', title: '九年级上册（中考核心接口包）', grade: 9, term: 'first', orderIndex: 5 },
  ],
  units: [
    {
      unitId: 'u_7a_01',
      bookId: '7a',
      unitNumber: 'Unit 1',
      title: 'Daily Routines & Core Vocabulary',
      orderIndex: 1,
      knowledgeIds: ['kp_core_vocab_collocation', 'kp_simple_present_3sg'],
    },
    {
      unitId: 'u_8a_04',
      bookId: '8a',
      unitNumber: 'Unit 4',
      title: 'Comparative & Reading Inference',
      orderIndex: 4,
      knowledgeIds: ['kp_present_perfect_duration', 'kp_reading_detail_inference'],
    },
    {
      unitId: 'u_9a_06',
      bookId: '9a',
      unitNumber: 'Unit 6',
      title: 'Passive Voice & Zhongkao Skills',
      orderIndex: 6,
      knowledgeIds: [
        'kp_passive_voice_tenses',
        'kp_object_clause_order',
        'kp_listening_intent_tone',
        'kp_phonetics_vowel_contrast',
      ],
    },
  ],
  knowledgePoints: [
    {
      knowledgeId: 'kp_core_vocab_collocation',
      label: '高频动词固定搭配与词义辨析',
      moduleId: 'vocabulary',
      bookId: '7a',
      unitId: 'u_7a_01',
      examWeight: 4,
      difficultyTier: 'basic',
      summaryZh: '掌握初中高频动词短语（spend/take/cost/pay、look forward to doing 等）在语境中的精确用法。',
      tags: ['词汇', '固定搭配'],
    },
    {
      knowledgeId: 'kp_simple_present_3sg',
      label: '一般现在时第三人称单数与频度副词',
      moduleId: 'grammar',
      bookId: '7a',
      unitId: 'u_7a_01',
      examWeight: 3,
      difficultyTier: 'basic',
      summaryZh: '依据 always/usually/every day 等时间标志词判断一般现在时，并正确进行主谓一致变形。',
      tags: ['语法', '时态'],
    },
    {
      knowledgeId: 'kp_present_perfect_duration',
      label: '现在完成时与延续性动词转换',
      moduleId: 'grammar',
      bookId: '8a',
      unitId: 'u_8a_04',
      examWeight: 5,
      difficultyTier: 'intermediate',
      summaryZh: '结合 for + 时间段 / since + 时间点 / How long，将 buy/borrow/leave 等瞬间动词转换为延续状态。',
      tags: ['语法', '中考高频'],
    },
    {
      knowledgeId: 'kp_reading_detail_inference',
      label: '阅读理解细节定位与词义推断',
      moduleId: 'reading',
      bookId: '8a',
      unitId: 'u_8a_04',
      examWeight: 5,
      difficultyTier: 'intermediate',
      summaryZh: '通过题干关键词回文定位，结合转折连词（however / although）与上下文线索推断作者意图。',
      tags: ['阅读', '推理判断'],
    },
    {
      knowledgeId: 'kp_passive_voice_tenses',
      label: '被动语态（一般现在/过去/将来及含情态动词）',
      moduleId: 'grammar',
      bookId: '9a',
      unitId: 'u_9a_06',
      examWeight: 5,
      difficultyTier: 'zhongkao',
      summaryZh: '识别主语与谓语之间的动宾关系，熟练运用 be + done 与 must/can/should be done 结构。',
      tags: ['语法', '被动语态', '中考必考'],
    },
    {
      knowledgeId: 'kp_object_clause_order',
      label: '宾语从句三大核心（引导词、陈述语序、时态呼应）',
      moduleId: 'grammar',
      bookId: '9a',
      unitId: 'u_9a_06',
      examWeight: 5,
      difficultyTier: 'zhongkao',
      summaryZh: '牢记“宾语从句必用陈述语序”与“主过从必过，真理永现”原则，规避中考高频陷阱。',
      tags: ['语法', '宾语从句', '中考必考'],
    },
    {
      knowledgeId: 'kp_listening_intent_tone',
      label: '听力场景对话意图与信息抓取',
      moduleId: 'listening',
      bookId: '9a',
      unitId: 'u_9a_06',
      examWeight: 4,
      difficultyTier: 'intermediate',
      summaryZh: '根据问答语气、转折信号（but / actually）与时间地点数字精准锁定说话者真实意图。',
      tags: ['听力', '情景推断'],
    },
    {
      knowledgeId: 'kp_phonetics_vowel_contrast',
      label: '元音字母组合与重读闭音节发音辨析',
      moduleId: 'pronunciation',
      bookId: '9a',
      unitId: 'u_9a_06',
      examWeight: 3,
      difficultyTier: 'basic',
      summaryZh: '区分常见字母组合（ea / oo / th / ch）及开闭音节对单词读音的影响。',
      tags: ['语音', '音标辨析'],
    },
  ],
  exercises: [
    {
      id: 'core_ex_vocab_01',
      kind: 'single_choice',
      moduleId: 'vocabulary',
      difficulty: 'basic',
      points: 10,
      knowledgeId: 'kp_core_vocab_collocation',
      knowledgeLabel: '高频动词固定搭配与词义辨析',
      bookId: '7a',
      unitId: 'u_7a_01',
      tags: ['词汇', '固定搭配'],
      prompt: 'It usually ____ me twenty minutes to walk to school every morning.',
      options: [
        { key: 'A', label: 'spends' },
        { key: 'B', label: 'takes' },
        { key: 'C', label: 'costs' },
        { key: 'D', label: 'pays' },
      ],
      correctOptionKey: 'B',
      explanationZh: '固定句型 It takes sb. + 时间 + to do sth. 表示“做某事花费某人多长时间”，主语为形式主语 It，故选 takes。',
      source: '核心种子题库',
    },
    {
      id: 'core_ex_vocab_02',
      kind: 'single_choice',
      moduleId: 'vocabulary',
      difficulty: 'intermediate',
      points: 10,
      knowledgeId: 'kp_core_vocab_collocation',
      knowledgeLabel: '高频动词固定搭配与词义辨析',
      bookId: '7a',
      unitId: 'u_7a_01',
      tags: ['词汇', '非谓语搭配'],
      prompt: 'All the students are looking forward to ____ the science museum next Friday.',
      options: [
        { key: 'A', label: 'visit' },
        { key: 'B', label: 'visited' },
        { key: 'C', label: 'visiting' },
        { key: 'D', label: 'visits' },
      ],
      correctOptionKey: 'C',
      explanationZh: 'look forward to 中 to 为介词，后面必须接名词或动名词（doing），故选 visiting。',
      source: '核心种子题库',
    },
    {
      id: 'core_ex_gram_01',
      kind: 'single_choice',
      moduleId: 'grammar',
      difficulty: 'basic',
      points: 10,
      knowledgeId: 'kp_simple_present_3sg',
      knowledgeLabel: '一般现在时第三人称单数与频度副词',
      bookId: '7a',
      unitId: 'u_7a_01',
      tags: ['语法', '一般现在时'],
      prompt: 'My sister ____ English aloud for fifteen minutes before breakfast every day.',
      options: [
        { key: 'A', label: 'read' },
        { key: 'B', label: 'reads' },
        { key: 'C', label: 'is reading' },
        { key: 'D', label: 'will read' },
      ],
      correctOptionKey: 'B',
      explanationZh: 'every day 表明经常性习惯，用一般现在时；主语 My sister 是第三人称单数，动词 read 需加 -s。',
      source: '核心种子题库',
    },
    {
      id: 'core_ex_gram_02',
      kind: 'single_choice',
      moduleId: 'grammar',
      difficulty: 'intermediate',
      points: 10,
      knowledgeId: 'kp_present_perfect_duration',
      knowledgeLabel: '现在完成时与延续性动词转换',
      bookId: '8a',
      unitId: 'u_8a_04',
      tags: ['语法', '现在完成时'],
      prompt: '— How long have you ____ this e-dictionary?\n— Since I entered Grade 8.',
      options: [
        { key: 'A', label: 'bought' },
        { key: 'B', label: 'borrowed' },
        { key: 'C', label: 'had' },
        { key: 'D', label: 'lent' },
      ],
      correctOptionKey: 'C',
      explanationZh: 'How long 与 Since 引导的时间段状语连用时必须使用延续性动词，buy/borrow/lend 为瞬间动词，have（拥有）为延续性动词，过去分词为 had。',
      source: '核心种子题库',
    },
    {
      id: 'core_ex_gram_03',
      kind: 'single_choice',
      moduleId: 'grammar',
      difficulty: 'zhongkao',
      points: 15,
      knowledgeId: 'kp_passive_voice_tenses',
      knowledgeLabel: '被动语态（一般现在/过去/将来及含情态动词）',
      bookId: '9a',
      unitId: 'u_9a_06',
      tags: ['语法', '被动语态', '中考模拟'],
      prompt: 'More green parks ____ in our city next year to make the environment better.',
      options: [
        { key: 'A', label: 'build' },
        { key: 'B', label: 'are built' },
        { key: 'C', label: 'will build' },
        { key: 'D', label: 'will be built' },
      ],
      correctOptionKey: 'D',
      explanationZh: '主语 More green parks 是动作 build 的承受者，且时间状语为 next year，故用一般将来时的被动语态 will be built。',
      source: '中考专项题库',
    },
    {
      id: 'core_ex_gram_04',
      kind: 'single_choice',
      moduleId: 'grammar',
      difficulty: 'zhongkao',
      points: 15,
      knowledgeId: 'kp_object_clause_order',
      knowledgeLabel: '宾语从句三大核心（引导词、陈述语序、时态呼应）',
      bookId: '9a',
      unitId: 'u_9a_06',
      tags: ['语法', '宾语从句', '中考模拟'],
      prompt: '— Could you please tell me ____?\n— Sure. It starts at 8:30 tomorrow morning.',
      options: [
        { key: 'A', label: 'when will the English speech contest begin' },
        { key: 'B', label: 'when the English speech contest will begin' },
        { key: 'C', label: 'where the English speech contest began' },
        { key: 'D', label: 'how long the English speech contest lasts' },
      ],
      correctOptionKey: 'B',
      explanationZh: '宾语从句须用陈述语序（排除 A）；根据答句“明早 8:30 开始”问的是将来时间，故选 B。',
      source: '中考专项题库',
    },
    {
      id: 'core_ex_read_01',
      kind: 'single_choice',
      moduleId: 'reading',
      difficulty: 'intermediate',
      points: 15,
      knowledgeId: 'kp_reading_detail_inference',
      knowledgeLabel: '阅读理解细节定位与词义推断',
      bookId: '8a',
      unitId: 'u_8a_04',
      tags: ['阅读', '推理判断'],
      context: {
        scenarioTitle: '短文节选：Spaced Repetition in Language Learning',
        contextBackground:
          'Many students try to memorize 50 new words in one night before a test. However, memory researchers point out that reviewing 10 words across five short sessions leads to far stronger long-term retention than cramming all at once.',
      },
      prompt: 'According to the passage, which study habit helps students remember words longer?',
      options: [
        { key: 'A', label: 'Memorizing 50 words in a single night before exams.' },
        { key: 'B', label: 'Reviewing smaller groups of words across several short sessions.' },
        { key: 'C', label: 'Reading only long novels without checking vocabulary.' },
        { key: 'D', label: 'Avoiding tests during the school term.' },
      ],
      correctOptionKey: 'B',
      explanationZh: '定位转折词 However 后的主旨句：分五次短时段复习 10 个词比考前突击背诵 50 个词记忆更牢固，故选 B。',
      source: '核心种子题库',
    },
    {
      id: 'core_ex_list_01',
      kind: 'single_choice',
      moduleId: 'listening',
      difficulty: 'intermediate',
      points: 10,
      knowledgeId: 'kp_listening_intent_tone',
      knowledgeLabel: '听力场景对话意图与信息抓取',
      bookId: '9a',
      unitId: 'u_9a_06',
      tags: ['听力', '转折信息'],
      context: {
        scenarioTitle: '听力对话原文脚本',
        contextBackground:
          'W: Shall we go to the stadium by bus at 2:00 p.m.?\nM: The traffic is always heavy at that hour. Actually, taking the subway will save us at least twenty minutes.',
      },
      prompt: 'How does the man suggest going to the stadium?',
      options: [
        { key: 'A', label: 'By bus.' },
        { key: 'B', label: 'On foot.' },
        { key: 'C', label: 'By subway.' },
        { key: 'D', label: 'By bike.' },
      ],
      correctOptionKey: 'C',
      explanationZh: '男士通过 Actually 引出真实建议“taking the subway will save us at least twenty minutes”，故选 C。',
      source: '核心种子题库',
    },
    {
      id: 'core_ex_phon_01',
      kind: 'single_choice',
      moduleId: 'pronunciation',
      difficulty: 'basic',
      points: 10,
      knowledgeId: 'kp_phonetics_vowel_contrast',
      knowledgeLabel: '元音字母组合与重读闭音节发音辨析',
      bookId: '9a',
      unitId: 'u_9a_06',
      tags: ['语音', '元音组合'],
      prompt: '选出下列单词中画线字母组合 ea 发音与其他三项不同的一项：',
      options: [
        { key: 'A', label: 't[ea]ch' },
        { key: 'B', label: 'sp[ea]k' },
        { key: 'C', label: 'br[ea]d' },
        { key: 'D', label: 'cl[ea]n' },
      ],
      correctOptionKey: 'C',
      explanationZh: 'teach /tiːtʃ/、speak /spiːk/、clean /kliːn/ 中 ea 发长元音 /iː/；而 bread /bred/ 中 ea 发短元音 /e/。',
      source: '核心种子题库',
    },
    {
      id: 'core_ex_fill_01',
      kind: 'fill_blank',
      moduleId: 'grammar',
      difficulty: 'advanced',
      points: 15,
      knowledgeId: 'kp_present_perfect_duration',
      knowledgeLabel: '现在完成时与延续性动词转换',
      bookId: '8a',
      unitId: 'u_8a_04',
      tags: ['语法', '词形填空'],
      prompt: '用括号内所给动词的正确形式填空（注意时间标志词）：',
      sentenceTemplate:
        'Our English club {{1}} (hold) three reading salons since September, and everyone {{2}} (enjoy) them very much.',
      blanks: [
        { blankId: '1', hint: '提示: hold (since September)', acceptedAnswers: ['has held'] },
        { blankId: '2', hint: '提示: enjoy (主语 everyone)', acceptedAnswers: ['enjoys', 'has enjoyed'] },
      ],
      explanationZh: '第 1 空由 since September 确定用现在完成时 has held；第 2 空主语为不定代词 everyone，谓语用单数 enjoys 或 has enjoyed。',
      source: '核心种子题库',
    },
  ],
};

/**
 * 供演示“分阶段动态导入新教材内容包”的外部扩展包（八年级下册 Unit 5 扩展包）
 */
export const DEMO_TEXTBOOK_EXTENSION_PACK_8B: DynamicCurriculumPack = {
  packName: 'PEP_Grade8B_Unit5_ExtensionPack',
  volumes: [
    { bookId: '8b', title: '八年级下册（动态扩展导入包）', grade: 8, term: 'second', orderIndex: 4 },
  ],
  units: [
    {
      unitId: 'u_8b_05',
      bookId: '8b',
      unitNumber: 'Unit 5',
      title: 'What were you doing when the rainstorm came?',
      orderIndex: 5,
      knowledgeIds: ['kp_past_continuous_when_while'],
    },
  ],
  knowledgePoints: [
    {
      knowledgeId: 'kp_past_continuous_when_while',
      label: '过去进行时与 when / while 引导的时间状语从句',
      moduleId: 'grammar',
      bookId: '8b',
      unitId: 'u_8b_05',
      examWeight: 5,
      difficultyTier: 'intermediate',
      summaryZh: '掌握 was/were + doing 的构成，区分 when（可接短暂或延续动词）与 while（常接延续性进行时）的搭配规律。',
      tags: ['语法', '过去进行时', '动态扩展'],
    },
  ],
  exercises: [
    {
      id: 'ext_8b_u5_ex01',
      kind: 'single_choice',
      moduleId: 'grammar',
      difficulty: 'intermediate',
      points: 15,
      knowledgeId: 'kp_past_continuous_when_while',
      knowledgeLabel: '过去进行时与 when / while 引导的时间状语从句',
      bookId: '8b',
      unitId: 'u_8b_05',
      tags: ['语法', '过去进行时', '八下扩展'],
      prompt: '— What were you doing when the rainstorm suddenly started?\n— I ____ my homework in the study.',
      options: [
        { key: 'A', label: 'did' },
        { key: 'B', label: 'am doing' },
        { key: 'C', label: 'was doing' },
        { key: 'D', label: 'have done' },
      ],
      correctOptionKey: 'C',
      explanationZh: '问句明确询问过去某一瞬间正在发生的动作（What were you doing...），答句应使用过去进行时 was doing。',
      source: '八下 Unit 5 动态导入包',
    },
  ],
};

/**
 * 动态可热更新的教材目录 Provider（支持运行时通过 API 追加新册别、新单元、新知识点）
 */
export class DynamicCatalogDatabaseProvider implements ITextbookDatabaseProvider {
  readonly providerName = 'DynamicExtensibleTextbookDB';
  private readonly volumes = new Map<string, TextbookVolumeMeta>();
  private readonly units = new Map<string, TextbookUnitMeta>();
  private readonly knowledgeMap = new Map<string, EnrichedKnowledgeNode>();

  constructor(initialPack?: DynamicCurriculumPack) {
    if (initialPack) {
      this.mergePack(initialPack);
    }
  }

  mergePack(pack: Partial<DynamicCurriculumPack>): {
    addedVolumes: number;
    addedUnits: number;
    addedKnowledgePoints: number;
  } {
    let addedVolumes = 0;
    let addedUnits = 0;
    let addedKnowledgePoints = 0;

    for (const v of pack.volumes ?? []) {
      if (!this.volumes.has(v.bookId)) addedVolumes += 1;
      this.volumes.set(v.bookId, v);
    }
    for (const u of pack.units ?? []) {
      if (!this.units.has(u.unitId)) addedUnits += 1;
      this.units.set(u.unitId, u);
    }
    for (const kp of pack.knowledgePoints ?? []) {
      if (!this.knowledgeMap.has(kp.knowledgeId)) addedKnowledgePoints += 1;
      this.knowledgeMap.set(kp.knowledgeId, kp);
      if (kp.unitId) {
        const unit = this.units.get(kp.unitId);
        if (unit && !unit.knowledgeIds.includes(kp.knowledgeId)) {
          unit.knowledgeIds = [...unit.knowledgeIds, kp.knowledgeId];
        }
      }
    }

    return { addedVolumes, addedUnits, addedKnowledgePoints };
  }

  listVolumes(): TextbookVolumeMeta[] {
    return Array.from(this.volumes.values()).sort((a, b) => a.orderIndex - b.orderIndex);
  }

  listAllUnits(): TextbookUnitMeta[] {
    return Array.from(this.units.values()).sort((a, b) => a.orderIndex - b.orderIndex);
  }

  listUnitsByBook(bookId: string): TextbookUnitMeta[] {
    return this.listAllUnits().filter((u) => u.bookId === bookId);
  }

  listEnrichedKnowledgeNodes(filter?: {
    bookId?: string;
    unitId?: string;
    moduleId?: CoreModuleId;
  }): EnrichedKnowledgeNode[] {
    return Array.from(this.knowledgeMap.values()).filter((node) => {
      if (filter?.bookId && node.bookId !== filter.bookId) return false;
      if (filter?.unitId && node.unitId !== filter.unitId) return false;
      if (filter?.moduleId && node.moduleId !== filter.moduleId) return false;
      return true;
    });
  }

  listKnowledgeNodes(filter?: {
    bookId?: string;
    unitId?: string;
    moduleId?: CoreModuleId;
  }): KnowledgeNodeRef[] {
    return this.listEnrichedKnowledgeNodes(filter);
  }

  getKnowledgeNodeById(knowledgeId: string): EnrichedKnowledgeNode | null {
    return this.knowledgeMap.get(knowledgeId) ?? null;
  }
}
