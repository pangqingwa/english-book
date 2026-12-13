import test from 'node:test';
import assert from 'node:assert/strict';
import { ZHONGKAO_LISTENINGS, ZHONGKAO_LISTENING_QUESTIONS } from '../data/zhongkaoListenings';
import {
  buildListeningMockPaper,
  estimateListeningPartDurationMs,
  formatMockClock,
  getListeningTimerUrgency,
  gradeListeningMockExam,
  parseListeningMockDraft,
  serializeListeningMockDraft,
  type ListeningMockDraft,
} from './listeningMockExam';

test('buildListeningMockPaper assembles balanced ordered parts with sequential numbering', () => {
  const paper = buildListeningMockPaper(ZHONGKAO_LISTENINGS, ZHONGKAO_LISTENING_QUESTIONS, {
    presetId: 'standard',
    scope: 'zhongkao_all',
    seed: 20261210,
  });

  assert.equal(paper.parts.length, 5);
  assert.equal(paper.timeLimitMin, 15);
  assert.equal(paper.defaultRepeats, 2);
  assert.ok(paper.totalQuestions >= 15);
  assert.equal(paper.slots.length, paper.totalQuestions);

  // Verify 1..N sequential numbering and non-duplicate listening IDs
  const seenListeningIds = new Set<string>();
  paper.slots.forEach((slot, idx) => {
    assert.equal(slot.globalNumber, idx + 1);
  });
  for (const part of paper.parts) {
    assert.ok(!seenListeningIds.has(part.listening.id));
    seenListeningIds.add(part.listening.id);
    assert.ok(part.startNumber <= part.endNumber);
  }
});

test('gradeListeningMockExam computes section accuracy, unanswered counts, and labels', () => {
  const paper = buildListeningMockPaper(ZHONGKAO_LISTENINGS, ZHONGKAO_LISTENING_QUESTIONS, {
    presetId: 'quick',
    scope: 'zhongkao_all',
    seed: 42,
  });

  const answers: Record<string, string> = {};
  // Answer first two correctly, third wrong, leave rest blank
  paper.slots.forEach((slot, idx) => {
    const expected = Array.isArray(slot.question.correctAnswer)
      ? slot.question.correctAnswer[0]
      : slot.question.correctAnswer;
    if (idx < 2) {
      answers[slot.question.id] = expected;
    } else if (idx === 2) {
      answers[slot.question.id] = '__WRONG_OPT__';
    }
  });

  const report = gradeListeningMockExam(paper, answers, 145, false);
  assert.equal(report.correctCount, 2);
  assert.equal(report.totalCount, paper.totalQuestions);
  assert.equal(report.unansweredCount, paper.totalQuestions - 3);
  assert.equal(report.timedOut, false);
  assert.equal(report.elapsedSec, 145);
  assert.ok(report.typeSummaries.length >= 1);
  const summedTotals = report.typeSummaries.reduce((acc, s) => acc + s.totalCount, 0);
  assert.equal(summedTotals, paper.totalQuestions);
});

test('draft serialization round-trips answers, flags, current part, and remaining timer safely', () => {
  const paper = buildListeningMockPaper(ZHONGKAO_LISTENINGS, ZHONGKAO_LISTENING_QUESTIONS, {
    presetId: 'quick',
    scope: 'zhongkao_all',
    seed: 777,
  });

  const firstQ = paper.slots[0].question.id;
  const secondQ = paper.slots[1].question.id;
  const draft: ListeningMockDraft = {
    version: 1,
    savedAt: 1700000000000,
    paper,
    answers: { [firstQ]: 'A. Test option' },
    flaggedIds: { [secondQ]: true },
    currentPartIndex: 1,
    remainingSec: 390,
    elapsedSec: 90,
    repeatCount: 2,
    speechRate: 0.95,
    autoAdvancePart: true,
  };

  const json = serializeListeningMockDraft(draft);
  const restored = parseListeningMockDraft(json);
  assert.ok(restored);
  assert.equal(restored.paper.id, paper.id);
  assert.equal(restored.answers[firstQ], 'A. Test option');
  assert.equal(restored.flaggedIds[secondQ], true);
  assert.equal(restored.currentPartIndex, 1);
  assert.equal(restored.remainingSec, 390);
  assert.equal(parseListeningMockDraft('{broken-json'), null);
});

test('clock formatting, urgency levels, and speech duration estimation stay bounded', () => {
  assert.equal(formatMockClock(900), '15:00');
  assert.equal(formatMockClock(65), '01:05');
  assert.equal(formatMockClock(-5), '00:00');

  assert.equal(getListeningTimerUrgency(600, 900), 'normal');
  assert.equal(getListeningTimerUrgency(150, 900), 'warning');
  assert.equal(getListeningTimerUrgency(45, 900), 'critical');

  const ms = estimateListeningPartDurationMs(ZHONGKAO_LISTENINGS[0], 0.95);
  assert.ok(ms >= 2500 && ms <= 45000);
});
