import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStreakMilestoneSummary } from './streakMotivation';

test('computeStreakMilestoneSummary handles 0-day idle state accurately', () => {
  const res = computeStreakMilestoneSummary(0, false);
  assert.equal(res.currentStreakDays, 0);
  assert.equal(res.nextMilestoneDays, 3);
  assert.equal(res.daysRemaining, 3);
  assert.equal(res.milestoneProgressPct, 0);
  assert.equal(res.tierTitle, '开启连胜');
});

test('computeStreakMilestoneSummary progresses cleanly across milestones', () => {
  const day5 = computeStreakMilestoneSummary(5, true);
  assert.equal(day5.previousMilestoneDays, 3);
  assert.equal(day5.nextMilestoneDays, 7);
  assert.equal(day5.daysRemaining, 2);
  assert.equal(day5.milestoneProgressPct, 50);
  assert.equal(day5.tierTitle, '学习习惯新星');
  assert.match(day5.encouragementMessage, /再坚持 2 天/);

  const day7IdleToday = computeStreakMilestoneSummary(7, false);
  assert.equal(day7IdleToday.previousMilestoneDays, 7);
  assert.equal(day7IdleToday.nextMilestoneDays, 14);
  assert.equal(day7IdleToday.daysRemaining, 7);
  assert.equal(day7IdleToday.tierTitle, '7日连胜王者');
  assert.match(day7IdleToday.encouragementMessage, /延续连胜/);
});
