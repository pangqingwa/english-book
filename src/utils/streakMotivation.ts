export interface StreakMilestoneSummary {
  currentStreakDays: number;
  studiedToday: boolean;
  previousMilestoneDays: number;
  nextMilestoneDays: number;
  daysRemaining: number;
  milestoneProgressPct: number;
  tierTitle: string;
  encouragementMessage: string;
}

export const STREAK_MILESTONES = [3, 7, 14, 30, 60] as const;

export function computeStreakMilestoneSummary(
  streakDays: number,
  studiedToday: boolean,
): StreakMilestoneSummary {
  const safeStreak = Math.max(0, Math.floor(streakDays));

  let tierTitle = '开启连胜';
  if (safeStreak >= 30) tierTitle = '月度坚持学霸';
  else if (safeStreak >= 14) tierTitle = '半月毅力之星';
  else if (safeStreak >= 7) tierTitle = '7日连胜王者';
  else if (safeStreak >= 3) tierTitle = '学习习惯新星';
  else if (safeStreak >= 1) tierTitle = '迈出第一步';

  let previousMilestoneDays = 0;
  let nextMilestoneDays: number = STREAK_MILESTONES[STREAK_MILESTONES.length - 1];
  for (let i = 0; i < STREAK_MILESTONES.length; i++) {
    const milestone = STREAK_MILESTONES[i];
    if (safeStreak < milestone) {
      nextMilestoneDays = milestone;
      previousMilestoneDays = i > 0 ? STREAK_MILESTONES[i - 1] : 0;
      break;
    }
    if (i === STREAK_MILESTONES.length - 1) {
      previousMilestoneDays = 30;
      nextMilestoneDays = Math.max(60, safeStreak);
    }
  }

  const span = Math.max(1, nextMilestoneDays - previousMilestoneDays);
  const milestoneProgressPct =
    safeStreak >= nextMilestoneDays
      ? 100
      : Math.min(100, Math.max(0, Math.round(((safeStreak - previousMilestoneDays) / span) * 100)));

  const daysRemaining = Math.max(0, nextMilestoneDays - safeStreak);

  let encouragementMessage = '完成任意单词背诵、阅读或听力训练即可点亮今日打卡';
  if (studiedToday && safeStreak >= 7) {
    encouragementMessage = `今日已打卡！已连续坚持 ${safeStreak} 天，学习节奏非常稳定`;
  } else if (studiedToday) {
    encouragementMessage =
      daysRemaining > 0
        ? `今日已完成打卡！再坚持 ${daysRemaining} 天即可解锁 ${nextMilestoneDays} 天里程碑`
        : `今日已完成打卡！恭喜达成 ${nextMilestoneDays} 天里程碑`;
  } else if (safeStreak > 0) {
    encouragementMessage = `当前已连续 ${safeStreak} 天，今日完成 1 次训练即可延续连胜记录`;
  }

  return {
    currentStreakDays: safeStreak,
    studiedToday,
    previousMilestoneDays,
    nextMilestoneDays,
    daysRemaining,
    milestoneProgressPct,
    tierTitle,
    encouragementMessage,
  };
}
