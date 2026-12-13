import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  RotateCcw,
} from 'lucide-react';
import type {
  BookId,
  CurriculumUnit,
  GrammarPoint,
  MistakeRecord,
  NavSectionId,
  UnitProgressState,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning';
import type { VocabReviewJumpOptions } from './DueVocabReminderWidget';
import {
  buildTodayEbbinghausReviewPlan,
  EBBINGHAUS_STAGES,
  loadEbbinghausReminderState,
  resetTodayEbbinghausStatuses,
  saveEbbinghausReminderState,
  setEbbinghausCollapsedForDate,
  toggleEbbinghausReminderEnabled,
  toggleEbbinghausTaskCompleted,
  toggleEbbinghausTaskSnoozed,
  type EbbinghausReminderState,
  type EbbinghausReviewTask,
  type EbbinghausStageDays,
} from '../utils/ebbinghausReminder';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface EbbinghausReviewReminderCardProps {
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  mistakes: MistakeRecord[];
  units: CurriculumUnit[];
  unitProgress: Record<string, UnitProgressState>;
  grammar: GrammarPoint[];
  completedGrammarIds: string[];
  currentBookId: BookId;
  onNavigate: (section: NavSectionId) => void;
  onOpenUnit: (unitId: string) => void;
  onOpenVocabReview?: (options?: VocabReviewJumpOptions) => void;
}

const STAGE_X_COORDS: Record<EbbinghausStageDays, number> = {
  1: 58,
  3: 132,
  7: 214,
  15: 296,
  30: 374,
};

const STAGE_Y_COORDS: Record<EbbinghausStageDays, number> = {
  1: 68,
  3: 54,
  7: 42,
  15: 30,
  30: 21,
};

function getRetentionStatusMeta(retentionPct: number, hasDueItems: boolean): {
  label: string;
  textClass: string;
} {
  if (!hasDueItems && retentionPct >= 80) {
    return { label: '记忆稳定', textClass: 'text-emerald-700' };
  }
  if (retentionPct <= 55) {
    return { label: '遗忘预警', textClass: 'text-amber-700' };
  }
  return { label: '建议今日巩固', textClass: 'text-blue-700' };
}

export const EbbinghausReviewReminderCard: React.FC<EbbinghausReviewReminderCardProps> = ({
  vocabulary,
  vocabProgress,
  mistakes,
  units,
  unitProgress,
  grammar,
  completedGrammarIds,
  currentBookId,
  onNavigate,
  onOpenUnit,
  onOpenVocabReview,
}) => {
  const themeMode = useDocumentThemeMode();
  const chartPalette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const [reminderState, setReminderState] = useState<EbbinghausReminderState>(() =>
    loadEbbinghausReminderState()
  );
  const [selectedStage, setSelectedStage] = useState<EbbinghausStageDays | 'all'>('all');

  const plan = useMemo(
    () =>
      buildTodayEbbinghausReviewPlan({
        vocabulary,
        vocabProgress,
        mistakes,
        units,
        unitProgress,
        grammar,
        completedGrammarIds,
        currentBookId,
      }),
    [
      vocabulary,
      vocabProgress,
      mistakes,
      units,
      unitProgress,
      grammar,
      completedGrammarIds,
      currentBookId,
    ]
  );

  const completedIds = reminderState.completedTaskIdsByDate[plan.dateKey] ?? [];
  const snoozedIds = reminderState.snoozedTaskIdsByDate[plan.dateKey] ?? [];
  const isCollapsed = reminderState.collapsedBannerDate === plan.dateKey;

  const commitState = (updater: (prev: EbbinghausReminderState) => EbbinghausReminderState) => {
    setReminderState((prev) => {
      const next = updater(prev);
      saveEbbinghausReminderState(next);
      return next;
    });
  };

  const handleToggleEnabled = () => {
    commitState((prev) => toggleEbbinghausReminderEnabled(prev));
  };

  const handleToggleCollapsed = () => {
    commitState((prev) => setEbbinghausCollapsedForDate(prev, plan.dateKey, !isCollapsed));
  };

  const handleToggleTaskDone = (taskId: string) => {
    commitState((prev) => toggleEbbinghausTaskCompleted(prev, plan.dateKey, taskId));
  };

  const handleToggleTaskSnoozed = (taskId: string) => {
    commitState((prev) => toggleEbbinghausTaskSnoozed(prev, plan.dateKey, taskId));
  };

  const handleResetToday = () => {
    commitState((prev) => resetTodayEbbinghausStatuses(prev, plan.dateKey));
  };

  const handleLaunchTask = (task: EbbinghausReviewTask) => {
    if (task.kind === 'vocab_review') {
      if (onOpenVocabReview) {
        onOpenVocabReview({
          statusFilter: task.hasDueItems ? 'due' : 'all',
          sortMode: task.hasDueItems ? 'due_first' : 'default',
          mode: task.hasDueItems ? 'en_to_zh' : 'browse',
        });
      } else {
        onNavigate('vocabulary');
      }
      return;
    }
    if (task.kind === 'unit_consolidation' && task.targetUnitId) {
      onOpenUnit(task.targetUnitId);
      return;
    }
    onNavigate(task.targetSection);
  };

  const totalTasks = plan.tasks.length;
  const completedCount = plan.tasks.filter((t) => completedIds.includes(t.id)).length;
  const snoozedCount = plan.tasks.filter((t) => snoozedIds.includes(t.id)).length;
  const progressPct = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;
  const hasTodayStateChanges = completedCount > 0 || snoozedCount > 0;

  const activeStageDef =
    selectedStage === 'all'
      ? null
      : EBBINGHAUS_STAGES.find((stage) => stage.stageDays === selectedStage) ?? null;
  const activeStageBucket =
    selectedStage === 'all'
      ? null
      : plan.stageBuckets.find((bucket) => bucket.stageDays === selectedStage) ?? null;

  return (
    <section
      data-testid="ebbinghaus-reminder-card"
      aria-label="艾宾浩斯遗忘曲线复习提醒"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Header Zone */}
      <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              艾宾浩斯遗忘曲线复习提醒
            </h2>
            <span
              data-testid="ebbinghaus-status-label"
              className={`text-xs font-medium ${
                reminderState.enabled ? 'text-blue-700' : 'text-slate-500'
              }`}
            >
              {reminderState.enabled ? '提醒已开启' : '提醒已暂停'}
            </span>
          </div>
          <div
            data-testid="ebbinghaus-progress-summary"
            className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums"
          >
            <span>{plan.dateKey}</span>
            <span aria-hidden="true">·</span>
            <span>今日已完成 {completedCount}/{totalTasks} 项</span>
            <span aria-hidden="true">·</span>
            <span>
              {plan.totalDueItems > 0
                ? `待复习 ${plan.totalDueItems} 个记忆条目`
                : '暂无逾期积压，建议按计划巩固'}
            </span>
            <span aria-hidden="true">·</span>
            <span>预计 {plan.estimatedTotalMinutes} 分钟</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasTodayStateChanges && reminderState.enabled && (
            <button
              type="button"
              data-testid="ebbinghaus-reset-today"
              onClick={handleResetToday}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              重置今日打卡
            </button>
          )}

          <button
            type="button"
            data-testid="ebbinghaus-toggle-enabled"
            aria-pressed={reminderState.enabled}
            onClick={handleToggleEnabled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              reminderState.enabled
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {reminderState.enabled ? (
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {reminderState.enabled ? '暂停提醒' : '开启提醒'}
          </button>

          {reminderState.enabled && (
            <button
              type="button"
              data-testid="ebbinghaus-toggle-collapse"
              aria-expanded={!isCollapsed}
              onClick={handleToggleCollapsed}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isCollapsed ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  展开今日任务
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  收起详情
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Paused State */}
      {!reminderState.enabled && (
        <div
          data-testid="ebbinghaus-paused-banner"
          className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <p className="text-xs text-slate-600 leading-relaxed">
            艾宾浩斯复习提醒已暂停并保存在本地浏览器中。今日仍有{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {totalTasks - completedCount}
            </span>{' '}
            项复习任务待跟进，重新开启即可恢复 1 / 3 / 7 / 15 / 30 天间隔提醒。
          </p>
          <button
            type="button"
            onClick={handleToggleEnabled}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            重新开启提醒
          </button>
        </div>
      )}

      {/* Collapsed Active State */}
      {reminderState.enabled && isCollapsed && (
        <div
          data-testid="ebbinghaus-collapsed-banner"
          className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>今日复习进度：{progressPct}%</span>
            <span aria-hidden="true">·</span>
            <span>已完成 {completedCount} 项</span>
            {snoozedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>已稍后 {snoozedCount} 项</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={handleToggleCollapsed}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            查看今日复习任务
          </button>
        </div>
      )}

      {/* Full Expanded Active View */}
      {reminderState.enabled && !isCollapsed && (
        <>
          {/* Ebbinghaus Curve & 5-Node Breakdown Strip */}
          <div className="px-6 py-4 bg-slate-50/75 border-y border-slate-100">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-center">
              {/* Compact Mathematical Forgetting Curve SVG */}
              <div className="xl:col-span-5">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                  <span className="font-medium text-slate-700">记忆保留率曲线</span>
                  <span className="tabular-nums">蓝线：按节点复习 · 灰虚线：自然遗忘</span>
                </div>
                <svg
                  viewBox="0 0 400 112"
                  role="img"
                  aria-label="艾宾浩斯遗忘曲线与第1、3、7、15、30天复习巩固曲线对比图"
                  className="w-full h-28 overflow-visible"
                >
                  {/* Subtle horizontal reference gridlines */}
                  <line x1="28" y1="20" x2="386" y2="20" stroke={chartPalette.gridStroke} strokeWidth="1" />
                  <line x1="28" y1="54" x2="386" y2="54" stroke={chartPalette.gridStroke} strokeWidth="1" />
                  <line x1="28" y1="88" x2="386" y2="88" stroke={chartPalette.axisStroke} strokeWidth="1" />

                  <text x="2" y="24" fontSize="10" fill={chartPalette.tickFill} fontFamily="monospace">
                    90%
                  </text>
                  <text x="2" y="58" fontSize="10" fill={chartPalette.tickFill} fontFamily="monospace">
                    55%
                  </text>
                  <text x="2" y="92" fontSize="10" fill={chartPalette.tickFill} fontFamily="monospace">
                    20%
                  </text>

                  {/* Natural Ebbinghaus decay curve (dashed slate) */}
                  <path
                    d="M 32 16 C 48 56, 78 72, 132 79 C 200 84, 290 86, 378 87"
                    fill="none"
                    stroke={chartPalette.tickFill}
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />

                  {/* Reinforced spaced-repetition curve (solid blue) */}
                  <path
                    d="M 32 16 Q 45 50 58 68 L 62 24 Q 95 44 132 54 L 136 22 Q 174 36 214 42 L 218 20 Q 256 26 296 30 L 300 18 Q 336 20 374 21"
                    fill="none"
                    stroke={chartPalette.isNight ? '#60a5fa' : '#2563eb'}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {/* Interactive Review Nodes */}
                  {plan.stageBuckets.map((bucket) => {
                    const cx = STAGE_X_COORDS[bucket.stageDays];
                    const cy = STAGE_Y_COORDS[bucket.stageDays];
                    const isSelected = selectedStage === bucket.stageDays;
                    const hasItems = bucket.totalCount > 0;
                    const accentBlue = chartPalette.isNight ? '#60a5fa' : '#2563eb';
                    return (
                      <g key={bucket.stageDays}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isSelected ? 6 : hasItems ? 5 : 3.5}
                          fill={
                            isSelected
                              ? chartPalette.isNight
                                ? '#93c5fd'
                                : '#1d4ed8'
                              : hasItems
                                ? accentBlue
                                : chartPalette.cardBg
                          }
                          stroke={accentBlue}
                          strokeWidth="2"
                        />
                        <text
                          x={cx}
                          y="106"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight={isSelected ? '700' : '500'}
                          fill={isSelected ? chartPalette.strongTickFill : chartPalette.tickFill}
                        >
                          {bucket.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Interactive Stage Selector & Breakdown */}
              <div className="xl:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    艾宾浩斯 5 个核心抗遗忘节点
                  </span>
                  <div
                    role="tablist"
                    aria-label="按艾宾浩斯复习节点查看"
                    className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedStage === 'all'}
                      onClick={() => setSelectedStage('all')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedStage === 'all'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      全部节点
                    </button>
                    {plan.stageBuckets.map((bucket) => (
                      <button
                        key={bucket.stageDays}
                        type="button"
                        role="tab"
                        aria-selected={selectedStage === bucket.stageDays}
                        onClick={() => setSelectedStage(bucket.stageDays)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                          selectedStage === bucket.stageDays
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {bucket.shortLabel}
                        {bucket.totalCount > 0 ? ` (${bucket.totalCount})` : ''}
                      </button>
                    ))}
                  </div>
                </div>

                {activeStageDef && activeStageBucket ? (
                  <div className="pt-1 text-xs text-slate-600 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-800 font-medium tabular-nums">
                      <span>
                        {activeStageDef.shortLabel} · {activeStageDef.phaseLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>参考保留率 {activeStageDef.curveRetentionPct}%</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        到期单词 {activeStageBucket.vocabCount} · 错题{' '}
                        {activeStageBucket.mistakeCount} · 单元 {activeStageBucket.unitCount}
                      </span>
                    </div>
                    <p className="text-slate-500">{activeStageDef.purposeZh}</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
                    {plan.stageBuckets.map((bucket) => (
                      <button
                        key={bucket.stageDays}
                        type="button"
                        onClick={() => setSelectedStage(bucket.stageDays)}
                        className="text-left py-1.5 border-t border-slate-200 hover:border-blue-500 transition-colors cursor-pointer"
                      >
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-xs font-semibold text-slate-800">
                            {bucket.shortLabel}
                          </span>
                          <span className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                            {bucket.totalCount}项
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums truncate">
                          词{bucket.vocabCount} · 错{bucket.mistakeCount} · 单元{bucket.unitCount}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Today's Review Task Rows */}
          <div className="divide-y divide-slate-100">
            {plan.tasks.map((task) => {
              const isCompleted = completedIds.includes(task.id);
              const isSnoozed = snoozedIds.includes(task.id);
              const retentionMeta = getRetentionStatusMeta(task.retentionPct, task.hasDueItems);
              const isStageHighlighted =
                selectedStage !== 'all' && task.stageDays === selectedStage;

              return (
                <div
                  key={task.id}
                  data-testid={`ebbinghaus-task-${task.kind}`}
                  data-status={isCompleted ? 'completed' : isSnoozed ? 'snoozed' : 'pending'}
                  className={`px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 transition-colors ${
                    isCompleted
                      ? 'bg-emerald-50/35'
                      : isSnoozed
                        ? 'bg-slate-50/70'
                        : isStageHighlighted
                          ? 'bg-blue-50/30'
                          : 'bg-white'
                  }`}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h3
                        className={`text-sm font-semibold ${
                          isCompleted ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </h3>
                      <span className="text-xs text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-medium text-slate-700">{task.stageLabel}</span>
                      <span className="text-xs text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-700">
                        保留率 {task.retentionPct}%
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          isCompleted
                            ? 'text-emerald-700'
                            : isSnoozed
                              ? 'text-amber-700'
                              : retentionMeta.textClass
                        }`}
                      >
                        {isCompleted
                          ? '今日已完成'
                          : isSnoozed
                            ? '已设为稍后提醒'
                            : retentionMeta.label}
                      </span>
                      <span className="text-xs text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        约 {task.estimatedMinutes} 分钟
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {task.subtitle} — {task.reasonZh}
                    </p>

                    {task.previewItems.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="text-slate-400">重点回看：</span>
                        {task.previewItems.map((item, idx) => (
                          <React.Fragment key={item.id}>
                            {idx > 0 && (
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                            )}
                            <span className="text-slate-700 font-medium">{item.primary}</span>
                            <span className="text-slate-500">({item.secondary})</span>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`ebbinghaus-complete-${task.id}`}
                      aria-pressed={isCompleted}
                      onClick={() => handleToggleTaskDone(task.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isCompleted
                          ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      {isCompleted ? '已完成' : '标记已复习'}
                    </button>

                    <button
                      type="button"
                      data-testid={`ebbinghaus-snooze-${task.id}`}
                      aria-pressed={isSnoozed}
                      onClick={() => handleToggleTaskSnoozed(task.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSnoozed
                          ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      {isSnoozed ? '恢复提醒' : '稍后提醒'}
                    </button>

                    {task.kind === 'vocab_review' && onOpenVocabReview && (
                      <button
                        type="button"
                        data-testid={`ebbinghaus-dictation-${task.id}`}
                        onClick={() =>
                          onOpenVocabReview({
                            statusFilter: task.hasDueItems ? 'due' : 'all',
                            sortMode: task.hasDueItems ? 'due_first' : 'default',
                            mode: 'dictation',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        盲听听写
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`ebbinghaus-launch-${task.id}`}
                      onClick={() => handleLaunchTask(task)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {task.actionLabel}
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Progress Strip */}
          <div className="px-6 py-3 bg-slate-50/50 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-3 flex-1 max-w-md">
              <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="text-xs font-mono font-medium text-slate-700 tabular-nums whitespace-nowrap shrink-0">
                {progressPct}%
              </span>
            </div>
            <div className="text-xs text-slate-500">
              提醒开关与今日复习打卡状态自动同步至本地存储，跨天自动刷新任务队列
            </div>
          </div>
        </>
      )}
    </section>
  );
};
