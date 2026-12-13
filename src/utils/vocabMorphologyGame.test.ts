import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { VocabularyWord } from '../types/learning';
import {
  buildMorphemeGameWave,
  calculateMorphemeMatchPoints,
  evaluateMorphemeAssembly,
} from './vocabMorphologyGame';

function makeWord(id: string, word: string, meaningZh: string, pos = 'adj.'): VocabularyWord {
  return {
    id,
    word,
    ipa: '/test/',
    pos,
    meaningZh,
    bookId: '8b',
    unitId: '8b-u1',
    topic: '构词闯关',
    exampleEn: '',
    exampleZh: '',
    source: '教材原文',
  };
}

const SAMPLE_VOCAB: VocabularyWord[] = [
  makeWord('w1', 'unhappy', '不开心的'),
  makeWord('w2', 'environment', '环境', 'n.'),
  makeWord('w3', 'careless', '粗心的'),
  makeWord('w4', 'international', '国际的'),
  makeWord('w5', 'ring', '戒指', 'n.'), // simple word should be skipped
];

describe('vocabMorphologyGame', () => {
  it('builds waves from multi-morpheme words while skipping simple monosyllabic words', () => {
    const wave = buildMorphemeGameWave({
      vocabulary: SAMPLE_VOCAB,
      waveNumber: 1,
      wordsPerWave: 3,
      seed: 7,
    });

    assert.equal(wave.targets.length, 3);
    assert.ok(wave.targets.every((t) => t.word.word !== 'ring'));
    assert.ok(wave.tiles.length >= 6);

    // Every target word has matching tiles present in the wave tray
    for (const target of wave.targets) {
      for (const seg of target.requiredSegments) {
        assert.ok(
          wave.tiles.some((tile) => tile.text === seg.part),
          `Expected tile ${seg.part} for ${target.word.word}`,
        );
      }
    }
  });

  it('evaluates ordered and combined morpheme assembly accurately', () => {
    const wave = buildMorphemeGameWave({
      vocabulary: [makeWord('w2', 'environment', '环境', 'n.')],
      waveNumber: 1,
      wordsPerWave: 1,
      seed: 1,
    });

    const target = wave.targets[0];
    assert.ok(target);

    const enTile = wave.tiles.find((t) => t.text === 'en-');
    const vironTile = wave.tiles.find((t) => t.text === 'viron');
    const mentTile = wave.tiles.find((t) => t.text === '-ment');
    assert.ok(enTile && vironTile && mentTile);

    const partial = evaluateMorphemeAssembly(target, [enTile, vironTile]);
    assert.equal(partial.isComplete, false);
    assert.equal(partial.isCorrect, false);

    const wrong = evaluateMorphemeAssembly(target, [mentTile, vironTile, enTile]);
    assert.equal(wrong.isComplete, true);
    assert.equal(wrong.isCorrect, false);

    const right = evaluateMorphemeAssembly(target, [enTile, vironTile, mentTile]);
    assert.equal(right.isComplete, true);
    assert.equal(right.isCorrect, true);
    assert.equal(right.assembledText, 'environment');
  });

  it('calculates combo-scaled points with bounded streak bonus', () => {
    assert.equal(calculateMorphemeMatchPoints({ segmentCount: 2, nextStreak: 1 }), 120);
    assert.equal(calculateMorphemeMatchPoints({ segmentCount: 3, nextStreak: 4 }), 215);
    assert.equal(calculateMorphemeMatchPoints({ segmentCount: 3, nextStreak: 20 }), 290);
  });
});
