import React, { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarDays, Flame } from 'lucide-react';
import type { StudySessionLog } from '../types/learning';
import {
  buildWeeklyStudyOverviewData,
  type WeeklyStudyOverviewDay,
} from '../utils/weeklyStudyOverview';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface WeeklyOverviewRechartsCardProps {
  studyLogs: StudySessionLog[];
  dailyGoalMinutes?: number;
}

interface CustomTooltipPayload {
  payload?: WeeklyStudyOverviewDay;
}

const WeeklyOverviewTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayload[];
}> = ({ active, payload }) => {
  const day = payload?.[0]?.payload;
  if (!active || !day) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-md text-xs space-y-1">
      <div className="font-semibold text-slate-900">
        {day.dateKey} · {day.shortLabel}
      </div>
      <div className="font-mono tabular-nums text-blue-700 font-semibold">
        当日学习：{day.minutes} 分钟（7日趋势均值 {day.trendMinutes} 分钟）
      </div>
      <div className="flex items-center gap-1.5 text-slate-700">
        <span
          className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
          style={{ backgroundColor: day.intensityColor }}
          aria-hidden="true"
        />
        <span>学习强度：{day.intensityLabelZh}</span>
      </div>
      <div className="text-slate-500 tabular-nums">
        练习次数：{day.sessions} 次 · 主修：{day.topModuleLabel}
      </div>
    </div>
  );
};

export const WeeklyOverviewRechartsCard: React.FC<WeeklyOverviewRechartsCardProps> = ({
  studyLogs,
  dailyGoalMinutes = 30,
}) => {
  const themeMode = useDocumentThemeMode();
  const chartPalette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const overview = useMemo(
    () => buildWeeklyStudyOverviewData(studyLogs, dailyGoalMinutes),
    [studyLogs, dailyGoalMinutes],
  );

  return (
    <section
      data-testid="weekly-study-overview-card"
      aria-label="本周学习概览"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-slate-900">本周学习概览</h3>
          </div>
          <p className="text-xs text-slate-500">
            基于过去 7 天真实学习日志，使用组合柱线图同步呈现每日时长趋势、3 日平滑走势与学习强度分级
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
          <span>
            本周累计 <strong className="font-mono text-slate-900">{overview.totalMinutes}</strong> 分钟
          </span>
          <span aria-hidden="true">·</span>
          <span>
            日均 <strong className="font-mono text-slate-900">{overview.averageMinutes}</strong> 分钟
          </span>
          <span aria-hidden="true">·</span>
          <span>
            高强度达标 <strong className="font-mono text-emerald-700">{overview.goalMetDays}/7</strong> 天
          </span>
          <span aria-hidden="true">·</span>
          <span>
            峰值日 <strong className="font-mono text-slate-900">{overview.peakDayLabel}</strong>
          </span>
        </div>
      </div>

      {/* Main Recharts ComposedChart: Bar (Minutes colored by intensity) + Line (Trend) */}
      <div
        data-testid="weekly-overview-recharts"
        className="w-full h-64 min-w-0 border border-slate-100 rounded-lg p-2 bg-white"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={overview.days}
            margin={{ top: 14, right: 18, left: -10, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={chartPalette.gridStroke} vertical={false} />
            <XAxis
              dataKey="axisLabel"
              tick={{ fill: chartPalette.strongTickFill, fontSize: 11 }}
              axisLine={{ stroke: chartPalette.axisStroke }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: chartPalette.tickFill, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value: number) => `${value}m`}
              domain={[
                0,
                (dataMax: number) =>
                  Math.max(overview.dailyGoalMinutes + 10, Math.ceil((dataMax + 10) / 10) * 10),
              ]}
            />
            <ReferenceLine
              y={overview.dailyGoalMinutes}
              stroke="#10b981"
              strokeDasharray="4 4"
              label={{
                value: `达标线 ${overview.dailyGoalMinutes}m`,
                position: 'insideTopRight',
                fill: chartPalette.isNight ? '#6ee7b7' : '#059669',
                fontSize: 11,
              }}
            />
            <Tooltip
              cursor={{ fill: chartPalette.tooltipCursorFill }}
              content={<WeeklyOverviewTooltip />}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: chartPalette.tickFill }} />
            <Bar
              dataKey="minutes"
              name="当日学习时长 (分钟)"
              fill="#2563EB"
              barSize={26}
              radius={[6, 6, 0, 0]}
              isAnimationActive={false}
            >
              {overview.days.map((day) => (
                <Cell key={day.dateKey} fill={day.intensityColor} />
              ))}
            </Bar>
            <Line
              type="monotone"
              dataKey="trendMinutes"
              name="学习时长趋势线"
              stroke={chartPalette.primaryLineStroke}
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: chartPalette.primaryLineStroke, stroke: chartPalette.dotStroke, strokeWidth: 1.5 }}
              activeDot={{ r: 5.5, fill: chartPalette.primaryLineStroke, stroke: chartPalette.dotStroke, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Intensity Distribution Strip */}
      <div
        data-testid="weekly-intensity-distribution"
        className="pt-2 border-t border-slate-100 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-slate-800">
            <Flame className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
            <span>过去 7 天学习强度分布标注</span>
          </div>
          <span className="text-slate-500 tabular-nums">
            活跃 {overview.activeDays}/7 天 · 目标 {overview.dailyGoalMinutes} 分钟/天
          </span>
        </div>

        {/* Proportional 7-day intensity distribution bar */}
        <div
          className="h-2.5 w-full rounded-full overflow-hidden bg-slate-100 flex"
          role="img"
          aria-label="过去7天学习强度分布占比条"
        >
          {overview.intensityDistribution.map((item) =>
            item.daysCount > 0 ? (
              <div
                key={item.tier}
                style={{
                  width: `${(item.daysCount / 7) * 100}%`,
                  backgroundColor: item.color,
                }}
                title={`${item.labelZh}：${item.daysCount} 天 (${item.pct}%)`}
              />
            ) : null,
          )}
        </div>

        {/* Clean unboxed breakdown with color swatches + explicit text labels + tabular counts */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {overview.intensityDistribution.map((item) => (
            <div
              key={item.tier}
              data-testid={`intensity-tier-${item.tier}`}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className={`font-medium truncate ${item.textClass}`}>{item.labelZh}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 pl-4">{item.rangeLabelZh}</div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="font-semibold text-slate-900">{item.daysCount} 天</div>
                <div className="text-[11px] text-slate-500">{item.pct}%</div>
              </div>
            </div>
          ))}
        </div>

        {overview.totalMinutes === 0 && (
          <p className="text-xs text-slate-500">
            本周尚无已记录的学习时长，完成单词背诵、同步单元或随堂测验后，各天柱高与强度分布将自动更新。
          </p>
        )}
      </div>
    </section>
  );
};
