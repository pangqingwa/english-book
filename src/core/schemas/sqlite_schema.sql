-- 初中英语智能学习与中考复习系统 · 轻量级高扩展数据库 Schema (SQLite / PostgreSQL 兼容)
-- 支撑按教材册别 (7a~9b)、单元与知识点逐步增量导入填充

CREATE TABLE IF NOT EXISTS users (
  student_id VARCHAR(64) PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  display_name VARCHAR(64) NOT NULL,
  grade_level VARCHAR(16) NOT NULL,         -- grade_7 / grade_8 / grade_9
  current_book_id VARCHAR(16) NOT NULL,     -- 7a..9b
  target_exam_date DATE NOT NULL,
  daily_goal_minutes INT NOT NULL DEFAULT 30,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS textbook_volumes (
  book_id VARCHAR(16) PRIMARY KEY,          -- '7a', '7b', '8a', '8b', '9a', '9b'
  title VARCHAR(128) NOT NULL,
  grade TINYINT NOT NULL CHECK (grade BETWEEN 7 AND 9),
  term VARCHAR(16) NOT NULL,                -- 'first' / 'second'
  order_index INT NOT NULL,
  version_tag VARCHAR(64) NOT NULL DEFAULT '2024_pep_new'
);

CREATE TABLE IF NOT EXISTS textbook_units (
  unit_id VARCHAR(64) PRIMARY KEY,
  book_id VARCHAR(16) NOT NULL REFERENCES textbook_volumes(book_id),
  unit_number VARCHAR(32) NOT NULL,         -- 'Starter Unit 1', 'Unit 1'
  title VARCHAR(128) NOT NULL,
  theme_zh VARCHAR(128) NOT NULL,
  order_index INT NOT NULL,
  content_status VARCHAR(24) NOT NULL DEFAULT 'pending_import' -- 'seed' / 'imported' / 'pending_import'
);
CREATE INDEX IF NOT EXISTS idx_units_book ON textbook_units(book_id, order_index);

CREATE TABLE IF NOT EXISTS knowledge_points (
  knowledge_id VARCHAR(64) PRIMARY KEY,
  label VARCHAR(128) NOT NULL,
  module_id VARCHAR(32) NOT NULL,           -- 'vocabulary' | 'grammar' | 'reading' | 'listening' | 'pronunciation' | 'writing'
  book_id VARCHAR(16) REFERENCES textbook_volumes(book_id),
  unit_id VARCHAR(64) REFERENCES textbook_units(unit_id),
  exam_weight TINYINT NOT NULL DEFAULT 3 CHECK (exam_weight BETWEEN 1 AND 5),
  difficulty_tier VARCHAR(24) NOT NULL DEFAULT 'basic',
  summary_zh TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kp_module_unit ON knowledge_points(module_id, book_id, unit_id);

CREATE TABLE IF NOT EXISTS vocabulary_items (
  word_id VARCHAR(64) PRIMARY KEY,
  word VARCHAR(96) NOT NULL,
  ipa VARCHAR(96) DEFAULT '',
  pos VARCHAR(32) NOT NULL,
  meaning_zh VARCHAR(255) NOT NULL,
  example_en TEXT DEFAULT '',
  example_zh TEXT DEFAULT '',
  book_id VARCHAR(16) REFERENCES textbook_volumes(book_id),
  unit_id VARCHAR(64) REFERENCES textbook_units(unit_id),
  knowledge_id VARCHAR(64) REFERENCES knowledge_points(knowledge_id)
);
CREATE INDEX IF NOT EXISTS idx_vocab_unit ON vocabulary_items(book_id, unit_id);

CREATE TABLE IF NOT EXISTS question_bank (
  exercise_id VARCHAR(64) PRIMARY KEY,
  kind VARCHAR(32) NOT NULL,                -- 'single_choice' | 'fill_blank' | 'cloze' | 'reading'
  module_id VARCHAR(32) NOT NULL,
  difficulty VARCHAR(24) NOT NULL,
  knowledge_id VARCHAR(64) NOT NULL REFERENCES knowledge_points(knowledge_id),
  book_id VARCHAR(16),
  unit_id VARCHAR(64),
  points INT NOT NULL DEFAULT 5,
  payload_json TEXT NOT NULL,               -- 多态 JSON（题干、选项、标准答案、中文解析），新题型免改表结构
  source VARCHAR(64) NOT NULL DEFAULT '同步教材',
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_qbank_lookup ON question_bank(module_id, difficulty, knowledge_id);

CREATE TABLE IF NOT EXISTS user_progress (
  progress_id VARCHAR(128) PRIMARY KEY,     -- `${student_id}::${unit_id}`
  student_id VARCHAR(64) NOT NULL REFERENCES users(student_id),
  book_id VARCHAR(16) NOT NULL,
  unit_id VARCHAR(64) NOT NULL REFERENCES textbook_units(unit_id),
  status VARCHAR(24) NOT NULL DEFAULT 'not_started', -- 'not_started' | 'in_progress' | 'completed' | 'mastered'
  completion_pct TINYINT NOT NULL DEFAULT 0,
  practiced_count INT NOT NULL DEFAULT 0,
  correct_count INT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS review_schedule (
  schedule_id VARCHAR(128) PRIMARY KEY,     -- `${student_id}::${knowledge_id}`
  student_id VARCHAR(64) NOT NULL REFERENCES users(student_id),
  knowledge_id VARCHAR(64) NOT NULL REFERENCES knowledge_points(knowledge_id),
  stage TINYINT NOT NULL DEFAULT 0,         -- 0..5 艾宾浩斯阶段
  ease_factor REAL NOT NULL DEFAULT 2.5,
  streak INT NOT NULL DEFAULT 0,
  forget_count INT NOT NULL DEFAULT 0,
  priority_score REAL NOT NULL DEFAULT 50.0,
  last_feedback VARCHAR(16) NOT NULL DEFAULT '模糊', -- '掌握' | '模糊' | '遗忘'
  next_review_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_review_due ON review_schedule(student_id, next_review_at, priority_score DESC);

CREATE TABLE IF NOT EXISTS mistake_records (
  mistake_id VARCHAR(64) PRIMARY KEY,
  student_id VARCHAR(64) NOT NULL REFERENCES users(student_id),
  exercise_id VARCHAR(64) NOT NULL REFERENCES question_bank(exercise_id),
  knowledge_id VARCHAR(64) NOT NULL REFERENCES knowledge_points(knowledge_id),
  wrong_count INT NOT NULL DEFAULT 1,
  last_user_answer TEXT NOT NULL,
  mastered BOOLEAN NOT NULL DEFAULT 0,
  last_wrong_at BIGINT NOT NULL
);
