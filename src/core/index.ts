export * from './contracts/modules';
export * from './practice/types';
export { BrowserLocalStorageDriver, InMemoryStorageDriver } from './storage/storageDrivers';
export { StudentUserService } from './user/userService';
export { LearningProgressService } from './progress/learningProgressService';
export { MistakeBankService } from './mistakes/mistakeBankService';
export { DynamicTextbookContentLoader } from './content/dynamicContentLoader';
export {
  SUPPORTED_BOOK_IDS,
  StandardTextbookDataBridge,
  defaultTextbookDataBridge,
  type ITextbookDataBridge,
  type TextbookVolumeSlotStatus,
} from './content/textbookDataInterface';
export {
  QuestionTypeRegistry,
  clozeHandler,
  fillBlankHandler,
  multipleChoiceHandler,
  normalizeTextAnswer,
  singleChoiceHandler,
} from './practice/questionHandlers';
export {
  CorePracticeEngine,
  InMemoryQuestionBankProvider,
  type CorePracticeEngineDeps,
} from './practice/practiceEngine';
export {
  ARCHITECTURE_DIRECTORY_SPEC,
  CoreModuleRegistry,
  DEFAULT_CORE_MODULES,
  createEnglishLearningCore,
  type CreateEnglishLearningCoreOptions,
  type EnglishLearningCoreContainer,
} from './systemFacade';
export * from './schemas/databaseSchema';
export * from './recommendation/questionRecommender';
export * from './zhongkao/reviewAlgorithm';
export * from './architecture/blueprintSpec';
