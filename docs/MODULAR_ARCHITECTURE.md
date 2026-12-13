# 初中英语智能学习与中考复习系统 — 模块化技术架构设计

本架构遵循**领域驱动（DDD）与依赖倒置（DIP）原则**，将「用户身份管理」「学习进度追踪」「错题库管理」「动态教材内容加载」「可扩展核心练习引擎」与具体的「六册教材数据及数据库实现」完全解耦。核心框架不包含任何硬编码的七~九年级教材数据，支持运行时动态挂载教材数据源与多难度、多题型题库。

---

## 1. 模块化目录结构

```text
src/
├── core/                                 # 通用系统核心框架（零具体教材数据耦合、零 UI 框架依赖）
│   ├── index.ts                          # 统一对外门面导出
│   ├── systemFacade.ts                   # 容器装配工厂 createEnglishLearningCore & 模块注册中心
│   ├── contracts/
│   │   └── modules.ts                    # 核心接口契约（用户认证、进度追踪、错题库、动态教材加载、存储驱动）
│   ├── storage/
│   │   └── storageDrivers.ts             # 可插拔存储驱动（InMemoryStorageDriver / BrowserLocalStorageDriver）
│   ├── user/
│   │   └── userService.ts                # 用户身份管理：注册、密码登录、游客体验、会话校验与学情偏好更新
│   ├── progress/
│   │   └── learningProgressService.ts    # 学习进度追踪：按学生隔离保存学习记录与知识点维度聚合统计
│   ├── mistakes/
│   │   └── mistakeBankService.ts         # 错题库管理：错题自动归档与频次合并、多维筛选、掌握切换与重练队列
│   ├── content/
│   │   └── dynamicContentLoader.ts       # 动态教材内容加载器：通过 ITextbookDatabaseProvider 按需加载与缓存
│   └── practice/                         # 可扩展核心练习引擎
│       ├── types.ts                      # 题型模型（单选/多选/填空/完形填空/自定义）、难度分级与题库提供者接口
│       ├── questionHandlers.ts           # 策略模式题型处理器（内置 4 大题型判分）与 QuestionTypeRegistry 注册表
│       ├── practiceEngine.ts             # CorePracticeEngine（会话管理、自动判分、自动回写进度与错题库）
│       └── practiceEngine.test.ts        # 核心练题引擎与完整架构闭环单元测试
│
├── engine/
│   └── knowledgeMastery.ts               # 知识点掌握度评估（掌握/模糊/未掌握）与艾宾浩斯复习推荐引擎
│
└── components/
    └── CorePracticeEngineRenderer.tsx    # 通用核心练习引擎 UI 渲染器（支持选择题、填空题、完形填空与自定义渲染扩展）
```

---

## 2. 核心子系统接口与职责

### 2.1 用户身份管理 (`IUserAuthService` / `StudentUserService`)
- `registerStudent(input)` / `login(credentials)` / `quickGuestLogin(displayName)`：支持账号密码登录与教学体验快速登录；
- `getCurrentSession()` / `logout()` / `updateProfile(studentId, patch)`：管理会话生命周期及年级、当前册别与每日目标设置。

### 2.2 学习进度追踪 (`ILearningProgressService` / `LearningProgressService`)
- `saveRecord(input)` / `saveRecordsBatch(inputs)`：按 `studentId` 隔离记录模块、活动类型、知识点、耗时、正误与得分率；
- `queryProgressByKnowledge(studentId, options)`：按 `knowledgeId` 维度汇总练习次数、正确率、平均得分率与掌握分级（`mastered` / `vague` / `not_mastered` / `unlearned`）。

### 2.3 错题库管理 (`IMistakeBankService` / `MistakeBankService`)
- `recordMistake(input)` / `recordMistakesBatch(inputs)`：答错自动入库，重复答错自动累加 `wrongCount` 并重置 `mastered = false`；
- `listMistakes(studentId, filter)`：支持按模块、难度、知识点、标签、册别/单元、掌握态与收藏筛选；
- `markMastered()` / `toggleFavorite()` / `buildRepracticeQueue()` / `summarizeMistakes()`：支持错题订正与高频薄弱点重练队列生成。

### 2.4 动态教材内容加载 (`ITextbookDatabaseProvider` + `ITextbookContentLoader`)
- 通过 `core.mountTextbookDatabase(provider)` 注入任意六册教材数据源（JSON / IndexedDB / PostgreSQL / D1 / REST API），系统即可动态加载册别（`loadVolumes`）、单元（`loadUnits`）与知识点目录（`loadKnowledgeCatalog`），核心逻辑零修改。

### 2.5 可扩展核心练习引擎 (`IPracticeEngine` / `CorePracticeEngine`)
- **内置题型策略处理器**（`QuestionTypeRegistry`）：
  - `single_choice`（单项选择题）：精确匹配选项 key，输出完整选项文本与解析；
  - `multiple_choice`（多项选择题）：集合无序等值判定；
  - `fill_blank`（填空题）：支持单空/多空模板 `{{1}}`，文本大小写与空格/引号归一化、多同义答案匹配及按空比例得分；
  - `cloze`（完形填空）：完整短文内嵌多空选择，逐空独立判分、按空比例计分及逐空解析反馈。
- **未来题型与数据库扩展点**：
  - **扩展新题型**：实现 `IQuestionTypeHandler` 并调用 `core.practiceEngine.registerQuestionHandler(handler)`，前端渲染器同步传入 `customRenderers[kind]` 即可零侵入扩展（如阅读理解、听力填表、单句改错、句型转换等）；
  - **注入外部题库**：实现 `IQuestionBankProvider` 并调用 `core.registerQuestionProvider(provider)`，即可按 `difficulty`（`basic` / `intermediate` / `advanced` / `zhongkao`）、`kinds`、`bookId`、`unitId`、`knowledgeIds`、`tags` 动态拉取题目。
- **自动数据闭环**：调用 `practiceEngine.submitSession(sessionId)` 完成自动判分后，自动将所有题目作答流水回写至 `progressService`，并将答错题目自动归档至 `mistakeBankService`。
