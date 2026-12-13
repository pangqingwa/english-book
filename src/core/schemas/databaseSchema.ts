/**
 * 初中英语智能学习与中考复习系统 — 高扩展性核心数据库模型（Schema）定义
 *
 * 设计原则：
 * 1. 教材内容与业务引擎解耦：通过 book_id / unit_id / knowledge_id 外键引用，
 *    支持七年级上册至九年级下册（6 册）及中考真题分阶段动态导入，无需修改表结构或重构核心代码；
 * 2. 存储无关抽象：既可直接映射为 PostgreSQL/MySQL 关系表，也可直接序列化为文档型/JSON 仓库；
 * 3. 全链路可追溯：学习流水（learning_records）、单元状态（unit_progress）、错题归因（mistake_records）
 *    与中考复习计划（zhongkao_review_plans）形成闭环。
 */

import type { CoreModuleId, KnowledgeProgressLevel, StudentGradeLevel } from '../contracts/modules';
import type { ExerciseDifficulty, ExerciseKind } from '../practice/types';

export type UnitCompletionStatus = 'not_started' | 'in_progress' | 'completed' | 'mastered';

/** 表 1：学生用户表 (users) */
export interface UserSchemaRecord {
  student_id: string; // PK
  username: string; // UNIQUE
  display_name: string;
  grade_level: StudentGradeLevel;
  current_book_id: string; // FK -> textbook_volumes.book_id
  target_exam_date: string; // YYYY-MM-DD
  daily_goal_minutes: number;
  created_at: number;
  updated_at: number;
}

/** 表 2：教材册别目录表 (textbook_volumes) */
export interface TextbookVolumeSchemaRecord {
  book_id: string; // PK, e.g. '7a' | '7b' | '8a' | '8b' | '9a' | '9b'
  title: string;
  grade: 7 | 8 | 9;
  term: 'first' | 'second';
  order_index: number;
  version_tag: string; // e.g. '2024_pep_new'
}

/** 表 3：教材单元表 (textbook_units) */
export interface TextbookUnitSchemaRecord {
  unit_id: string; // PK
  book_id: string; // FK -> textbook_volumes.book_id
  unit_number: string;
  title: string;
  theme_zh: string;
  order_index: number;
  content_status: 'seed' | 'imported' | 'pending_import';
}

/** 表 4：知识点目录表 (knowledge_points) */
export interface KnowledgePointSchemaRecord {
  knowledge_id: string; // PK
  label: string;
  module_id: CoreModuleId;
  book_id?: string; // FK -> textbook_volumes.book_id
  unit_id?: string; // FK -> textbook_units.unit_id
  exam_weight: number; // 中考考纲权重 1..5
  difficulty_tier: ExerciseDifficulty;
  summary_zh: string;
  tags: string[];
  created_at: number;
}

/** 表 5：标准化题库表 (question_bank) */
export interface QuestionBankSchemaRecord {
  exercise_id: string; // PK
  kind: ExerciseKind;
  module_id: CoreModuleId;
  difficulty: ExerciseDifficulty;
  knowledge_id: string; // FK -> knowledge_points.knowledge_id
  book_id?: string;
  unit_id?: string;
  points: number;
  payload_json: Record<string, unknown>; // 多态题干/选项/答案结构，支持单选/多选/填空/完形/听力/真题扩展
  tags: string[];
  source: string;
  created_at: number;
}

/** 表 6：学生学习进度与单元状态表 (unit_progress) */
export interface UnitProgressSchemaRecord {
  progress_id: string; // PK: `${student_id}::${unit_id}`
  student_id: string; // FK -> users.student_id
  book_id: string;
  unit_id: string; // FK -> textbook_units.unit_id
  status: UnitCompletionStatus;
  completion_pct: number; // 0..100
  practiced_count: number;
  correct_count: number;
  last_practiced_at: number | null;
  updated_at: number;
}

/** 表 7：学生答题流水表 (learning_records) */
export interface LearningRecordSchemaRecord {
  record_id: string; // PK
  student_id: string; // FK -> users.student_id
  exercise_id?: string; // FK -> question_bank.exercise_id
  module_id: CoreModuleId;
  knowledge_id: string; // FK -> knowledge_points.knowledge_id
  book_id?: string;
  unit_id?: string;
  is_correct: boolean;
  score_ratio: number; // 0..1
  duration_seconds: number;
  created_at: number;
}

/** 表 8：错题本记录表 (mistake_records) */
export interface MistakeRecordSchemaRecord {
  mistake_id: string; // PK
  student_id: string; // FK -> users.student_id
  exercise_id: string; // FK -> question_bank.exercise_id
  module_id: CoreModuleId;
  knowledge_id: string; // FK -> knowledge_points.knowledge_id
  difficulty: ExerciseDifficulty;
  wrong_count: number;
  last_user_answer: string;
  correct_answer: string;
  mastered: boolean;
  is_favorite: boolean;
  first_wrong_at: number;
  last_wrong_at: number;
  mastered_at?: number;
}

/** 表 9：薄弱点统计与掌握度快照 (weakness_snapshots) */
export interface WeaknessSnapshotSchemaRecord {
  snapshot_id: string;
  student_id: string;
  knowledge_id: string;
  module_id: CoreModuleId;
  progress_level: KnowledgeProgressLevel;
  accuracy_pct: number;
  forgetting_risk: number; // 0..1
  mistake_backlog: number;
  priority_score: number; // 0..100
  computed_at: number;
}

export interface SchemaFieldDescriptor {
  name: string;
  type: string;
  constraint: string;
  descriptionZh: string;
}

export interface DatabaseTableSchemaDescriptor {
  tableName: string;
  titleZh: string;
  layer: '用户与进度域' | '动态教材与题库域' | '错题与中考算法域';
  primaryKey: string;
  indexes: string[];
  extensibilityNoteZh: string;
  fields: SchemaFieldDescriptor[];
}

/**
 * 系统完整数据库 Schema 规范目录（支持直接生成文档、前端可视化检查与后端校验）
 */
export const CORE_DATABASE_SCHEMAS: DatabaseTableSchemaDescriptor[] = [
  {
    tableName: 'users',
    titleZh: '学生用户与目标配置表',
    layer: '用户与进度域',
    primaryKey: 'student_id',
    indexes: ['UNIQUE(username)', 'INDEX(grade_level, current_book_id)'],
    extensibilityNoteZh: '支持多学生隔离，预留 target_exam_date 与偏好字段支撑个性化中考倒计时与复习节律。',
    fields: [
      { name: 'student_id', type: 'VARCHAR(64)', constraint: 'PRIMARY KEY', descriptionZh: '学生唯一标识' },
      { name: 'username', type: 'VARCHAR(64)', constraint: 'UNIQUE NOT NULL', descriptionZh: '登录账号' },
      { name: 'display_name', type: 'VARCHAR(64)', constraint: 'NOT NULL', descriptionZh: '显示姓名' },
      { name: 'grade_level', type: 'ENUM(grade_7..9)', constraint: 'NOT NULL', descriptionZh: '当前年级' },
      { name: 'current_book_id', type: 'VARCHAR(16)', constraint: 'FK -> textbook_volumes', descriptionZh: '主修教材册别' },
      { name: 'target_exam_date', type: 'DATE', constraint: 'NOT NULL', descriptionZh: '目标中考日期' },
      { name: 'daily_goal_minutes', type: 'INT', constraint: 'DEFAULT 30', descriptionZh: '每日目标学习时长（分钟）' },
    ],
  },
  {
    tableName: 'textbook_volumes',
    titleZh: '六册教材元数据目录表',
    layer: '动态教材与题库域',
    primaryKey: 'book_id',
    indexes: ['INDEX(grade, term, order_index)'],
    extensibilityNoteZh: '支持七上至九下六册教材及不同出版社版本（version_tag）并行挂载，零硬编码。',
    fields: [
      { name: 'book_id', type: 'VARCHAR(16)', constraint: 'PRIMARY KEY', descriptionZh: '册别编号（如 7a、8b、9a）' },
      { name: 'title', type: 'VARCHAR(128)', constraint: 'NOT NULL', descriptionZh: '册别名称' },
      { name: 'grade', type: 'TINYINT', constraint: 'CHECK (7..9)', descriptionZh: '所属年级' },
      { name: 'term', type: 'ENUM(first, second)', constraint: 'NOT NULL', descriptionZh: '上/下学期' },
      { name: 'version_tag', type: 'VARCHAR(64)', constraint: 'NOT NULL', descriptionZh: '教材版本标签' },
    ],
  },
  {
    tableName: 'textbook_units',
    titleZh: '教材单元结构表',
    layer: '动态教材与题库域',
    primaryKey: 'unit_id',
    indexes: ['INDEX(book_id, order_index)'],
    extensibilityNoteZh: '通过 content_status 区分待导入与已导入单元，支持按学期分批次增量导入课文与词汇包。',
    fields: [
      { name: 'unit_id', type: 'VARCHAR(64)', constraint: 'PRIMARY KEY', descriptionZh: '单元唯一 ID' },
      { name: 'book_id', type: 'VARCHAR(16)', constraint: 'FK -> textbook_volumes', descriptionZh: '所属册别' },
      { name: 'unit_number', type: 'VARCHAR(32)', constraint: 'NOT NULL', descriptionZh: '单元序号（如 Unit 1）' },
      { name: 'title', type: 'VARCHAR(128)', constraint: 'NOT NULL', descriptionZh: '单元标题' },
      { name: 'theme_zh', type: 'VARCHAR(128)', constraint: 'NOT NULL', descriptionZh: '单元主题说明' },
      { name: 'content_status', type: 'ENUM(seed, imported, pending_import)', constraint: 'NOT NULL', descriptionZh: '内容导入状态' },
    ],
  },
  {
    tableName: 'knowledge_points',
    titleZh: '知识点分类与考纲权重表',
    layer: '动态教材与题库域',
    primaryKey: 'knowledge_id',
    indexes: ['INDEX(module_id)', 'INDEX(book_id, unit_id)', 'INDEX(exam_weight DESC)'],
    extensibilityNoteZh: '按模块（词汇/语法/阅读/听力/语音/写作）分类，exam_weight 直接驱动中考三轮复习算法权重。',
    fields: [
      { name: 'knowledge_id', type: 'VARCHAR(64)', constraint: 'PRIMARY KEY', descriptionZh: '知识点唯一标识' },
      { name: 'label', type: 'VARCHAR(128)', constraint: 'NOT NULL', descriptionZh: '知识点名称' },
      { name: 'module_id', type: 'VARCHAR(32)', constraint: 'NOT NULL', descriptionZh: '所属学习模块' },
      { name: 'book_id', type: 'VARCHAR(16)', constraint: 'NULLABLE FK', descriptionZh: '关联教材册别' },
      { name: 'unit_id', type: 'VARCHAR(64)', constraint: 'NULLABLE FK', descriptionZh: '关联教材单元' },
      { name: 'exam_weight', type: 'TINYINT', constraint: 'CHECK (1..5)', descriptionZh: '中考考纲高频权重' },
      { name: 'difficulty_tier', type: 'ENUM(basic..zhongkao)', constraint: 'NOT NULL', descriptionZh: '目标难度分级' },
    ],
  },
  {
    tableName: 'question_bank',
    titleZh: '多题型可扩展题库表',
    layer: '动态教材与题库域',
    primaryKey: 'exercise_id',
    indexes: ['INDEX(module_id, difficulty)', 'INDEX(knowledge_id)', 'INDEX(book_id, unit_id)'],
    extensibilityNoteZh: '核心题干与答案采用多态 payload_json 存储，配合 QuestionTypeRegistry 插件无缝扩展单选、多选、填空、完形、阅读及真题模考。',
    fields: [
      { name: 'exercise_id', type: 'VARCHAR(64)', constraint: 'PRIMARY KEY', descriptionZh: '题目唯一标识' },
      { name: 'kind', type: 'VARCHAR(32)', constraint: 'NOT NULL', descriptionZh: '题型标识（single_choice / fill_blank / cloze 等）' },
      { name: 'module_id', type: 'VARCHAR(32)', constraint: 'NOT NULL', descriptionZh: '所属训练模块' },
      { name: 'difficulty', type: 'ENUM(basic..zhongkao)', constraint: 'NOT NULL', descriptionZh: '难度等级' },
      { name: 'knowledge_id', type: 'VARCHAR(64)', constraint: 'FK -> knowledge_points', descriptionZh: '考查核心知识点' },
      { name: 'payload_json', type: 'JSONB', constraint: 'NOT NULL', descriptionZh: '多态题目内容（题干、语境、选项、标准答案与解析）' },
      { name: 'source', type: 'VARCHAR(64)', constraint: 'NOT NULL', descriptionZh: '来源标记（基础例题 / 同步教材 / 中考真题）' },
    ],
  },
  {
    tableName: 'unit_progress',
    titleZh: '单元完成状态追踪表',
    layer: '用户与进度域',
    primaryKey: 'progress_id',
    indexes: ['UNIQUE(student_id, unit_id)', 'INDEX(student_id, book_id)'],
    extensibilityNoteZh: '显式维护每个单元的 not_started / in_progress / completed / mastered 状态与练习完成度。',
    fields: [
      { name: 'progress_id', type: 'VARCHAR(128)', constraint: 'PRIMARY KEY', descriptionZh: '复合主键（student_id::unit_id）' },
      { name: 'student_id', type: 'VARCHAR(64)', constraint: 'FK -> users', descriptionZh: '学生 ID' },
      { name: 'unit_id', type: 'VARCHAR(64)', constraint: 'FK -> textbook_units', descriptionZh: '单元 ID' },
      { name: 'status', type: 'ENUM(not_started..mastered)', constraint: 'NOT NULL', descriptionZh: '当前单元完成状态' },
      { name: 'completion_pct', type: 'TINYINT', constraint: 'CHECK (0..100)', descriptionZh: '单元完成百分比' },
      { name: 'updated_at', type: 'BIGINT', constraint: 'NOT NULL', descriptionZh: '最近更新时间戳' },
    ],
  },
  {
    tableName: 'learning_records',
    titleZh: '学生练习流水明细表',
    layer: '用户与进度域',
    primaryKey: 'record_id',
    indexes: ['INDEX(student_id, created_at DESC)', 'INDEX(student_id, knowledge_id)'],
    extensibilityNoteZh: '不可变事件流水表，为知识点掌握度聚合、艾宾浩斯遗忘计算和学习时长统计提供单一事实源。',
    fields: [
      { name: 'record_id', type: 'VARCHAR(64)', constraint: 'PRIMARY KEY', descriptionZh: '流水记录 ID' },
      { name: 'student_id', type: 'VARCHAR(64)', constraint: 'FK -> users', descriptionZh: '学生 ID' },
      { name: 'exercise_id', type: 'VARCHAR(64)', constraint: 'NULLABLE FK', descriptionZh: '关联题目 ID' },
      { name: 'knowledge_id', type: 'VARCHAR(64)', constraint: 'FK -> knowledge_points', descriptionZh: '关联知识点 ID' },
      { name: 'is_correct', type: 'BOOLEAN', constraint: 'NOT NULL', descriptionZh: '是否正确' },
      { name: 'score_ratio', type: 'DECIMAL(4,2)', constraint: 'CHECK (0..1)', descriptionZh: '得分率（支持多空部分得分）' },
      { name: 'duration_seconds', type: 'INT', constraint: 'NOT NULL', descriptionZh: '单次作答耗时（秒）' },
      { name: 'created_at', type: 'BIGINT', constraint: 'NOT NULL', descriptionZh: '提交时间戳' },
    ],
  },
  {
    tableName: 'mistake_records',
    titleZh: '智能错题本与薄弱点表',
    layer: '错题与中考算法域',
    primaryKey: 'mistake_id',
    indexes: ['UNIQUE(student_id, exercise_id)', 'INDEX(student_id, mastered, wrong_count DESC)'],
    extensibilityNoteZh: '重复答错自动累加 wrong_count 并重置 mastered=false；答对重练支持一键核销并回流推题权重。',
    fields: [
      { name: 'mistake_id', type: 'VARCHAR(64)', constraint: 'PRIMARY KEY', descriptionZh: '错题记录 ID' },
      { name: 'student_id', type: 'VARCHAR(64)', constraint: 'FK -> users', descriptionZh: '学生 ID' },
      { name: 'exercise_id', type: 'VARCHAR(64)', constraint: 'FK -> question_bank', descriptionZh: '错题关联题目 ID' },
      { name: 'knowledge_id', type: 'VARCHAR(64)', constraint: 'FK -> knowledge_points', descriptionZh: '关联薄弱知识点' },
      { name: 'wrong_count', type: 'INT', constraint: 'DEFAULT 1', descriptionZh: '累计答错次数' },
      { name: 'mastered', type: 'BOOLEAN', constraint: 'DEFAULT FALSE', descriptionZh: '是否已订正掌握' },
      { name: 'last_wrong_at', type: 'BIGINT', constraint: 'NOT NULL', descriptionZh: '最近出错时间戳' },
    ],
  },
];
