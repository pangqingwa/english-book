import type { NavSectionId, StudySessionLog } from '../types/learning';
import { getDateKey } from './storage';

export type StudyIntensityTier = 'high' | 'moderate' | 'light' | 'rest';

export interface WeeklyStudyOverviewDay {
  dateKey: string;
  label: string;
  shortLabel: string;
  axisLabel: string;
  minutes: number;
  trendMinutes: number;
  sessions: number;
  intensityTier: StudyIntensityTier;
  intensityLabelZh: string;
  intensityColor: string;
  topModuleLabel: string;
  isToday: boolean;
}

export interface IntensityDistributionItem {
  tier: StudyIntensityTier;
  labelZh: string;
  rangeLabelZh: string;
  daysCount: number;
  pct: number;
  color: string;
  textClass: string;
}

export interface WeeklyStudyOverviewSummary {
  days: WeeklyStudyOverviewDay[];
  totalMinutes: number;
  averageMinutes: number;
  activeDays: number;
  goalMetDays: number;
  peakMinutes: number;
  peakDayLabel: string;
  dailyGoalMinutes: number;
  moderateThresholdMinutes: number;
  intensityDistribution: IntensityDistributionItem[];
}

const MODULE_LABELS: Partial<Record<NavSectionId, string>> = {
  curriculum: '教材同步',
  vocabulary: '单词中心',
  grammar: '系统语法',
  pronunciation: '音标发音',
  listening: '听力训练',
  speaking: '口语训练',
  reading: '阅读理解',
  writing: '英语写作',
  quiz: '综合测验',
  mistakes: '错题本',
  zhongkao: '中考专项',
};

const INTENSITY_META: Record<
  StudyIntensityTier,
  { labelZh: string; color: string; textClass: string }
> = {
  high: { labelZh: '高强度达标', color: '#059669', textClass: 'text-emerald-700' },
  moderate: { labelZh: '中度推进', color: '#2563EB', textClass: 'text-blue-700' },
  light: { labelZh: '轻度热身', color: '#D97706', textClass: 'text-amber-700' },
  rest: { labelZh: '未打卡', color: '#CBD5E1', textClass: 'text-slate-500' },
};

export function classifyStudyIntensity(
  minutes: number,
  dailyGoalMinutes: number,
): StudyIntensityTier {
  const goal = Math.max(10, Math.round(dailyGoalMinutes || 30));
  const moderateFloor = Math.max(5, Math.round(goal * 0.5));
  if (minutes <= 0) return 'rest';
  if (minutes >= goal) return 'high';
  if (minutes >= moderateFloor) return 'moderate';
  return 'light';
}

export function buildWeeklyStudyOverviewData(
  studyLogs: StudySessionLog[],
  dailyGoalMinutes = 30,
  now = Date.now(),
): WeeklyStudyOverviewSummary {
  const goal = Math.max(10, Math.round(dailyGoalMinutes || 30));
  const moderateFloor = Math.max(5, Math.round(goal * 0.5));
  const baseDate = new Date(now);
  const midnight = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const weekdayLabels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  const byDate = new Map<
    string,
    { minutes: number; sessions: number; moduleMinutes: Map<NavSectionId, number> }
  >();

  for (const log of studyLogs) {
    const key = log.dateKey || getDateKey(log.timestamp);
    const entry = byDate.get(key) ?? {
      minutes: 0,
      sessions: 0,
      moduleMinutes: new Map<NavSectionId, number>(),
    };
    const mins = Math.max(0, Number(log.minutes) || 0);
    entry.minutes += mins;
    entry.sessions += 1;
    entry.moduleMinutes.set(log.module, (entry.moduleMinutes.get(log.module) ?? 0) + mins);
    byDate.set(key, entry);
  }

  const rawDays: Omit<WeeklyStudyOverviewDay, 'trendMinutes'>[] = [];
  const tierCounts: Record<StudyIntensityTier, number> = {
    high: 0,
    moderate: 0,
    light: 0,
    rest: 0,
  };

  let totalMinutes = 0;
  let activeDays = 0;
  let goalMetDays = 0;
  let peakMinutes = 0;
  let peakDayLabel = '暂无';

  for (let delta = -6; delta <= 0; delta++) {
    const d = new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() + delta);
    const dateKey = getDateKey(d.getTime());
    const label = `${d.getMonth() + 1}/${d.getDate()}`;
    const shortLabel = delta === 0 ? '今日' : weekdayLabels[d.getDay()];
    const entry = byDate.get(dateKey);
    const minutes = Math.round(entry?.minutes ?? 0);
    const sessions = entry?.sessions ?? 0;

    let topModuleLabel = '暂无记录';
    if (entry && entry.moduleMinutes.size > 0) {
      let bestMod: NavSectionId | null = null;
      let bestMins = -1;
      for (const [mod, m] of entry.moduleMinutes.entries()) {
        if (m > bestMins) {
          bestMins = m;
          bestMod = mod;
        }
      }
      if (bestMod) {
        topModuleLabel = MODULE_LABELS[bestMod] ?? bestMod;
      }
    }

    const tier = classifyStudyIntensity(minutes, goal);
    const meta = INTENSITY_META[tier];
    tierCounts[tier] += 1;

    totalMinutes += minutes;
    if (minutes > 0 || sessions > 0) activeDays += 1;
    if (tier === 'high') goalMetDays += 1;
    if (minutes > peakMinutes) {
      peakMinutes = minutes;
      peakDayLabel = `${label} (${shortLabel})`;
    }

    rawDays.push({
      dateKey,
      label,
      shortLabel,
      axisLabel: `${label} ${shortLabel}`,
      minutes,
      sessions,
      intensityTier: tier,
      intensityLabelZh: meta.labelZh,
      intensityColor: meta.color,
      topModuleLabel,
      isToday: delta === 0,
    });
  }

  // 3-day trailing average to visualize smooth weekly trend over daily bars
  const days: WeeklyStudyOverviewDay[] = rawDays.map((day, idx) => {
    const start = Math.max(0, idx - 2);
    const slice = rawDays.slice(start, idx + 1);
    const avg = slice.reduce((sum, item) => sum + item.minutes, 0) / slice.length;
    return {
      ...day,
      trendMinutes: Number(avg.toFixed(1)),
    };
  });

  const intensityDistribution: IntensityDistributionItem[] = [
    {
      tier: 'high',
      labelZh: INTENSITY_META.high.labelZh,
      rangeLabelZh: `≥ ${goal} 分钟`,
      daysCount: tierCounts.high,
      pct: Math.round((tierCounts.high / 7) * 100),
      color: INTENSITY_META.high.color,
      textClass: INTENSITY_META.high.textClass,
    },
    {
      tier: 'moderate',
      labelZh: INTENSITY_META.moderate.labelZh,
      rangeLabelZh: `${moderateFloor}–${goal - 1} 分钟`,
      daysCount: tierCounts.moderate,
      pct: Math.round((tierCounts.moderate / 7) * 100),
      color: INTENSITY_META.moderate.color,
      textClass: INTENSITY_META.moderate.textClass,
    },
    {
      tier: 'light',
      labelZh: INTENSITY_META.light.labelZh,
      rangeLabelZh: `1–${Math.max(1, moderateFloor - 1)} 分钟`,
      daysCount: tierCounts.light,
      pct: Math.round((tierCounts.light / 7) * 100),
      color: INTENSITY_META.light.color,
      textClass: INTENSITY_META.light.textClass,
    },
    {
      tier: 'rest',
      labelZh: INTENSITY_META.rest.labelZh,
      rangeLabelZh: '0 分钟',
      daysCount: tierCounts.rest,
      pct: Math.round((tierCounts.rest / 7) * 100),
      color: INTENSITY_META.rest.color,
      textClass: INTENSITY_META.rest.textClass,
    },
  ];

  return {
    days,
    totalMinutes,
    averageMinutes: Math.round(totalMinutes / 7),
    activeDays,
    goalMetDays,
    peakMinutes,
    peakDayLabel,
    dailyGoalMinutes: goal,
    moderateThresholdMinutes: moderateFloor,
    intensityDistribution,
  };
}
