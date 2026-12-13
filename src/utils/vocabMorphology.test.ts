import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { VocabularyWord } from '../types/learning';
import {
  analyzeVocabularyMorphology,
  resolveMorphemeSpeechTarget,
} from './vocabMorphology';

function makeWord(partial: Partial<VocabularyWord> & { word: string; meaningZh: string }): VocabularyWord {
  return {
    id: `w-${partial.word}`,
    ipa: '/test/',
    pos: 'n.',
    bookId: '8a',
    unitId: '8a-u1',
    topic: '综合主题',
    exampleEn: '',
    exampleZh: '',
    source: '教材原文',
    ...partial,
  };
}

describe('vocabMorphology', () => {
  it('decomposes curated prefix + root + suffix word cleanly', () => {
    const res = analyzeVocabularyMorphology(
      makeWord({ word: 'environment', meaningZh: '环境；自然环境', ipa: '/ɪnˈvaɪrənmənt/' }),
    );
    assert.equal(res.strategy, 'affix_root');
    assert.deepEqual(
      res.segments.map((s) => [s.part, s.role]),
      [
        ['en-', 'prefix'],
        ['viron', 'root'],
        ['-ment', 'suffix'],
      ],
    );
    assert.ok(res.mnemonicEquation.includes('environment') || res.mnemonicEquation.includes('en-'));
    assert.ok(res.mnemonicHook.length > 10);
  });

  it('decomposes arbitrary affixed words via prefix/suffix rules without mangling stems', () => {
    const unhappy = analyzeVocabularyMorphology(
      makeWord({ word: 'unhappy', pos: 'adj.', meaningZh: '不开心的' }),
    );
    assert.equal(unhappy.strategy, 'affix_root');
    assert.equal(unhappy.segments[0]?.part, 'un-');
    assert.equal(unhappy.segments[0]?.role, 'prefix');
    assert.equal(unhappy.segments[1]?.part, 'happy');
    assert.equal(unhappy.visualMotif, 'negation_flip');

    const careless = analyzeVocabularyMorphology(
      makeWord({ word: 'careless', pos: 'adj.', meaningZh: '粗心的' }),
    );
    assert.equal(careless.strategy, 'affix_root');
    assert.equal(careless.segments.some((s) => s.part === '-less' && s.role === 'suffix'), true);
    assert.equal(careless.segments.some((s) => s.part === 'care' && s.role === 'root'), true);
  });

  it('detects and splits genuine compound words', () => {
    const schoolbag = analyzeVocabularyMorphology(
      makeWord({ word: 'schoolbag', pos: 'n.', meaningZh: '书包' }),
    );
    assert.equal(schoolbag.strategy, 'compound');
    assert.deepEqual(
      schoolbag.segments.map((s) => s.part),
      ['school', 'bag'],
    );
    assert.ok(schoolbag.mnemonicEquation.includes('学校'));
    assert.ok(schoolbag.mnemonicEquation.includes('包'));
  });

  it('does not falsely strip short core words like ring or city', () => {
    const ring = analyzeVocabularyMorphology(
      makeWord({ word: 'ring', pos: 'n. / v.', meaningZh: '戒指；打电话；铃响', ipa: '/rɪŋ/' }),
    );
    assert.notEqual(ring.strategy, 'affix_root');
    assert.ok(ring.segments.length >= 1);

    const city = analyzeVocabularyMorphology(
      makeWord({ word: 'city', pos: 'n.', meaningZh: '城市', ipa: '/ˈsɪti/' }),
    );
    assert.notEqual(city.strategy, 'affix_root');
  });

  it('handles multi-word phrases and core root words gracefully', () => {
    const phrase = analyzeVocabularyMorphology(
      makeWord({ word: 'look forward to', pos: 'phr.', meaningZh: '盼望；期待' }),
    );
    assert.equal(phrase.strategy, 'family_association');
    assert.ok(phrase.segments.length >= 2);

    const greet = analyzeVocabularyMorphology(
      makeWord({
        word: 'greet',
        pos: 'v.',
        meaningZh: '招呼；问候',
        derivatives: ['greeting (n. 问候)'],
      }),
    );
    assert.equal(greet.strategy, 'phonetic_visual');
    assert.ok(greet.mnemonicHook.includes('meet'));
  });

  it('resolves clear phonetic speech targets for prefixes, roots, and suffixes', () => {
    const tionSpeech = resolveMorphemeSpeechTarget('-tion', 'suffix');
    assert.equal(tionSpeech.spokenText, 'shun');
    assert.equal(tionSpeech.ipaHint, '/ʃn/');

    const reSpeech = resolveMorphemeSpeechTarget('re-', 'prefix');
    assert.equal(reSpeech.spokenText, 'ree');

    const vironSpeech = resolveMorphemeSpeechTarget('viron', 'root');
    assert.equal(vironSpeech.spokenText, 'viron');

    const fallbackSpeech = resolveMorphemeSpeechTarget('(custom)');
    assert.equal(fallbackSpeech.spokenText, 'custom');
  });
});
