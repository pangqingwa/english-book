import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CorePracticeEngine,
  InMemoryQuestionBankProvider,
  InMemoryStorageDriver,
  createEnglishLearningCore,
  type ClozeExercise,
  type CustomExercise,
  type FillBlankExercise,
  type IQuestionTypeHandler,
  type ITextbookDatabaseProvider,
  type MultipleChoiceExercise,
  type SingleChoiceExercise,
} from '../index';

const sampleSingleChoice: SingleChoiceExercise = {
  id: 'ex-sc-1',
  kind: 'single_choice',
  moduleId: 'grammar',
  difficulty: 'basic',
  points: 10,
  knowledgeId: 'kp_past_simple',
  knowledgeLabel: '一般过去时',
  bookId: '7b',
  unitId: '7b-u11',
  tags: ['语法', '时态'],
  prompt: 'He ____ to the museum with his classmates yesterday.',
  options: [
    { key: 'A', label: 'go' },
    { key: 'B', label: 'goes' },
    { key: 'C', label: 'went' },
    { key: 'D', label: 'going' },
  ],
  correctOptionKey: 'C',
  explanationZh: 'yesterday 提示一般过去时，go 的过去式为 went。',
};

const sampleMultiChoice: MultipleChoiceExercise = {
  id: 'ex-mc-1',
  kind: 'multiple_choice',
  moduleId: 'vocabulary',
  difficulty: 'advanced',
  points: 10,
  knowledgeId: 'kp_concession',
  knowledgeLabel: '让步连词辨析',
  tags: ['词汇'],
  prompt: 'Which words introduce concession clauses?',
  options: [
    { key: 'A', label: 'although' },
    { key: 'B', label: 'because' },
    { key: 'C', label: 'though' },
  ],
  correctOptionKeys: ['A', 'C'],
  explanationZh: 'although 和 though 引导让步状语从句。',
};

const sampleFillBlank: FillBlankExercise = {
  id: 'ex-fb-1',
  kind: 'fill_blank',
  moduleId: 'grammar',
  difficulty: 'intermediate',
  points: 10,
  knowledgeId: 'kp_aux_verbs',
  knowledgeLabel: '助动词与否定缩写',
  tags: ['语法', '填空'],
  prompt: 'Fill in the blanks.',
  sentenceTemplate: 'They {{1}} like apples, and she {{2}} lived here for two years.',
  blanks: [
    { blankId: '1', acceptedAnswers: ["don't", 'do not'] },
    { blankId: '2', acceptedAnswers: ['has'] },
  ],
  explanationZh: '第一空主语为 They 用 don’t/do not；第二空现在完成时第三人称单数用 has。',
};

const sampleCloze: ClozeExercise = {
  id: 'ex-cl-1',
  kind: 'cloze',
  moduleId: 'reading',
  difficulty: 'zhongkao',
  points: 20,
  knowledgeId: 'kp_cloze_reading',
  knowledgeLabel: '完形填空语篇逻辑',
  tags: ['完形填空'],
  prompt: 'Choose the best option for each blank.',
  passageTemplate: 'Tom was {{1}} because he {{2}} his notebook at home.',
  blanks: [
    {
      blankId: '1',
      index: 1,
      options: [
        { key: 'A', label: 'happy' },
        { key: 'B', label: 'worried' },
      ],
      correctOptionKey: 'B',
      explanationZh: '忘带笔记本应感到担忧。',
    },
    {
      blankId: '2',
      index: 2,
      options: [
        { key: 'A', label: 'left' },
        { key: 'B', label: 'forgot' },
      ],
      correctOptionKey: 'A',
      explanationZh: '表示把某物落在某地用 leave sth. + 地点。',
    },
  ],
  explanationZh: '结合上下文逻辑与固定搭配 leave sth. at home。',
};

test('CorePracticeEngine grades single choice, multiple choice, multi-blank fill-in-the-blank, and cloze passages accurately', () => {
  const engine = new CorePracticeEngine();

  // Single choice
  const scRight = engine.gradeExercise(sampleSingleChoice, 'c');
  assert.equal(scRight.isCorrect, true);
  assert.equal(scRight.earnedPoints, 10);

  const scWrong = engine.gradeExercise(sampleSingleChoice, 'A');
  assert.equal(scWrong.isCorrect, false);
  assert.equal(scWrong.earnedPoints, 0);

  // Multiple choice (unordered exact match)
  const mcRight = engine.gradeExercise(sampleMultiChoice, ['C', 'A']);
  assert.equal(mcRight.isCorrect, true);
  assert.equal(mcRight.earnedPoints, 10);

  const mcPartial = engine.gradeExercise(sampleMultiChoice, ['A']);
  assert.equal(mcPartial.isCorrect, false);

  // Fill blank: curly apostrophe, extra whitespace, case-insensitive, alias match
  const fbFull = engine.gradeExercise(sampleFillBlank, { '1': '  DON’T ', '2': 'Has' });
  assert.equal(fbFull.isCorrect, true);
  assert.equal(fbFull.scoreRatio, 1);
  assert.equal(fbFull.earnedPoints, 10);

  // Fill blank: partial credit (1 of 2 blanks correct -> 50%)
  const fbHalf = engine.gradeExercise(sampleFillBlank, { '1': 'do   not', '2': 'have' });
  assert.equal(fbHalf.isCorrect, false);
  assert.equal(fbHalf.scoreRatio, 0.5);
  assert.equal(fbHalf.earnedPoints, 5);
  assert.equal(fbHalf.subResults?.[0].isCorrect, true);
  assert.equal(fbHalf.subResults?.[1].isCorrect, false);

  // Cloze: partial credit (1 of 2 blanks correct -> 10 / 20 pts)
  const clozeHalf = engine.gradeExercise(sampleCloze, { '1': 'B', '2': 'B' });
  assert.equal(clozeHalf.isCorrect, false);
  assert.equal(clozeHalf.scoreRatio, 0.5);
  assert.equal(clozeHalf.earnedPoints, 10);
  assert.equal(clozeHalf.subResults?.length, 2);
  assert.equal(clozeHalf.subResults?.[0].isCorrect, true);
  assert.equal(clozeHalf.subResults?.[1].isCorrect, false);
});

test('CorePracticeEngine supports registering custom question type plugins without modifying engine code', () => {
  type TransformExercise = CustomExercise<{ expectedSentence: string }>;

  const sentenceTransformHandler: IQuestionTypeHandler<TransformExercise, string> = {
    kind: 'sentence_transform',
    labelZh: '句型转换',
    isAnswered(_ex, answer) {
      return typeof answer === 'string' && answer.trim().length > 0;
    },
    grade(ex, answer) {
      const actual = (answer ?? '').trim().toLowerCase().replace(/[.!?]+$/, '');
      const expected = ex.payload.expectedSentence.trim().toLowerCase().replace(/[.!?]+$/, '');
      const ok = actual === expected;
      return {
        exerciseId: ex.id,
        kind: ex.kind,
        isCorrect: ok,
        scoreRatio: ok ? 1 : 0,
        earnedPoints: ok ? ex.points : 0,
        maxPoints: ex.points,
        formattedUserAnswer: answer || '（未作答）',
        formattedCorrectAnswer: ex.payload.expectedSentence,
        explanationZh: ex.explanationZh,
      };
    },
  };

  const engine = new CorePracticeEngine();
  engine.registerQuestionHandler(sentenceTransformHandler);

  assert.ok(engine.listSupportedKinds().some((k) => k.kind === 'sentence_transform'));

  const customEx: TransformExercise = {
    id: 'ex-custom-1',
    kind: 'sentence_transform',
    moduleId: 'grammar',
    difficulty: 'intermediate',
    points: 5,
    knowledgeId: 'kp_passive_transform',
    knowledgeLabel: '主动变被动',
    prompt: 'Rewrite in passive voice: People speak English worldwide.',
    explanationZh: '一般现在时被动语态 is spoken。',
    payload: { expectedSentence: 'English is spoken worldwide.' },
  };

  const res = engine.gradeExercise(customEx, 'english is spoken worldwide');
  assert.equal(res.isCorrect, true);
  assert.equal(res.earnedPoints, 5);
});

test('createEnglishLearningCore integrates dynamic content loading, practice auto-grading, progress tracking, and mistake bank sync', async () => {
  const provider = new InMemoryQuestionBankProvider({
    providerId: 'db-mock-v1',
    providerName: '模拟数据库题库',
    exercises: [sampleSingleChoice, sampleFillBlank, sampleCloze],
  });

  const textbookDb: ITextbookDatabaseProvider = {
    providerName: 'DynamicMockSixBookDB',
    listVolumes: () => [
      { bookId: '7b', title: '七年级下册', grade: 7, term: 'second', orderIndex: 2 },
    ],
    listUnitsByBook: (bookId) =>
      bookId === '7b'
        ? [
            {
              unitId: '7b-u11',
              bookId: '7b',
              unitNumber: 'Unit 11',
              title: 'How was your school trip?',
              orderIndex: 11,
              knowledgeIds: ['kp_past_simple'],
            },
          ]
        : [],
    listKnowledgeNodes: () => [
      {
        knowledgeId: 'kp_past_simple',
        label: '一般过去时',
        moduleId: 'grammar',
        bookId: '7b',
        unitId: '7b-u11',
      },
    ],
    getKnowledgeNodeById: (id) =>
      id === 'kp_past_simple'
        ? {
            knowledgeId: 'kp_past_simple',
            label: '一般过去时',
            moduleId: 'grammar',
            bookId: '7b',
            unitId: '7b-u11',
          }
        : null,
  };

  const core = createEnglishLearningCore({
    storage: new InMemoryStorageDriver(),
  });

  // Dynamic textbook DB mounting + contentLoader
  assert.equal((await core.contentLoader.loadVolumes()).length, 0);
  core.mountTextbookDatabase(textbookDb);
  assert.equal(core.contentLoader.getMountedDatabaseName(), 'DynamicMockSixBookDB');
  assert.equal((await core.contentLoader.loadVolumes()).length, 1);
  assert.equal((await core.contentLoader.loadUnits('7b'))[0].unitId, '7b-u11');

  // Dynamic question bank provider injection + filtering by difficulty
  core.registerQuestionProvider(provider);
  const zhongkaoOnly = await core.practiceEngine.loadExercises({ difficulties: ['zhongkao'] });
  assert.equal(zhongkaoOnly.length, 1);
  assert.equal(zhongkaoOnly[0].kind, 'cloze');

  // Student login + complete practice session
  const sessionAuth = await core.userService.quickGuestLogin('架构闭环测试同学');
  const studentId = sessionAuth.student.studentId;

  const allLoaded = await core.practiceEngine.loadExercises();
  const practiceSession = core.practiceEngine.createSession({
    title: '闭环测试专练',
    studentId,
    exercises: allLoaded,
  });

  // Correct single choice, wrong fill blank, half-right cloze
  core.practiceEngine.submitAnswer(practiceSession.sessionId, sampleSingleChoice.id, 'C');
  core.practiceEngine.submitAnswer(practiceSession.sessionId, sampleFillBlank.id, {
    '1': 'doesnt',
    '2': 'have',
  });
  core.practiceEngine.submitAnswer(practiceSession.sessionId, sampleCloze.id, {
    '1': 'B',
    '2': 'B',
  });

  const report = await core.practiceEngine.submitSession(practiceSession.sessionId);
  assert.equal(report.totalQuestionCount, 3);
  assert.equal(report.correctQuestionCount, 1);
  assert.equal(report.earnedPoints, 20); // 10 (SC) + 0 (FB) + 10 (half cloze)
  assert.equal(report.totalPoints, 40);
  assert.equal(report.accuracyPct, 50);

  // Verify automatic sync to LearningProgressService
  const progressSummary = await core.progressService.queryProgressByKnowledge(studentId);
  assert.equal(progressSummary.practicedKnowledgeCount, 3);
  assert.equal(progressSummary.masteredCount, 1);

  // Verify automatic sync to MistakeBankService (2 non-perfect exercises archived)
  const mistakes = await core.mistakeBankService.listMistakes(studentId);
  assert.equal(mistakes.length, 2);
  const queue = await core.mistakeBankService.buildRepracticeQueue(studentId);
  assert.equal(queue.length, 2);

  // Mark one mistake as mastered and verify summary
  await core.mistakeBankService.markMastered(studentId, sampleFillBlank.id, true);
  const mistakeSummary = await core.mistakeBankService.summarizeMistakes(studentId);
  assert.equal(mistakeSummary.activeCount, 1);
  assert.equal(mistakeSummary.masteredCount, 1);
});
