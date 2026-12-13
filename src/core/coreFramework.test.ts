import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARCHITECTURE_DIRECTORY_SPEC,
  InMemoryStorageDriver,
  createEnglishLearningCore,
  type ITextbookDatabaseProvider,
  type KnowledgeNodeRef,
  type TextbookUnitMeta,
  type TextbookVolumeMeta,
} from './index';

test('StudentUserService supports registration, credential login, guest login, profile update, and logout', async () => {
  const core = createEnglishLearningCore({
    storage: new InMemoryStorageDriver(),
  });

  // 1. Register a student account
  const session = await core.userService.registerStudent({
    username: 'ZhangWei01',
    password: 'pass1234',
    displayName: '张伟',
    gradeLevel: 'grade_8',
    currentBookId: '8a',
    dailyGoalMinutes: 40,
  });

  assert.equal(session.student.username, 'zhangwei01');
  assert.equal(session.student.displayName, '张伟');
  assert.equal(session.student.gradeLevel, 'grade_8');
  assert.equal(session.student.currentBookId, '8a');

  // 2. Duplicate registration fails cleanly
  await assert.rejects(
    () =>
      core.userService.registerStudent({
        username: 'zhangwei01',
        password: 'anotherpassword',
        displayName: '重名同学',
      }),
    /已被注册/,
  );

  // 3. Logout clears active session
  await core.userService.logout();
  assert.equal(await core.userService.getCurrentSession(), null);

  // 4. Wrong password rejected
  await assert.rejects(
    () => core.userService.login({ username: 'zhangwei01', password: 'wrong' }),
    /密码错误/,
  );

  // 5. Valid login restores session and updates profile
  const loggedIn = await core.userService.login({
    username: 'zhangwei01',
    password: 'pass1234',
  });
  assert.equal(loggedIn.student.studentId, session.student.studentId);

  const updated = await core.userService.updateProfile(loggedIn.student.studentId, {
    currentBookId: '8b',
    dailyGoalMinutes: 45,
  });
  assert.equal(updated.currentBookId, '8b');
  assert.equal(updated.dailyGoalMinutes, 45);

  const refreshedSession = await core.userService.getCurrentSession();
  assert.equal(refreshedSession?.student.currentBookId, '8b');

  // 6. Quick guest login works independently
  const guestSession = await core.userService.quickGuestLogin('李明');
  assert.equal(guestSession.student.username, 'guest');
  assert.equal(guestSession.student.displayName, '李明');
  const students = await core.userService.listRegisteredStudents();
  assert.equal(students.length, 2);
});

test('LearningProgressService isolates student records and aggregates knowledge-dimension mastery stats', async () => {
  const core = createEnglishLearningCore({
    storage: new InMemoryStorageDriver(),
  });

  const stuA = (
    await core.userService.registerStudent({
      username: 'stu_a',
      password: 'pw1234',
      displayName: '同学A',
    })
  ).student.studentId;

  const stuB = (
    await core.userService.registerStudent({
      username: 'stu_b',
      password: 'pw1234',
      displayName: '同学B',
    })
  ).student.studentId;

  const baseTs = Date.now() - 10_000;

  await core.progressService.saveRecordsBatch([
    // kp_tense_past: 2/2 correct -> mastered
    {
      studentId: stuA,
      moduleId: 'grammar',
      activityType: 'practice',
      knowledgeId: 'kp_tense_past',
      knowledgeLabel: '一般过去时',
      bookId: '7b',
      unitId: '7b-u11',
      durationSeconds: 45,
      isCorrect: true,
      timestamp: baseTs,
    },
    {
      studentId: stuA,
      moduleId: 'grammar',
      activityType: 'unit_test',
      knowledgeId: 'kp_tense_past',
      knowledgeLabel: '一般过去时',
      bookId: '7b',
      unitId: '7b-u11',
      durationSeconds: 75,
      isCorrect: true,
      timestamp: baseTs + 1000,
    },
    // kp_passive_voice: 1/3 correct -> not_mastered
    {
      studentId: stuA,
      moduleId: 'grammar',
      activityType: 'practice',
      knowledgeId: 'kp_passive_voice',
      knowledgeLabel: '被动语态',
      bookId: '9a',
      unitId: '9a-u5',
      durationSeconds: 60,
      isCorrect: false,
      timestamp: baseTs + 2000,
    },
    {
      studentId: stuA,
      moduleId: 'grammar',
      activityType: 'practice',
      knowledgeId: 'kp_passive_voice',
      knowledgeLabel: '被动语态',
      bookId: '9a',
      unitId: '9a-u5',
      durationSeconds: 60,
      isCorrect: true,
      timestamp: baseTs + 3000,
    },
    {
      studentId: stuA,
      moduleId: 'grammar',
      activityType: 'practice',
      knowledgeId: 'kp_passive_voice',
      knowledgeLabel: '被动语态',
      bookId: '9a',
      unitId: '9a-u5',
      durationSeconds: 60,
      isCorrect: false,
      timestamp: baseTs + 4000,
    },
    // kp_modal_verb: 1/1 correct with hintUsed -> vague
    {
      studentId: stuA,
      moduleId: 'grammar',
      activityType: 'practice',
      knowledgeId: 'kp_modal_verb',
      knowledgeLabel: '情态动词',
      bookId: '7b',
      unitId: '7b-u4',
      durationSeconds: 30,
      isCorrect: true,
      hintUsed: true,
      timestamp: baseTs + 5000,
    },
    // Student B record should remain isolated from Student A
    {
      studentId: stuB,
      moduleId: 'vocabulary',
      activityType: 'study',
      knowledgeId: 'kp_vocab_weather',
      knowledgeLabel: '天气类核心词汇',
      bookId: '7b',
      unitId: '7b-u7',
      durationSeconds: 120,
      isCorrect: true,
      timestamp: baseTs + 6000,
    },
  ]);

  const stuARecords = await core.progressService.queryRecords(stuA);
  assert.equal(stuARecords.length, 6);
  const stuBRecords = await core.progressService.queryRecords(stuB);
  assert.equal(stuBRecords.length, 1);

  const summary = await core.progressService.queryProgressByKnowledge(stuA, {
    sortBy: 'accuracy_asc',
  });
  assert.equal(summary.totalKnowledgeCount, 3);
  assert.equal(summary.practicedKnowledgeCount, 3);
  assert.equal(summary.masteredCount, 1);
  assert.equal(summary.vagueCount, 1);
  assert.equal(summary.notMasteredCount, 1);
  assert.equal(summary.overallAccuracyPct, Math.round((4 / 6) * 100));
  assert.equal(summary.totalStudyMinutes, Math.round((45 + 75 + 180 + 30) / 60));

  // Sorted ascending by accuracy -> passive_voice (33%) first
  assert.equal(summary.items[0].knowledgeId, 'kp_passive_voice');
  assert.equal(summary.items[0].progressLevel, 'not_mastered');
  assert.equal(summary.items[1].knowledgeId, 'kp_modal_verb');
  assert.equal(summary.items[1].progressLevel, 'vague');
  assert.equal(summary.items[2].knowledgeId, 'kp_tense_past');
  assert.equal(summary.items[2].progressLevel, 'mastered');
});

test('mountTextbookDatabase seamlessly binds a 6-volume textbook provider without modifying core logic', async () => {
  const volumes: TextbookVolumeMeta[] = [
    { bookId: '7a', title: '七年级上册', grade: 7, term: 'first', orderIndex: 1 },
    { bookId: '7b', title: '七年级下册', grade: 7, term: 'second', orderIndex: 2 },
    { bookId: '8a', title: '八年级上册', grade: 8, term: 'first', orderIndex: 3 },
    { bookId: '8b', title: '八年级下册', grade: 8, term: 'second', orderIndex: 4 },
    { bookId: '9a', title: '九年级上册', grade: 9, term: 'first', orderIndex: 5 },
    { bookId: '9b', title: '九年级下册', grade: 9, term: 'second', orderIndex: 6 },
  ];
  const unitsByBook: Record<string, TextbookUnitMeta[]> = {
    '8a': [
      {
        unitId: '8a-u1',
        bookId: '8a',
        unitNumber: 'Unit 1',
        title: 'Where did you go on vacation?',
        orderIndex: 1,
        knowledgeIds: ['kp_indefinite_pronoun', 'kp_past_reflection'],
      },
    ],
  };
  const nodes: KnowledgeNodeRef[] = [
    {
      knowledgeId: 'kp_indefinite_pronoun',
      label: '复合不定代词用法',
      moduleId: 'grammar',
      bookId: '8a',
      unitId: '8a-u1',
    },
    {
      knowledgeId: 'kp_past_reflection',
      label: '假期经历过去时表达',
      moduleId: 'reading',
      bookId: '8a',
      unitId: '8a-u1',
    },
  ];

  const mockSixBookDb: ITextbookDatabaseProvider = {
    providerName: 'MockSixVolumeTextbookDB',
    listVolumes: () => volumes,
    listUnitsByBook: (bookId) => unitsByBook[bookId] ?? [],
    listKnowledgeNodes: (filter) =>
      nodes.filter((n) => {
        if (filter?.bookId && n.bookId !== filter.bookId) return false;
        if (filter?.unitId && n.unitId !== filter.unitId) return false;
        if (filter?.moduleId && n.moduleId !== filter.moduleId) return false;
        return true;
      }),
    getKnowledgeNodeById: (id) => nodes.find((n) => n.knowledgeId === id) ?? null,
  };

  const core = createEnglishLearningCore({
    storage: new InMemoryStorageDriver(),
  });
  const studentId = (await core.userService.quickGuestLogin('测试挂载同学')).student.studentId;

  // Record a quiz practice before textbook DB is mounted (even omitting bookId/unitId/label)
  await core.progressService.saveRecord({
    studentId,
    moduleId: 'quiz',
    activityType: 'unit_test',
    knowledgeId: 'kp_indefinite_pronoun',
    durationSeconds: 90,
    isCorrect: true,
  });

  // Mount the 6-volume textbook provider dynamically
  core.mountTextbookDatabase(mockSixBookDb);

  const unit8aSummary = await core.progressService.queryProgressByKnowledge(studentId, {
    bookId: '8a',
    unitId: '8a-u1',
  });
  assert.equal(unit8aSummary.totalKnowledgeCount, 2);
  assert.equal(unit8aSummary.practicedKnowledgeCount, 1);
  assert.equal(unit8aSummary.masteredCount, 1);
  assert.equal(unit8aSummary.unlearnedCount, 1);

  // Catalog moduleId ('grammar') matches even when the practice record came from 'quiz'
  const grammar8a = await core.progressService.queryProgressByKnowledge(studentId, {
    bookId: '8a',
    moduleId: 'grammar',
  });
  assert.equal(grammar8a.items.length, 1);
  assert.equal(grammar8a.items[0].knowledgeLabel, '复合不定代词用法');
  assert.equal(grammar8a.items[0].progressLevel, 'mastered');

  // Verify core module registry and architecture directory spec
  assert.equal(core.moduleRegistry.listModules().length, 9);
  assert.ok(ARCHITECTURE_DIRECTORY_SPEC.length >= 5);
});
