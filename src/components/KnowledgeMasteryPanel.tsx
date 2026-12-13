import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Compass,
  HelpCircle,
  Play,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  BookId,
  CurriculumUnit,
  GrammarPoint,
  MistakeRecord,
  NavSectionId,
  QuizQuestion,
  TextbookVolume,
  VocabProgressRecord,
} from '../types/learning';
import {
  MASTERY_STATUS_META,
  buildUnifiedKnowledgeCatalog,
  builtInQuizUnitTestAdapter,
  defaultKnowledgeMasteryEngine,
  getRecommendedNextModule,
  hydrateKnowledgeMasteryState,
  type KnowledgeMasteryRecord,
  type NextStageCategory,
  type PerformanceSignal,
} from '../engine/knowledgeMastery';
import type { QuizLaunchPreset } from './UnifiedQuizView';

interface KnowledgeMasteryPanelProps {
  books: TextbookVolume[];
  units?: CurriculumUnit[];
  grammar: GrammarPoint[];
  questions: QuizQuestion[];
  mistakes: MistakeRecord[];
  completedGrammarIds: string[];
  vocabProgress: Record<string, VocabProgressRecord>;
  knowledgeMastery: Record<string, KnowledgeMasteryRecord>;
  onRecordSignal?: (signal: PerformanceSignal) => void;
  onLaunchAdaptiveQuiz?: (preset: QuizLaunchPreset) => void;
  onNavigateModule?: (section: NavSectionId) => void;
  onOpenUnit?: (unitId: string) => void;
}

const DOMAIN_OPTIONS: { id: string; label: string }[] = [
  { id: 'all', label: '全部领域' },
  { id: 'grammar', label: '语法体系' },
  { id: 'vocabulary', label: '核心词汇' },
  { id: 'reading', label: '阅读理解' },
  { id: 'listening', label: '听力理解' },
  { id: 'pronunciation', label: '语音音标' },
  { id: 'zhongkao', label: '中考专项' },
];

const CATEGORY_LABELS: Record<NextStageCategory, { label: string; badgeClass: string }> = {
  remediate_not_mastered: {
    label: '优先攻克 · 未掌握',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  due_review: {
    label: '艾宾浩斯 · 到期复习',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  consolidate_vague: {
    label: '强化巩固 · 模糊点',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  advance_new: {
    label: '下一阶段 · 新知推进',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export const KnowledgeMasteryPanel: React.FC<KnowledgeMasteryPanelProps> = ({
  books,
  units = [],
  grammar,
  questions,
  mistakes,
  completedGrammarIds,
  vocabProgress,
  knowledgeMastery,
  onRecordSignal,
  onLaunchAdaptiveQuiz,
  onNavigateModule,
  onOpenUnit,
}) => {
  const [selectedDomain, setSelectedDomain] = useState<string>('all');
  const [selectedBookId, setSelectedBookId] = useState<'all' | BookId>('all');

  const catalog = useMemo(
    () => buildUnifiedKnowledgeCatalog({ questions, grammar }),
    [questions, grammar],
  );

  const mergedMasteryState = useMemo(
    () =>
      hydrateKnowledgeMasteryState({
        existingMastery: knowledgeMastery,
        mistakes,
        completedGrammarIds,
        vocabProgress,
      }),
    [knowledgeMastery, mistakes, completedGrammarIds, vocabProgress],
  );

  const recommendedNext = useMemo(
    () =>
      getRecommendedNextModule({
        knowledgeMastery: mergedMasteryState,
        catalog,
        units,
      }),
    [mergedMasteryState, catalog, units],
  );

  const plan = useMemo(
    () =>
      defaultKnowledgeMasteryEngine.getNextStagePlan(catalog, mergedMasteryState, {
        limit: 6,
        domain: selectedDomain === 'all' ? undefined : selectedDomain,
        bookId: selectedBookId === 'all' ? undefined : selectedBookId,
        includeNew: true,
      }),
    [catalog, mergedMasteryState, selectedDomain, selectedBookId],
  );

  const nextTestQuestions = useMemo(
    () => builtInQuizUnitTestAdapter.selectNextTestItems(questions, plan, 8),
    [questions, plan],
  );

  const handleGoToRecommended = () => {
    if (recommendedNext.targetUnitId && onOpenUnit) {
      onOpenUnit(recommendedNext.targetUnitId);
      return;
    }
    onNavigateModule?.(recommendedNext.targetSection);
  };

  const totalScoped =
    plan.statusCounts.mastered +
    plan.statusCounts.vague +
    plan.statusCounts.not_mastered +
    plan.statusCounts.unlearned;

  const handleStartAdaptiveQuiz = () => {
    if (!onLaunchAdaptiveQuiz || nextTestQuestions.length === 0) return;
    const domainTitle =
      DOMAIN_OPTIONS.find((d) => d.id === selectedDomain)?.label ?? '全学科';
    onLaunchAdaptiveQuiz({
      mode: 'topic',
      title: `下一阶段自适应评测（${domainTitle} · ${nextTestQuestions.length}题）`,
      questionIds: nextTestQuestions.map((q) => q.id),
    });
  };

  return (
    <section
      data-testid="knowledge-mastery-engine-panel"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Brain className="w-5 h-5 text-indigo-600" />
            <h3 className="font-display text-lg font-bold text-slate-900">
              知识点掌握度评估与下一阶段自适应引擎
            </h3>
            <span
              className={`px-2.5 py-0.5 text-xs font-semibold rounded-md border ${
                plan.canAdvanceToNextUnit
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
              }`}
            >
              {plan.canAdvanceToNextUnit ? '已达进阶下一单元标准' : `综合掌握就绪度 ${plan.readinessPct}%`}
            </span>
          </div>
          <p className="text-xs text-slate-600">{plan.stageSummaryZh}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="按教材筛选知识点评估"
            value={selectedBookId}
            onChange={(e) => setSelectedBookId(e.target.value as 'all' | BookId)}
            className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-700"
          >
            <option value="all">全部六册教材</option>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.shortTitle}
              </option>
            ))}
          </select>

          <select
            aria-label="按领域筛选知识点评估"
            value={selectedDomain}
            onChange={(e) => setSelectedDomain(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-700"
          >
            {DOMAIN_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {onLaunchAdaptiveQuiz && nextTestQuestions.length > 0 && (
            <button
              type="button"
              data-testid="launch-adaptive-next-stage-quiz"
              onClick={handleStartAdaptiveQuiz}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              <span>开启下一阶段自适应测验 ({nextTestQuestions.length}题)</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Status KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(
          [
            {
              key: 'mastered',
              count: plan.statusCounts.mastered,
              icon: CheckCircle2,
              accent: 'text-emerald-700',
              bg: 'bg-emerald-50/60 border-emerald-200',
            },
            {
              key: 'vague',
              count: plan.statusCounts.vague,
              icon: HelpCircle,
              accent: 'text-amber-700',
              bg: 'bg-amber-50/60 border-amber-200',
            },
            {
              key: 'not_mastered',
              count: plan.statusCounts.not_mastered,
              icon: ShieldAlert,
              accent: 'text-red-700',
              bg: 'bg-red-50/60 border-red-200',
            },
            {
              key: 'unlearned',
              count: plan.statusCounts.unlearned,
              icon: Clock,
              accent: 'text-slate-700',
              bg: 'bg-slate-50 border-slate-200',
            },
          ] as const
        ).map((card) => {
          const meta = MASTERY_STATUS_META[card.key];
          const Icon = card.icon;
          const pct = totalScoped > 0 ? Math.round((card.count / totalScoped) * 100) : 0;
          return (
            <div key={card.key} className={`rounded-lg border p-3.5 space-y-1 ${card.bg}`}>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-medium">{meta.labelZh}</span>
                <Icon className={`w-4 h-4 ${card.accent}`} />
              </div>
              <div className="flex items-baseline gap-2">
                <span className={`font-mono tabular-nums text-2xl font-bold ${card.accent}`}>
                  {card.count}
                </span>
                <span className="text-xs text-slate-500 font-mono tabular-nums">({pct}%)</span>
              </div>
              <div className="text-[11px] text-slate-500 line-clamp-1">{meta.shortDescZh}</div>
            </div>
          );
        })}
      </div>

      {/* Recommended Next Module Banner (powered by getRecommendedNextModule) */}
      <div
        data-testid="recommended-next-module-card"
        className={`rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          recommendedNext.recommendationType === 'textbook_unit'
            ? 'bg-amber-50/70 border-amber-200'
            : recommendedNext.recommendationType === 'special_module'
              ? 'bg-indigo-50/70 border-indigo-200'
              : 'bg-emerald-50/60 border-emerald-200'
        }`}
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="w-4 h-4 text-indigo-600 shrink-0" />
            <span className="text-xs font-bold uppercase tracking-wide text-indigo-800">
              {recommendedNext.recommendationType === 'textbook_unit'
                ? '算法推荐 · 优先回归教材单元'
                : recommendedNext.recommendationType === 'special_module'
                  ? '算法推荐 · 专项强化模块'
                  : '算法推荐 · 下一阶段推进'}
            </span>
            {recommendedNext.focusKnowledgePoints.length > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-slate-600">
                关联 {recommendedNext.focusKnowledgePoints.length} 个未掌握/模糊考点
              </span>
            )}
          </div>
          <div className="text-sm font-bold text-slate-900">{recommendedNext.titleZh}</div>
          <p className="text-xs text-slate-700 leading-relaxed">{recommendedNext.reasonZh}</p>
          {recommendedNext.focusKnowledgePoints.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {recommendedNext.focusKnowledgePoints.map((fp) => (
                <span
                  key={fp.knowledgeId}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded border ${
                    MASTERY_STATUS_META[fp.status].badgeClass
                  }`}
                >
                  {MASTERY_STATUS_META[fp.status].labelZh} · {fp.label}
                </span>
              ))}
            </div>
          )}
        </div>

        {(onNavigateModule || onOpenUnit) && (
          <button
            type="button"
            data-testid="recommended-next-module-cta"
            onClick={handleGoToRecommended}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>{recommendedNext.actionLabelZh}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Next Stage Recommendations List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <span>下一阶段智能编排学习清单（按未掌握 → 到期复习 → 模糊巩固 → 新知推进）</span>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            共覆盖 {totalScoped} 个标准知识点
          </span>
        </div>

        {plan.items.length === 0 ? (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 text-center text-xs text-slate-500">
            当前筛选范围内暂无待安排的知识点，尝试切换为“全部六册教材”或“全部领域”。
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {plan.items.map((item) => {
              const statusMeta = MASTERY_STATUS_META[item.effective.status];
              const catMeta = CATEGORY_LABELS[item.category];
              return (
                <div
                  key={item.knowledgeId}
                  data-testid={`mastery-plan-item-${item.knowledgeId}`}
                  className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.labelZh}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-medium rounded border ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        掌握分 {item.record.masteryScore} · 保持率{' '}
                        {item.record.attemptCount > 0 ? `${item.effective.retentionPct}%` : '--'}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-slate-900">
                      {item.descriptor.label}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.reasonZh}</p>
                  </div>

                  {/* Quick evaluation feedback buttons (lets student or teacher immediately test/update mastery status) */}
                  {onRecordSignal && (
                    <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <ArrowRight className="w-3 h-3 text-slate-400" />
                        <span>快速自评标记：</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onRecordSignal({
                              knowledgeId: item.knowledgeId,
                              isCorrect: true,
                              scoreRatio: 1,
                              hintUsed: false,
                              source: 'self_check',
                            })
                          }
                          className="px-2 py-1 text-[11px] font-medium rounded border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        >
                          已掌握
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onRecordSignal({
                              knowledgeId: item.knowledgeId,
                              isCorrect: true,
                              scoreRatio: 0.65,
                              hintUsed: true,
                              source: 'self_check',
                            })
                          }
                          className="px-2 py-1 text-[11px] font-medium rounded border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                        >
                          模糊
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onRecordSignal({
                              knowledgeId: item.knowledgeId,
                              isCorrect: false,
                              scoreRatio: 0,
                              source: 'self_check',
                            })
                          }
                          className="px-2 py-1 text-[11px] font-medium rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                        >
                          未掌握
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
