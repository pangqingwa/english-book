import test from 'node:test';
import assert from 'node:assert/strict';
import { getBaseBundle } from './curriculumData';
import {
  extractContextContentFromQuestion,
  extractPlayablePronunciationItems,
  resolveQuizQuestionMaterial,
} from './quizMaterialResolver';
import type { SingleChoiceExercise } from '../core/practice/types';

const bundle = getBaseBundle();
const sources = {
  readings: bundle.readings,
  listenings: bundle.listenings,
  phonemes: bundle.phonemes,
  speechFlow: bundle.speechFlow,
  books: bundle.books,
  units: bundle.units,
  grammar: bundle.grammar,
};

test('every reading quiz question resolves to its linked ReadingArticle with non-empty sentences', () => {
  const readingQuestions = bundle.questions.filter((q) => q.module === 'reading');
  assert.ok(readingQuestions.length > 0);
  for (const q of readingQuestions) {
    const resolved = resolveQuizQuestionMaterial(q, sources);
    assert.equal(resolved.kind, 'reading', `Expected reading material for ${q.id}`);
    assert.ok(resolved.reading && resolved.reading.sentences.length > 0);
  }
});

test('every listening quiz question resolves to its linked ListeningExercise with non-empty scriptLines', () => {
  const listeningQuestions = bundle.questions.filter((q) => q.module === 'listening');
  assert.ok(listeningQuestions.length > 0);
  for (const q of listeningQuestions) {
    const resolved = resolveQuizQuestionMaterial(q, sources);
    assert.equal(resolved.kind, 'listening', `Expected listening material for ${q.id}`);
    assert.ok(resolved.listening && resolved.listening.scriptLines.length > 0);
  }
});

test('every pronunciation quiz question resolves to phoneme/speechFlow reference and playable English items', () => {
  const pronQuestions = bundle.questions.filter((q) => q.module === 'pronunciation');
  assert.ok(pronQuestions.length > 0);
  for (const q of pronQuestions) {
    const resolved = resolveQuizQuestionMaterial(q, sources);
    assert.equal(resolved.kind, 'pronunciation', `Expected pronunciation material for ${q.id}`);
    assert.ok(resolved.pronunciation);
    assert.ok(
      resolved.pronunciation.playableItems.length > 0,
      `Expected playable items for ${q.id}`,
    );
    assert.ok(
      resolved.pronunciation.phoneme || resolved.pronunciation.speechFlow,
      `Expected phoneme or speechFlow reference for ${q.id}`,
    );
  }
});

test('extractPlayablePronunciationItems cleans bracketed phonetic highlights and extracts quoted sentences', () => {
  const q1 = bundle.questions.find((q) => q.id === 'q-pron-1')!;
  const items1 = extractPlayablePronunciationItems(q1);
  assert.ok(items1.some((i) => i.speakText === 'sheep'));
  assert.ok(items1.some((i) => i.speakText === 'eat'));

  const q3 = bundle.questions.find((q) => q.id === 'q-pron-3')!;
  const items3 = extractPlayablePronunciationItems(q3);
  assert.ok(items3.some((i) => i.speakText === 'Do you like tea or coffee?'));
});

test('getBaseBundle injects question.context directly so ContextContent reads without fallback sources', () => {
  const readingQ = bundle.questions.find((q) => q.module === 'reading')!;
  const rdCtx = extractContextContentFromQuestion(readingQ);
  assert.equal(rdCtx.hasContent, true);
  assert.ok(rdCtx.reading && rdCtx.reading.sentences.length > 0);

  const listeningQ = bundle.questions.find((q) => q.module === 'listening')!;
  const lsCtx = extractContextContentFromQuestion(listeningQ);
  assert.equal(lsCtx.hasContent, true);
  assert.ok(lsCtx.listening && lsCtx.listening.scriptLines.length > 0);

  const pronQ = bundle.questions.find((q) => q.module === 'pronunciation')!;
  const prCtx = extractContextContentFromQuestion(pronQ);
  assert.equal(prCtx.hasContent, true);
  assert.ok(prCtx.pronunciation && prCtx.pronunciation.playableItems.length > 0);

  const grammarQ = bundle.questions.find((q) => q.module === 'grammar')!;
  const grCtx = extractContextContentFromQuestion(grammarQ);
  assert.equal(grCtx.hasContent, true);
  assert.ok(grCtx.background && grCtx.background.text.length > 0);
});

test('extractContextContentFromQuestion supports CorePracticeEngine BaseExercise inline fields', () => {
  const exercise: SingleChoiceExercise = {
    id: 'ex-inline-1',
    kind: 'single_choice',
    moduleId: 'listening',
    difficulty: 'basic',
    points: 10,
    knowledgeId: 'kp-test',
    knowledgeLabel: '日常对话理解',
    tags: ['听力'],
    prompt: 'Where will the speakers meet?',
    listeningScript: 'Boy: Shall we meet at the school gate?\nGirl: Sure, see you at 4 p.m.',
    contextBackground: '两人在放学前约定见面地点。',
    options: [
      { key: 'A', label: 'At the school gate' },
      { key: 'B', label: 'In the library' },
    ],
    correctOptionKey: 'A',
    explanationZh: '男生提议在 school gate 见面，女生表示同意。',
  };

  const ctx = extractContextContentFromQuestion(exercise);
  assert.equal(ctx.hasContent, true);
  assert.equal(ctx.listening?.scriptLines.length, 2);
  assert.equal(ctx.listening?.scriptLines[0].speaker, 'Boy');
  assert.equal(ctx.background?.text, '两人在放学前约定见面地点。');
});

