import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProsodyWordSegments,
  compareWaveformsAndProsody,
  estimatePitchHzFromTimeDomain,
  generateReferenceProsody,
  generateSimulatedUserSamples,
  normalizePitchHz,
} from './speechAnalysis';

test('estimatePitchHzFromTimeDomain detects periodic fundamental frequency accurately and rejects silence', () => {
  const sampleRate = 44100;
  const frameLen = 1024;

  const makeSine = (hz: number, amp = 0.45) => {
    const buf = new Float32Array(frameLen);
    for (let i = 0; i < frameLen; i++) {
      buf[i] = amp * Math.sin((2 * Math.PI * hz * i) / sampleRate);
    }
    return buf;
  };

  const detected160 = estimatePitchHzFromTimeDomain(makeSine(160), sampleRate);
  assert.ok(detected160 !== null, 'Expected non-null Hz for 160 Hz sine');
  assert.ok(Math.abs(detected160 - 160) <= 3.5, `Expected ~160 Hz, got ${detected160}`);

  const detected260 = estimatePitchHzFromTimeDomain(makeSine(260), sampleRate);
  assert.ok(detected260 !== null, 'Expected non-null Hz for 260 Hz sine');
  assert.ok(Math.abs(detected260 - 260) <= 4.5, `Expected ~260 Hz, got ${detected260}`);

  const silentBuf = new Float32Array(frameLen).fill(0.001);
  assert.equal(estimatePitchHzFromTimeDomain(silentBuf, sampleRate), null);
});

test('normalizePitchHz maps speaker F0 symmetrically around baseline into [0.12, 0.95]', () => {
  const base = normalizePitchHz(170, 170);
  const higher = normalizePitchHz(240, 170);
  const lower = normalizePitchHz(120, 170);

  assert.ok(Math.abs(base - 0.52) < 0.01);
  assert.ok(higher > base && higher <= 0.95);
  assert.ok(lower < base && lower >= 0.12);
});

test('buildProsodyWordSegments assigns proportional timeline bounds and rising/falling tail roles', () => {
  const yn = buildProsodyWordSegments('Do you like English music?');
  assert.equal(yn.isRisingQuestion, true);
  assert.equal(yn.wordSegments.length, 5);
  assert.equal(yn.wordSegments[0].startPct, 0);
  assert.equal(yn.wordSegments[4].endPct, 100);
  assert.equal(yn.wordSegments[4].expectedPitchRole, 'rising_tail');
  assert.equal(yn.wordSegments[2].expectedPitchRole, 'high_stress');

  const wh = buildProsodyWordSegments('Where do you live?');
  assert.equal(wh.isRisingQuestion, false);
  assert.equal(wh.wordSegments[3].expectedPitchRole, 'falling_tail');
});

test('compareWaveformsAndProsody distinguishes matched vs flat/wrong-tail pitch contours', () => {
  const sentence = 'Do you practice English pronunciation every day?';
  const ref = generateReferenceProsody(sentence, 64);
  assert.equal(ref.isRisingQuestion, true);
  assert.equal(ref.wordSegments.length, 7);

  const matchedSim = generateSimulatedUserSamples(sentence, 'matched', 64);
  const matchedRes = compareWaveformsAndProsody(
    sentence,
    matchedSim.rmsSamples,
    matchedSim.pitchHzSamples,
  );
  assert.equal(matchedRes.expectedTailDirection, 'rising');
  assert.equal(matchedRes.detectedTailDirection, 'rising');
  assert.ok(matchedRes.avgPitchHz !== null && matchedRes.avgPitchHz > 100);
  assert.ok(matchedRes.pitchRangeHz !== null && matchedRes.pitchRangeHz > 15);
  assert.ok(
    matchedRes.intonationAccuracyPct >= 80,
    `Expected matched intonation >= 80, got ${matchedRes.intonationAccuracyPct}`,
  );
  assert.equal(
    matchedRes.markers.find((m) => m.kind === 'intonation')?.hasDeviation,
    false,
  );

  const devSim = generateSimulatedUserSamples(sentence, 'deviation', 64);
  const devRes = compareWaveformsAndProsody(
    sentence,
    devSim.rmsSamples,
    devSim.pitchHzSamples,
  );
  assert.equal(devRes.detectedTailDirection, 'falling');
  assert.equal(
    devRes.markers.find((m) => m.kind === 'intonation')?.hasDeviation,
    true,
  );
  assert.ok(
    devRes.intonationAccuracyPct < matchedRes.intonationAccuracyPct,
    `Expected deviation intonation (${devRes.intonationAccuracyPct}) < matched (${matchedRes.intonationAccuracyPct})`,
  );
});
