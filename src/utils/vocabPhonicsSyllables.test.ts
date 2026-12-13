import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeWordPhonicsAndSyllables,
  buildWordPhonicsHighlightRuns,
  detectWordPhonicsHints,
  splitEnglishWordSyllables,
  splitIpaSyllables,
} from './vocabPhonicsSyllables';

test('splitIpaSyllables splits multi-syllable IPA accurately and preserves primary/secondary stress', () => {
  const intro = splitIpaSyllables('/ˌɪntrəˈdjuːs/', 'introduce');
  assert.equal(intro.length, 3);
  assert.equal(intro[0].stress, 'secondary');
  assert.equal(intro[1].stress, 'unstressed');
  assert.equal(intro[2].stress, 'primary');
  assert.equal(intro[2].ipaChunk, 'ˈdjuːs');

  const conv = splitIpaSyllables('/ˌkɒnvəˈseɪʃn/', 'conversation');
  assert.ok(conv.length >= 3);
  assert.ok(conv.some((s) => s.stress === 'secondary'));
  assert.ok(conv.some((s) => s.stress === 'primary'));

  const mono = splitIpaSyllables('/frend/', 'friend');
  assert.equal(mono.length, 1);
  assert.equal(mono[0].stress, 'primary');
});

test('splitEnglishWordSyllables splits words cleanly and handles silent-e', () => {
  assert.deepEqual(splitEnglishWordSyllables('friend'), ['friend']);
  assert.deepEqual(splitEnglishWordSyllables('make'), ['make']);
  const introChunks = splitEnglishWordSyllables('introduce', 3);
  assert.equal(introChunks.join(''), 'introduce');
  assert.ok(introChunks.length >= 2);
});

test('detectWordPhonicsHints identifies silent-e, soft c, vowel teams, R-controlled vowels, and suffixes using IPA context', () => {
  const introHints = detectWordPhonicsHints('introduce', '/ˌɪntrəˈdjuːs/');
  assert.ok(introHints.some((h) => h.pattern === 'u_e' || h.pattern === 'c(+e/i/y)'));

  const bookHints = detectWordPhonicsHints('book', '/bʊk/');
  assert.equal(bookHints[0]?.pattern, 'oo');
  assert.equal(bookHints[0]?.soundIpa, '/ʊ/');

  const schoolHints = detectWordPhonicsHints('school', '/skuːl/');
  assert.equal(schoolHints.find((h) => h.pattern === 'ch')?.soundIpa, '/k/');
  assert.equal(schoolHints.find((h) => h.pattern === 'oo')?.soundIpa, '/uː/');

  const nationHints = detectWordPhonicsHints('information', '/ˌɪnfəˈmeɪʃn/');
  assert.ok(nationHints.some((h) => h.pattern === '-tion' && h.soundIpa === '/ʃn/'));
});

test('buildWordPhonicsHighlightRuns reconstructs the original word verbatim without overlap', () => {
  const hints = detectWordPhonicsHints('teacher', '/ˈtiːtʃə(r)/');
  const runs = buildWordPhonicsHighlightRuns('teacher', hints);
  assert.equal(runs.map((r) => r.text).join(''), 'teacher');
  assert.ok(runs.some((r) => r.hint !== null));
});

test('analyzeWordPhonicsAndSyllables returns complete analysis summary', () => {
  const analysis = analyzeWordPhonicsAndSyllables('profile', '/ˈprəʊfaɪl/');
  assert.equal(analysis.syllableCount, 2);
  assert.equal(analysis.primaryStressIndex, 0);
  assert.ok(analysis.summaryLineZh.includes('2 个音节'));
  assert.ok(analysis.phonicsHints.some((h) => h.pattern === 'i_e'));
});
