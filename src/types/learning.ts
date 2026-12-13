export type BookId = '7a' | '7b' | '8a' | '8b' | '9a' | '9b';

export type ContentSource =
  | '教材目录信息'
  | '教材原文'
  | '教师补充'
  | '系统原创'
  | 'AI生成'
  | '待导入内容'
  | '待核对'
  | '中考真题';

export type VerificationStatus = 'verified' | '待核对';

export type UnitStatus = 'not_started' | 'in_progress' | 'completed' | 'needs_review';

export type NavSectionId =
  | 'dashboard'
  | 'curriculum'
  | 'vocabulary'
  | 'grammar'
  | 'pronunciation'
  | 'listening'
  | 'speaking'
  | 'reading'
  | 'writing'
  | 'quiz'
  | 'mistakes'
  | 'report'
  | 'zhongkao'
  | 'ai_tutor'
  | 'architecture'
  | 'settings';

export interface TextbookDialogueLine {
  speaker: string;
  text: string;
}

export interface TextbookDialogueBlock {
  label: string;
  title?: string;
  page?: number;
  lines: TextbookDialogueLine[];
  verificationStatus?: VerificationStatus;
}

export interface TextbookReadingBlock {
  label: string;
  title: string;
  page?: number;
  paragraphs: string[];
  verificationStatus?: VerificationStatus;
}

export interface TextbookGrammarBlock {
  title: string;
  page?: number;
  items: string[];
  notes?: string[];
  verificationStatus?: VerificationStatus;
}

export interface TextbookPronunciationBlock {
  title?: string;
  page?: number;
  items: { label: string; examples: string[] }[];
  verificationStatus?: VerificationStatus;
}

export interface UnitSectionA {
  guidingQuestion: string;
  listening: string;
  speaking: string;
  pronunciation?: string[];
  grammar?: string[];
  dialogues?: TextbookDialogueBlock[];
  pronunciationTable?: TextbookPronunciationBlock;
  grammarFocus?: TextbookGrammarBlock;
}

export interface UnitSectionB {
  guidingQuestion: string;
  reading: string;
  writing: string;
  keySentences?: string[];
  grammar?: string[];
  vocabularyFocus?: string[];
  readingText?: TextbookReadingBlock;
  vocabularyExercises?: string[];
}

export interface CurriculumUnit {
  id: string;
  bookId: BookId;
  unitNumber: string;
  isStarter?: boolean;
  title: string;
  bigQuestion?: string;
  page: number;
  sourcePage?: number | string | null;
  themeZh: string;
  objectives: string[];
  sectionA: UnitSectionA;
  sectionB: UnitSectionB;
  project: string;
  projectSteps: string[];
  readingPlus?: TextbookReadingBlock;
  listeningScripts?: TextbookDialogueBlock[];
  grammarSummary?: TextbookGrammarBlock;
  contentStatus: 'pilot_ready' | 'imported' | 'pending_import';
  source: ContentSource;
  verificationStatus?: VerificationStatus;
}

export interface BookAppendix {
  title: string;
  page: number;
  description: string;
}

export interface IrregularVerbEntry {
  base: string;
  past: string;
  pastParticiple: string;
  bookId: BookId;
  page?: number;
  verificationStatus?: VerificationStatus;
}

export interface DramaScene {
  sceneTitle: string;
  lines: TextbookDialogueLine[];
}

export interface DramaPiece {
  id: string;
  bookId: BookId;
  title: string;
  page: number;
  intro?: string;
  scenes: DramaScene[];
  source: ContentSource;
  verificationStatus?: VerificationStatus;
}

export interface TextbookVolume {
  id: BookId;
  title: string;
  shortTitle: string;
  gradeLabel: string;
  termLabel: string;
  hasUnitPronunciation: boolean;
  unitCountLabel: string;
  appendices: BookAppendix[];
  irregularVerbs?: IrregularVerbEntry[];
  dramas?: DramaPiece[];
}

export interface VocabularyWord {
  id: string;
  word: string;
  ipa: string;
  ipaUs?: string;
  pos: string;
  meaningZh: string;
  bookId: BookId;
  unitId: string;
  unitLabel?: string;
  topic: string;
  exampleEn: string;
  exampleZh: string;
  forms?: string[];
  collocations?: string[];
  synonyms?: string[];
  antonyms?: string[];
  derivatives?: string[];
  source: ContentSource;
  sourcePage?: number | string | null;
  verificationStatus?: VerificationStatus;
}

export interface VocabProgressRecord {
  wordId: string;
  firstLearnedAt: number;
  lastReviewedAt: number;
  nextReviewAt: number;
  intervalDays: number;
  reviewCount: number;
  correctCount: number;
  wrongCount: number;
  masteryLevel: 0 | 1 | 2 | 3 | 4 | 5;
  masteredAt?: number;
  isFavorite: boolean;
  isHardWord: boolean;
}

export type GrammarAnimationType =
  | 'tense_timeline'
  | 'present_continuous'
  | 'passive_voice'
  | 'comparatives'
  | 'object_clause'
  | 'conditional';

export interface GrammarExample {
  en: string;
  zh: string;
  highlight?: string;
}

export interface GrammarPoint {
  id: string;
  category: '基础语法' | '动词体系' | '时态体系' | '句子结构' | '重要句型';
  title: string;
  subtitle: string;
  bookId?: BookId;
  unitId?: string;
  isSystemExtension: boolean;
  source: ContentSource;
  plainExplanation: string;
  structures: string[];
  usageConditions: string[];
  examples: GrammarExample[];
  sentenceForms: {
    affirmative: string;
    negative: string;
    question: string;
  };
  commonMistakes: { wrong: string; right: string; reason: string }[];
  comparison: { vsTopic: string; difference: string }[];
  memoryTip: string;
  animationType: GrammarAnimationType;
  exerciseIds: string[];
}

export interface AlphabetItem {
  letter: string;
  upper: string;
  lower: string;
  nameIpa: string;
  commonSounds: string[];
  sampleWords: { word: string; ipa: string; meaningZh: string }[];
  vowelGroup?: 'A' | 'E' | 'I' | 'O' | 'U';
}

export interface PhonemeItem {
  id: string;
  symbol: string;
  symbolUs?: string;
  category: '长元音' | '短元音' | '双元音' | '清辅音' | '浊辅音' | '鼻音' | '半元音与边音';
  isVowel: boolean;
  voiced: boolean;
  placeOfArticulation: string;
  mannerOfArticulation: string;
  tongueHeight?: 'high' | 'mid' | 'low';
  tongueFrontness?: 'front' | 'central' | 'back';
  lipShape?: 'spread' | 'neutral' | 'rounded';
  jawOpenness?: number; // 1-5
  airflowNote: string;
  methodZh: string;
  sampleWords: { word: string; ipa: string; meaningZh: string; highlight: string }[];
  confusableWith: string[];
  commonMistakeZh: string;
}

export interface PhonicsCombo {
  id: string;
  combo: string;
  type: '元音字母组合' | '辅音字母组合';
  possibleSounds: { ipa: string; words: string[]; note: string }[];
  cautionNote: string;
}

export interface SpeechFlowTopic {
  id: string;
  title: string;
  titleEn: string;
  explanationZh: string;
  rules: string[];
  examples: {
    sentence: string;
    markedText: string;
    translationZh: string;
    intonationPattern?: 'falling' | 'rising' | 'fall-rise';
  }[];
  source: ContentSource;
}

export interface ListeningExercise {
  id: string;
  title: string;
  bookId?: BookId;
  unitId?: string;
  level: '七年级' | '八年级' | '九年级' | '中考专项';
  type: '对话理解' | '短文理解' | '句子听辨';
  source: ContentSource;
  examYear?: number;
  examRegion?: string;
  keywords: string[];
  scriptLines: { speaker: string; text: string; zh: string }[];
  questionIds: string[];
}

export interface SpeakingScenario {
  id: string;
  title: string;
  titleEn: string;
  bookId?: BookId;
  unitId?: string;
  descriptionZh: string;
  usefulExpressions: { en: string; zh: string }[];
  dialogue: { role: 'A' | 'B'; name: string; en: string; zh: string }[];
  keyWords: string[];
  source: ContentSource;
}

export interface ReadingSentence {
  id: string;
  en: string;
  zh: string;
  keyWords: { word: string; meaning: string }[];
  grammarNote: string;
  structureLabel: string;
}

export interface ReadingArticle {
  id: string;
  title: string;
  genre: '记叙文' | '说明文' | '应用文' | '书信' | '日记' | '科普文章';
  bookId?: BookId;
  unitId?: string;
  level: '七年级' | '八年级' | '九年级' | '中考专项';
  lexile?: string;
  source: ContentSource;
  sentences: ReadingSentence[];
  keyPhrases: string[];
  questionIds: string[];
}

export interface WritingPrompt {
  id: string;
  title: string;
  type: '句子翻译' | '连词成句' | '段落写作' | '书信邮件' | '日记通知' | '话题作文';
  bookId?: BookId;
  unitId?: string;
  source: ContentSource;
  instructionZh: string;
  minWords: number;
  targetTenses: string[];
  connectors: string[];
  openers: string[];
  closers: string[];
  referenceSample?: string;
}

export type QuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'true_false'
  | 'fill_blank'
  | 'spelling'
  | 'word_order'
  | 'error_correction'
  | 'phonetic_match';

export interface QuestionListeningScriptLine {
  speaker: string;
  text: string;
  zh?: string;
}

export interface QuestionReadingSentence {
  id?: string;
  en: string;
  zh?: string;
}

export interface QuestionContextPayload {
  readingTitle?: string;
  readingPassage?: string | string[];
  readingSentences?: QuestionReadingSentence[];
  readingMeta?: string;
  listeningTitle?: string;
  listeningScript?: QuestionListeningScriptLine[] | string;
  listeningMeta?: string;
  scenarioTitle?: string;
  contextBackground?: string;
  pronunciationSymbol?: string;
  pronunciationGuideZh?: string;
  pronunciationMeta?: string;
  pronunciationExamples?: Array<{ sentence: string; markedText: string }>;
}

export interface QuizQuestion {
  id: string;
  bookId?: BookId;
  unitId?: string;
  knowledgeId: string;
  knowledgeLabel: string;
  module: 'vocabulary' | 'grammar' | 'pronunciation' | 'listening' | 'reading' | 'zhongkao';
  type: QuestionType;
  difficulty: 1 | 2 | 3;
  prompt: string;
  promptZh?: string;
  options?: string[];
  correctAnswer: string | string[];
  explanationZh: string;
  points: number;
  source: ContentSource;
  /** 结构化题干前置上下文（阅读文本、听力脚本、语音提示或情境背景），供 ContextContent 组件直接读取渲染 */
  context?: QuestionContextPayload;
  /** 便捷直传字段：阅读文本 / 听力脚本 / 情境背景 */
  readingText?: string | string[];
  listeningScript?: QuestionListeningScriptLine[] | string;
  contextBackground?: string;
}

export interface MistakeRecord {
  id: string;
  questionId: string;
  prompt: string;
  knowledgeId: string;
  knowledgeLabel: string;
  module: QuizQuestion['module'];
  unitId?: string;
  correctAnswer: string;
  lastUserAnswer: string;
  wrongCount: number;
  firstWrongAt: number;
  lastWrongAt: number;
  mastered: boolean;
  isFavorite: boolean;
  explanationZh: string;
}

export interface QuizAttemptRecord {
  id: string;
  mode: string;
  title: string;
  score: number;
  totalPoints: number;
  correctCount: number;
  totalCount: number;
  durationSec: number;
  timestamp: number;
  moduleBreakdown: Record<string, { correct: number; total: number }>;
}

export interface UnitProgressState {
  unitId: string;
  status: UnitStatus;
  completedTasks: string[];
  projectNote: string;
  updatedAt: number;
}

export interface StudySessionLog {
  id: string;
  dateKey: string; // YYYY-MM-DD
  module: NavSectionId;
  title: string;
  minutes: number;
  timestamp: number;
}

export type SpeechAccentPreference = 'en-US' | 'en-GB';

export type ThemeMode = 'light' | 'dark' | 'eyecare';

export interface UserSettings {
  currentBookId: BookId;
  dailyGoalMinutes: number;
  ttsRate: number;
  ttsAccent?: SpeechAccentPreference;
  ttsVoiceURI?: string;
  showPhoneticUs: boolean;
  studentName: string;
  zhongkaoTargetDate?: string; // YYYY-MM-DD
  zhongkaoExamLabel?: string;
  themeMode?: ThemeMode;
  soundEffectsEnabled?: boolean;
  comboAnimationsEnabled?: boolean;
}

export interface WritingRuleIssue {
  category: '拼写与大小写' | '标点符号' | '主谓一致' | '冠词与单复数' | '时态提示';
  messageZh: string;
  excerpt: string;
  suggestion: string;
}

export interface WritingCheckResult {
  wordCount: number;
  sentenceCount: number;
  issues: WritingRuleIssue[];
  positiveNotes: string[];
}

export interface CurriculumImportPayload {
  version: string;
  bookId: BookId;
  units?: Partial<CurriculumUnit>[];
  vocabulary?: VocabularyWord[];
  questions?: QuizQuestion[];
  readings?: ReadingArticle[];
  listenings?: ListeningExercise[];
}

export type SpeechPracticeScope = 'sentence' | 'paragraph';

export interface PronunciationScoreRecord {
  id: string;
  targetType: 'phoneme' | 'sentence' | 'paragraph';
  targetLabel: string;
  spokenText: string;
  score: number; // 0-100
  stressNote?: string;
  feedbackZh: string;
  timestamp: number;
  dateKey: string;
}

export interface SpeechWordCorrection {
  targetWord: string;
  spokenWord: string;
  status: 'correct' | 'mispronounced' | 'omitted' | 'extra';
  ipa?: string;
  issueZh: string;
  tipZh: string;
}

export interface SpeechSentenceDiagnostic {
  sentenceEn: string;
  score: number; // 0-100
  status: 'good' | 'fair' | 'needs_work';
  correctionZh: string;
}

export interface SpeechAiCorrectionReport {
  mode: SpeechPracticeScope;
  recognizedText: string;
  recognitionSource: string;
  overallScore: number; // 0-100
  gradeLevel: string;
  dimensions: {
    accuracy: number; // 发音准确度 0-100
    fluency: number; // 朗读流畅度 0-100
    integrity: number; // 内容完整度 0-100
    intonation: number; // 语调与重音节奏 0-100
  };
  wordCorrections: SpeechWordCorrection[];
  sentenceFeedback: SpeechSentenceDiagnostic[];
  fluencyNoteZh: string;
  intonationNoteZh: string;
  summaryZh: string;
  actionableTips: string[];
  providerLabel: string;
}

export interface WritingCoherenceFix {
  original: string;
  revised: string;
  reasonZh: string;
}

export interface WritingAiEvaluation {
  predictedScore: number;
  maxScore: number;
  gradeBand: string;
  subScores: {
    content: number;
    grammar: number;
    vocabulary: number;
    coherence: number;
  };
  grammarFixes: {
    original: string;
    corrected: string;
    reasonZh: string;
  }[];
  wordUpgrades: {
    basic: string;
    upgraded: string;
    usageZh: string;
  }[];
  coherenceFixes?: WritingCoherenceFix[];
  revisedEssay?: string;
  summaryZh: string;
  providerLabel: string;
}

export interface SpeakingAiEvaluation {
  score: number;
  accuracyPct: number;
  fluencyNote: string;
  intonationNote: string;
  improvementTips: string[];
  providerLabel: string;
}

export interface AiStudyPlanDay {
  dayLabel: string;
  dateKey: string;
  focusTitle: string;
  targetSection: NavSectionId;
  estimatedMinutes: number;
  tasks: string[];
  tipZh: string;
}

export interface AiStudyPlanResponse {
  generatedAt: string;
  summaryZh: string;
  providerLabel: string;
  days: AiStudyPlanDay[];
}

export interface AiReviewGuideItem {
  priority: 'P1' | 'P2' | 'P3';
  timeSlot: string;
  title: string;
  reasonZh: string;
  targetSection: NavSectionId;
  actionLabel: string;
}

export interface AiReviewGuideResponse {
  generatedAt: string;
  diagnosisZh: string;
  providerLabel: string;
  items: AiReviewGuideItem[];
}

export type MistakeCategoryTag =
  | '语法'
  | '词汇'
  | '完形填空'
  | '阅读理解'
  | '听力理解'
  | '发音音标';

export interface MistakeSimilarQuestion {
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanationZh: string;
}

export interface MistakeAiExplanation {
  corePointZh: string;
  errorReasonZh: string;
  ruleSummaryZh: string;
  similarQuestions: MistakeSimilarQuestion[];
  providerLabel: string;
}


