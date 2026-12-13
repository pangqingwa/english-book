import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getBaseBundle } from './curriculumData';
import { parseZhongkao150Markdown } from './zhongkao150Parser';
import { parseZhongkao150AnswersMarkdown } from './zhongkao150AnswerParser';
import {
  composeZhongkaoMockExam,
  formatCountdownSeconds,
  getTimerUrgencyLevel,
  gradeZhongkaoMockExam,
} from './zhongkaoMockExam';

const bundle = getBaseBundle();
const questionsMd = fs.readFileSync('src/data/zhongkao150/questions.md', 'utf8');
const answersMd = fs.readFileSync('src/data/zhongkao150/answers.md', 'utf8');
const dataset150 = parseZhongkao150Markdown(questionsMd);
const answerKeys150 = parseZhongkao150AnswersMarkdown(answersMd, dataset150.passages);

test('composeZhongkaoMockExam combines random unique grammar, cloze, and reading items', () => {
  const paper = composeZhongkaoMockExam({
    questions: bundle.questions,
    passages150: dataset150.passages,
    answerKeys150,
    config: {
      presetId: 'standard',
      title: '标准全真模拟卷',
      grammarCount: 8,
      clozeCount: 1,
      readingCount: 2,
      timeLimitMin: 35,
      difficultyMode: 'all',
    },
    seed: 202701,
    now: 1700000000000,
  });

  assert.equal(paper.grammarQuestions.length, 8);
  assert.equal(paper.clozeEntries.length, 1);
  assert.equal(paper.readingEntries.length, 2);
  assert.ok(paper.clozeEntries[0].passage.type === 'cloze');
  assert.ok(paper.readingEntries.every((r) => r.passage.type === 'reading'));

  const grammarIds = new Set(paper.grammarQuestions.map((q) => q.id));
  assert.equal(grammarIds.size, 8);
  const readingIds = new Set(paper.readingEntries.map((r) => r.passage.id));
  assert.equal(readingIds.size, 2);

  // Different seeds yield different random papers
  const paper2 = composeZhongkaoMockExam({
    questions: bundle.questions,
    passages150: dataset150.passages,
    answerKeys150,
    config: {
      presetId: 'standard',
      title: '标准全真模拟卷',
      grammarCount: 8,
      clozeCount: 1,
      readingCount: 2,
      timeLimitMin: 35,
      difficultyMode: 'all',
    },
    seed: 999999,
    now: 1700000005000,
  });

  assert.notEqual(
    paper.grammarQuestions.map((q) => q.id).join(','),
    paper2.grammarQuestions.map((q) => q.id).join(','),
  );
});

test('composeZhongkaoMockExam respects sprint difficulty preference when available', () => {
  const paper = composeZhongkaoMockExam({
    questions: bundle.questions,
    passages150: dataset150.passages,
    answerKeys150,
    config: {
      presetId: 'sprint',
      title: '中考冲刺大卷',
      grammarCount: 10,
      clozeCount: 1,
      readingCount: 2,
      timeLimitMin: 55,
      difficultyMode: 'sprint',
    },
    seed: 12345,
  });

  assert.ok(paper.grammarQuestions.every((q) => q.difficulty >= 2));
  assert.ok(
    paper.clozeEntries.every(
      (e) => e.passage.partId === 'sprint' || e.passage.partId === 'exam',
    ),
  );
  assert.ok(
    paper.readingEntries.every(
      (e) => e.passage.partId === 'sprint' || e.passage.partId === 'exam',
    ),
  );
});

test('gradeZhongkaoMockExam scores all 3 sections accurately and produces wrongGrammarItems + QuizAttemptRecord', () => {
  const paper = composeZhongkaoMockExam({
    questions: bundle.questions,
    passages150: dataset150.passages,
    answerKeys150,
    config: {
      presetId: 'quick',
      title: '快速热身卷',
      grammarCount: 4,
      clozeCount: 1,
      readingCount: 1,
      timeLimitMin: 15,
      difficultyMode: 'all',
    },
    seed: 4242,
    now: 1700000100000,
  });

  // Answer first 2 grammar questions right, 3rd wrong, 4th blank
  const grammarAnswers: Record<string, string> = {};
  paper.grammarQuestions.forEach((q, idx) => {
    if (idx < 2) {
      grammarAnswers[q.id] = Array.isArray(q.correctAnswer)
        ? q.correctAnswer[0]
        : q.correctAnswer;
    } else if (idx === 2) {
      grammarAnswers[q.id] = '__definitely_wrong__';
    }
  });

  // Answer all cloze blanks correctly
  const passageAnswers: Record<string, Record<number, string>> = {};
  for (const entry of paper.clozeEntries) {
    const ansMap: Record<number, string> = {};
    for (const q of entry.passage.questions) {
      ansMap[q.number] = entry.answerKey?.answers[q.number]?.answer ?? '';
    }
    passageAnswers[entry.passage.id] = ansMap;
  }

  // Answer reading first question right, rest wrong
  for (const entry of paper.readingEntries) {
    const ansMap: Record<number, string> = {};
    entry.passage.questions.forEach((q, idx) => {
      const official = entry.answerKey?.answers[q.number]?.answer ?? 'A';
      ansMap[q.number] = idx === 0 ? official : official === 'A' ? 'B' : 'A';
    });
    passageAnswers[entry.passage.id] = ansMap;
  }

  const report = gradeZhongkaoMockExam({
    paper,
    grammarAnswers,
    passageAnswers,
    elapsedSec: 600,
    timedOut: false,
    submittedAt: 1700000700000,
  });

  assert.equal(report.sections.grammar.correctCount, 2);
  assert.equal(report.sections.grammar.totalCount, 4);
  assert.equal(report.sections.grammar.accuracyPct, 50);

  const clozeQCount = paper.clozeEntries[0].passage.questions.length;
  assert.equal(report.sections.cloze.correctCount, clozeQCount);
  assert.equal(report.sections.cloze.accuracyPct, 100);

  const readingQCount = paper.readingEntries[0].passage.questions.length;
  assert.equal(report.sections.reading.correctCount, 1);
  assert.equal(report.sections.reading.totalCount, readingQCount);

  assert.equal(report.wrongGrammarItems.length, 2);
  assert.equal(report.quizAttempt.mode, 'mock');
  assert.equal(report.quizAttempt.correctCount, 2 + clozeQCount + 1);
  assert.equal(report.quizAttempt.totalCount, 4 + clozeQCount + readingQCount);
});

test('countdown formatting and urgency thresholds behave correctly', () => {
  assert.equal(formatCountdownSeconds(905), '15:05');
  assert.equal(formatCountdownSeconds(0), '00:00');
  assert.equal(formatCountdownSeconds(-10), '00:00');

  assert.equal(getTimerUrgencyLevel(800, 900), 'normal');
  assert.equal(getTimerUrgencyLevel(180, 900), 'warning');
  assert.equal(getTimerUrgencyLevel(45, 900), 'critical');
});
