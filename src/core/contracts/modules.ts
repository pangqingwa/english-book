/**
 * 初中英语智能学习与中考复习系统 — 模块化核心架构契约与接口定义
 *
 * 设计约束：
 * 1. 本文件仅定义领域契约与抽象接口，不包含任何具体六册教材数据，也不耦合前端 UI 框架；
 * 2. 所有教材维度引用（bookId、unitId、knowledgeId）均采用标准化轻量化描述符，
 *    后期通过 ITextbookDatabaseProvider 与 IQuestionBankProvider 动态挂载六册教材与题库；
 * 3. 核心练习引擎采用「题型处理器插件化（IQuestionTypeHandler）」设计，支持无缝扩展新题型与难度分级。
 */

/** 核心学习功能模块标识 */
export type CoreModuleId =
  | 'vocabulary'
  | 'grammar'
  | 'pronunciation'
  | 'listening'
  | 'speaking'
  | 'reading'
  | 'writing'
  | 'quiz'
  | 'mistakes';

/** 学习活动行为类型 */
export type LearningActivityType =
  | 'study'
  | 'practice'
  | 'unit_test'
  | 'mock_exam'
  | 'review'
  | 'remediation';

/** 知识点掌握分级（与系统知识点评估引擎保持一致） */
export type KnowledgeProgressLevel = 'unlearned' | 'not_mastered' | 'vague' | 'mastered';

/** 标准化六册教材册别引用（仅定义契约，不含具体课文/词汇数据） */
export interface TextbookVolumeMeta {
  bookId: string; // 例如 '7a' | '7b' | '8a' | '8b' | '9a' | '9b'
  title: string;
  grade: 7 | 8 | 9;
  term: 'first' | 'second';
  orderIndex: number;
}

/** 标准化教材单元元数据引用 */
export interface TextbookUnitMeta {
  unitId: string;
  bookId: string;
  unitNumber: string;
  title: string;
  orderIndex: number;
  knowledgeIds: string[];
}

/** 标准化知识点元信息节点（用于进度统计维度对齐） */
export interface KnowledgeNodeRef {
  knowledgeId: string;
  label: string;
  moduleId: CoreModuleId;
  bookId?: string;
  unitId?: string;
  tags?: string[];
}

/** 动态教材内容包描述符（按需懒加载单元文本、词汇或拓展资源） */
export interface DynamicTextbookUnitBundle {
  unit: TextbookUnitMeta;
  knowledgeNodes: KnowledgeNodeRef[];
  resources?: Record<string, unknown>;
}

/**
 * 后期六册教材数据库对接抽象接口
 * 只需实现此接口并注入核心系统，即可动态加载教材目录、单元资源与知识点元数据，无需改造核心业务逻辑。
 */
export interface ITextbookDatabaseProvider {
  readonly providerName: string;
  listVolumes(): Promise<TextbookVolumeMeta[]> | TextbookVolumeMeta[];
  listUnitsByBook(bookId: string): Promise<TextbookUnitMeta[]> | TextbookUnitMeta[];
  listKnowledgeNodes(filter?: {
    bookId?: string;
    unitId?: string;
    moduleId?: CoreModuleId;
  }): Promise<KnowledgeNodeRef[]> | KnowledgeNodeRef[];
  getKnowledgeNodeById(knowledgeId: string): Promise<KnowledgeNodeRef | null> | KnowledgeNodeRef | null;
  /** 可选：按单元 ID 动态懒加载单元完整教学包 */
  loadUnitBundle?(unitId: string): Promise<DynamicTextbookUnitBundle | null> | DynamicTextbookUnitBundle | null;
}

/** 持久化存储驱动抽象接口（支持内存、LocalStorage、IndexedDB、云端 SQL/REST 任意替换） */
export interface IStorageDriver {
  getItem<T>(key: string): Promise<T | null> | T | null;
  setItem<T>(key: string, value: T): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
}

// ============================================================================
// 1. 用户身份管理模块契约
// ============================================================================

export type StudentGradeLevel = 'grade_7' | 'grade_8' | 'grade_9';

export interface StudentUserProfile {
  studentId: string;
  username: string;
  displayName: string;
  gradeLevel: StudentGradeLevel;
  currentBookId: string;
  dailyGoalMinutes: number;
  avatarText?: string;
  createdAt: number;
  lastLoginAt: number;
}

export interface RegisterStudentInput {
  username: string;
  password: string;
  displayName: string;
  gradeLevel?: StudentGradeLevel;
  currentBookId?: string;
  dailyGoalMinutes?: number;
}

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface StudentSession {
  sessionToken: string;
  student: StudentUserProfile;
  issuedAt: number;
  expiresAt: number;
}

export interface IUserAuthService {
  registerStudent(input: RegisterStudentInput): Promise<StudentSession>;
  login(credentials: LoginCredentials): Promise<StudentSession>;
  quickGuestLogin(displayName?: string): Promise<StudentSession>;
  logout(): Promise<void>;
  getCurrentSession(): Promise<StudentSession | null>;
  updateProfile(
    studentId: string,
    patch: Partial<Pick<StudentUserProfile, 'displayName' | 'gradeLevel' | 'currentBookId' | 'dailyGoalMinutes'>>,
  ): Promise<StudentUserProfile>;
  listRegisteredStudents(): Promise<StudentUserProfile[]>;
}

// ============================================================================
// 2. 学习进度追踪与知识点维度统计查询契约
// ============================================================================

export interface SaveLearningRecordInput {
  studentId: string;
  moduleId: CoreModuleId;
  activityType: LearningActivityType;
  knowledgeId: string;
  knowledgeLabel?: string;
  bookId?: string;
  unitId?: string;
  durationSeconds: number;
  isCorrect?: boolean;
  /** 0..1 连续得分率；若不传则依据 isCorrect 推导 */
  scoreRatio?: number;
  hintUsed?: boolean;
  metadata?: Record<string, string | number | boolean>;
  timestamp?: number;
}

export interface LearningRecordEntry extends SaveLearningRecordInput {
  recordId: string;
  timestamp: number;
  dateKey: string; // YYYY-MM-DD
}

export interface LearningRecordQueryFilter {
  moduleId?: CoreModuleId;
  bookId?: string;
  unitId?: string;
  knowledgeId?: string;
  fromTimestamp?: number;
  toTimestamp?: number;
  limit?: number;
}

/** 单个知识点维度的聚合统计指标 */
export interface KnowledgeDimensionStats {
  knowledgeId: string;
  knowledgeLabel: string;
  moduleId: CoreModuleId;
  bookId?: string;
  unitId?: string;
  attemptCount: number;
  correctCount: number;
  wrongCount: number;
  accuracyPct: number;
  averageScoreRatio: number;
  totalDurationSeconds: number;
  lastPracticedAt: number | null;
  progressLevel: KnowledgeProgressLevel;
}

export interface KnowledgeProgressQueryOptions {
  bookId?: string;
  unitId?: string;
  moduleId?: CoreModuleId;
  knowledgeIds?: string[];
  progressLevels?: KnowledgeProgressLevel[];
  /** 是否将已挂载教材库中尚未练习的知识点（unlearned）纳入统计分母，默认 true */
  includeUnlearnedFromCatalog?: boolean;
  sortBy?: 'accuracy_asc' | 'accuracy_desc' | 'recent_desc' | 'attempts_desc';
}

export interface StudentKnowledgeProgressSummary {
  studentId: string;
  generatedAt: number;
  totalKnowledgeCount: number;
  practicedKnowledgeCount: number;
  masteredCount: number;
  vagueCount: number;
  notMasteredCount: number;
  unlearnedCount: number;
  overallAccuracyPct: number;
  totalStudyMinutes: number;
  items: KnowledgeDimensionStats[];
}

export interface ILearningProgressService {
  bindTextbookDatabase(provider: ITextbookDatabaseProvider | null): void;
  saveRecord(input: SaveLearningRecordInput): Promise<LearningRecordEntry>;
  saveRecordsBatch(inputs: SaveLearningRecordInput[]): Promise<LearningRecordEntry[]>;
  queryRecords(studentId: string, filter?: LearningRecordQueryFilter): Promise<LearningRecordEntry[]>;
  queryProgressByKnowledge(
    studentId: string,
    options?: KnowledgeProgressQueryOptions,
  ): Promise<StudentKnowledgeProgressSummary>;
}

// ============================================================================
// 3. 核心功能模块注册契约
// ============================================================================

export interface CoreModuleDescriptor {
  id: CoreModuleId;
  titleZh: string;
  descriptionZh: string;
  supportedActivities: LearningActivityType[];
  tracksKnowledgeDimension: boolean;
}

export interface ICoreModuleRegistry {
  registerModule(descriptor: CoreModuleDescriptor): void;
  getModule(id: CoreModuleId): CoreModuleDescriptor | undefined;
  listModules(): CoreModuleDescriptor[];
}

// ============================================================================
// 4. 错题库管理契约 (IMistakeBankService)
// ============================================================================

export type MistakeDifficultyLevel = 'basic' | 'intermediate' | 'advanced' | 'zhongkao';

export interface RecordMistakeInput {
  studentId: string;
  exerciseId: string;
  kind: string;
  moduleId: CoreModuleId;
  difficulty: MistakeDifficultyLevel;
  knowledgeId: string;
  knowledgeLabel: string;
  bookId?: string;
  unitId?: string;
  prompt: string;
  userAnswer: string;
  correctAnswer: string;
  explanationZh: string;
  tags?: string[];
  timestamp?: number;
}

export interface CoreMistakeItem {
  mistakeId: string;
  studentId: string;
  exerciseId: string;
  kind: string;
  moduleId: CoreModuleId;
  difficulty: MistakeDifficultyLevel;
  knowledgeId: string;
  knowledgeLabel: string;
  bookId?: string;
  unitId?: string;
  prompt: string;
  lastUserAnswer: string;
  correctAnswer: string;
  explanationZh: string;
  tags: string[];
  wrongCount: number;
  firstWrongAt: number;
  lastWrongAt: number;
  mastered: boolean;
  masteredAt?: number;
  isFavorite: boolean;
}

export interface CoreMistakeQueryFilter {
  moduleId?: CoreModuleId;
  bookId?: string;
  unitId?: string;
  knowledgeId?: string;
  difficulty?: MistakeDifficultyLevel;
  tag?: string;
  mastered?: boolean;
  isFavorite?: boolean;
}

export interface CoreMistakeSummary {
  studentId: string;
  totalCount: number;
  activeCount: number;
  masteredCount: number;
  byTag: Record<string, number>;
  topWeakKnowledge: Array<{
    knowledgeId: string;
    knowledgeLabel: string;
    activeCount: number;
    totalWrongCount: number;
  }>;
}

export interface IMistakeBankService {
  recordMistake(input: RecordMistakeInput): Promise<CoreMistakeItem>;
  recordMistakesBatch(inputs: RecordMistakeInput[]): Promise<CoreMistakeItem[]>;
  listMistakes(studentId: string, filter?: CoreMistakeQueryFilter): Promise<CoreMistakeItem[]>;
  markMastered(
    studentId: string,
    exerciseId: string,
    mastered: boolean,
  ): Promise<CoreMistakeItem | null>;
  toggleFavorite(studentId: string, exerciseId: string): Promise<CoreMistakeItem | null>;
  removeMistake(studentId: string, exerciseId: string): Promise<boolean>;
  buildRepracticeQueue(studentId: string, limit?: number): Promise<string[]>;
  summarizeMistakes(studentId: string): Promise<CoreMistakeSummary>;
}

// ============================================================================
// 5. 动态教材内容加载契约 (ITextbookContentLoader)
// ============================================================================

export interface LoadedUnitContentBundle {
  unit: TextbookUnitMeta;
  knowledgeNodes: KnowledgeNodeRef[];
  exerciseCount: number;
}

export interface ITextbookContentLoader {
  mountDatabase(provider: ITextbookDatabaseProvider | null): void;
  getMountedDatabaseName(): string | null;
  loadVolumes(): Promise<TextbookVolumeMeta[]>;
  loadUnits(bookId: string): Promise<TextbookUnitMeta[]>;
  loadKnowledgeCatalog(filter?: {
    bookId?: string;
    unitId?: string;
    moduleId?: CoreModuleId;
  }): Promise<KnowledgeNodeRef[]>;
  clearCache(): void;
}

