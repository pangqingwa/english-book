import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Radar as RadarIcon,
  TrendingUp,
} from 'lucide-react';
import {
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import type { NavSectionId } from '../types/learning';
import {
  computeSixDimensionMastery,
  type SixDimensionMasteryInput,
  type SkillDimensionMetric,
} from '../utils/skillRadarMetrics';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface SkillMasteryRadarCardProps extends SixDimensionMasteryInput {
  onNavigateModule?: (section: NavSectionId) => void;
}

interface RadarTooltipPayload {
  payload?: SkillDimensionMetric;
}

const SkillRadarTooltip: React.FC<{
  active?: boolean;
  payload?: RadarTooltipPayload[];
}> = ({ active, payload }) => {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-md text-xs space-y-1 max-w-[230px]">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-slate-900">{item.fullLabel}</span>
        <span className="font-mono tabular-nums font-bold text-blue-700">
          {item.score} 分
        </span>
      </div>
      <div className="text-slate-600">评估状态：{item.statusLabel}</div>
      <div className="text-slate-500 leading-snug">{item.evidenceSummary}</div>
      <div className="pt-1 border-t border-slate-100 font-mono tabular-nums text-[11px] text-emerald-700">
        建议达标参考线：{item.targetScore} 分
      </div>
    </div>
  );
};

function getStatusBadgeClass(status: SkillDimensionMetric['statusLabel']): string {
  switch (status) {
    case '优势强项':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case '稳步巩固':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case '需重点突破':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case '待开启':
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function getBarColorClass(score: number, hasActivity: boolean): string {
  if (!hasActivity) return 'bg-slate-300';
  if (score >= 80) return 'bg-emerald-600';
  if (score >= 55) return 'bg-blue-600';
  return 'bg-amber-500';
}

export const SkillMasteryRadarCard: React.FC<SkillMasteryRadarCardProps> = ({
  onNavigateModule,
  ...metricsInput
}) => {
  const themeMode = useDocumentThemeMode();
  const chartPalette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const [showTargetOverlay, setShowTargetOverlay] = useState(true);

  const summary = useMemo(
    () =>
      computeSixDimensionMastery({
        completedListeningIds: metricsInput.completedListeningIds,
        totalListenings: metricsInput.totalListenings,
        practicedPhonemeIds: metricsInput.practicedPhonemeIds,
        totalPhonemes: metricsInput.totalPhonemes,
        pronunciationScores: metricsInput.pronunciationScores,
        roleplaySessionsCount: metricsInput.roleplaySessionsCount,
        completedReadingIds: metricsInput.completedReadingIds,
        totalReadings: metricsInput.totalReadings,
        savedWritings: metricsInput.savedWritings,
        totalWritingPrompts: metricsInput.totalWritingPrompts,
        vocabProgress: metricsInput.vocabProgress,
        totalVocabCount: metricsInput.totalVocabCount,
        completedGrammarIds: metricsInput.completedGrammarIds,
        totalGrammarCount: metricsInput.totalGrammarCount,
        mistakes: metricsInput.mistakes,
        quizAttempts: metricsInput.quizAttempts,
        studyLogs: metricsInput.studyLogs,
        knowledgeMastery: metricsInput.knowledgeMastery,
        knowledgeCatalog: metricsInput.knowledgeCatalog,
      }),
    [
      metricsInput.completedListeningIds,
      metricsInput.totalListenings,
      metricsInput.practicedPhonemeIds,
      metricsInput.totalPhonemes,
      metricsInput.pronunciationScores,
      metricsInput.roleplaySessionsCount,
      metricsInput.completedReadingIds,
      metricsInput.totalReadings,
      metricsInput.savedWritings,
      metricsInput.totalWritingPrompts,
      metricsInput.vocabProgress,
      metricsInput.totalVocabCount,
      metricsInput.completedGrammarIds,
      metricsInput.totalGrammarCount,
      metricsInput.mistakes,
      metricsInput.quizAttempts,
      metricsInput.studyLogs,
      metricsInput.knowledgeMastery,
      metricsInput.knowledgeCatalog,
    ],
  );

  return (
    <section
      data-testid="skill-radar-section"
      aria-label="听读写说词汇语法六维能力雷达图"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <RadarIcon className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-slate-900">
              六维英语能力雷达图（听 · 说 · 读 · 写 · 词汇 · 语法）
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            综合听说读写练测记录、词汇间隔掌握率与错题订正表现，实时量化六大核心学科维度掌握度
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              data-testid="skill-radar-benchmark-toggle"
              checked={showTargetOverlay}
              onChange={(e) => setShowTargetOverlay(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600"
            />
            <span>叠加中考建议标线 (80分)</span>
          </label>
          <span className="font-mono tabular-nums text-slate-600">
            综合掌握均分{' '}
            <strong data-testid="skill-radar-overall-score" className="text-slate-900">
              {summary.overallScore}
            </strong>
            /100
          </span>
        </div>
      </div>

      {/* Main Radar + Dimension Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Recharts RadarChart */}
        <div
          data-testid="skill-radar-chart"
          className="lg:col-span-6 w-full h-[320px] min-w-0 border border-slate-100 rounded-xl p-2 bg-slate-50/40"
        >
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart
              cx="50%"
              cy="50%"
              outerRadius="68%"
              margin={{ top: 12, right: 24, bottom: 8, left: 24 }}
              data={summary.dimensions}
            >
              <PolarGrid stroke={chartPalette.gridStroke} />
              <PolarAngleAxis
                dataKey="label"
                tick={{
                  fill: chartPalette.strongTickFill,
                  fontSize: 13,
                  fontWeight: 600,
                }}
              />
              <PolarRadiusAxis
                angle={60}
                domain={[0, 100]}
                tickCount={5}
                tick={{ fill: chartPalette.tickFill, fontSize: 10 }}
                axisLine={false}
              />
              {showTargetOverlay && (
                <Radar
                  name="中考建议标线 (80)"
                  dataKey="targetScore"
                  stroke="#10b981"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                  fill="#10b981"
                  fillOpacity={0.06}
                  isAnimationActive={false}
                />
              )}
              <Radar
                name="当前掌握度"
                dataKey="score"
                stroke="#2563EB"
                strokeWidth={2.5}
                fill="#3B82F6"
                fillOpacity={0.28}
                dot={{
                  r: 4,
                  fill: '#2563EB',
                  stroke: chartPalette.dotStroke,
                  strokeWidth: 1.5,
                }}
                activeDot={{
                  r: 6,
                  fill: '#1D4ED8',
                  stroke: chartPalette.dotStroke,
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
              <Tooltip content={<SkillRadarTooltip />} />
              <Legend wrapperStyle={{ fontSize: 12, color: chartPalette.tickFill }} />
            </RadarChart>
          </ResponsiveContainer>
        </div>

        {/* Six-Dimension Breakdown & Guidance */}
        <div className="lg:col-span-6 space-y-3">
          {/* Quick Diagnosis Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex items-start gap-2.5">
              <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="text-slate-500">当前优势维度</div>
                <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {summary.strongestDimension
                    ? `${summary.strongestDimension.fullLabel} (${summary.strongestDimension.score}分)`
                    : '待激活评测'}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex items-start gap-2.5">
              <Compass className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="text-slate-500">优先提升建议</div>
                <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {summary.focusDimension
                    ? `${summary.focusDimension.fullLabel} (${summary.focusDimension.score}分)`
                    : '听力理解'}
                </div>
              </div>
            </div>
          </div>

          {/* Per-dimension cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {summary.dimensions.map((dim) => (
              <div
                key={dim.id}
                data-testid={`skill-radar-dim-${dim.id}`}
                className="rounded-lg border border-slate-200 p-3 space-y-2 bg-white"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-slate-900">{dim.label}</span>
                    <span
                      className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${getStatusBadgeClass(
                        dim.statusLabel,
                      )}`}
                    >
                      {dim.statusLabel}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-bold text-slate-900">
                    {dim.score}
                    <span className="text-[11px] font-normal text-slate-400">/100</span>
                  </span>
                </div>

                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${getBarColorClass(
                      dim.score,
                      dim.hasActivity,
                    )}`}
                    style={{ width: `${dim.score}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 truncate">{dim.evidenceSummary}</span>
                  {onNavigateModule && (
                    <button
                      type="button"
                      onClick={() => onNavigateModule(dim.targetSection)}
                      className="text-blue-600 hover:text-blue-700 font-medium inline-flex items-center gap-0.5 shrink-0 print:hidden"
                    >
                      <span>去练习</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {!summary.hasAnyActivity && (
            <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              提示：雷达图严格基于真实学习数据计算，完成任一模块的听、说、读、写、词汇或语法练习后将即时展开对应维度。
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
