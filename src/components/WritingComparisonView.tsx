import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Columns2, Copy, Sparkles } from 'lucide-react';
import type { WritingAiEvaluation } from '../types/learning';
import {
  buildWritingComparison,
  type WritingComparisonSegment,
  type WritingHighlightCategory,
} from '../utils/writingDiff';

interface WritingComparisonViewProps {
  originalText: string;
  evaluation: WritingAiEvaluation;
  onApplyRevised: (revisedText: string) => void;
}

type FilterCategory = 'all' | 'grammar' | 'vocabulary' | 'coherence';

const CATEGORY_META: Record<
  Exclude<WritingHighlightCategory, 'normal'>,
  {
    label: string;
    origClass: string;
    revClass: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  grammar: {
    label: '语法修改',
    origClass:
      'bg-rose-100 text-rose-900 underline decoration-rose-400 decoration-wavy underline-offset-2 hover:bg-rose-200',
    revClass:
      'bg-emerald-100 text-emerald-900 font-medium underline decoration-emerald-500 underline-offset-2 hover:bg-emerald-200',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    dotClass: 'bg-rose-500',
  },
  vocabulary: {
    label: '词汇优化',
    origClass:
      'bg-sky-100 text-sky-900 border-b-2 border-sky-400 hover:bg-sky-200',
    revClass:
      'bg-sky-100 text-sky-950 font-medium border-b-2 border-sky-500 hover:bg-sky-200',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-500',
  },
  coherence: {
    label: '逻辑调整',
    origClass:
      'bg-amber-100 text-amber-900 border-b-2 border-amber-400 hover:bg-amber-200',
    revClass:
      'bg-amber-100 text-amber-950 font-medium border-b-2 border-amber-500 hover:bg-amber-200',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
};

export const WritingComparisonView: React.FC<WritingComparisonViewProps> = ({
  originalText,
  evaluation,
  onApplyRevised,
}) => {
  const [activeFilter, setActiveFilter] = useState<FilterCategory>('all');
  const [selectedSegment, setSelectedSegment] = useState<WritingComparisonSegment | null>(null);
  const [appliedNotice, setAppliedNotice] = useState(false);

  const comparison = useMemo(
    () => buildWritingComparison(originalText, evaluation),
    [originalText, evaluation],
  );

  const totalHighlights =
    comparison.counts.grammar + comparison.counts.vocabulary + comparison.counts.coherence;

  const handleApply = () => {
    onApplyRevised(comparison.revisedText);
    setAppliedNotice(true);
    setTimeout(() => setAppliedNotice(false), 2400);
  };

  const renderSegments = (segments: WritingComparisonSegment[], side: 'orig' | 'rev') => {
    return segments.map((seg) => {
      if (seg.category === 'normal') {
        return <React.Fragment key={seg.id}>{seg.text}</React.Fragment>;
      }

      const isVisible = activeFilter === 'all' || activeFilter === seg.category;
      if (!isVisible) {
        return <React.Fragment key={seg.id}>{seg.text}</React.Fragment>;
      }

      const meta = CATEGORY_META[seg.category];
      const isSelected =
        selectedSegment?.category === seg.category &&
        selectedSegment?.originalSnippet === seg.originalSnippet &&
        selectedSegment?.revisedSnippet === seg.revisedSnippet;

      return (
        <mark
          key={seg.id}
          role="button"
          tabIndex={0}
          data-highlight-category={seg.category}
          aria-label={`${meta.label}：${seg.text}`}
          onClick={() => setSelectedSegment(seg)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSelectedSegment(seg);
            }
          }}
          title={`${meta.label}：${seg.noteZh ?? ''}`}
          className={`inline box-decoration-clone rounded-sm px-1 py-0.5 transition-colors cursor-pointer ${
            side === 'orig' ? meta.origClass : meta.revClass
          } ${isSelected ? 'ring-2 ring-indigo-500 ring-offset-1' : ''}`}
        >
          {seg.text}
        </mark>
      );
    });
  };

  return (
    <div
      data-testid="writing-comparison-view"
      className="bg-white border border-indigo-200 rounded-xl p-4 sm:p-5 space-y-4"
    >
      {/* Header & Apply CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Columns2 className="w-4 h-4 text-indigo-600 shrink-0" />
          <div>
            <h4 className="text-sm font-bold text-slate-900">原文 vs AI 修改建议并排对比</h4>
            <p className="text-xs text-slate-500">
              点击任意颜色高亮片段，可查看对应的修改对照与中考提分解析
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="writing-apply-revised-btn"
          onClick={handleApply}
          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 transition-colors"
        >
          {appliedNotice ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>已应用到写作区</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>采用修改版覆盖草稿</span>
            </>
          )}
        </button>
      </div>

      {/* Color Legend & Interactive Filter Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="高亮类别筛选">
          <button
            type="button"
            data-testid="compare-filter-all"
            onClick={() => setActiveFilter('all')}
            className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
              activeFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            全部高亮 ({totalHighlights})
          </button>
          <button
            type="button"
            data-testid="compare-filter-grammar"
            onClick={() => setActiveFilter('grammar')}
            className={`px-2.5 py-1 rounded-lg border font-medium flex items-center gap-1.5 transition-colors ${
              activeFilter === 'grammar'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                activeFilter === 'grammar' ? 'bg-white' : 'bg-rose-500'
              }`}
            />
            <span>语法修改 ({comparison.counts.grammar})</span>
          </button>
          <button
            type="button"
            data-testid="compare-filter-vocabulary"
            onClick={() => setActiveFilter('vocabulary')}
            className={`px-2.5 py-1 rounded-lg border font-medium flex items-center gap-1.5 transition-colors ${
              activeFilter === 'vocabulary'
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                activeFilter === 'vocabulary' ? 'bg-white' : 'bg-sky-500'
              }`}
            />
            <span>词汇优化 ({comparison.counts.vocabulary})</span>
          </button>
          <button
            type="button"
            data-testid="compare-filter-coherence"
            onClick={() => setActiveFilter('coherence')}
            className={`px-2.5 py-1 rounded-lg border font-medium flex items-center gap-1.5 transition-colors ${
              activeFilter === 'coherence'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                activeFilter === 'coherence' ? 'bg-white' : 'bg-amber-500'
              }`}
            />
            <span>逻辑调整 ({comparison.counts.coherence})</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-200 border border-rose-400" />
            原文语病
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-200 border border-emerald-500" />
            修正表达
          </span>
        </div>
      </div>

      {/* Side-by-Side Essay Panels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left: Original Essay */}
        <div
          data-testid="writing-compare-original"
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between text-xs border-b border-slate-200/80 pb-2">
            <span className="font-semibold text-slate-700">原始作文草稿</span>
            <span className="text-[11px] text-slate-500">标注待改进处</span>
          </div>
          <div className="text-[15px] leading-8 text-slate-800 whitespace-pre-wrap break-words">
            {renderSegments(comparison.originalSegments, 'orig')}
          </div>
        </div>

        {/* Right: AI Revised Essay */}
        <div
          data-testid="writing-compare-revised"
          className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-4 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between text-xs border-b border-emerald-200/70 pb-2">
            <span className="font-semibold text-emerald-900 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              AI 润色修改版
            </span>
            <span className="text-[11px] text-emerald-700">高亮对应升级表达</span>
          </div>
          <div className="text-[15px] leading-8 text-slate-900 whitespace-pre-wrap break-words">
            {renderSegments(comparison.revisedSegments, 'rev')}
          </div>
        </div>
      </div>

      {/* Active Selected Highlight Explanation Callout */}
      {selectedSegment && selectedSegment.category !== 'normal' && (
        <div
          data-testid="writing-compare-callout"
          className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
            CATEGORY_META[selectedSegment.category].badgeClass
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">
              [{CATEGORY_META[selectedSegment.category].label}] 修改对照解析
            </span>
            <button
              type="button"
              onClick={() => setSelectedSegment(null)}
              className="text-[11px] underline opacity-80 hover:opacity-100"
            >
              收起
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="line-through opacity-80">{selectedSegment.originalSnippet}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0 text-slate-500" />
            <span
              className={`font-semibold ${
                selectedSegment.category === 'grammar' ? 'text-emerald-800' : ''
              }`}
            >
              {selectedSegment.revisedSnippet}
            </span>
          </div>
          {selectedSegment.noteZh && (
            <p className="text-xs leading-relaxed opacity-90">{selectedSegment.noteZh}</p>
          )}
        </div>
      )}
    </div>
  );
};
