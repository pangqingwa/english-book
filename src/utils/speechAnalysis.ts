import type { PhonemeItem, VocabularyWord } from '../types/learning';

export interface ProsodyMarker {
  positionPct: number; // 0..100 across waveform X-axis
  word: string;
  kind: 'stress' | 'intonation';
  label: string;
  tipZh: string;
  hasDeviation: boolean;
}

export interface ProsodyWordSegment {
  word: string;
  cleanWord: string;
  index: number;
  startPct: number;
  endPct: number;
  centerPct: number;
  isContentStress: boolean;
  expectedPitchRole: 'high_stress' | 'mid_link' | 'rising_tail' | 'falling_tail';
}

export interface WaveformComparisonResult {
  referenceEnvelope: number[]; // 0..1, 64 bins
  userEnvelope: number[]; // 0..1, 64 bins
  referencePitch: number[]; // 0..1 normalized pitch curve, 64 bins
  userPitch: number[]; // 0..1 normalized pitch curve, 64 bins
  userPitchHzSeries: Array<number | null>; // 64 bins in Hz when real F0 measured
  rhythmMatchPct: number;
  stressAccuracyPct: number;
  intonationAccuracyPct: number;
  avgPitchHz: number | null;
  pitchRangeHz: number | null;
  expectedTailDirection: 'rising' | 'falling';
  detectedTailDirection: 'rising' | 'falling' | 'flat';
  intonationNoteZh: string;
  markers: ProsodyMarker[];
  wordSegments: ProsodyWordSegment[];
}

const FUNCTION_WORDS = new Set([
  'a', 'an', 'the', 'is', 'am', 'are', 'was', 'were', 'be', 'to', 'of', 'in', 'on', 'at', 'for',
  'with', 'by', 'from', 'and', 'or', 'but', 'my', 'your', 'his', 'her', 'its', 'our', 'their',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'do', 'does', 'did', 'can', 'will', 'would',
]);

/**
 * Estimates fundamental frequency F0 (Hz) from a time-domain audio frame using
 * normalized autocorrelation within the human speech range (75 Hz - 420 Hz).
 * Returns null if the frame is silence or lacks periodic voicing.
 */
export function estimatePitchHzFromTimeDomain(
  samples: ArrayLike<number>,
  sampleRate = 44100,
): number | null {
  const len = samples.length;
  if (len < 64 || sampleRate <= 0) return null;

  let rmsSq = 0;
  for (let i = 0; i < len; i++) {
    const v = samples[i];
    rmsSq += v * v;
  }
  const rms = Math.sqrt(rmsSq / len);
  if (rms < 0.015) return null;

  const minLag = Math.max(8, Math.floor(sampleRate / 420));
  const maxLag = Math.min(Math.floor(len / 2), Math.floor(sampleRate / 75));
  if (maxLag <= minLag) return null;

  let bestLag = -1;
  let bestCorr = 0;
  const correlations = new Float64Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let cross = 0;
    let normA = 0;
    let normB = 0;
    const limit = len - lag;
    for (let i = 0; i < limit; i++) {
      const a = samples[i];
      const b = samples[i + lag];
      cross += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const corr = denom > 1e-9 ? cross / denom : 0;
    correlations[lag] = corr;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  // Require strong periodicity to avoid noise/fricative false pitch detection
  if (bestLag === -1 || bestCorr < 0.42) return null;

  // Pick the first local peak that reaches >= 85% of bestCorr so sub-harmonic lags (2T, 3T)
  // never cause octave/third-subharmonic drops.
  const threshold = Math.max(0.42, bestCorr * 0.85);
  let selectedLag = bestLag;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    const cur = correlations[lag];
    if (cur >= threshold && cur >= correlations[lag - 1] && cur >= correlations[lag + 1]) {
      selectedLag = lag;
      break;
    }
  }

  // Parabolic interpolation around selectedLag for sub-sample accuracy
  let refinedLag = selectedLag;
  if (selectedLag > minLag && selectedLag < maxLag) {
    const left = correlations[selectedLag - 1];
    const center = correlations[selectedLag];
    const right = correlations[selectedLag + 1];
    const denom = 2 * (2 * center - left - right);
    if (Math.abs(denom) > 1e-9) {
      const shift = (right - left) / denom;
      if (Math.abs(shift) < 1) {
        refinedLag = selectedLag + shift;
      }
    }
  }

  const hz = sampleRate / refinedLag;
  if (!Number.isFinite(hz) || hz < 70 || hz > 450) return null;
  return Math.round(hz * 10) / 10;
}

/**
 * Normalizes raw pitch F0 (Hz) into 0.12..0.95 relative to a speaker's baseline Hz
 * (semitone-like ratio scaling) so male, female, and teen voices align on the same contour scale.
 */
export function normalizePitchHz(hz: number, baselineHz = 165): number {
  const safeBase = Math.max(75, Math.min(350, baselineHz));
  const safeHz = Math.max(65, Math.min(450, hz));
  const semitones = 12 * Math.log2(safeHz / safeBase);
  // Map roughly -8..+8 semitones around baseline onto 0.14..0.94 (baseline ~= 0.52)
  const norm = 0.52 + (semitones / 16) * 0.78;
  return Math.max(0.12, Math.min(0.95, Math.round(norm * 1000) / 1000));
}

/**
 * Builds word-level X-axis alignment segments so students can see exact stressed words
 * and sentence-final intonation targets aligned beneath the waveform & pitch curve.
 */
export function buildProsodyWordSegments(
  sentenceEn: string,
  bins = 64,
): {
  wordSegments: ProsodyWordSegment[];
  isRisingQuestion: boolean;
} {
  const rawTokens = sentenceEn.trim().split(/\s+/).filter(Boolean);
  const trimmed = sentenceEn.trim();
  const isQuestion = trimmed.endsWith('?');
  const isWhQuestion = /^(what|where|when|who|why|how|which)\b/i.test(trimmed);
  const isRisingQuestion = isQuestion && !isWhQuestion;

  if (rawTokens.length === 0) {
    return { wordSegments: [], isRisingQuestion };
  }

  // Weight longer words slightly wider on the horizontal timeline for realistic visual pacing
  const weights = rawTokens.map((t) => Math.max(2, Math.min(10, t.replace(/[^a-zA-Z]/g, '').length + 1)));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let acc = 0;
  const wordSegments: ProsodyWordSegment[] = rawTokens.map((token, idx) => {
    const cleanWord = token.replace(/[^\w'-]/g, '').toLowerCase();
    const isLast = idx === rawTokens.length - 1;
    const isContentStress = !FUNCTION_WORDS.has(cleanWord) && cleanWord.length >= 3;
    const startPct = (acc / totalWeight) * 100;
    acc += weights[idx];
    const endPct = (acc / totalWeight) * 100;
    const centerPct = (startPct + endPct) / 2;

    let expectedPitchRole: ProsodyWordSegment['expectedPitchRole'] = isContentStress
      ? 'high_stress'
      : 'mid_link';
    if (isLast) {
      expectedPitchRole = isRisingQuestion ? 'rising_tail' : 'falling_tail';
    }

    return {
      word: token,
      cleanWord,
      index: idx,
      startPct: Math.round(startPct * 10) / 10,
      endPct: Math.round(endPct * 10) / 10,
      centerPct: Math.max(3, Math.min(97, Math.round(centerPct * 10) / 10)),
      isContentStress,
      expectedPitchRole,
    };
  });

  // Keep `bins` referenced nicely for future bin-level alignment compatibility
  void bins;
  return { wordSegments, isRisingQuestion };
}

/**
 * Generates a deterministic reference amplitude envelope and pitch contour
 * for an English sentence based on content-word stress peaks and question/statement intonation.
 */
export function generateReferenceProsody(sentenceEn: string, bins = 64): {
  envelope: number[];
  pitch: number[];
  stressedWordIndices: { bin: number; word: string }[];
  isRisingQuestion: boolean;
  wordSegments: ProsodyWordSegment[];
} {
  const { wordSegments, isRisingQuestion } = buildProsodyWordSegments(sentenceEn, bins);
  const wordCount = Math.max(1, wordSegments.length);

  const envelope = new Array<number>(bins).fill(0.12);
  const pitch = new Array<number>(bins).fill(0.45);
  const stressedWordIndices: { bin: number; word: string }[] = [];

  wordSegments.forEach((seg) => {
    const clean = seg.cleanWord;
    const isContent = seg.isContentStress;
    const centerBin = Math.min(
      bins - 3,
      Math.max(2, Math.round((seg.centerPct / 100) * (bins - 1))),
    );
    const peakAmp = isContent ? 0.78 + ((clean.length % 3) * 0.06) : 0.36;
    const peakPitch = isContent ? 0.72 : 0.44;
    const spread = Math.max(2, Math.round(bins / (wordCount * 2.1)));

    if (isContent && stressedWordIndices.length < 5) {
      stressedWordIndices.push({ bin: centerBin, word: seg.word.replace(/[?.,!]/g, '') });
    }

    for (let b = Math.max(0, centerBin - spread * 2); b <= Math.min(bins - 1, centerBin + spread * 2); b++) {
      const dist = Math.abs(b - centerBin) / Math.max(1, spread);
      const gauss = Math.exp(-(dist * dist) * 0.85);
      envelope[b] = Math.min(0.96, Math.max(envelope[b], 0.14 + peakAmp * gauss));
      pitch[b] = Math.min(0.92, Math.max(pitch[b], 0.35 + (peakPitch - 0.35) * gauss));
    }
  });

  // Apply sentence-final intonation contour (last 22% of bins)
  const tailStart = Math.floor(bins * 0.78);
  for (let b = tailStart; b < bins; b++) {
    const t = (b - tailStart) / Math.max(1, bins - 1 - tailStart);
    if (isRisingQuestion) {
      pitch[b] = Math.min(0.94, 0.46 + t * 0.44);
    } else {
      pitch[b] = Math.max(0.18, pitch[b] * (1 - t * 0.52));
    }
  }

  return { envelope, pitch, stressedWordIndices, isRisingQuestion, wordSegments };
}

function resampleNullablePitchBins(
  rawPitchHz: Array<number | null>,
  bins: number,
): {
  normalized: number[] | null;
  hzBins: Array<number | null>;
  avgPitchHz: number | null;
  pitchRangeHz: number | null;
} {
  const validHz = rawPitchHz.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  if (validHz.length < 3) {
    return {
      normalized: null,
      hzBins: new Array<number | null>(bins).fill(null),
      avgPitchHz: null,
      pitchRangeHz: null,
    };
  }

  const sorted = [...validHz].sort((a, b) => a - b);
  const medianHz = sorted[Math.floor(sorted.length / 2)];
  const avgPitchHz = Math.round(validHz.reduce((s, v) => s + v, 0) / validHz.length);
  const pitchRangeHz = Math.round(sorted[sorted.length - 1] - sorted[0]);

  const hzBins: Array<number | null> = new Array<number | null>(bins).fill(null);
  for (let i = 0; i < bins; i++) {
    const start = Math.floor((i / bins) * rawPitchHz.length);
    const end = Math.max(start + 1, Math.floor(((i + 1) / bins) * rawPitchHz.length));
    let sum = 0;
    let count = 0;
    for (let j = start; j < Math.min(rawPitchHz.length, end); j++) {
      const val = rawPitchHz[j];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        sum += val;
        count += 1;
      }
    }
    hzBins[i] = count > 0 ? Math.round((sum / count) * 10) / 10 : null;
  }

  // Smoothly interpolate unvoiced gaps for a continuous visual intonation curve
  const filledHz = new Array<number>(bins).fill(medianHz);
  let lastKnownIdx = -1;
  for (let i = 0; i < bins; i++) {
    const cur = hzBins[i];
    if (cur !== null) {
      if (lastKnownIdx === -1) {
        for (let k = 0; k <= i; k++) filledHz[k] = cur;
      } else {
        const span = i - lastKnownIdx;
        const startVal = filledHz[lastKnownIdx];
        for (let k = 1; k <= span; k++) {
          filledHz[lastKnownIdx + k] = startVal + ((cur - startVal) * k) / span;
        }
      }
      lastKnownIdx = i;
    }
  }
  if (lastKnownIdx !== -1 && lastKnownIdx < bins - 1) {
    const tailVal = filledHz[lastKnownIdx];
    for (let k = lastKnownIdx + 1; k < bins; k++) {
      filledHz[k] = tailVal;
    }
  }

  const normalized = filledHz.map((hz, i) => {
    const prev = filledHz[Math.max(0, i - 1)];
    const next = filledHz[Math.min(bins - 1, i + 1)];
    return normalizePitchHz((prev + hz * 2 + next) / 4, medianHz);
  });

  return { normalized, hzBins, avgPitchHz, pitchRangeHz };
}

/**
 * Resamples raw recorded RMS amplitude samples (and optional measured F0 pitch samples in Hz)
 * into 64 normalized bins and overlays them against standard reference prosody,
 * flagging word stress and sentence-final intonation deviations.
 */
export function compareWaveformsAndProsody(
  sentenceEn: string,
  rawUserSamples: number[],
  rawUserPitchHz?: Array<number | null>,
): WaveformComparisonResult {
  const bins = 64;
  const ref = generateReferenceProsody(sentenceEn, bins);

  // Resample user amplitude samples into 64 bins
  const userEnvelope = new Array<number>(bins).fill(0.1);
  if (rawUserSamples.length > 0) {
    const maxSample = Math.max(0.05, ...rawUserSamples);
    for (let i = 0; i < bins; i++) {
      const start = Math.floor((i / bins) * rawUserSamples.length);
      const end = Math.max(start + 1, Math.floor(((i + 1) / bins) * rawUserSamples.length));
      let sum = 0;
      for (let j = start; j < Math.min(rawUserSamples.length, end); j++) {
        sum += rawUserSamples[j];
      }
      const avg = sum / Math.max(1, Math.min(rawUserSamples.length, end) - start);
      userEnvelope[i] = Math.min(0.96, Math.max(0.08, (avg / maxSample) * 0.9));
    }
  }

  // Prefer real autocorrelation-derived F0 pitch contour when available; fallback to smoothed energy contour
  const realPitch = rawUserPitchHz ? resampleNullablePitchBins(rawUserPitchHz, bins) : null;
  const userPitch =
    realPitch?.normalized ??
    userEnvelope.map((val, i) => {
      const prev = userEnvelope[Math.max(0, i - 1)];
      const next = userEnvelope[Math.min(bins - 1, i + 1)];
      const smooth = (prev + val * 2 + next) / 4;
      return Math.min(0.94, Math.max(0.18, 0.24 + smooth * 0.68));
    });

  // Compute rhythm/envelope correlation
  let diffSum = 0;
  let pitchDiffSum = 0;
  for (let i = 0; i < bins; i++) {
    diffSum += Math.abs(ref.envelope[i] - userEnvelope[i]);
    pitchDiffSum += Math.abs(ref.pitch[i] - userPitch[i]);
  }
  const rhythmMatchPct = Math.max(42, Math.min(99, Math.round((1 - diffSum / bins) * 100)));

  // Check each stressed word for stress deviation (combining amplitude peak + pitch lift)
  const markers: ProsodyMarker[] = [];
  let stressHits = 0;
  for (const sw of ref.stressedWordIndices) {
    const windowStart = Math.max(0, sw.bin - 3);
    const windowEnd = Math.min(bins - 1, sw.bin + 3);
    let userLocalMax = 0;
    let userLocalPitchMax = 0;
    for (let b = windowStart; b <= windowEnd; b++) {
      if (userEnvelope[b] > userLocalMax) userLocalMax = userEnvelope[b];
      if (userPitch[b] > userLocalPitchMax) userLocalPitchMax = userPitch[b];
    }
    const refPeak = ref.envelope[sw.bin];
    const refPitchPeak = ref.pitch[sw.bin];
    const ampDeviation = Math.abs(refPeak - userLocalMax) > 0.24;
    const pitchTooFlat = realPitch?.normalized ? refPitchPeak - userLocalPitchMax > 0.22 : false;
    const deviation = ampDeviation || pitchTooFlat;
    if (!deviation) stressHits += 1;

    markers.push({
      positionPct: Math.round((sw.bin / (bins - 1)) * 100),
      word: sw.word,
      kind: 'stress',
      label: deviation ? `重音偏弱: ${sw.word}` : `重音准确: ${sw.word}`,
      tipZh: deviation
        ? pitchTooFlat
          ? `关键词 "${sw.word}" 音高起伏偏平，建议抬高主重音音调并放慢半拍突出重读。`
          : `关键词 "${sw.word}" 音量/重读峰值低于标准参考，建议适当提高音高并拉长重读音节。`
        : `关键词 "${sw.word}" 的重音位置与音高起伏吻合良好。`,
      hasDeviation: deviation,
    });
  }

  // Check sentence-final intonation deviation
  const tailUserSlope = userPitch[bins - 2] - userPitch[bins - 11];
  const expectedRising = ref.isRisingQuestion;
  const expectedTailDirection: 'rising' | 'falling' = expectedRising ? 'rising' : 'falling';
  const detectedTailDirection: 'rising' | 'falling' | 'flat' =
    tailUserSlope >= 0.045 ? 'rising' : tailUserSlope <= -0.045 ? 'falling' : 'flat';
  const intonationDeviated = expectedRising ? tailUserSlope < 0.04 : tailUserSlope > 0.06;

  markers.push({
    positionPct: 92,
    word: expectedRising ? '句尾升调 ↗' : '句尾降调 ↘',
    kind: 'intonation',
    label: intonationDeviated
      ? expectedRising
        ? '语调偏差：句尾应上扬 ↗'
        : '语调偏差：句尾应自然下降 ↘'
      : expectedRising
        ? '句尾升调吻合 ↗'
        : '句尾降调吻合 ↘',
    tipZh: intonationDeviated
      ? expectedRising
        ? '一般疑问句句尾建议使用升调（↗），请跟随蓝色标准曲线在末尾抬高音高。'
        : '陈述句或特殊疑问句句尾宜采用自然降调（↘），避免句尾上扬显得犹豫。'
      : '句尾语调走势与标准朗读曲线基本一致！',
    hasDeviation: intonationDeviated,
  });

  const stressAccuracyPct =
    ref.stressedWordIndices.length > 0
      ? Math.round((stressHits / ref.stressedWordIndices.length) * 100)
      : rhythmMatchPct;

  const basePitchMatch = Math.max(40, Math.min(98, Math.round((1 - pitchDiffSum / bins) * 100)));
  const intonationAccuracyPct = intonationDeviated
    ? Math.max(38, Math.min(76, basePitchMatch - 16))
    : Math.max(72, Math.min(99, basePitchMatch + 6));

  const intonationNoteZh = intonationDeviated
    ? expectedRising
      ? '音调对比显示句尾升调（↗）不足，建议在最后一个实词重读音节处明显抬高音高。'
      : '音调对比显示句末音高偏高或未顺利降调（↘），建议在末尾词收低声调自然收尾。'
    : '实测音调曲线与标准重音起伏、句尾语调走向高度吻合，节奏感很棒！';

  return {
    referenceEnvelope: ref.envelope,
    userEnvelope,
    referencePitch: ref.pitch,
    userPitch,
    userPitchHzSeries: realPitch?.hzBins ?? new Array<number | null>(bins).fill(null),
    rhythmMatchPct,
    stressAccuracyPct,
    intonationAccuracyPct,
    avgPitchHz: realPitch?.avgPitchHz ?? null,
    pitchRangeHz: realPitch?.pitchRangeHz ?? null,
    expectedTailDirection,
    detectedTailDirection,
    intonationNoteZh,
    markers,
    wordSegments: ref.wordSegments,
  };
}

/**
 * Generates deterministic simulated RMS + F0 (Hz) samples for offline demo/practice
 * so students without a microphone can compare a typical flat/wrong-tail mistake curve
 * versus a well-matched intonation curve on any sentence.
 */
export function generateSimulatedUserSamples(
  sentenceEn: string,
  profile: 'deviation' | 'matched',
  bins = 64,
): { rmsSamples: number[]; pitchHzSamples: number[] } {
  const ref = generateReferenceProsody(sentenceEn, bins);
  const baseHz = 175;

  const rmsSamples = ref.envelope.map((val, idx) => {
    if (profile === 'matched') {
      const slightJitter = Math.sin(idx * 0.5) * 0.04;
      return Math.max(0.08, Math.min(0.96, val * 0.96 + slightJitter));
    }
    // Deviation profile: flatten middle stress peaks & boost wrong tail
    const flattened = 0.28 + (val - 0.28) * 0.42;
    const tailBoost = idx > bins * 0.78 && !ref.isRisingQuestion ? 0.25 : 0;
    return Math.max(0.08, Math.min(0.95, flattened + tailBoost + Math.sin(idx * 0.4) * 0.05));
  });

  const pitchHzSamples = ref.pitch.map((p, idx) => {
    let targetNorm = p;
    if (profile === 'matched') {
      targetNorm = Math.max(0.15, Math.min(0.94, p + Math.sin(idx * 0.35) * 0.03));
    } else {
      // Flatten stress lift and invert the tail intonation direction
      const t = idx >= Math.floor(bins * 0.78) ? (idx - Math.floor(bins * 0.78)) / Math.max(1, bins * 0.22) : 0;
      const flatBase = 0.46 + (p - 0.5) * 0.22;
      if (t > 0) {
        targetNorm = ref.isRisingQuestion ? 0.54 - t * 0.24 : 0.44 + t * 0.32;
      } else {
        targetNorm = flatBase;
      }
    }
    // Inverse of normalizePitchHz around baseHz = 175
    const semitones = ((targetNorm - 0.52) / 0.78) * 16;
    return Math.round(baseHz * Math.pow(2, semitones / 12) * 10) / 10;
  });

  return { rmsSamples, pitchHzSamples };
}

export interface WordMatchDetail {
  word: string;
  status: 'matched' | 'close' | 'missed';
}

export interface SpeechScoreResult {
  score: number;
  matchedCount: number;
  totalCount: number;
  wordMatches: WordMatchDetail[];
  feedbackZh: string;
  tips: string[];
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function tokenizeNormalized(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Evaluates Web Speech API recognized transcript against target text (or phoneme sample word)
 * and produces a 0-100 pronunciation score, word diff, and actionable Chinese correction tips.
 */
export function evaluatePronunciationTranscript(
  targetText: string,
  spokenText: string,
  phoneme?: PhonemeItem,
): SpeechScoreResult {
  const targetTokens = tokenizeNormalized(targetText);
  const spokenTokens = tokenizeNormalized(spokenText);

  if (targetTokens.length === 0) {
    return {
      score: 0,
      matchedCount: 0,
      totalCount: 0,
      wordMatches: [],
      feedbackZh: '未检测到目标朗读文本。',
      tips: [],
    };
  }

  if (spokenTokens.length === 0) {
    return {
      score: 0,
      matchedCount: 0,
      totalCount: targetTokens.length,
      wordMatches: targetTokens.map((word) => ({ word, status: 'missed' })),
      feedbackZh: '未识别到有效语音内容，请靠近麦克风清晰朗读后重试。',
      tips: ['请保持语速平稳，吐字饱满清晰。'],
    };
  }

  const remainingSpoken = [...spokenTokens];
  let exactOrCloseScore = 0;
  let matchedCount = 0;
  const wordMatches: WordMatchDetail[] = [];

  for (const tWord of targetTokens) {
    const exactIdx = remainingSpoken.indexOf(tWord);
    if (exactIdx !== -1) {
      remainingSpoken.splice(exactIdx, 1);
      matchedCount += 1;
      exactOrCloseScore += 1;
      wordMatches.push({ word: tWord, status: 'matched' });
      continue;
    }

    // Look for close phonetic/spelling match
    let bestIdx = -1;
    let bestSim = 0;
    for (let i = 0; i < remainingSpoken.length; i++) {
      const sWord = remainingSpoken[i];
      const maxLen = Math.max(tWord.length, sWord.length);
      const sim = maxLen > 0 ? 1 - levenshtein(tWord, sWord) / maxLen : 0;
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = i;
      }
    }

    if (bestIdx !== -1 && bestSim >= 0.62) {
      remainingSpoken.splice(bestIdx, 1);
      exactOrCloseScore += bestSim * 0.8;
      wordMatches.push({ word: tWord, status: 'close' });
    } else {
      wordMatches.push({ word: tWord, status: 'missed' });
    }
  }

  // Length penalty if user spoke many extra unrelated words
  const extraWords = Math.max(0, spokenTokens.length - targetTokens.length);
  const penalty = Math.min(12, extraWords * 3);
  const rawScore = Math.round((exactOrCloseScore / targetTokens.length) * 100) - penalty;
  const score = Math.max(0, Math.min(100, rawScore));

  const missedWords = wordMatches.filter((m) => m.status === 'missed').map((m) => m.word);
  const closeWords = wordMatches.filter((m) => m.status === 'close').map((m) => m.word);

  const tips: string[] = [];
  if (missedWords.length > 0) {
    tips.push(`重点纠错词：${missedWords.slice(0, 4).join(', ')} — 建议先点击示范音频慢速跟读 2 遍。`);
  }
  if (closeWords.length > 0) {
    tips.push(`近似偏差词：${closeWords.slice(0, 4).join(', ')} — 注意元音饱满度与词尾辅音清晰收音。`);
  }
  if (phoneme) {
    tips.push(`音标 ${phoneme.symbol} 要领：${phoneme.methodZh}`);
    if (score < 90 && phoneme.commonMistakeZh) {
      tips.push(`易混音提醒：${phoneme.commonMistakeZh}`);
    }
  }
  if (tips.length === 0) {
    tips.push('发音准确清晰，可以尝试加快至常速并注意句内连读与轻重节奏！');
  }

  const feedbackZh =
    score >= 90
      ? '发音非常标准，识别匹配度极高！'
      : score >= 75
        ? '整体清晰可辨，个别词汇的重音或尾音还可以更饱满。'
        : score >= 55
          ? '基本能够识别主干内容，建议重点纠正标红词汇的元音与辅音口型。'
          : '识别匹配度偏低，建议先慢速跟读标准示范，逐词练熟后再整句朗读。';

  return {
    score,
    matchedCount,
    totalCount: targetTokens.length,
    wordMatches,
    feedbackZh,
    tips,
  };
}

const CORE_BASIC_DICT: Record<string, { ipa: string; pos: string; meaningZh: string }> = {
  hello: { ipa: '/həˈləʊ/', pos: 'interj.', meaningZh: '你好；喂' },
  hi: { ipa: '/haɪ/', pos: 'interj.', meaningZh: '嗨；你好' },
  name: { ipa: '/neɪm/', pos: 'n./v.', meaningZh: '名字；命名' },
  everyone: { ipa: '/ˈevriwʌn/', pos: 'pron.', meaningZh: '每人；人人；大家' },
  good: { ipa: '/ɡʊd/', pos: 'adj.', meaningZh: '好的；令人愉快的' },
  morning: { ipa: '/ˈmɔːnɪŋ/', pos: 'n.', meaningZh: '早晨；上午' },
  afternoon: { ipa: '/ˌɑːftəˈnuːn/', pos: 'n.', meaningZh: '下午' },
  evening: { ipa: '/ˈiːvnɪŋ/', pos: 'n.', meaningZh: '晚上；傍晚' },
  school: { ipa: '/skuːl/', pos: 'n.', meaningZh: '学校' },
  class: { ipa: '/klɑːs/', pos: 'n.', meaningZh: '班级；课' },
  teacher: { ipa: '/ˈtiːtʃə(r)/', pos: 'n.', meaningZh: '老师；教师' },
  student: { ipa: '/ˈstjuːdnt/', pos: 'n.', meaningZh: '学生' },
  friend: { ipa: '/frend/', pos: 'n.', meaningZh: '朋友' },
  family: { ipa: '/ˈfæməli/', pos: 'n.', meaningZh: '家庭；家人' },
  home: { ipa: '/həʊm/', pos: 'n./adv.', meaningZh: '家；在家' },
  time: { ipa: '/taɪm/', pos: 'n.', meaningZh: '时间；次数' },
  day: { ipa: '/deɪ/', pos: 'n.', meaningZh: '天；白天' },
  year: { ipa: '/jɪə(r)/', pos: 'n.', meaningZh: '年；岁' },
  old: { ipa: '/əʊld/', pos: 'adj.', meaningZh: '……岁的；老的；旧的' },
  new: { ipa: '/njuː/', pos: 'adj.', meaningZh: '新的' },
  like: { ipa: '/laɪk/', pos: 'v./prep.', meaningZh: '喜欢；像' },
  love: { ipa: '/lʌv/', pos: 'v./n.', meaningZh: '热爱；喜欢' },
  play: { ipa: '/pleɪ/', pos: 'v./n.', meaningZh: '玩；打（球）；演奏' },
  read: { ipa: '/riːd/', pos: 'v.', meaningZh: '阅读；读' },
  write: { ipa: '/raɪt/', pos: 'v.', meaningZh: '写；写作' },
  speak: { ipa: '/spiːk/', pos: 'v.', meaningZh: '说（某种语言）；发言' },
  listen: { ipa: '/ˈlɪsn/', pos: 'v.', meaningZh: '听；倾听' },
  book: { ipa: '/bʊk/', pos: 'n.', meaningZh: '书；书籍' },
  english: { ipa: '/ˈɪŋɡlɪʃ/', pos: 'n./adj.', meaningZh: '英语；英国的' },
  music: { ipa: '/ˈmjuːzɪk/', pos: 'n.', meaningZh: '音乐' },
  table: { ipa: '/ˈteɪbl/', pos: 'n.', meaningZh: '桌子' },
  tennis: { ipa: '/ˈtenɪs/', pos: 'n.', meaningZh: '网球' },
  free: { ipa: '/friː/', pos: 'adj.', meaningZh: '空闲的；免费的；自由的' },
  happy: { ipa: '/ˈhæpi/', pos: 'adj.', meaningZh: '开心的；幸福的' },
  help: { ipa: '/help/', pos: 'v./n.', meaningZh: '帮助' },
  make: { ipa: '/meɪk/', pos: 'v.', meaningZh: '制造；使；交（朋友）' },
  meet: { ipa: '/miːt/', pos: 'v.', meaningZh: '遇见；结识' },
  nice: { ipa: '/naɪs/', pos: 'adj.', meaningZh: '令人愉快的；友好的' },
  thank: { ipa: '/θæŋk/', pos: 'v.', meaningZh: '感谢' },
  please: { ipa: '/pliːz/', pos: 'interj.', meaningZh: '请' },
  from: { ipa: '/frɒm/', pos: 'prep.', meaningZh: '从……来；来自' },
  with: { ipa: '/wɪð/', pos: 'prep.', meaningZh: '和……一起；带有' },
  about: { ipa: '/əˈbaʊt/', pos: 'prep.', meaningZh: '关于；大约' },
  after: { ipa: '/ˈɑːftə(r)/', pos: 'prep./conj.', meaningZh: '在……之后' },
  before: { ipa: '/bɪˈfɔː(r)/', pos: 'prep./conj.', meaningZh: '在……之前' },
  because: { ipa: '/bɪˈkɒz/', pos: 'conj.', meaningZh: '因为' },
  think: { ipa: '/θɪŋk/', pos: 'v.', meaningZh: '认为；思考' },
  know: { ipa: '/nəʊ/', pos: 'v.', meaningZh: '知道；了解' },
  learn: { ipa: '/lɜːn/', pos: 'v.', meaningZh: '学习；学会' },
  study: { ipa: '/ˈstʌdi/', pos: 'v./n.', meaningZh: '学习；研究' },
  work: { ipa: '/wɜːk/', pos: 'v./n.', meaningZh: '工作；起作用' },
  live: { ipa: '/lɪv/', pos: 'v.', meaningZh: '居住；生活' },
  city: { ipa: '/ˈsɪti/', pos: 'n.', meaningZh: '城市' },
  world: { ipa: '/wɜːld/', pos: 'n.', meaningZh: '世界' },
  water: { ipa: '/ˈwɔːtə(r)/', pos: 'n./v.', meaningZh: '水；浇水' },
  food: { ipa: '/fuːd/', pos: 'n.', meaningZh: '食物' },
  animal: { ipa: '/ˈænɪml/', pos: 'n.', meaningZh: '动物' },
  science: { ipa: '/ˈsaɪəns/', pos: 'n.', meaningZh: '科学' },
  nature: { ipa: '/ˈneɪtʃə(r)/', pos: 'n.', meaningZh: '自然；大自然' },
  people: { ipa: '/ˈpiːpl/', pos: 'n.', meaningZh: '人；人们' },
  child: { ipa: '/tʃaɪld/', pos: 'n.', meaningZh: '儿童；孩子' },
  children: { ipa: '/ˈtʃɪldrən/', pos: 'n.', meaningZh: '孩子们（child 复数）' },
  great: { ipa: '/ɡreɪt/', pos: 'adj.', meaningZh: '极好的；伟大的' },
  important: { ipa: '/ɪmˈpɔːtnt/', pos: 'adj.', meaningZh: '重要的' },
  interesting: { ipa: '/ˈɪntrəstɪŋ/', pos: 'adj.', meaningZh: '有趣的' },
  useful: { ipa: '/ˈjuːsfl/', pos: 'adj.', meaningZh: '有用的' },
  better: { ipa: '/ˈbetə(r)/', pos: 'adj./adv.', meaningZh: '更好的（good/well 比较级）' },
  thirteen: { ipa: '/ˌθɜːˈtiːn/', pos: 'num.', meaningZh: '十三' },
  fourteen: { ipa: '/ˌfɔːˈtiːn/', pos: 'num.', meaningZh: '十四' },
  fifteen: { ipa: '/ˌfɪfˈtiːn/', pos: 'num.', meaningZh: '十五' },
  favourite: { ipa: '/ˈfeɪvərɪt/', pos: 'adj./n.', meaningZh: '最喜欢的（人或物）' },
  favorite: { ipa: '/ˈfeɪvərɪt/', pos: 'adj./n.', meaningZh: '最喜欢的（美式拼写）' },
  share: { ipa: '/ʃeə(r)/', pos: 'v.', meaningZh: '分享；合用' },
  now: { ipa: '/naʊ/', pos: 'adv.', meaningZh: '现在；目前' },
  today: { ipa: '/təˈdeɪ/', pos: 'adv./n.', meaningZh: '今天' },
  very: { ipa: '/ˈveri/', pos: 'adv.', meaningZh: '非常；很' },
  many: { ipa: '/ˈmeni/', pos: 'det./pron.', meaningZh: '许多的（接可数名词复数）' },
  much: { ipa: '/mʌtʃ/', pos: 'det./adv.', meaningZh: '许多；非常' },
  can: { ipa: '/kæn/', pos: 'modal v.', meaningZh: '能；可以' },
  will: { ipa: '/wɪl/', pos: 'modal v.', meaningZh: '将要；会' },
  should: { ipa: '/ʃʊd/', pos: 'modal v.', meaningZh: '应该' },
  have: { ipa: '/hæv/', pos: 'v.', meaningZh: '有；吃；进行' },
  has: { ipa: '/hæz/', pos: 'v.', meaningZh: '有（have 第三人称单数）' },
  am: { ipa: '/æm/', pos: 'v.', meaningZh: '是（be 动词第一人称单数）' },
  is: { ipa: '/ɪz/', pos: 'v.', meaningZh: '是（be 动词第三人称单数）' },
  are: { ipa: '/ɑː(r)/', pos: 'v.', meaningZh: '是（be 动词复数/第二人称）' },
};

/**
 * Looks up a clicked English word inside the curriculum vocabulary bank (plus primary-school core words),
 * handling common morphological inflections (-s, -es, -ies, -ed, -ied, -ing).
 */
export function lookupWordInVocabulary(
  rawWord: string,
  vocabulary: VocabularyWord[],
): VocabularyWord | null {
  const clean = rawWord
    .toLowerCase()
    .replace(/^[^a-z]+|[^a-z]+$/gi, '')
    .trim();
  if (!clean || clean.length < 2) return null;

  const candidates = new Set<string>([clean]);
  if (clean.endsWith('ies') && clean.length > 4) candidates.add(`${clean.slice(0, -3)}y`);
  if (clean.endsWith('es') && clean.length > 3) candidates.add(clean.slice(0, -2));
  if (clean.endsWith('s') && clean.length > 3) candidates.add(clean.slice(0, -1));
  if (clean.endsWith('ied') && clean.length > 4) candidates.add(`${clean.slice(0, -3)}y`);
  if (clean.endsWith('ed') && clean.length > 3) {
    candidates.add(clean.slice(0, -2));
    candidates.add(clean.slice(0, -1));
  }
  if (clean.endsWith('ing') && clean.length > 5) {
    const base = clean.slice(0, -3);
    candidates.add(base);
    candidates.add(`${base}e`);
    if (base.length >= 2 && base[base.length - 1] === base[base.length - 2]) {
      candidates.add(base.slice(0, -1));
    }
  }

  for (const cand of candidates) {
    const exact = vocabulary.find((v) => v.word.trim().toLowerCase() === cand);
    if (exact) return exact;
  }

  // Fallback to primary-school high-frequency core English words
  for (const cand of candidates) {
    const basic = CORE_BASIC_DICT[cand];
    if (basic) {
      return {
        id: `basic-${cand}`,
        word: cand,
        ipa: basic.ipa,
        pos: basic.pos,
        meaningZh: basic.meaningZh,
        bookId: '7a',
        unitId: 'primary-core',
        unitLabel: '小学核心高频词',
        topic: '基础高频词',
        exampleEn: '',
        exampleZh: '',
        source: '教材目录信息',
      };
    }
  }

  return null;
}
