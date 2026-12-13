import test from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_ROLEPLAY_SCENARIOS, type RoleplayMessage } from './speakingRoleplay';
import {
  buildRoleplayExportFilename,
  buildRoleplaySessionRecord,
  buildScenarioPresetFromHistoryRecord,
  clearRoleplayHistorySync,
  computeRoleplaySessionStats,
  deleteRoleplayHistoryRecord,
  formatRoleplaySessionAsJson,
  formatRoleplaySessionAsMarkdown,
  getScopedRoleplayHistoryKey,
  loadRoleplayHistorySync,
  MAX_ROLEPLAY_HISTORY_RECORDS,
  ROLEPLAY_HISTORY_STORAGE_KEY,
  upsertRoleplaySessionRecord,
  type StorageLike,
} from './speakingRoleplayHistory';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem(key) {
      return store.get(key) ?? null;
    },
    setItem(key, value) {
      store.set(key, value);
    },
  };
}

const SAMPLE_MESSAGES: RoleplayMessage[] = [
  {
    id: 'ai-1',
    role: 'ai',
    textEn: 'Welcome to our school café! What would you like today?',
    textZh: '欢迎来到校园餐厅！今天想点些什么？',
    timestamp: '10:00',
  },
  {
    id: 'user-1',
    role: 'user',
    textEn: 'Yesterday I go to canteen and order beef noodle.',
    transcriptSource: 'gemini_transcribe',
    evaluating: true,
    timestamp: '10:01',
    evaluation: {
      overallScore: 78,
      dimensions: { grammar: 68, vocabulary: 82, fluency: 80, relevance: 86 },
      correctedSentence: 'Yesterday I went to the canteen and ordered beef noodles.',
      nativeUpgradeEn: 'I dropped by the school canteen yesterday and ordered a bowl of beef noodles.',
      issues: [
        {
          original: 'go ... order',
          corrected: 'went ... ordered',
          category: 'grammar',
          explanationZh: 'Yesterday 表示过去时间，谓语动词要用一般过去时。',
        },
      ],
      praiseZh: '点餐表达切题自然。',
      nextHintEn: 'Would you also like something warm to drink?',
      nextHintZh: '你还需要点热饮吗？',
    },
  },
  {
    id: 'ai-2',
    role: 'ai',
    textEn: 'Beef noodles are very popular! Would you like milk tea with that?',
    textZh: '牛肉面非常受欢迎！需要搭配奶茶吗？',
    streaming: true,
    timestamp: '10:01',
  },
];

test('speakingRoleplayHistory pure helpers', async (t) => {
  await t.test('scopes storage key cleanly for guest vs registered student', () => {
    assert.equal(getScopedRoleplayHistoryKey(), ROLEPLAY_HISTORY_STORAGE_KEY);
    assert.equal(getScopedRoleplayHistoryKey('stu_guest_default'), ROLEPLAY_HISTORY_STORAGE_KEY);
    assert.equal(
      getScopedRoleplayHistoryKey('stu_zhangsan:01'),
      `${ROLEPLAY_HISTORY_STORAGE_KEY}__stu_zhangsan_01`,
    );
  });

  await t.test('computes accurate session stats and skips 0-turn conversations', () => {
    const emptyRec = buildRoleplaySessionRecord({
      sessionId: 'sess-empty',
      scenario: OPEN_ROLEPLAY_SCENARIOS[0],
      voiceName: 'Zephyr',
      messages: [SAMPLE_MESSAGES[0]],
    });
    assert.equal(emptyRec, null);

    const stats = computeRoleplaySessionStats(SAMPLE_MESSAGES);
    assert.equal(stats.turnCount, 1);
    assert.equal(stats.issueCount, 1);
    assert.equal(stats.averageScore, 78);
    assert.equal(stats.modeLabel, '语音互动角色扮演');

    const built = buildRoleplaySessionRecord({
      sessionId: 'sess-1',
      scenario: OPEN_ROLEPLAY_SCENARIOS[0],
      voiceName: 'Puck',
      messages: SAMPLE_MESSAGES,
      now: 1765598400000,
    });
    assert.ok(built);
    assert.equal(built.messages.length, 3);
    assert.equal(built.messages[1].evaluating, undefined);
    assert.equal(built.messages[2].streaming, undefined);
  });

  await t.test('upserts, loads, deletes, clears, and caps records in storage', () => {
    const storage = createMemoryStorage();
    const first = buildRoleplaySessionRecord({
      sessionId: 'sess-a',
      scenario: OPEN_ROLEPLAY_SCENARIOS[0],
      voiceName: 'Zephyr',
      messages: SAMPLE_MESSAGES,
      createdAt: 1000,
      now: 1000,
    });
    assert.ok(first);
    upsertRoleplaySessionRecord(first, 'stu_1', storage);

    const updated = buildRoleplaySessionRecord({
      sessionId: 'sess-a',
      scenario: OPEN_ROLEPLAY_SCENARIOS[0],
      voiceName: 'Kore',
      messages: SAMPLE_MESSAGES,
      now: 2000,
    });
    assert.ok(updated);
    upsertRoleplaySessionRecord(updated, 'stu_1', storage);

    const loaded = loadRoleplayHistorySync('stu_1', storage);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].createdAt, 1000);
    assert.equal(loaded[0].updatedAt, 2000);
    assert.equal(loaded[0].voiceName, 'Kore');

    // Enforce cap
    for (let i = 0; i < MAX_ROLEPLAY_HISTORY_RECORDS + 5; i++) {
      const rec = buildRoleplaySessionRecord({
        sessionId: `sess-cap-${i}`,
        scenario: OPEN_ROLEPLAY_SCENARIOS[1],
        voiceName: 'Zephyr',
        messages: SAMPLE_MESSAGES,
        now: 3000 + i,
      });
      assert.ok(rec);
      upsertRoleplaySessionRecord(rec, 'stu_1', storage);
    }
    const capped = loadRoleplayHistorySync('stu_1', storage);
    assert.equal(capped.length, MAX_ROLEPLAY_HISTORY_RECORDS);

    const afterDelete = deleteRoleplayHistoryRecord(capped[0].id, 'stu_1', storage);
    assert.equal(afterDelete.length, MAX_ROLEPLAY_HISTORY_RECORDS - 1);

    const afterClear = clearRoleplayHistorySync('stu_1', storage);
    assert.equal(afterClear.length, 0);
  });

  await t.test('reconstructs scenario preset and formats Markdown & JSON exports', () => {
    const rec = buildRoleplaySessionRecord({
      sessionId: 'sess-export',
      scenario: OPEN_ROLEPLAY_SCENARIOS[0],
      voiceName: 'Zephyr',
      messages: SAMPLE_MESSAGES,
      now: Date.UTC(2026, 11, 12, 12, 30),
    });
    assert.ok(rec);

    const preset = buildScenarioPresetFromHistoryRecord(rec);
    assert.equal(preset.id, rec.scenarioId);
    assert.equal(preset.aiRoleName, rec.aiRoleName);

    const md = formatRoleplaySessionAsMarkdown(rec);
    assert.match(md, /口语角色扮演复盘笔记：校园食堂与点餐沟通/);
    assert.match(md, /Yesterday I go to canteen and order beef noodle\./);
    assert.match(md, /综合得分.*78 \/ 100/);
    assert.match(md, /`go \.\.\. order` -> `went \.\.\. ordered`/);
    assert.match(md, /中考高分升级句式/);

    const jsonStr = formatRoleplaySessionAsJson(rec);
    const parsed = JSON.parse(jsonStr);
    assert.equal(parsed.type, 'speaking_roleplay_session_v1');
    assert.equal(parsed.session.id, 'sess-export');

    const mdFile = buildRoleplayExportFilename(rec, 'md');
    const jsonFile = buildRoleplayExportFilename(rec, 'json');
    assert.ok(mdFile.endsWith('.md'));
    assert.ok(jsonFile.endsWith('.json'));
  });
});
