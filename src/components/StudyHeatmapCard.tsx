import React, { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { StudySessionLog } from '../types/learning';
import { buildLast30DaysStudyData, type StudyHeatmapDay } from '../utils/storage';

interface StudyHeatmapCardProps {
  studyLogs: StudySessionLog[];
  dailyGoalMinutes: number;
}

const INTENSITY_STYLES: Record<StudyHeatmapDay['intensityLevel'], string> = {
  0: 'bg-slate-100 border-slate-200/80 text-slate-400 hover:border-slate-300',
  1: 'bg-emerald-100 border-emerald-200 text-emerald-800 hover:border-emerald-400',
  2: 'bg-emerald-300 border-emerald-400/80 text-emerald-950 hover:border-emerald-500',
  3: 'bg-emerald-500 border-emerald-600/80 text-white hover:border-emerald-700',
  4: 'bg-emerald-700 border-emerald-800 text-white hover:border-emerald-900',
};

export const StudyHeatmapCard: React.FC<StudyHeatmapCardProps> = ({
  studyLogs,
  dailyGoalMinutes,
}) => {
  const summary = buildLast30DaysStudyData(studyLogs);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(
    summary.days[summary.days.length - 1]?.dateKey ?? '',
  );

  const selectedDay =
    summary.days.find((d) => d.dateKey === selectedDateKey) ??
    summary.days[summary.days.length - 1];

  const goalMetDays = summary.days.filter(
    (d) => dailyGoalMinutes > 0 && d.minutes >= dailyGoalMinutes,
  ).length;

  return (
    <section
      data-testid="study-activity-heatmap"
      aria-label="学习动态热力图"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <CalendarDays className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              学习动态热力图（近 30 天）
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              每日真实学习时长可视化追踪，点击或悬停方格可查看当日训练明细
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
          <span>
            活跃天数 <strong className="font-mono text-slate-900">{summary.activeDays}/30</strong> 天
          </span>
          <span>
            30天累计 <strong className="font-mono text-slate-900">{summary.totalMinutes}</strong> 分钟
          </span>
          <span>
            达标天数 <strong className="font-mono text-emerald-700">{goalMetDays}</strong> 天
          </span>
        </div>
      </div>

      {/* Responsive 30-day CSS Grid */}
      <div
        className="grid grid-cols-6 sm:grid-cols-10 lg:grid-cols-15 gap-2"
        role="grid"
        aria-label="最近30天每日学习时长热力网格"
      >
        {summary.days.map((day) => {
          const isSelected = selectedDay?.dateKey === day.dateKey;
          return (
            <button
              key={day.dateKey}
              type="button"
              data-testid={`heatmap-day-${day.dateKey}`}
              onClick={() => setSelectedDateKey(day.dateKey)}
              onMouseEnter={() => setSelectedDateKey(day.dateKey)}
              title={`${day.dateKey} (${day.weekdayLabel})：${day.minutes} 分钟 · ${day.sessions} 次训练`}
              aria-label={`${day.label} ${day.weekdayLabel} 学习 ${day.minutes} 分钟`}
              className={`h-11 rounded-lg border flex flex-col items-center justify-center transition-all focus-visible:outline-2 focus-visible:outline-blue-600 ${
                INTENSITY_STYLES[day.intensityLevel]
              } ${
                isSelected
                  ? 'ring-2 ring-blue-600 ring-offset-1'
                  : day.isToday
                    ? 'ring-1 ring-emerald-500'
                    : ''
              }`}
            >
              <span className="text-[11px] font-mono leading-none tabular-nums">
                {day.isToday ? '今日' : day.shortDate}
              </span>
              <span className="text-[10px] font-mono leading-none mt-1 opacity-90 tabular-nums">
                {day.minutes > 0 ? `${day.minutes}m` : '·'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Day Detail + Intensity Legend */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="text-slate-700 tabular-nums" data-testid="heatmap-selected-detail">
          {selectedDay ? (
            <>
              <span className="font-semibold text-slate-900">
                {selectedDay.dateKey}（{selectedDay.weekdayLabel}
                {selectedDay.isToday ? ' · 今日' : ''}）
              </span>
              <span className="mx-2 text-slate-300">|</span>
              <span>
                学习时长 <strong className="font-mono text-emerald-700">{selectedDay.minutes}</strong> 分钟
              </span>
              <span className="mx-2 text-slate-300">|</span>
              <span>
                完成训练 <strong className="font-mono text-slate-900">{selectedDay.sessions}</strong> 次
              </span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 text-slate-500">
          <span>少</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              aria-hidden="true"
              className={`w-3.5 h-3.5 rounded border ${INTENSITY_STYLES[lvl]}`}
            />
          ))}
          <span>多 (45m+)</span>
        </div>
      </div>
    </section>
  );
};
