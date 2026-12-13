import type { NavSectionId, StudySessionLog } from '../types/learning';
import { getDateKey } from './storage';

const DAY_MS = 24 * 60 * 60 * 1000;

function toLocalMidnight(ts: number): Date {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Parses a strict YYYY-MM-DD string into a local midnight Date.
 * Rejects invalid formats or nonexistent calendar dates (e.g. 2027-02-30).
 */
export function parseLocalDateKey(dateKey: string): Date | null {
  if (!dateKey || typeof dateKey !== 'string') return null;
  const trimmed = dateKey.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2020 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const candidate = new Date(year, month - 1, day);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }
  return candidate;
}

/**
 * Returns the upcoming June 20th Zhongkao exam date in YYYY-MM-DD format.
 */
export function getDefaultZhongkaoDate(now = Date.now()): string {
  const today = toLocalMidnight(now);
  const thisYearJune20 = new Date(today.getFullYear(), 5, 20);
  const target =
    today.getTime() <= thisYearJune20.getTime()
      ? thisYearJune20
      : new Date(today.getFullYear() + 1, 5, 20);
  return getDateKey(target.getTime());
}

export interface ExamCountdownResult {
  valid: boolean;
  targetDateKey: string;
  remainingDays: number;
  weeks: number;
  extraDays: number;
  status: 'upcoming' | 'today' | 'passed';
  phaseLabel: string;
  encouragementZh: string;
  /** Progress towards a 365-day annual prep cycle (0-100) */
  cycleProgressPct: number;
}

export function computeExamCountdown(
  targetDateStr?: string,
  now = Date.now(),
): ExamCountdownResult {
  const fallbackKey = getDefaultZhongkaoDate(now);
  const parsed = targetDateStr ? parseLocalDateKey(targetDateStr) : parseLocalDateKey(fallbackKey);

  if (!parsed) {
    return {
      valid: false,
      targetDateKey: targetDateStr ?? '',
      remainingDays: 0,
      weeks: 0,
      extraDays: 0,
      status: 'passed',
      phaseLabel: '日期无效',
      encouragementZh: '请选择有效的目标考试日期。',
      cycleProgressPct: 0,
    };
  }

  const today = toLocalMidnight(now);
  const diffDays = Math.round((parsed.getTime() - today.getTime()) / DAY_MS);
  const targetDateKey = getDateKey(parsed.getTime());

  if (diffDays === 0) {
    return {
      valid: true,
      targetDateKey,
      remainingDays: 0,
      weeks: 0,
      extraDays: 0,
      status: 'today',
      phaseLabel: '决战今日',
      encouragementZh: '今天就是目标考试日，保持从容自信，稳定发挥！',
      cycleProgressPct: 100,
    };
  }

  if (diffDays < 0) {
    const passedDays = Math.abs(diffDays);
    return {
      valid: true,
      targetDateKey,
      remainingDays: diffDays,
      weeks: Math.floor(passedDays / 7),
      extraDays: passedDays % 7,
      status: 'passed',
      phaseLabel: '目标日已过',
      encouragementZh: `该目标日期已过去 ${passedDays} 天，可点击右侧更新为下一次阶段考或中考日期。`,
      cycleProgressPct: 100,
    };
  }

  const weeks = Math.floor(diffDays / 7);
  const extraDays = diffDays % 7;
  const cycleProgressPct = Math.max(
    4,
    Math.min(99, Math.round(((365 - Math.min(365, diffDays)) / 365) * 100)),
  );

  let phaseLabel = '夯实基础期';
  let encouragementZh = '每天坚持词汇复盘与听说精练，把基础打牢就是最大的冲刺优势。';
  if (diffDays <= 30) {
    phaseLabel = '考前冲刺期';
    encouragementZh = '最后 30 天重点清零错题本、限时刷中考真题听力与书面表达模板！';
  } else if (diffDays <= 100) {
    phaseLabel = '百日提分期';
    encouragementZh = '进入百日倒计时，按专题攻克阅读理解、16 大时态与中考听力高频场景。';
  } else if (diffDays <= 180) {
    phaseLabel = '强化突破期';
    encouragementZh = '稳步推进同步单元并结合错题精练，每天保持固定学习时长形成肌肉记忆。';
  }

  return {
    valid: true,
    targetDateKey,
    remainingDays: diffDays,
    weeks,
    extraDays,
    status: 'upcoming',
    phaseLabel,
    encouragementZh,
    cycleProgressPct,
  };
}

export interface StudyDurationTrendPoint {
  dateKey: string;
  label: string;
  weekday: string;
  minutes: number;
  sessions: number;
  goalMinutes: number;
  goalMet: boolean;
  isToday: boolean;
  topModuleLabel: string;
}

export interface StudyDurationTrendSummary {
  points: StudyDurationTrendPoint[];
  totalMinutes: number;
  averageMinutes: number;
  maxMinutes: number;
  goalMetDays: number;
  activeDays: number;
  totalSessions: number;
}

const MODULE_LABELS: Partial<Record<NavSectionId, string>> = {
  curriculum: '同步单元',
  vocabulary: '核心词汇',
  grammar: '系统语法',
  pronunciation: '音标发音',
  listening: '听力训练',
  speaking: '口语对话',
  reading: '阅读理解',
  writing: '写作练习',
  quiz: '综合测验',
  mistakes: '错题复习',
  zhongkao: '中考专项',
};

export function buildStudyDurationSeries(
  studyLogs: StudySessionLog[],
  dailyGoalMinutes: number,
  daysCount = 14,
  now = Date.now(),
): StudyDurationTrendSummary {
  const safeDays = Math.max(7, Math.min(30, daysCount));
  const goal = Math.max(5, Math.round(dailyGoalMinutes || 30));
  const baseDate = toLocalMidnight(now);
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

  const points: StudyDurationTrendPoint[] = [];
  let totalMinutes = 0;
  let maxMinutes = 0;
  let goalMetDays = 0;
  let activeDays = 0;
  let totalSessions = 0;

  for (let delta = -(safeDays - 1); delta <= 0; delta++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + delta);
    const key = getDateKey(d.getTime());
    const entry = byDate.get(key);
    const minutes = Math.round(entry?.minutes ?? 0);
    const sessions = entry?.sessions ?? 0;
    const goalMet = minutes >= goal;

    let topModuleLabel = '暂无练习';
    if (entry && entry.moduleMinutes.size > 0) {
      let bestMod: NavSectionId | null = null;
      let bestMin = -1;
      for (const [mod, m] of entry.moduleMinutes.entries()) {
        if (m > bestMin) {
          bestMin = m;
          bestMod = mod;
        }
      }
      if (bestMod) {
        topModuleLabel = MODULE_LABELS[bestMod] ?? bestMod;
      }
    }

    totalMinutes += minutes;
    if (minutes > maxMinutes) maxMinutes = minutes;
    if (goalMet) goalMetDays += 1;
    if (minutes > 0 || sessions > 0) activeDays += 1;
    totalSessions += sessions;

    points.push({
      dateKey: key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      weekday: delta === 0 ? '今日' : weekdayLabels[d.getDay()],
      minutes,
      sessions,
      goalMinutes: goal,
      goalMet,
      isToday: delta === 0,
      topModuleLabel,
    });
  }

  return {
    points,
    totalMinutes,
    averageMinutes: Math.round(totalMinutes / safeDays),
    maxMinutes,
    goalMetDays,
    activeDays,
    totalSessions,
  };
}

export interface ModuleCompletionItem {
  key: string;
  name: string;
  navSection: NavSectionId;
  completed: number;
  total: number;
  completionPct: number;
  recentMinutes: number;
  color: string;
}

export interface ModuleCompletionInput {
  completedUnits: number;
  totalUnits: number;
  learnedOrMasteredVocab: number;
  totalVocab: number;
  completedGrammar: number;
  totalGrammar: number;
  practicedPhonemes: number;
  totalPhonemes: number;
  completedListenings: number;
  totalListenings: number;
  completedReadings: number;
  totalReadings: number;
  savedWritingsCount: number;
  totalWritingPrompts: number;
  studyLogs: StudySessionLog[];
  now?: number;
}

export function buildModuleCompletionData(input: ModuleCompletionInput): ModuleCompletionItem[] {
  const now = input.now ?? Date.now();
  const baseDate = toLocalMidnight(now);
  const cutoffTs = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() - 13,
  ).getTime();

  const recentMinutesByMod = new Map<NavSectionId, number>();
  for (const log of input.studyLogs) {
    const parsed = parseLocalDateKey(log.dateKey);
    const ts = parsed ? parsed.getTime() : log.timestamp;
    if (ts >= cutoffTs) {
      recentMinutesByMod.set(
        log.module,
        (recentMinutesByMod.get(log.module) ?? 0) + Math.max(0, Number(log.minutes) || 0),
      );
    }
  }

  const calcPct = (done: number, total: number) =>
    total > 0 ? Math.min(100, Math.round((Math.max(0, done) / total) * 100)) : 0;

  const items: ModuleCompletionItem[] = [
    {
      key: 'curriculum',
      name: '同步单元',
      navSection: 'curriculum',
      completed: input.completedUnits,
      total: input.totalUnits,
      completionPct: calcPct(input.completedUnits, input.totalUnits),
      recentMinutes: Math.round(recentMinutesByMod.get('curriculum') ?? 0),
      color: '#2563eb',
    },
    {
      key: 'vocabulary',
      name: '核心词汇',
      navSection: 'vocabulary',
      completed: input.learnedOrMasteredVocab,
      total: input.totalVocab,
      completionPct: calcPct(input.learnedOrMasteredVocab, input.totalVocab),
      recentMinutes: Math.round(recentMinutesByMod.get('vocabulary') ?? 0),
      color: '#0891b2',
    },
    {
      key: 'grammar',
      name: '系统语法',
      navSection: 'grammar',
      completed: input.completedGrammar,
      total: input.totalGrammar,
      completionPct: calcPct(input.completedGrammar, input.totalGrammar),
      recentMinutes: Math.round(recentMinutesByMod.get('grammar') ?? 0),
      color: '#7c3aed',
    },
    {
      key: 'pronunciation',
      name: '音标发音',
      navSection: 'pronunciation',
      completed: input.practicedPhonemes,
      total: input.totalPhonemes,
      completionPct: calcPct(input.practicedPhonemes, input.totalPhonemes),
      recentMinutes: Math.round(recentMinutesByMod.get('pronunciation') ?? 0),
      color: '#db2777',
    },
    {
      key: 'listening',
      name: '听力训练',
      navSection: 'listening',
      completed: input.completedListenings,
      total: input.totalListenings,
      completionPct: calcPct(input.completedListenings, input.totalListenings),
      recentMinutes: Math.round(recentMinutesByMod.get('listening') ?? 0),
      color: '#d97706',
    },
    {
      key: 'reading',
      name: '阅读理解',
      navSection: 'reading',
      completed: input.completedReadings,
      total: input.totalReadings,
      completionPct: calcPct(input.completedReadings, input.totalReadings),
      recentMinutes: Math.round(recentMinutesByMod.get('reading') ?? 0),
      color: '#059669',
    },
    {
      key: 'writing',
      name: '英语写作',
      navSection: 'writing',
      completed: input.savedWritingsCount,
      total: input.totalWritingPrompts,
      completionPct: calcPct(input.savedWritingsCount, input.totalWritingPrompts),
      recentMinutes: Math.round(recentMinutesByMod.get('writing') ?? 0),
      color: '#4f46e5',
    },
  ];

  return items;
}

export const HEATMAP_MODULES: { id: NavSectionId; label: string }[] = [
  { id: 'curriculum', label: '同步单元' },
  { id: 'vocabulary', label: '核心词汇' },
  { id: 'grammar', label: '系统语法' },
  { id: 'listening', label: '听力训练' },
  { id: 'reading', label: '阅读理解' },
  { id: 'writing', label: '英语写作' },
  { id: 'quiz', label: '测验与错题' },
];

export interface ModuleHabitHeatmapCell {
  dayIndex: number;
  moduleIndex: number;
  dateKey: string;
  dayLabel: string;
  moduleId: NavSectionId;
  moduleName: string;
  minutes: number;
  sessions: number;
  intensityLevel: 0 | 1 | 2 | 3 | 4;
}

export interface ModuleHabitHeatmapData {
  cells: ModuleHabitHeatmapCell[];
  dayLabels: string[];
  moduleLabels: string[];
  activeCellsCount: number;
  mostPracticedModule: string;
}

function mapModuleToHeatmapRow(mod: NavSectionId): NavSectionId {
  if (mod === 'mistakes' || mod === 'zhongkao' || mod === 'quiz') return 'quiz';
  if (mod === 'pronunciation' || mod === 'speaking') return 'listening';
  const match = HEATMAP_MODULES.find((m) => m.id === mod);
  return match ? match.id : 'curriculum';
}

export function buildModuleHabitHeatmapData(
  studyLogs: StudySessionLog[],
  daysCount = 14,
  now = Date.now(),
): ModuleHabitHeatmapData {
  const safeDays = Math.max(7, Math.min(21, daysCount));
  const baseDate = toLocalMidnight(now);

  const dayKeys: string[] = [];
  const dayLabels: string[] = [];
  for (let delta = -(safeDays - 1); delta <= 0; delta++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + delta);
    dayKeys.push(getDateKey(d.getTime()));
    dayLabels.push(`${d.getMonth() + 1}/${d.getDate()}`);
  }

  const bucket = new Map<string, { minutes: number; sessions: number }>();
  const totalsByRow = new Map<string, number>();

  for (const log of studyLogs) {
    const key = log.dateKey || getDateKey(log.timestamp);
    if (!dayKeys.includes(key)) continue;
    const rowId = mapModuleToHeatmapRow(log.module);
    const cellKey = `${rowId}__${key}`;
    const prev = bucket.get(cellKey) ?? { minutes: 0, sessions: 0 };
    const mins = Math.max(0, Number(log.minutes) || 0);
    bucket.set(cellKey, {
      minutes: prev.minutes + mins,
      sessions: prev.sessions + 1,
    });
    totalsByRow.set(rowId, (totalsByRow.get(rowId) ?? 0) + mins);
  }

  const cells: ModuleHabitHeatmapCell[] = [];
  let activeCellsCount = 0;

  HEATMAP_MODULES.forEach((mod, moduleIndex) => {
    dayKeys.forEach((dateKey, dayIndex) => {
      const entry = bucket.get(`${mod.id}__${dateKey}`);
      const minutes = Math.round(entry?.minutes ?? 0);
      const sessions = entry?.sessions ?? 0;

      let intensityLevel: 0 | 1 | 2 | 3 | 4 = 0;
      if (minutes >= 30 || sessions >= 3) intensityLevel = 4;
      else if (minutes >= 18) intensityLevel = 3;
      else if (minutes >= 8) intensityLevel = 2;
      else if (minutes > 0 || sessions > 0) intensityLevel = 1;

      if (intensityLevel > 0) activeCellsCount += 1;

      cells.push({
        dayIndex,
        moduleIndex,
        dateKey,
        dayLabel: dayLabels[dayIndex],
        moduleId: mod.id,
        moduleName: mod.label,
        minutes,
        sessions,
        intensityLevel,
      });
    });
  });

  let mostPracticedModule = '尚无记录';
  let maxRowMins = 0;
  for (const mod of HEATMAP_MODULES) {
    const m = totalsByRow.get(mod.id) ?? 0;
    if (m > maxRowMins) {
      maxRowMins = m;
      mostPracticedModule = mod.label;
    }
  }

  return {
    cells,
    dayLabels,
    moduleLabels: HEATMAP_MODULES.map((m) => m.label),
    activeCellsCount,
    mostPracticedModule,
  };
}
