/**
 * 初中英语智能学习与中考复习系统 — 系统架构蓝图、核心业务流程图、伪代码与 RESTful API 规范
 */

import { CORE_DATABASE_SCHEMAS, type DatabaseTableSchemaDescriptor } from '../schemas/databaseSchema';

export interface ArchitectureLayerSpec {
  id: 'frontend' | 'backend' | 'storage';
  titleZh: string;
  subtitleZh: string;
  responsibilities: string[];
  modules: Array<{
    nameZh: string;
    codePath: string;
    summaryZh: string;
  }>;
}

export interface PracticeFeedbackFlowStep {
  step: number;
  id: string;
  layer: '前端交互层' | '后端业务层' | '算法与存储层';
  titleZh: string;
  detailZh: string;
}

export interface RestApiEndpointSpec {
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  moduleZh: string;
  summaryZh: string;
  requestExample?: string;
  responseSummaryZh: string;
  testableGetPath?: string;
}

export interface SystemArchitectureBlueprint {
  systemNameZh: string;
  designPrinciples: string[];
  layers: ArchitectureLayerSpec[];
  practiceFeedbackFlow: PracticeFeedbackFlowStep[];
  corePseudocode: string;
  schemas: DatabaseTableSchemaDescriptor[];
  apiEndpoints: RestApiEndpointSpec[];
}

export const SYSTEM_ARCHITECTURE_BLUEPRINT: SystemArchitectureBlueprint = {
  systemNameZh: '初中英语智能学习与中考复习系统 · 模块化三层架构',
  designPrinciples: [
    '前后端完全解耦：前端仅负责交互渲染与状态展示，所有题库查询、推题权重、即时判分、错题归档与进度聚合均通过标准 RESTful API（/api/v1/*）由后端业务层统一执行。',
    '零教材硬编码：核心引擎仅依赖 bookId / unitId / knowledgeId 标准化契约；七上至九下六册教材与中考真题均通过动态导入接口或 Provider 插件分阶段挂载，无需重构核心代码。',
    '题型与算法插件化：CorePracticeEngine 通过 QuestionTypeRegistry 支持单选、多选、填空、完形及后续真题题型热插拔；推题算法与中考三轮复习算法独立成纯函数模块，可独立单测与替换。',
  ],
  layers: [
    {
      id: 'frontend',
      titleZh: '1. 前端交互逻辑层（Presentation & Client State）',
      subtitleZh: 'React + TypeScript 模块化视图与标准化 REST Client',
      responsibilities: [
        '知识点分类管理视图：按模块（词汇/语法/阅读/听力/语音/写作）筛选查看知识点与掌握态，支持一键触发动态导入教材包。',
        '交互式测验与练习-反馈工作台：渲染智能推送题目、采集作答与耗时、即时展示正误解析与掌握度增量。',
        '学习进度与中考复习看板：可视化呈现单元完成态、知识点掌握分布、待消灭错题列表与 7 日三轮复习排程。',
      ],
      modules: [
        {
          nameZh: '核心 REST 客户端',
          codePath: 'src/core/api/coreApiClient.ts',
          summaryZh: '封装 /api/v1/* 类型安全请求，隔离网络协议与 UI 组件。',
        },
        {
          nameZh: '架构与核心引擎工作台',
          codePath: 'src/components/SystemArchitectureHubView.tsx',
          summaryZh: '串联知识点管理、智能推题闭环、错题收集、复习规划与架构蓝图。',
        },
        {
          nameZh: '多题型通用渲染器',
          codePath: 'src/components/CorePracticeEngineRenderer.tsx',
          summaryZh: '依据 ExerciseKind 动态分发单选/多选/填空/完形填空与自定义题型组件。',
        },
      ],
    },
    {
      id: 'backend',
      titleZh: '2. 后端业务逻辑层（Domain Services & Algorithms）',
      subtitleZh: 'Express RESTful API + 可插拔核心领域服务与算法引擎',
      responsibilities: [
        '用户与学习进度服务：维护学生档案、单元状态机（not_started → in_progress → completed → mastered）与知识点聚合统计。',
        '习题引擎与练习-反馈闭环：通过 QuestionTypeRegistry 自动判分，同步更新学习流水与错题归因库。',
        '智能推题与中考复习规划算法：融合薄弱缺口、艾宾浩斯遗忘衰减、错题频次、最近发展区难度与三轮复习倒计时生成个性化决策。',
      ],
      modules: [
        {
          nameZh: 'RESTful 路由与参数校验层',
          codePath: 'src/core/api/coreApiServer.ts',
          summaryZh: '提供 /api/v1/* 完整接口实现、严格入参校验与统一响应封装。',
        },
        {
          nameZh: '核心练习引擎 & 题型注册中心',
          codePath: 'src/core/practice/practiceEngine.ts',
          summaryZh: '插件化题型判分与多源题库聚合，支撑基础词测至中考模拟全链路。',
        },
        {
          nameZh: '智能题目推送算法',
          codePath: 'src/core/recommendation/questionRecommender.ts',
          summaryZh: '薄弱度 + 遗忘衰减 + 错题紧急度 + 难度适配四维加权推题。',
        },
        {
          nameZh: '中考三轮复习算法框架',
          codePath: 'src/core/zhongkao/reviewAlgorithm.ts',
          summaryZh: '基于距考天数与考纲权重动态排程一轮夯基/二轮专项/三轮冲刺。',
        },
      ],
    },
    {
      id: 'storage',
      titleZh: '3. 数据存储与扩展适配层（Schema & Storage Drivers）',
      subtitleZh: '高扩展性 8 表 Schema 模型 + 可替换 IStorageDriver / Provider',
      responsibilities: [
        '标准化数据库 Schema：定义 users、textbook_volumes、textbook_units、knowledge_points、question_bank、unit_progress、learning_records、mistake_records 八大核心集合。',
        '存储驱动抽象：通过 IStorageDriver 屏蔽底层介质差异，支持内存仓库（单测）、受限路径 JSON 文件持久化（轻量部署）以及 PostgreSQL / Cloud SQL 平滑切换。',
        '动态教材挂载：通过 ITextbookDatabaseProvider 与 /import 接口实现七上至九下六册教材分阶段热加载。',
      ],
      modules: [
        {
          nameZh: '高扩展性核心 Schema 定义',
          codePath: 'src/core/schemas/databaseSchema.ts',
          summaryZh: '声明关系型主键/外键/索引规范与多态 payload_json 题库结构。',
        },
        {
          nameZh: '持久化存储驱动层',
          codePath: 'src/core/storage/storageDrivers.ts',
          summaryZh: '提供 InMemoryStorageDriver、BrowserLocalStorageDriver 与服务端文件持久化驱动。',
        },
        {
          nameZh: '动态教材加载器',
          codePath: 'src/core/content/dynamicContentLoader.ts',
          summaryZh: '按需拉取并缓存册别、单元与知识点目录，彻底解耦静态教材包。',
        },
      ],
    },
  ],
  practiceFeedbackFlow: [
    {
      step: 1,
      id: 'pull_context',
      layer: '前端交互层',
      titleZh: '选择模块 / 知识点并请求智能推题',
      detailZh: '用户按模块或单元发起训练，前端调用 POST /api/v1/recommendations/next 传入学生 ID 与过滤条件。',
    },
    {
      step: 2,
      id: 'score_rank',
      layer: '算法与存储层',
      titleZh: '四维推题算法排序与动态抽题',
      detailZh: '读取知识点掌握统计与未掌握错题，计算「薄弱度 + 遗忘衰减 + 错题紧急度 + 难度适配」综合分并下发题目。',
    },
    {
      step: 3,
      id: 'submit_answer',
      layer: '前端交互层',
      titleZh: '交互作答与即时提交',
      detailZh: '学生在交互式测验卡片中完成选择/填空/完形作答并提交至 POST /api/v1/practice/submit。',
    },
    {
      step: 4,
      id: 'grade_plugin',
      layer: '后端业务层',
      titleZh: '题型插件引擎即时判分与解析生成',
      detailZh: 'CorePracticeEngine 按 exercise.kind 分发至对应 Handler（单选/多选/填空/完形/真题），产出精确得分率与中文解析。',
    },
    {
      step: 5,
      id: 'sync_state',
      layer: '算法与存储层',
      titleZh: '原子更新进度、单元状态与错题本',
      detailZh: '写入 learning_records 流水、重算知识点三态掌握度与单元完成度；答错自动归档 mistake_records，重练答对自动核销。',
    },
    {
      step: 6,
      id: 'feedback_loop',
      layer: '前端交互层',
      titleZh: '反馈渲染并驱动下一轮复习排程',
      detailZh: '前端即时展示判分解析与掌握度变化，同步刷新学习进度看板与中考三轮复习权重。',
    },
  ],
  corePseudocode: `// 核心“练习-反馈”与可扩展题库驱动主流程（支撑基础词汇 -> 语法单选 -> 中考真题模拟）
FUNCTION handlePracticeFeedbackLoop(studentId, filter):
  // 1. 从动态题库加载候选集（教材包与真题包均通过 IQuestionBankProvider 注入，零硬编码）
  candidates <- questionBankProvider.queryExercises(filter)
  stats      <- progressService.queryProgressByKnowledge(studentId)
  mistakes   <- mistakeBankService.listMistakes(studentId, { mastered: false })

  // 2. 智能推题算法：按四维权重排序并自适应匹配难度梯度
  recommended <- recommendNextQuestions({
    candidates, stats, mistakes,
    weights: { weakness: 38, forgettingDecay: 24, mistakeUrgency: 26, difficultyFit: 12 }
  })

  // 3. 用户提交作答 -> 题型注册中心按 kind 插件化判分（基础词测/单选/填空/完形/真题模考统一入口）
  handler <- questionTypeRegistry.get(exercise.kind)
  grade   <- handler.grade(exercise, userAnswer)

  // 4. 原子回写学习流水与单元状态机
  progressService.saveRecord({
    studentId, knowledgeId: exercise.knowledgeId,
    isCorrect: grade.isCorrect, scoreRatio: grade.scoreRatio, durationSeconds
  })
  unitProgressService.recomputeUnitStatus(studentId, exercise.unitId)

  // 5. 错题本自动闭环：错题频次累加；重练答对自动标记掌握
  IF NOT grade.isCorrect THEN
    mistakeBankService.recordMistake(studentId, exercise, userAnswer)
  ELSE IF mistakeBankService.hasActiveMistake(studentId, exercise.id) THEN
    mistakeBankService.markMastered(studentId, exercise.id, true)

  // 6. 返回即时反馈 + 最新学习进度快照 + 下一步中考复习建议
  RETURN { grade, updatedProgress, mistakeSummary, nextRecommendationHint }`,
  schemas: CORE_DATABASE_SCHEMAS,
  apiEndpoints: [
    {
      method: 'GET',
      path: '/api/v1/architecture/spec',
      moduleZh: '架构与元数据',
      summaryZh: '获取三层架构规范、数据库 Schema 定义、流程图与核心伪代码',
      responseSummaryZh: '返回完整的 SystemArchitectureBlueprint JSON 文档',
      testableGetPath: '/api/v1/architecture/spec',
    },
    {
      method: 'GET',
      path: '/api/v1/knowledge-points',
      moduleZh: '知识点管理',
      summaryZh: '按模块（moduleId）、册别（bookId）、单元（unitId）动态查询知识点及掌握状态',
      responseSummaryZh: '返回知识点列表、模块分组统计与关联学生掌握度',
      testableGetPath: '/api/v1/knowledge-points?studentId=student_demo_01',
    },
    {
      method: 'POST',
      path: '/api/v1/knowledge-points/import',
      moduleZh: '动态教材扩展',
      summaryZh: '分阶段动态导入新册别/新单元知识点与配套题目，无需修改后端代码',
      requestExample: '{"volume": {...}, "unit": {...}, "knowledgePoints": [...], "exercises": [...]}',
      responseSummaryZh: '返回导入成功条数及最新目录规模',
    },
    {
      method: 'GET',
      path: '/api/v1/questions',
      moduleZh: '题库接口',
      summaryZh: '按模块、知识点、难度或题型检索标准化题库资源',
      responseSummaryZh: '返回标准化 PracticeExercise 题目数组与总数',
      testableGetPath: '/api/v1/questions?limit=5',
    },
    {
      method: 'POST',
      path: '/api/v1/recommendations/next',
      moduleZh: '智能推题算法',
      summaryZh: '根据薄弱点、遗忘衰减、历史错题与难度梯度推送最优练习队列',
      requestExample: '{"studentId": "student_demo_01", "moduleId": "grammar", "limit": 3}',
      responseSummaryZh: '返回带 priorityScore、四维打分明细与推送理由的题目列表',
    },
    {
      method: 'POST',
      path: '/api/v1/practice/submit',
      moduleZh: '练习-反馈引擎',
      summaryZh: '提交单题或整卷答案，即时判分、更新知识点/单元进度并自动归档错题',
      requestExample: '{"studentId": "student_demo_01", "exerciseId": "core_ex_gram_01", "answer": "B", "durationSeconds": 18}',
      responseSummaryZh: '返回判分明细、中文解析、掌握度变化、最新进度看板与错题汇总',
    },
    {
      method: 'GET',
      path: '/api/v1/students/:studentId/progress',
      moduleZh: '学习进度看板',
      summaryZh: '获取学生学习进度总览、模块完成率、单元状态列表与薄弱知识点排行',
      responseSummaryZh: '返回 StudentProgressDashboardSnapshot',
      testableGetPath: '/api/v1/students/student_demo_01/progress',
    },
    {
      method: 'PATCH',
      path: '/api/v1/students/:studentId/units/:unitId/status',
      moduleZh: '单元进度管理',
      summaryZh: '手动或由课程任务驱动更新指定单元完成状态（not_started / in_progress / completed / mastered）',
      requestExample: '{"status": "completed", "completionPct": 100}',
      responseSummaryZh: '返回更新后的单元状态记录',
    },
    {
      method: 'GET',
      path: '/api/v1/students/:studentId/mistakes',
      moduleZh: '错题收集系统',
      summaryZh: '查询学生错题本列表与薄弱考点聚合统计（支持 moduleId 与 mastered 过滤）',
      responseSummaryZh: '返回错题列表与 CoreMistakeSummary',
      testableGetPath: '/api/v1/students/student_demo_01/mistakes',
    },
    {
      method: 'PATCH',
      path: '/api/v1/students/:studentId/mistakes/:exerciseId',
      moduleZh: '错题状态维护',
      summaryZh: '标记错题已掌握/未掌握，或切换重点收藏状态',
      requestExample: '{"mastered": true}',
      responseSummaryZh: '返回更新后的错题条目与最新错题汇总',
    },
    {
      method: 'POST',
      path: '/api/v1/zhongkao/review-plan',
      moduleZh: '中考复习算法',
      summaryZh: '基于距考天数、每日目标时长与学生薄弱点动态生成三轮复习策略及 7 日排程',
      requestExample: '{"studentId": "student_demo_01", "daysUntilExam": 90, "dailyGoalMinutes": 40}',
      responseSummaryZh: '返回当前复习轮次、备考就绪度、薄弱攻坚目标与 7 天任务清单',
    },
  ],
};
