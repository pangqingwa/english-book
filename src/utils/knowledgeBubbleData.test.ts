import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKnowledgeBubbleDataset,
  computeBubblePackValue,
  resolveTargetPracticeSection,
} from './knowledgeBubbleData';
import {
  defaultKnowledgeMasteryEngine,
  type KnowledgeMasteryRecord,
  type KnowledgePointDescriptor,
} from '../engine/knowledgeMastery';

const NOW = new Date('2026-12-01T12:00:00Z').getTime();

const SAMPLE_CATALOG: KnowledgePointDescriptor[] = [
  { id: 'kp-gram-1', label: '现在完成时', domain: 'grammar', unitId: 'g8b-u1' },
  { id: 'kp-read-1', label: '细节理解与推断', domain: 'reading' },
  { id: 'kp-listen-1', label: '主旨大意听力', domain: 'listening' },
  { id: 'kp-pron-1', label: '长短元音辨析', domain: 'pronunciation' },
  { id: 'kp-zk-1', label: '宾语从句语序', domain: 'zhongkao' },
];

function makeRecord(
  knowledgeId: string,
  signals: Array<{ isCorrect: boolean; scoreRatio?: number; hintUsed?: boolean }>,
): KnowledgeMasteryRecord {
  let rec: KnowledgeMasteryRecord | undefined;
  signals.forEach((sig, i) => {
    rec = defaultKnowledgeMasteryEngine.evaluateSignal(rec, {
      knowledgeId,
      isCorrect: sig.isCorrect,
      scoreRatio: sig.scoreRatio ?? (sig.isCorrect ? 1 : 0),
      hintUsed: sig.hintUsed,
      timestamp: NOW - (signals.length - i) * 3600_000,
    });
  });
  return rec!;
}

test('computeBubblePackValue increases strictly with proficiency', () => {
  const v60 = computeBubblePackValue(60);
  const v80 = computeBubblePackValue(80);
  const v90 = computeBubblePackValue(90);
  const v100 = computeBubblePackValue(100);
  assert.ok(v60 < v80 && v80 < v90 && v90 < v100);
});

test('resolveTargetPracticeSection maps domains to matching practice modules', () => {
  assert.equal(resolveTargetPracticeSection('grammar'), 'grammar');
  assert.equal(resolveTargetPracticeSection('vocabulary'), 'vocabulary');
  assert.equal(resolveTargetPracticeSection('reading'), 'reading');
  assert.equal(resolveTargetPracticeSection('listening'), 'listening');
  assert.equal(resolveTargetPracticeSection('pronunciation'), 'pronunciation');
  assert.equal(resolveTargetPracticeSection('zhongkao'), 'zhongkao');
  assert.equal(resolveTargetPracticeSection('unknown_domain'), 'quiz');
});

test('buildKnowledgeBubbleDataset defaults to mastered knowledge points sorted by proficiency', () => {
  const mastery: Record<string, KnowledgeMasteryRecord> = {
    'kp-gram-1': makeRecord('kp-gram-1', [
      { isCorrect: true },
      { isCorrect: true },
      { isCorrect: true },
    ]),
    'kp-read-1': makeRecord('kp-read-1', [{ isCorrect: true }]),
    'kp-listen-1': makeRecord('kp-listen-1', [{ isCorrect: false }]),
    'kp-zk-1': makeRecord('kp-zk-1', [{ isCorrect: true }, { isCorrect: true }]),
  };

  const masteredOnly = buildKnowledgeBubbleDataset({
    knowledgeMastery: mastery,
    catalog: SAMPLE_CATALOG,
    scope: 'mastered',
    now: NOW,
  });

  // kp-listen-1 is not_mastered so excluded in mastered scope
  assert.equal(masteredOnly.nodes.some((n) => n.id === 'kp-listen-1'), false);
  assert.equal(masteredOnly.masteredTotalCount, masteredOnly.nodes.length);
  assert.equal(masteredOnly.evaluatedTotalCount, 4);
  assert.ok(masteredOnly.nodes.length >= 2);

  // Sorted descending by proficiency, packValue tracks proficiency monotonically
  for (let i = 1; i < masteredOnly.nodes.length; i++) {
    assert.ok(masteredOnly.nodes[i - 1].proficiency >= masteredOnly.nodes[i].proficiency);
    assert.ok(masteredOnly.nodes[i - 1].packValue >= masteredOnly.nodes[i].packValue);
  }

  // Target sections wired accurately
  const gramNode = masteredOnly.nodes.find((n) => n.id === 'kp-gram-1');
  const zkNode = masteredOnly.nodes.find((n) => n.id === 'kp-zk-1');
  assert.equal(gramNode?.targetSection, 'grammar');
  assert.equal(zkNode?.targetSection, 'zhongkao');
});

test('buildKnowledgeBubbleDataset supports all_evaluated scope, domain filtering, and vocab summary', () => {
  const mastery: Record<string, KnowledgeMasteryRecord> = {
    'kp-gram-1': makeRecord('kp-gram-1', [{ isCorrect: true }, { isCorrect: true }]),
    'kp-listen-1': makeRecord('kp-listen-1', [{ isCorrect: false }]),
  };

  const allEval = buildKnowledgeBubbleDataset({
    knowledgeMastery: mastery,
    catalog: SAMPLE_CATALOG,
    vocabProgress: {
      w1: {
        wordId: 'w1',
        firstLearnedAt: NOW - 86400_000 * 5,
        lastReviewedAt: NOW,
        nextReviewAt: NOW + 86400_000 * 7,
        intervalDays: 7,
        reviewCount: 4,
        correctCount: 4,
        wrongCount: 0,
        masteryLevel: 5,
        masteredAt: NOW,
        isFavorite: false,
        isHardWord: false,
      },
    },
    scope: 'all_evaluated',
    now: NOW,
  });

  assert.equal(allEval.nodes.some((n) => n.id === 'kp-listen-1'), true);
  assert.equal(allEval.nodes.some((n) => n.id === 'vocab-mastered-summary'), true);

  const grammarOnly = buildKnowledgeBubbleDataset({
    knowledgeMastery: mastery,
    catalog: SAMPLE_CATALOG,
    scope: 'mastered',
    domainFilter: 'grammar',
    now: NOW,
  });
  assert.equal(grammarOnly.nodes.length, 1);
  assert.equal(grammarOnly.nodes[0].id, 'kp-gram-1');
});

test('buildKnowledgePointDetail resolves related key textbook units and exam point explanations', async () => {
  const { getBaseBundle } = await import('./curriculumData');
  const { buildKnowledgePointDetail } = await import('./knowledgeBubbleData');
  const bundle = getBaseBundle();

  // Case 1: Grammar knowledge point with direct unit & GrammarPoint explanation
  const gramPoint = bundle.grammar[0];
  const mastery: Record<string, KnowledgeMasteryRecord> = {
    [gramPoint.id]: makeRecord(gramPoint.id, [{ isCorrect: false }]),
    'rd-7a-u1': makeRecord('rd-7a-u1', [{ isCorrect: false }]),
  };
  const dataset = buildKnowledgeBubbleDataset({
    knowledgeMastery: mastery,
    catalog: [
      {
        id: gramPoint.id,
        label: gramPoint.title,
        domain: 'grammar',
        bookId: gramPoint.bookId,
        unitId: gramPoint.unitId,
      },
      {
        id: 'rd-7a-u1',
        label: '阅读细节理解',
        domain: 'reading',
        bookId: '7a',
        unitId: '7a-unit-1',
      },
    ],
    scope: 'all_evaluated',
    now: NOW,
  });

  const gramNode = dataset.nodes.find((n) => n.id === gramPoint.id)!;
  assert.equal(gramNode.status, 'not_mastered');
  const gramDetail = buildKnowledgePointDetail({
    node: gramNode,
    books: bundle.books,
    units: bundle.units,
    grammar: bundle.grammar,
    questions: bundle.questions,
  });
  assert.ok(gramDetail.relatedUnits.length >= 1);
  assert.ok(gramDetail.summaryZh.length > 0);
  assert.ok(gramDetail.keyPoints.length >= 1);

  // Case 2: Reading knowledge point with direct unit and linked quiz questions
  const rdNode = dataset.nodes.find((n) => n.id === 'rd-7a-u1')!;
  const rdDetail = buildKnowledgePointDetail({
    node: rdNode,
    books: bundle.books,
    units: bundle.units,
    grammar: bundle.grammar,
    questions: bundle.questions,
    bundle,
  });
  assert.ok(rdDetail.relatedUnits.some((u) => u.unitId === '7a-unit-1'));
  assert.ok(rdDetail.relatedQuestionIds.length >= 1);
  assert.ok(rdDetail.summaryZh.length > 0);
});

test('matchKnowledgePointFromBundle matches associated units and grammar exam points purely from knowledgeId and bundle', async () => {
  const { getBaseBundle } = await import('./curriculumData');
  const { matchKnowledgePointFromBundle } = await import('./knowledgeBubbleData');
  const bundle = getBaseBundle();

  // Grammar knowledgeId
  const gp = bundle.grammar[0];
  const gpMatch = matchKnowledgePointFromBundle(gp.id, bundle);
  assert.equal(gpMatch.knowledgeId, gp.id);
  assert.ok(gpMatch.matchedGrammarPoints.some((item) => item.id === gp.id && item.isDirectMatch));
  assert.ok(gpMatch.relatedUnits.length >= 1);
  assert.ok(gpMatch.summaryZh.includes(gp.plainExplanation.slice(0, 8)));

  // Listening knowledgeId linked to a textbook unit
  const lsQ = bundle.questions.find((q) => q.module === 'listening')!;
  const lsMatch = matchKnowledgePointFromBundle(lsQ.knowledgeId, bundle);
  assert.ok(lsMatch.relatedUnits.length >= 1);
  assert.ok(lsMatch.relatedQuestionIds.includes(lsQ.id));
  assert.ok(lsMatch.summaryZh.length > 0);
});


