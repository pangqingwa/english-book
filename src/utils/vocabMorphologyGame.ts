import type { VocabularyWord } from '../types/learning';
import {
  analyzeVocabularyMorphology,
  type MorphemeRole,
  type MorphemeSegment,
  type VocabMorphologyAnalysis,
} from './vocabMorphology';

export interface MorphemeGameTile {
  tileId: string;
  text: string;
  role: MorphemeRole;
  roleLabel: string;
  meaningZh: string;
  sourceWordId: string;
}

export interface MorphemeGameTarget {
  word: VocabularyWord;
  analysis: VocabMorphologyAnalysis;
  requiredSegments: MorphemeSegment[];
  hintZh: string;
}

export interface MorphemeGameWave {
  waveNumber: number;
  targets: MorphemeGameTarget[];
  tiles: MorphemeGameTile[];
}

const DISTRACTOR_TILES: Array<{
  text: string;
  role: MorphemeRole;
  roleLabel: string;
  meaningZh: string;
}> = [
  { text: 'un-', role: 'prefix', roleLabel: '前缀', meaningZh: '不；非' },
  { text: 're-', role: 'prefix', roleLabel: '前缀', meaningZh: '再次；重新' },
  { text: 'dis-', role: 'prefix', roleLabel: '前缀', meaningZh: '否定；分开' },
  { text: 'pre-', role: 'prefix', roleLabel: '前缀', meaningZh: '提前' },
  { text: 'inter-', role: 'prefix', roleLabel: '前缀', meaningZh: '相互；之间' },
  { text: '-ment', role: 'suffix', roleLabel: '名词后缀', meaningZh: '行为或结果' },
  { text: '-tion', role: 'suffix', roleLabel: '名词后缀', meaningZh: '动作或状态' },
  { text: '-ness', role: 'suffix', roleLabel: '名词后缀', meaningZh: '性质；状态' },
  { text: '-able', role: 'suffix', roleLabel: '形容词后缀', meaningZh: '能……的' },
  { text: '-less', role: 'suffix', roleLabel: '形容词后缀', meaningZh: '没有……的' },
  { text: '-ful', role: 'suffix', roleLabel: '形容词后缀', meaningZh: '充满……的' },
  { text: '-ly', role: 'suffix', roleLabel: '副词后缀', meaningZh: '……地' },
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const copy = [...items];
  let rng = hashString(seedStr) || 1;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const j = rng % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function normalizeMorphemeToken(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/^-+|-+$/g, '')
    .replace(/[()]/g, '');
}

export function collectMorphologyGameTargets(vocabulary: VocabularyWord[]): MorphemeGameTarget[] {
  const targets: MorphemeGameTarget[] = [];
  const seenWords = new Set<string>();

  for (const word of vocabulary) {
    const clean = word.word.trim().toLowerCase();
    if (!clean || clean.includes(' ') || seenWords.has(clean)) continue;

    const analysis = analyzeVocabularyMorphology(word);
    if (analysis.strategy !== 'affix_root' && analysis.strategy !== 'compound') continue;
    if (analysis.segments.length < 2 || analysis.segments.length > 4) continue;

    seenWords.add(clean);
    const firstMeaning = word.meaningZh.split(/[；;]/)[0]?.trim() || word.meaningZh;
    const cleanPos = (word.pos || '').trim();
    const hasPosPrefix =
      cleanPos &&
      (firstMeaning.startsWith(cleanPos) || /^(n|v|adj|adv|prep|pron|conj|num|art|int)\./i.test(firstMeaning));
    targets.push({
      word,
      analysis,
      requiredSegments: analysis.segments,
      hintZh: hasPosPrefix || !cleanPos ? firstMeaning : `${cleanPos} ${firstMeaning}`,
    });
  }

  return targets;
}

export function buildMorphemeGameWave(params: {
  vocabulary: VocabularyWord[];
  waveNumber: number;
  wordsPerWave?: number;
  seed?: number;
  excludeWordIds?: ReadonlySet<string>;
}): MorphemeGameWave {
  const { vocabulary, waveNumber, wordsPerWave = 3, seed = 1, excludeWordIds } = params;
  const allTargets = collectMorphologyGameTargets(vocabulary);
  if (allTargets.length === 0) {
    return { waveNumber, targets: [], tiles: [] };
  }

  const affixFirst = allTargets.filter((t) => t.analysis.strategy === 'affix_root');
  const compoundRest = allTargets.filter((t) => t.analysis.strategy !== 'affix_root');
  const ordered = [
    ...seededShuffle(affixFirst, `mg-affix-${seed}-${waveNumber}`),
    ...seededShuffle(compoundRest, `mg-comp-${seed}-${waveNumber}`),
  ];

  const freshPool = excludeWordIds
    ? ordered.filter((t) => !excludeWordIds.has(t.word.id))
    : ordered;
  const sourcePool = freshPool.length >= wordsPerWave ? freshPool : ordered;
  const chosenTargets = sourcePool.slice(0, Math.min(wordsPerWave, sourcePool.length));

  const rawTiles: MorphemeGameTile[] = [];
  const usedNormalized = new Set<string>();

  chosenTargets.forEach((target, wordIdx) => {
    target.requiredSegments.forEach((seg, segIdx) => {
      usedNormalized.add(normalizeMorphemeToken(seg.part));
      rawTiles.push({
        tileId: `wave-${waveNumber}-w${wordIdx}-s${segIdx}-${target.word.id}`,
        text: seg.part,
        role: seg.role,
        roleLabel: seg.roleLabel,
        meaningZh: seg.meaningZh,
        sourceWordId: target.word.id,
      });
    });
  });

  // Add up to 2 crisp distractor affix tiles that aren't duplicates of active target affixes
  const distractors = seededShuffle(
    DISTRACTOR_TILES.filter((d) => !usedNormalized.has(normalizeMorphemeToken(d.text))),
    `mg-dist-${seed}-${waveNumber}`,
  ).slice(0, 2);

  distractors.forEach((d, idx) => {
    rawTiles.push({
      tileId: `wave-${waveNumber}-dist-${idx}`,
      text: d.text,
      role: d.role,
      roleLabel: d.roleLabel,
      meaningZh: d.meaningZh,
      sourceWordId: '__distractor__',
    });
  });

  return {
    waveNumber,
    targets: chosenTargets,
    tiles: seededShuffle(rawTiles, `mg-tiles-${seed}-${waveNumber}`),
  };
}

export function evaluateMorphemeAssembly(
  target: MorphemeGameTarget,
  selectedTiles: MorphemeGameTile[],
): { isComplete: boolean; isCorrect: boolean; assembledText: string } {
  const assembledText = selectedTiles.map((t) => normalizeMorphemeToken(t.text)).join('');
  if (selectedTiles.length < target.requiredSegments.length) {
    return { isComplete: false, isCorrect: false, assembledText };
  }

  const exactMatch =
    selectedTiles.length === target.requiredSegments.length &&
    selectedTiles.every(
      (tile, idx) =>
        normalizeMorphemeToken(tile.text) ===
        normalizeMorphemeToken(target.requiredSegments[idx].part),
    );

  const spellingMatch =
    assembledText === target.word.word.trim().toLowerCase().replace(/[^a-z]/g, '');

  return {
    isComplete: true,
    isCorrect: exactMatch || spellingMatch,
    assembledText,
  };
}

export function calculateMorphemeMatchPoints(params: {
  segmentCount: number;
  nextStreak: number;
}): number {
  const { segmentCount, nextStreak } = params;
  return 80 + segmentCount * 20 + Math.min(Math.max(0, nextStreak - 1), 6) * 25;
}
