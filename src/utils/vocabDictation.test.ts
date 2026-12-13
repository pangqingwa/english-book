import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDictationQueue,
  diffDictationLetters,
  estimateSpeechDurationMs,
  evaluateDictationAnswer,
  formatSpokenLetterSpelling,
  normalizeDictationWord,
  summarizeDictationSession,
} from './vocabDictation';

test('normalizeDictationWord & evaluateDictationAnswer grade spelling cleanly', () => {
  assert.equal(normalizeDictationWord('  HeLLo ’s  '), "hello 's");

  const ok = evaluateDictationAnswer('  Environment ', 'environment');
  assert.equal(ok.isCorrect, true);
  assert.equal(ok.matchedPrefixChars, 11);
  assert.ok(ok.letterDiff.every((d) => d.status === 'match'));

  const partial = evaluateDictationAnswer('enviroment', 'environment');
  assert.equal(partial.isCorrect, false);
  assert.equal(partial.matchedPrefixChars, 6);
  assert.ok(partial.letterDiff.some((d) => d.status === 'missing' && d.targetChar === 'n'));
});

test('diffDictationLetters accurately detects wrong, missing, and extra characters', () => {
  const wrongDiff = diffDictationLetters('recieve', 'receive');
  assert.equal(wrongDiff.filter((d) => d.status === 'match').length, 5);
  assert.equal(wrongDiff.filter((d) => d.status === 'wrong').length, 2);

  const extraDiff = diffDictationLetters('boook', 'book');
  assert.ok(extraDiff.some((d) => d.status === 'extra' && d.inputChar === 'o'));
});

test('formatSpokenLetterSpelling prepares screen-free TTS letter cue', () => {
  assert.equal(formatSpokenLetterSpelling('Tidy'), 'tidy. t, i, d, y.');
  assert.equal(formatSpokenLetterSpelling('pencil box'), 'pencil box. p, e, n, c, i, l, space, b, o, x.');
});

test('summarizeDictationSession computes totals, accuracy, and deduplicated wrongWordIds', () => {
  const summary = summarizeDictationSession([
    { wordId: 'w1', word: 'greet', input: 'greet', isCorrect: true },
    { wordId: 'w2', word: 'spell', input: 'spel', isCorrect: false },
    { wordId: 'w2', word: 'spell', input: 'spall', isCorrect: false },
    { wordId: 'w3', word: 'tidy', input: 'tidy', isCorrect: true },
  ]);

  assert.equal(summary.total, 4);
  assert.equal(summary.correctCount, 2);
  assert.equal(summary.wrongCount, 2);
  assert.equal(summary.accuracyPct, 50);
  assert.deepEqual(summary.wrongWordIds, ['w2']);
});

test('buildDictationQueue and estimateSpeechDurationMs respect bounds', () => {
  const fakeWords = Array.from({ length: 30 }, (_, i) => ({ id: `w${i}` })) as never[];
  assert.equal(buildDictationQueue(fakeWords, 12).length, 12);
  assert.equal(buildDictationQueue(fakeWords, 500).length, 30);
  assert.ok(estimateSpeechDurationMs('conversation', 0.75) > estimateSpeechDurationMs('hi', 1.15));
});
