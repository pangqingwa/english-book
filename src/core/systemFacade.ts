import type {
  CoreModuleDescriptor,
  CoreModuleId,
  ICoreModuleRegistry,
  ILearningProgressService,
  IMistakeBankService,
  IStorageDriver,
  ITextbookContentLoader,
  ITextbookDatabaseProvider,
  IUserAuthService,
} from './contracts/modules';
import { DynamicTextbookContentLoader } from './content/dynamicContentLoader';
import { MistakeBankService } from './mistakes/mistakeBankService';
import { CorePracticeEngine } from './practice/practiceEngine';
import type { IPracticeEngine, IQuestionBankProvider } from './practice/types';
import { LearningProgressService } from './progress/learningProgressService';
import { BrowserLocalStorageDriver } from './storage/storageDrivers';
import { StudentUserService } from './user/userService';

/**
 * 核心功能模块注册中心
 */
export class CoreModuleRegistry implements ICoreModuleRegistry {
  private readonly modules = new Map<CoreModuleId, CoreModuleDescriptor>();

  registerModule(descriptor: CoreModuleDescriptor): void {
    this.modules.set(descriptor.id, descriptor);
  }

  getModule(id: CoreModuleId): CoreModuleDescriptor | undefined {
    return this.modules.get(id);
  }

  listModules(): CoreModuleDescriptor[] {
    return Array.from(this.modules.values());
  }
}

export const DEFAULT_CORE_MODULES: CoreModuleDescriptor[] = [
  {
    id: 'vocabulary',
    titleZh: '核心词汇学习中心',
    descriptionZh: '单词识记、拼写训练与间隔重复记忆曲线追踪',
    supportedActivities: ['study', 'practice', 'review'],
    tracksKnowledgeDimension: true,
  },
  {
    id: 'grammar',
    titleZh: '语法体系与时态精讲',
    descriptionZh: '系统语法规则梳理、时态辨析与即时巩固练习',
    supportedActivities: ['study', 'practice', 'remediation'],
    tracksKnowledgeDimension: true,
  },
  {
    id: 'pronunciation',
    titleZh: '国际音标与语音训练',
    descriptionZh: '音标听辨、发音对比与口型纠音训练',
    supportedActivities: ['study', 'practice'],
    tracksKnowledgeDimension: true,
  },
  {
    id: 'listening',
    titleZh: '听力理解训练中心',
    descriptionZh: '对话听辨、语篇理解与真题听力训练',
    supportedActivities: ['practice', 'unit_test', 'mock_exam'],
    tracksKnowledgeDimension: true,
  },
  {
    id: 'speaking',
    titleZh: '情景口语表达中心',
    descriptionZh: '场景对话跟读与口语流利度评估',
    supportedActivities: ['practice'],
    tracksKnowledgeDimension: true,
  },
  {
    id: 'reading',
    titleZh: '分级阅读理解中心',
    descriptionZh: '语篇精读、长难句拆解与阅读理解检测',
    supportedActivities: ['study', 'practice', 'unit_test'],
    tracksKnowledgeDimension: true,
  },
  {
    id: 'writing',
    titleZh: '英语写作与批改中心',
    descriptionZh: '话题写作训练、语法规范检查与表达润色',
    supportedActivities: ['practice', 'mock_exam'],
    tracksKnowledgeDimension: true,
  },
  {
    id: 'quiz',
    titleZh: '单元测试与综合测评',
    descriptionZh: '单元过关检测、专题组卷与阶段模考',
    supportedActivities: ['unit_test', 'mock_exam'],
    tracksKnowledgeDimension: true,
  },
  {
    id: 'mistakes',
    titleZh: '错题归因与薄弱点重练',
    descriptionZh: '错题标签归类、错因诊断与举一反三巩固',
    supportedActivities: ['review', 'remediation'],
    tracksKnowledgeDimension: true,
  },
];

export interface EnglishLearningCoreContainer {
  /** 用户身份管理服务 */
  readonly userService: IUserAuthService;
  /** 学习进度追踪与知识点统计服务 */
  readonly progressService: ILearningProgressService;
  /** 错题库管理服务 */
  readonly mistakeBankService: IMistakeBankService;
  /** 动态教材内容加载器（零硬编码教材数据） */
  readonly contentLoader: ITextbookContentLoader;
  /** 可扩展核心练习引擎（支持单选/多选/填空/完形填空与自定义题型插件） */
  readonly practiceEngine: IPracticeEngine;
  /** 核心功能模块注册中心 */
  readonly moduleRegistry: ICoreModuleRegistry;
  /** 动态挂载/替换外部六册教材数据库提供者（七上~九下） */
  mountTextbookDatabase: (provider: ITextbookDatabaseProvider | null) => void;
  /** 动态注入外部题库数据源（如数据库/API/专项真题库） */
  registerQuestionProvider: (provider: IQuestionBankProvider) => void;
}

export interface CreateEnglishLearningCoreOptions {
  storage?: IStorageDriver;
  textbookDatabase?: ITextbookDatabaseProvider | null;
  questionProviders?: IQuestionBankProvider[];
  modules?: CoreModuleDescriptor[];
}

/**
 * 系统核心逻辑容器工厂函数
 * 统一装配用户身份管理、学习进度追踪、错题库管理、动态教材内容加载器与核心练题引擎。
 */
export function createEnglishLearningCore(
  options: CreateEnglishLearningCoreOptions = {},
): EnglishLearningCoreContainer {
  const storage = options.storage ?? new BrowserLocalStorageDriver();
  const userService = new StudentUserService(storage);
  const progressService = new LearningProgressService(storage, options.textbookDatabase ?? null);
  const mistakeBankService = new MistakeBankService(storage);
  const contentLoader = new DynamicTextbookContentLoader(options.textbookDatabase ?? null);
  const practiceEngine = new CorePracticeEngine({
    providers: options.questionProviders,
    progressService,
    mistakeBankService,
  });
  const moduleRegistry = new CoreModuleRegistry();

  for (const mod of options.modules ?? DEFAULT_CORE_MODULES) {
    moduleRegistry.registerModule(mod);
  }

  return {
    userService,
    progressService,
    mistakeBankService,
    contentLoader,
    practiceEngine,
    moduleRegistry,
    mountTextbookDatabase(provider) {
      progressService.bindTextbookDatabase(provider);
      contentLoader.mountDatabase(provider);
    },
    registerQuestionProvider(provider) {
      practiceEngine.registerQuestionProvider(provider);
    },
  };
}

/** 目录结构说明元数据（便于工具链、文档生成或诊断接口读取） */
export const ARCHITECTURE_DIRECTORY_SPEC = [
  {
    path: 'src/core/contracts/modules.ts',
    layer: '接口契约层',
    responsibility:
      '定义用户身份管理、学习进度追踪、错题库管理、动态教材内容加载、模块注册及持久化驱动抽象接口',
  },
  {
    path: 'src/core/storage/storageDrivers.ts',
    layer: '基础设施存储层',
    responsibility: '提供 InMemoryStorageDriver 与 BrowserLocalStorageDriver，屏蔽底层持久化差异',
  },
  {
    path: 'src/core/user/userService.ts',
    layer: '用户身份管理层',
    responsibility: '实现学生注册、账号密码校验登录、快速体验登录、会话管理与学习偏好更新',
  },
  {
    path: 'src/core/progress/learningProgressService.ts',
    layer: '学习进度追踪层',
    responsibility: '实现按学生隔离的学习流水保存，以及基于知识点/单元/册别维度的进度聚合查询',
  },
  {
    path: 'src/core/mistakes/mistakeBankService.ts',
    layer: '错题库管理层',
    responsibility: '实现错题自动归档与频次合并、多维筛选、掌握态切换及错题重练队列生成',
  },
  {
    path: 'src/core/content/dynamicContentLoader.ts',
    layer: '动态教材加载层',
    responsibility: '零硬编码教材数据，通过 ITextbookDatabaseProvider 动态拉取与缓存册别、单元和知识点目录',
  },
  {
    path: 'src/core/practice/types.ts',
    layer: '核心练题契约层',
    responsibility: '定义单选、多选、填空、完形填空及自定义扩展题型模型、判分明细与 IQuestionBankProvider 接口',
  },
  {
    path: 'src/core/practice/questionHandlers.ts',
    layer: '题型策略插件层',
    responsibility: '实现内置题型自动判分处理器与 QuestionTypeRegistry 插件注册中心，支持热插拔新题型',
  },
  {
    path: 'src/core/practice/practiceEngine.ts',
    layer: '核心练习引擎层',
    responsibility: '实现多数据源题库动态加载、会话作答、单题/整卷自动判分及向进度与错题库的自动回写',
  },
  {
    path: 'src/core/systemFacade.ts',
    layer: '系统装配门面层',
    responsibility: '提供 createEnglishLearningCore 统一装配入口、教材数据库动态挂载与题库提供者注入',
  },
  {
    path: 'src/engine/knowledgeMastery.ts',
    layer: '算法评估引擎层',
    responsibility: '提供知识点掌握度三态评估、艾宾浩斯遗忘曲线衰减、下一阶段学习路径推荐与单元测试适配器',
  },
] as const;
