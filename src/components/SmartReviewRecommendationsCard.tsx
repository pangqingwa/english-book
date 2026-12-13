import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Sparkles,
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
import type { KnowledgeMasteryRecord } from '../engine/knowledgeMastery';
import type { VocabReviewJumpOptions } from './DueVocabReminderWidget';
import {
  buildSmartReviewRecommendations,
  type SmartReviewRecommendationItem,
} from '../utils/smartReviewRecommender';

interface SmartReviewRecommendationsCardProps {
  grammar: GrammarPoint[];
  units: CurriculumUnit[];
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  mistakes: MistakeRecord[];
  completedGrammarIds: string[];
  unitProgress: Record<string, UnitProgressState>;
  knowledgeMastery?: Record<string, KnowledgeMasteryRecord>;
  currentBookId: BookId;
  onOpenGrammar: (grammarId: string) => void;
  onOpenUnit: (unitId: string) => void;
  onOpenVocabReview?: (options?: VocabReviewJumpOptions) => void;
  onNavigate: (section: NavSectionId) => void;
}

type FilterTab = 'all' | 'knowledge' | 'vocabulary';

export const SmartReviewRecommendationsCard: React.FC<SmartReviewRecommendationsCardProps> = ({
  grammar,
  units,
  vocabulary,
  vocabProgress,
  mistakes,
  completedGrammarIds,
  unitProgress,
  knowledgeMastery,
  currentBookId,
  onOpenGrammar,
  onOpenUnit,
  onOpenVocabReview,
  onNavigate,
}) => {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [isExpanded, setIsExpanded] = useState(true);

  const summary = useMemo(
    () =>
      buildSmartReviewRecommendations({
        grammar,
        units,
        vocabulary,
        vocabProgress,
        mistakes,
        completedGrammarIds,
        unitProgress,
        knowledgeMastery,
        currentBookId,
        limit: 10,
      }),
    [
      grammar,
      units,
      vocabulary,
      vocabProgress,
      mistakes,
      completedGrammarIds,
      unitProgress,
      knowledgeMastery,
      currentBookId,
    ],
  );

  const visibleItems = useMemo(() => {
    if (filterTab === 'all') return summary.items;
    return summary.items.filter((item) => item.kind === filterTab);
  }, [summary.items, filterTab]);

  const handleOpenItem = (item: SmartReviewRecommendationItem) => {
    if (item.kind === 'vocabulary' && item.wordId) {
      if (onOpenVocabReview) {
        onOpenVocabReview({
          wordId: item.wordId,
          statusFilter: 'all',
          mode: 'browse',
        });
      } else {
        onNavigate('vocabulary');
      }
      return;
    }

    if (item.grammarId) {
      onOpenGrammar(item.grammarId);
      return;
    }

    if (item.unitId) {
      onOpenUnit(item.unitId);
      return;
    }

    onNavigate(item.targetSection);
  };

  const getActionLabel = (item: SmartReviewRecommendationItem): string => {
    if (item.kind === 'vocabulary') return '复习单词';
    if (item.grammarId) return '巩固语法';
    if (item.unitId) return '进入单元';
    return '专项订正';
  };

  return (
    <section
      data-testid="smart-review-recommendations-card"
      aria-label="智能复习推荐"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-slate-900">
              智能复习推荐
            </h3>
            <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">
              TOP {summary.items.length}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {summary.hasPersonalizedData
              ? '基于你的知识掌握度评分、错题频次与遗忘曲线衰减，自动筛选当前最需巩固的 10 个知识点或单词'
              : '暂未产生薄弱错题记录，已为你智能精选当前册别最值得优先巩固的 10 项核心语法与高频词'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
          <span className="text-red-700 font-medium">
            急需巩固 {summary.criticalCount}
          </span>
          <span className="text-amber-700 font-medium">
            模糊/到期 {summary.dueCount}
          </span>
          <span className="text-slate-600">
            均掌握度 <strong className="font-mono text-slate-900">{summary.avgMasteryPct}%</strong>
          </span>
          <button
            type="button"
            data-testid="smart-review-toggle-btn"
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((v) => !v)}
            className="ml-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>收起</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>展开</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div data-testid="smart-review-body" className="space-y-4">
          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="智能复习推荐筛选"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {[
                { id: 'all' as const, label: `全部推荐 (${summary.items.length})` },
                { id: 'knowledge' as const, label: `知识点 (${summary.knowledgeCount})` },
                { id: 'vocabulary' as const, label: `单词 (${summary.vocabularyCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filterTab === tab.id}
                  data-testid={`smart-review-filter-${tab.id}`}
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    filterTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                onNavigate(summary.criticalCount > 0 ? 'mistakes' : 'quiz')
              }
              className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{summary.criticalCount > 0 ? '前往错题本集中突破' : '去综合练习巩固'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* 10-Item Ranked Grid */}
          {visibleItems.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-600">
              当前分类下暂无待推荐条目，切换「全部推荐」查看完整 10 项清单。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3" data-testid="smart-review-list">
              {visibleItems.map((item) => {
                const rank = summary.items.findIndex((i) => i.id === item.id) + 1;
                const badgeStyle =
                  item.urgencyTier === 'critical'
                    ? 'text-red-700 bg-red-50 border-red-200'
                    : item.urgencyTier === 'due'
                      ? 'text-amber-800 bg-amber-50 border-amber-200'
                      : 'text-slate-600 bg-slate-100 border-slate-200';
                const barColor =
                  item.masteryStatus === 'unlearned' && item.masteryPct === 0
                    ? 'bg-slate-300'
                    : item.masteryPct >= 75
                      ? 'bg-emerald-500'
                      : item.masteryPct >= 45
                        ? 'bg-amber-500'
                        : 'bg-red-500';
                const barWidthPct =
                  item.masteryStatus === 'unlearned' && item.masteryPct === 0
                    ? 0
                    : Math.max(6, item.masteryPct);

                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`smart-review-item-${rank}`}
                    onClick={() => handleOpenItem(item)}
                    className="w-full text-left rounded-xl border border-slate-200 hover:border-blue-400 bg-slate-50/50 hover:bg-blue-50/40 p-4 transition-colors cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span className="font-mono text-xs font-bold text-slate-500 bg-white border border-slate-200 rounded-md w-7 h-7 flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                        {String(rank).padStart(2, '0')}
                      </span>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded border shrink-0 whitespace-nowrap ${
                              item.kind === 'vocabulary'
                                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                : 'text-blue-700 bg-blue-50 border-blue-200'
                            }`}
                          >
                            {item.kind === 'vocabulary' ? (
                              <BookOpen className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <GraduationCap className="w-3 h-3" aria-hidden="true" />
                            )}
                            <span>{item.kind === 'vocabulary' ? '单词' : '知识点'}</span>
                          </span>
                          <span
                            title={item.title}
                            className="text-sm font-semibold text-slate-900 truncate"
                          >
                            {item.title}
                          </span>
                        </div>

                        <div className="text-xs text-slate-600 truncate">
                          {item.subtitleZh}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded border ${badgeStyle}`}>
                            {item.statusLabelZh}
                          </span>
                          <span className="text-[11px] text-slate-500 truncate">
                            {item.reasonZh}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="flex items-center gap-1.5">
                        <div className="w-12 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${barColor} rounded-full`}
                            style={{ width: `${barWidthPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                          {item.masteryPct}%
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 whitespace-nowrap">
                        <span>{getActionLabel(item)}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
