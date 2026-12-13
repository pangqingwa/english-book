import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  base64Pcm16ToFloat32,
  buildRoleplayPartnerSystemPrompt,
  buildRoleplayScenarioFromSpeaking,
  computeRoleplaySessionSummary,
  computeVadTurnAction,
  evaluateTargetExpressionCoverage,
  extractStreamingEnglishReply,
  float32PcmToBase64,
  normalizeRoleplayEvaluation,
  OPEN_ROLEPLAY_SCENARIOS,
  parseSseEventBlock,
  splitRoleplayReplyAndTranslation,
} from './speakingRoleplay.ts';
import type { SpeakingScenario } from '../types/learning.ts';

describe('speakingRoleplay pure helpers', () => {
  it('provides curated middle-school scenarios and converts SpeakingScenario cleanly', () => {
    assert.ok(OPEN_ROLEPLAY_SCENARIOS.length >= 6);

    const mockScenario: SpeakingScenario = {
      id: 'unit-1-speak',
      unitId: '7a-unit-1',
      bookId: '7a',
      title: '开学自我介绍',
      titleEn: 'First Day Greeting',
      source: '教材原文',
      descriptionZh: '练习打招呼与自我介绍。',
      keyWords: ['name', 'class'],
      usefulExpressions: [{ en: 'Nice to meet you.', zh: '很高兴认识你。' }],
      dialogue: [
        { role: 'A', name: 'Emma', en: 'Hello! What is your name?', zh: '你好！你叫什么名字？' },
        { role: 'B', name: 'Teng Fei', en: 'My name is Teng Fei.', zh: '我叫腾飞。' },
      ],
    };

    const preset = buildRoleplayScenarioFromSpeaking(mockScenario);
    assert.equal(preset.id, 'scenario-unit-1-speak');
    assert.equal(preset.aiRoleName, 'Emma');
    assert.equal(preset.openingLineEn, 'Hello! What is your name?');
    assert.deepEqual(preset.targetExpressions, ['Nice to meet you.']);
    assert.ok(preset.starterPromptsEn.includes('My name is Teng Fei.'));
  });

  it('extracts streaming English reply chunks without leaking partial [ZH] markers', () => {
    assert.equal(extractStreamingEnglishReply('Sure! How can I help [Z'), 'Sure! How can I help');
    assert.equal(extractStreamingEnglishReply('Sure! How can I help [ZH'), 'Sure! How can I help');
    assert.equal(
      extractStreamingEnglishReply('Sure! How can I help?\n[ZH]当然！我能帮你什么？'),
      'Sure! How can I help?',
    );

    const split = splitRoleplayReplyAndTranslation(
      'Sure! How can I help?\n[ZH]当然！我能帮你什么？',
    );
    assert.equal(split.textEn, 'Sure! How can I help?');
    assert.equal(split.textZh, '当然！我能帮你什么？');
  });

  it('parses SSE event blocks accurately across JSON payloads', () => {
    const block1 = 'event: reply_delta\ndata: {"delta":"Hello "}';
    assert.deepEqual(parseSseEventBlock(block1), {
      event: 'reply_delta',
      data: { delta: 'Hello ' },
    });

    const block2 = 'event: eval_done\ndata: {"overallScore":88}';
    assert.deepEqual(parseSseEventBlock(block2), {
      event: 'eval_done',
      data: { overallScore: 88 },
    });

    assert.equal(parseSseEventBlock(': keepalive'), null);
  });

  it('normalizes evaluation JSON bounds, issue categories, and safe defaults', () => {
    const res = normalizeRoleplayEvaluation(
      {
        overallScore: 120,
        dimensions: { grammar: -5, vocabulary: 87.4, fluency: 92, relevance: 95 },
        correctedSentence: 'I went to the park yesterday.',
        nativeUpgradeEn: 'I hung out at the park yesterday afternoon.',
        issues: [
          {
            original: 'I go to park',
            corrected: 'I went to the park',
            category: 'tense',
            explanationZh: '昨天发生的动作应使用一般过去时 went，并加定冠词 the。',
          },
          {
            original: 'foo',
            corrected: 'bar',
            category: 'unknown_cat',
            explanationZh: '测试分类回落。',
          },
        ],
        praiseZh: '句意清晰！',
        nextHintEn: 'What did you do there?',
        nextHintZh: '继续问对方在公园做了什么。',
      },
      'I go to park yesterday.',
      'Gemini 4 Hydrogen',
    );

    assert.equal(res.overallScore, 100);
    assert.equal(res.dimensions.grammar, 0);
    assert.equal(res.dimensions.vocabulary, 87);
    assert.equal(res.issues.length, 2);
    assert.equal(res.issues[0].category, 'tense');
    assert.equal(res.issues[1].category, 'expression');
  });

  it('round-trips Float32 PCM audio to 16-bit LE base64 and back accurately', () => {
    const input = new Float32Array([0, 0.5, -0.5, 0.99, -0.99]);
    const b64 = float32PcmToBase64(input);
    const decoded = base64Pcm16ToFloat32(b64);
    assert.equal(decoded.length, input.length);
    for (let i = 0; i < input.length; i++) {
      assert.ok(Math.abs(decoded[i] - input[i]) < 0.001);
    }
  });

  it('builds roleplay system instruction containing role and [ZH] format guidance', () => {
    const sys = buildRoleplayPartnerSystemPrompt({
      scenarioTitle: '校园食堂点餐',
      scenarioTitleEn: 'School Café',
      aiRoleName: 'Ms. Green',
      aiRoleDesc: 'Friendly staff',
      userRoleName: 'Student',
      targetExpressions: ['Could I have...?'],
    });
    assert.ok(sys.includes('Ms. Green'));
    assert.ok(sys.includes('[ZH]'));
    assert.ok(sys.includes('Could I have...?'));
  });

  it('tracks target expression coverage and aggregates session error-correction metrics', () => {
    const evalA = normalizeRoleplayEvaluation(
      {
        overallScore: 80,
        dimensions: { grammar: 78, vocabulary: 82, fluency: 80, relevance: 84 },
        issues: [{ original: 'a apple', corrected: 'an apple', category: 'grammar', explanationZh: '元音前用 an' }],
      },
      'Could I have a apple?',
    );
    const evalB = normalizeRoleplayEvaluation(
      {
        overallScore: 92,
        dimensions: { grammar: 90, vocabulary: 92, fluency: 94, relevance: 92 },
        issues: [],
      },
      'How much is the beef noodles?',
    );
    const msgs = [
      { role: 'ai' as const, textEn: 'Welcome!' },
      { role: 'user' as const, textEn: 'Could I have an apple?', evaluation: evalA },
      { role: 'user' as const, textEn: 'How much is the beef noodles?', evaluation: evalB },
    ];

    const cov = evaluateTargetExpressionCoverage(msgs, [
      'Could I have...?',
      'How much is...?',
      'I prefer...',
    ]);
    assert.equal(cov.totalCount, 3);
    assert.equal(cov.usedCount, 2);
    assert.equal(cov.completionPct, 67);
    assert.equal(cov.items[0].matched, true);
    assert.equal(cov.items[2].matched, false);

    const summary = computeRoleplaySessionSummary(msgs);
    assert.equal(summary.turnCount, 2);
    assert.equal(summary.evaluatedCount, 2);
    assert.equal(summary.avgOverallScore, 86);
    assert.equal(summary.totalIssuesCount, 1);
  });

  it('transitions VAD hands-free mic state cleanly from speech onset to silence commit', () => {
    let state = { speechStartedAt: null as number | null, lastSpeechAt: null as number | null, hasSpeech: false };

    const idleStep = computeVadTurnAction({ state, rmsLevel: 0.01, nowMs: 100 });
    assert.equal(idleStep.action, 'listening');
    state = idleStep.nextState;

    const startStep = computeVadTurnAction({ state, rmsLevel: 0.12, nowMs: 500 });
    assert.equal(startStep.action, 'speech_active');
    state = startStep.nextState;

    const midStep = computeVadTurnAction({ state, rmsLevel: 0.09, nowMs: 1100 });
    assert.equal(midStep.action, 'speech_active');
    state = midStep.nextState;

    const shortSilence = computeVadTurnAction({ state, rmsLevel: 0.01, nowMs: 1600 });
    assert.equal(shortSilence.action, 'speech_active');
    state = shortSilence.nextState;

    const commitStep = computeVadTurnAction({ state, rmsLevel: 0.01, nowMs: 2550 });
    assert.equal(commitStep.action, 'commit_utterance');
    assert.equal(commitStep.nextState.hasSpeech, false);
  });
});
