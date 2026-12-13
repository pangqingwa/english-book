import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMaxCorrectStreak,
  generateComboParticles,
  getComboTierMeta,
  playAnswerFeedbackSound,
  playInteractiveSound,
  updateComboStreak,
} from './interactiveFeedback';

test('updateComboStreak increments consecutive correct answers and unlocks milestones', () => {
  const s1 = updateComboStreak(0, 0, true);
  assert.equal(s1.streak, 1);
  assert.equal(s1.bestStreak, 1);
  assert.equal(s1.tier, 'none');
  assert.equal(s1.isMilestone, false);

  const s2 = updateComboStreak(s1.streak, s1.bestStreak, true);
  assert.equal(s2.streak, 2);
  assert.equal(s2.tier, 'warm');
  assert.equal(s2.badgeText, '2 连击');
  assert.equal(s2.isMilestone, false);

  const s3 = updateComboStreak(s2.streak, s2.bestStreak, true);
  assert.equal(s3.streak, 3);
  assert.equal(s3.tier, 'hot');
  assert.equal(s3.isMilestone, true);
  assert.match(s3.badgeText, /3 连击/);

  const s5 = updateComboStreak(4, 4, true);
  assert.equal(s5.streak, 5);
  assert.equal(s5.tier, 'streak');
  assert.equal(s5.isMilestone, true);

  const s10 = updateComboStreak(9, 9, true);
  assert.equal(s10.streak, 10);
  assert.equal(s10.tier, 'legend');
  assert.equal(s10.isMilestone, true);
});

test('updateComboStreak resets current streak on mistake while preserving bestStreak', () => {
  const reset = updateComboStreak(6, 8, false);
  assert.equal(reset.streak, 0);
  assert.equal(reset.bestStreak, 8);
  assert.equal(reset.tier, 'none');
  assert.equal(reset.badgeText, '');
  assert.equal(reset.isMilestone, false);
});

test('getComboTierMeta handles negative and zero safely', () => {
  assert.deepEqual(getComboTierMeta(0), { tier: 'none', badgeText: '', isMilestone: false });
  assert.deepEqual(getComboTierMeta(-3), { tier: 'none', badgeText: '', isMilestone: false });
});

test('computeMaxCorrectStreak returns longest consecutive true run', () => {
  assert.equal(computeMaxCorrectStreak([]), 0);
  assert.equal(computeMaxCorrectStreak([false, false]), 0);
  assert.equal(computeMaxCorrectStreak([true, false, true, true, true, false, true, true]), 3);
  assert.equal(computeMaxCorrectStreak([true, true, true, true, true]), 5);
});

test('generateComboParticles scales density across combo tiers with bounded compositor geometry', () => {
  assert.deepEqual(generateComboParticles(0), []);
  assert.deepEqual(generateComboParticles(-2), []);

  const p1 = generateComboParticles(1, 7);
  const p2 = generateComboParticles(2, 7);
  const p3 = generateComboParticles(3, 7);
  const p5 = generateComboParticles(5, 7);
  const p10 = generateComboParticles(10, 7);

  assert.equal(p1.length, 8);
  assert.equal(p2.length, 12);
  assert.equal(p3.length, 16);
  assert.equal(p5.length, 20);
  assert.equal(p10.length, 24);

  // Deterministic for same inputs
  assert.deepEqual(generateComboParticles(3, 7), p3);

  for (const p of p10) {
    assert.ok(Number.isFinite(p.tx) && Math.abs(p.tx) <= 180);
    assert.ok(Number.isFinite(p.ty) && Math.abs(p.ty) <= 180);
    assert.ok(p.durationMs >= 500 && p.durationMs <= 950);
    assert.ok(p.delayMs >= 0 && p.delayMs <= 120);
    assert.ok(p.sizePx >= 6 && p.sizePx <= 12);
  }
});

test('playInteractiveSound and playAnswerFeedbackSound safely no-op when disabled or in Node', () => {
  assert.equal(playInteractiveSound('correct', { enabled: false }), false);
  assert.equal(playInteractiveSound('flip', { enabled: false }), false);
  assert.equal(playInteractiveSound('correct', { enabled: true }), false);
  assert.equal(playAnswerFeedbackSound(true, 3, false), false);
  assert.equal(playAnswerFeedbackSound(false, 0, true), false);
});
