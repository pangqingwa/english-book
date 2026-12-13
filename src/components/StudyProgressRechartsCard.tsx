import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Activity, BarChart3, Flame, TrendingUp } from 'lucide-react';
import type { NavSectionId, StudySessionLog } from '../types/learning';
import {
  buildModuleCompletionData,
  buildModuleHabitHeatmapData,
  buildStudyDurationSeries,
  type ModuleCompletionItem,
  type ModuleHabitHeatmapCell,
  type StudyDurationTrendPoint,
} from '../utils/dashboardAnalytics';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface StudyProgressRechartsCardProps {
  studyLogs: StudySessionLog[];
  dailyGoalMinutes: number;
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
  onNavigate: (section: NavSectionId) => void;
}

type AnalyticsTab = 'duration_line' | 'module_completion' | 'habit_heatmap';

const HEATMAP_FILLS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: '#f1f5f9',
  1: '#dbeafe',
  2: '#93c5fd',
  3: '#3b82f6',
  4: '#1d4ed8',
};

const HEATMAP_STROKES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: '#e2e8f0',
  1: '#bfdbfe',
  2: '#60a5fa',
  3: '#2563eb',
  4: '#1e40af',
};

interface HeatmapCellShapeProps {
  cx?: number;
  cy?: number;
  payload?: ModuleHabitHeatmapCell;
  fills?: Record<0 | 1 | 2 | 3 | 4, string>;
  strokes?: Record<0 | 1 | 2 | 3 | 4, string>;
}

const HeatmapCellShape: React.FC<HeatmapCellShapeProps> = ({
  cx,
  cy,
  payload,
  fills = HEATMAP_FILLS,
  strokes = HEATMAP_STROKES,
}) => {
  if (typeof cx !== 'number' || typeof cy !== 'number' || !payload) return null;
  const size = 22;
  const fill = fills[payload.intensityLevel];
  const stroke = strokes[payload.intensityLevel];
  return (
    <rect
      x={cx - size / 2}
      y={cy - size / 2}
      width={size}
      height={size}
      rx={5}
      ry={5}
      fill={fill}
      stroke={stroke}
      strokeWidth={1}
    />
  );
};

interface CustomTooltipPayloadItem<T> {
  payload?: T;
}

interface CustomTooltipProps<T> {
  active?: boolean;
  payload?: CustomTooltipPayloadItem<T>[];
}

const DurationTooltip: React.FC<CustomTooltipProps<StudyDurationTrendPoint>> = ({
  active,
  payload,
}) => {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs space-y-1">
      <div className="font-bold text-slate-900">
        {item.dateKey}（{item.weekday}）
      </div>
      <div className="text-blue-700 font-semibold font-mono">
        学习时长：{item.minutes} 分钟
        {item.goalMet ? ' · 已达标' : `（目标 ${item.goalMinutes} 分钟）`}
      </div>
      <div className="text-slate-600">练习次数：{item.sessions} 次</div>
      <div className="text-slate-500">主修模块：{item.topModuleLabel}</div>
    </div>
  );
};

const ModuleCompletionTooltip: React.FC<CustomTooltipProps<ModuleCompletionItem>> = ({
  active,
  payload,
}) => {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs space-y-1">
      <div className="font-bold text-slate-900">{item.name}</div>
      <div className="text-blue-700 font-semibold font-mono">
        完成度：{item.completionPct}%（{item.completed} / {item.total}）
      </div>
      <div className="text-slate-600">近 14 天投入：{item.recentMinutes} 分钟</div>
    </div>
  );
};

const HeatmapTooltip: React.FC<CustomTooltipProps<ModuleHabitHeatmapCell>> = ({
  active,
  payload,
}) => {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs space-y-1">
      <div className="font-bold text-slate-900">
        {item.dateKey} · {item.moduleName}
      </div>
      <div className="text-blue-700 font-semibold font-mono">
        当日练习：{item.minutes} 分钟（{item.sessions} 次）
      </div>
      <div className="text-slate-500">
        {item.intensityLevel === 0
          ? '当日该模块未练习'
          : item.intensityLevel >= 3
            ? '高强度专注复习'
            : '常规巩固练习'}
      </div>
    </div>
  );
};

export const StudyProgressRechartsCard: React.FC<StudyProgressRechartsCardProps> = ({
  studyLogs,
  dailyGoalMinutes,
  completedUnits,
  totalUnits,
  learnedOrMasteredVocab,
  totalVocab,
  completedGrammar,
  totalGrammar,
  practicedPhonemes,
  totalPhonemes,
  completedListenings,
  totalListenings,
  completedReadings,
  totalReadings,
  savedWritingsCount,
  totalWritingPrompts,
  onNavigate,
}) => {
  const themeMode = useDocumentThemeMode();
  const chartPalette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('duration_line');

  const durationSummary = useMemo(
    () => buildStudyDurationSeries(studyLogs, dailyGoalMinutes, 14),
    [studyLogs, dailyGoalMinutes],
  );

  const moduleData = useMemo(
    () =>
      buildModuleCompletionData({
        completedUnits,
        totalUnits,
        learnedOrMasteredVocab,
        totalVocab,
        completedGrammar,
        totalGrammar,
        practicedPhonemes,
        totalPhonemes,
        completedListenings,
        totalListenings,
        completedReadings,
        totalReadings,
        savedWritingsCount,
        totalWritingPrompts,
        studyLogs,
      }),
    [
      completedUnits,
      totalUnits,
      learnedOrMasteredVocab,
      totalVocab,
      completedGrammar,
      totalGrammar,
      practicedPhonemes,
      totalPhonemes,
      completedListenings,
      totalListenings,
      completedReadings,
      totalReadings,
      savedWritingsCount,
      totalWritingPrompts,
      studyLogs,
    ],
  );

  const heatmapData = useMemo(
    () => buildModuleHabitHeatmapData(studyLogs, 14),
    [studyLogs],
  );

  const avgModuleCompletionPct = useMemo(() => {
    if (moduleData.length === 0) return 0;
    const sum = moduleData.reduce((acc, m) => acc + m.completionPct, 0);
    return Math.round(sum / moduleData.length);
  }, [moduleData]);

  const durationYMax = Math.max(
    dailyGoalMinutes + 10,
    durationSummary.maxMinutes + 10,
    40,
  );

  return (
    <section
      data-testid="recharts-study-analytics-card"
      aria-label="学习时长与各模块练习完成度图表"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      {/* Header & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <Activity className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              学习时长与各模块复习进度
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              直观追踪近 14 天每日复习时长趋势、7 大英语专项模块完成度及「日期 × 模块」复习习惯热力分布
            </p>
          </div>
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg"
          role="tablist"
          aria-label="可视化图表切换"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'duration_line'}
            data-testid="recharts-tab-duration"
            onClick={() => setActiveTab('duration_line')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === 'duration_line'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>学习时长折线图</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'module_completion'}
            data-testid="recharts-tab-modules"
            onClick={() => setActiveTab('module_completion')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === 'module_completion'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>各模块完成度</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'habit_heatmap'}
            data-testid="recharts-tab-heatmap"
            onClick={() => setActiveTab('habit_heatmap')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === 'habit_heatmap'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>复习习惯热力图</span>
          </button>
        </div>
      </div>

      {/* Compact Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500">近 14 天累计时长</div>
          <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">
            {durationSummary.totalMinutes}{' '}
            <span className="text-xs font-normal text-slate-500">分钟</span>
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500">日均学习 / 达标天数</div>
          <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">
            {durationSummary.averageMinutes}{' '}
            <span className="text-xs font-normal text-slate-500">
              分/天 · 达标 {durationSummary.goalMetDays} 天
            </span>
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500">七大模块综合完成率</div>
          <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-blue-700">
            {avgModuleCompletionPct}%
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500">近 14 天主修偏好模块</div>
          <div className="mt-0.5 text-base font-bold text-slate-900 truncate">
            {heatmapData.mostPracticedModule}
          </div>
        </div>
      </div>

      {/* Tab 1: 14-Day Study Duration Area/Line Chart */}
      {activeTab === 'duration_line' && (
        <div data-testid="recharts-duration-panel" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>蓝色折线：每日学习分钟数 · 浅灰柱状：当日练习次数 · 虚线：每日目标（{dailyGoalMinutes} 分钟）</span>
            <span className="font-mono">活跃 {durationSummary.activeDays}/14 天</span>
          </div>
          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={durationSummary.points}
                margin={{ top: 14, right: 16, left: -10, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="studyDurationAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={chartPalette.gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: chartPalette.tickFill }}
                  axisLine={{ stroke: chartPalette.axisStroke }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  domain={[0, durationYMax]}
                  tick={{ fontSize: 11, fill: chartPalette.tickFill }}
                  axisLine={false}
                  tickLine={false}
                  unit="分"
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: chartPalette.tickFill }}
                  axisLine={false}
                  tickLine={false}
                  unit="次"
                />
                <Tooltip content={<DurationTooltip />} />
                <ReferenceLine
                  yAxisId="left"
                  y={dailyGoalMinutes}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{
                    value: `每日目标 ${dailyGoalMinutes}m`,
                    position: 'insideTopRight',
                    fill: chartPalette.referenceGoalLabelFill,
                    fontSize: 11,
                  }}
                />
                <Bar
                  yAxisId="right"
                  dataKey="sessions"
                  name="练习次数"
                  fill={chartPalette.barNeutralFill}
                  radius={[4, 4, 0, 0]}
                  barSize={14}
                  isAnimationActive={false}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="minutes"
                  name="学习时长"
                  stroke={chartPalette.isNight ? '#60a5fa' : '#2563eb'}
                  strokeWidth={2.5}
                  fill="url(#studyDurationAreaFill)"
                  dot={{ r: 3.5, fill: chartPalette.isNight ? '#60a5fa' : '#2563eb', strokeWidth: 1.5, stroke: chartPalette.dotStroke }}
                  activeDot={{ r: 5.5, fill: chartPalette.isNight ? '#93c5fd' : '#1d4ed8', stroke: chartPalette.dotStroke, strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Tab 2: Module Completion Bar + Recent Minutes Line */}
      {activeTab === 'module_completion' && (
        <div data-testid="recharts-modules-panel" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>柱状条：各模块当前完成度百分比（0–100%） · 橙色折线：近 14 天该模块投入分钟数</span>
            <span>点击下方模块卡片可直达查漏补缺</span>
          </div>

          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={moduleData}
                margin={{ top: 14, right: 16, left: -10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={chartPalette.gridStroke} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: chartPalette.strongTickFill, fontWeight: 500 }}
                  axisLine={{ stroke: chartPalette.axisStroke }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="pct"
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: chartPalette.tickFill }}
                  axisLine={false}
                  tickLine={false}
                  unit="%"
                />
                <YAxis
                  yAxisId="mins"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: chartPalette.isNight ? '#fbbf24' : '#d97706' }}
                  axisLine={false}
                  tickLine={false}
                  unit="分"
                />
                <Tooltip content={<ModuleCompletionTooltip />} />
                <Bar
                  yAxisId="pct"
                  dataKey="completionPct"
                  name="完成度"
                  radius={[6, 6, 0, 0]}
                  barSize={30}
                  isAnimationActive={false}
                >
                  {moduleData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} fillOpacity={0.88} />
                  ))}
                </Bar>
                <Line
                  yAxisId="mins"
                  type="monotone"
                  dataKey="recentMinutes"
                  name="近14天时长"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#f59e0b', stroke: chartPalette.dotStroke, strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {moduleData.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => onNavigate(m.navSection)}
                className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-800 truncate">{m.name}</span>
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: m.color }}
                  />
                </div>
                <div className="mt-1 text-sm font-bold font-mono tabular-nums text-slate-900">
                  {m.completionPct}%
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {m.completed}/{m.total}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Recharts ScatterChart Module x Day Habit Heatmap */}
      {activeTab === 'habit_heatmap' && (
        <div data-testid="recharts-heatmap-panel" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>横轴：近 14 天日期 · 纵轴：7 大英语专项模块 · 颜色越深代表当日该模块复习越充分</span>
            <div className="flex items-center gap-1.5">
              <span>强度：</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  title={`强度 Lv.${lvl}`}
                  className="inline-block w-3.5 h-3.5 rounded-[3px] border"
                  style={{
                    backgroundColor: chartPalette.heatmapFills[lvl],
                    borderColor: chartPalette.heatmapStrokes[lvl],
                  }}
                />
              ))}
              <span>高</span>
            </div>
          </div>

          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 14, right: 18, left: 16, bottom: 8 }}>
                <XAxis
                  type="number"
                  dataKey="dayIndex"
                  domain={[-0.6, heatmapData.dayLabels.length - 0.4]}
                  ticks={heatmapData.dayLabels.map((_, idx) => idx)}
                  tickFormatter={(val: number) => heatmapData.dayLabels[val] ?? ''}
                  tick={{ fontSize: 11, fill: chartPalette.tickFill }}
                  axisLine={{ stroke: chartPalette.axisStroke }}
                  tickLine={false}
                />
                <YAxis
                  type="number"
                  dataKey="moduleIndex"
                  domain={[-0.6, heatmapData.moduleLabels.length - 0.4]}
                  ticks={heatmapData.moduleLabels.map((_, idx) => idx)}
                  tickFormatter={(val: number) => heatmapData.moduleLabels[val] ?? ''}
                  tick={{ fontSize: 11, fill: chartPalette.strongTickFill, fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                  width={76}
                  reversed
                />
                <ZAxis type="number" dataKey="intensityLevel" range={[360, 360]} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3', stroke: chartPalette.tickFill }}
                  content={<HeatmapTooltip />}
                />
                <Scatter
                  data={heatmapData.cells}
                  shape={
                    <HeatmapCellShape
                      fills={chartPalette.heatmapFills}
                      strokes={chartPalette.heatmapStrokes}
                    />
                  }
                  isAnimationActive={false}
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
};
