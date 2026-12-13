import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseZhongkao150Markdown } from './zhongkao150Parser';
import {
  gradeZhongkao150Passage,
  parseZhongkao150AnswersMarkdown,
} from './zhongkao150AnswerParser';

const QUESTION_MD_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/2027____________150______b3268b13.md',
);
const ANSWER_MD_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/2027____________150_________3a2fd640.md',
);

const questionMd = fs.readFileSync(QUESTION_MD_PATH, 'utf8');
const answerMd = fs.readFileSync(ANSWER_MD_PATH, 'utf8');
const dataset = parseZhongkao150Markdown(questionMd);
const answerKeys = parseZhongkao150AnswersMarkdown(answerMd, dataset.passages);

test('parses all 150 passage answer keys with non-empty 语篇解读', () => {
  assert.equal(Object.keys(answerKeys).length, 150);
  const missingPassages: string[] = [];
  const missingSummary: string[] = [];

  for (const p of dataset.passages) {
    const key = answerKeys[p.id];
    if (!key) {
      missingPassages.push(p.id);
      continue;
    }
    if (!key.summaryZh || key.summaryZh.length < 10) {
      missingSummary.push(p.id);
    }
  }

  assert.deepEqual(missingPassages, []);
  assert.deepEqual(missingSummary, []);
});

test('every single question across all 150 passages has an official answer and explanation', () => {
  const missingAnswers: string[] = [];
  const invalidChoiceLetters: string[] = [];
  const emptyExplanations: string[] = [];

  for (const p of dataset.passages) {
    const key = answerKeys[p.id];
    assert.ok(key, `Missing answer key for ${p.id}`);

    for (const q of p.questions) {
      const qa = key.answers[q.number];
      if (!qa || !qa.answer.trim()) {
        missingAnswers.push(`${p.id}#Q${q.number}`);
        continue;
      }

      if (!qa.explanationZh.trim()) {
        emptyExplanations.push(`${p.id}#Q${q.number}`);
      }

      if (q.answerMode === 'choice' && q.options.length > 0) {
        const validLetters = new Set(q.options.map((o) => o.key.toUpperCase()));
        if (!validLetters.has(qa.answer.toUpperCase())) {
          invalidChoiceLetters.push(
            `${p.id}#Q${q.number}: got "${qa.answer}", valid [${Array.from(validLetters).join(',')}]`,
          );
        }
      }
    }
  }

  assert.deepEqual(missingAnswers, [], `Missing answers: ${missingAnswers.join(', ')}`);
  assert.deepEqual(
    invalidChoiceLetters,
    [],
    `Invalid choice letters: ${invalidChoiceLetters.join('; ')}`,
  );
  assert.deepEqual(
    emptyExplanations,
    [],
    `Empty explanations: ${emptyExplanations.join(', ')}`,
  );

  // Verify every short_fill answer is a clean English word/phrase (no Chinese explanation leakage)
  const dirtyShortFills: string[] = [];
  for (const p of dataset.passages) {
    if (p.type !== 'short_fill') continue;
    const key = answerKeys[p.id];
    for (const q of p.questions) {
      const qa = key.answers[q.number];
      if (/[\u4e00-\u9fff“”《》]/.test(qa.answer) || qa.answer.length > 30) {
        dirtyShortFills.push(`${p.id}#Q${q.number}: "${qa.answer}"`);
      }
    }
  }
  assert.deepEqual(dirtyShortFills, [], `Dirty short fills: ${dirtyShortFills.join('; ')}`);
  assert.equal(answerKeys['zk150-t1-f'].answers[8].answer, 'was started');
  assert.equal(answerKeys['zk150-t6-f'].answers[1].answer, 'to');
  assert.equal(answerKeys['zk150-t15-f'].answers[6].answer, 'in');
});

test('repairs all OCR anomalies accurately (merged lines, page-break bleeds, typos, open QA)', () => {
  assert.equal(answerKeys['zk150-t1-c'].answers[4].answer, 'D');
  assert.equal(answerKeys['zk150-t1-f'].answers[6].answer, 'lessons');
  assert.equal(answerKeys['zk150-t3-a'].answers[2].answer, 'B');
  assert.equal(answerKeys['zk150-t3-a'].answers[3].answer, 'C');
  assert.equal(answerKeys['zk150-t5-c'].answers[4].answer, 'D');
  assert.equal(answerKeys['zk150-t7-f'].answers[7].answer, 'In');
  assert.equal(answerKeys['zk150-t9-a'].answers[1].answer, 'A');
  assert.equal(answerKeys['zk150-t9-f'].answers[1].answer, 'traditional');
  assert.equal(answerKeys['zk150-t12-a'].answers[10].answer, 'B');
  assert.equal(answerKeys['zk150-t12-a'].answers[11].answer, 'D');
  assert.equal(answerKeys['zk150-t12-f'].answers[3].answer, 'called');
  assert.equal(answerKeys['zk150-t12-f'].answers[4].answer, 'thinner');
  assert.equal(answerKeys['zk150-t13-a'].answers[15].answer, 'C');
  assert.equal(answerKeys['zk150-t13-f'].answers[4].answer, 'lonely');
  assert.equal(answerKeys['zk150-t15-c'].answers[4].answer, 'A');
  assert.equal(answerKeys['zk150-t18-a'].answers[9].answer, 'C');
  assert.equal(answerKeys['zk150-t19-f'].answers[2].answer, 'called');
  assert.equal(answerKeys['zk150-t22-a'].answers[5].answer, 'C');
  assert.equal(answerKeys['zk150-t22-c'].answers[1].answer, 'C');
  assert.equal(answerKeys['zk150-t24-b'].answers[3].answer, 'C');

  // TEST 12 E Q2 starts with "**A** scientist..." — must remain open-ended sentence, NOT letter A
  const t12eQ2 = answerKeys['zk150-t12-e'].answers[2];
  assert.equal(t12eQ2.isOpenEnded, true);
  assert.match(t12eQ2.answer, /^A scientist named Kim Mishra/);
});

test('grades cloze, short-fill with slash alternatives, and open-ended self-check accurately', () => {
  // 1. Cloze grading (TEST 1 A)
  const t1a = dataset.passages.find((p) => p.id === 'zk150-t1-a')!;
  const t1aKey = answerKeys['zk150-t1-a'];
  const clozeUserAnswers: Record<number, string> = {};
  for (const q of t1a.questions) {
    clozeUserAnswers[q.number] =
      q.number <= 8 ? t1aKey.answers[q.number].answer : 'Z';
  }
  const clozeReport = gradeZhongkao150Passage(t1a, t1aKey, clozeUserAnswers);
  assert.equal(clozeReport.gradableCount, t1a.questions.length);
  assert.equal(clozeReport.correctCount, 8);
  assert.equal(clozeReport.wrongCount, t1a.questions.length - 8);
  assert.equal(clozeReport.accuracyPct, Math.round((8 / t1a.questions.length) * 100));

  // 2. Table-fill with slash alternatives (TEST 19 E Q1: started/appeared)
  const t19e = dataset.passages.find((p) => p.id === 'zk150-t19-e')!;
  const t19eKey = answerKeys['zk150-t19-e'];
  const reportStart = gradeZhongkao150Passage(t19e, t19eKey, { 1: 'Started', 2: 'different' });
  const reportAppear = gradeZhongkao150Passage(t19e, t19eKey, { 1: 'appeared', 2: 'wrong' });
  assert.equal(reportStart.items[0].status, 'correct');
  assert.equal(reportStart.items[1].status, 'correct');
  assert.equal(reportAppear.items[0].status, 'correct');
  assert.equal(reportAppear.items[1].status, 'wrong');

  // 3. Open-ended Q&A (TEST 23 E) marked as self_check
  const t23e = dataset.passages.find((p) => p.id === 'zk150-t23-e')!;
  const t23eReport = gradeZhongkao150Passage(t23e, answerKeys['zk150-t23-e'], {
    1: 'Because they see the results quickly.',
  });
  assert.equal(t23eReport.items[0].status, 'self_check');
  assert.ok(t23eReport.items[0].officialAnswer.length > 0);
  assert.ok(t23eReport.items[0].explanationZh.length > 0);
});
