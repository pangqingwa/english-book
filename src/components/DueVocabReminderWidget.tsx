import React, { useMemo } from 'react';
import { ArrowRight, BellRing, CheckCircle2, Clock, Headphones, Play } from 'lucide-react';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import {
  formatOverdueDurationZh,
  summarizeDueReviewWords,
} from '../utils/spacedRepetition';

export interface VocabReviewJumpOptions {
  statusFilter?: 'all' | 'due' | 'favorites' | 'hard';
  sortMode?: 'default' | 'error_desc' | 'mastery_asc' | 'mastery_desc' | 'due_first';
  mode?: 'browse' | 'flashcard' | 'en_to_zh' | 'zh_to_en' | 'listen_pick' | 'spelling' | 'dictation';
  wordId?: string;
}

interface DueVocabReminderWidgetProps {
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  onJumpToReview: (options?: VocabReviewJumpOptions) => void;
}

function formatTimeUntilNextReviewZh(nextAt: number, now: number): string {
  const diffMs = Math.max(0, nextAt - now);
  const mins = Math.ceil(diffMs / (60 * 1000));
  if (mins < 60) return `约 ${mins} 分钟后`;
  const hours = Math.ceil(mins / 60);
  if (hours < 24) return `约 ${hours} 小时后`;
  const days = Math.ceil(hours / 24);
  return `约 ${days} 天后`;
}

export const DueVocabReminderWidget: React.FC<DueVocabReminderWidgetProps> = ({
  vocabulary,
  vocabProgress,
  onJumpToReview,
}) => {
  const now = Date.now();
  const summary = useMemo(
    () => summarizeDueReviewWords(vocabulary, vocabProgress, now),
    [vocabulary, vocabProgress, now],
  );

  const hasDue = summary.dueCount > 0;
  const previewItems = summary.dueWords.slice(0, 4);

  return (
    <section
      aria-label="待复习单词提醒"
      data-testid="due-vocab-reminder-widget"
      className={`border rounded-xl p-5 sm:p-6 transition-colors ${
        hasDue
          ? 'bg-amber-50/50 border-amber-200'
          : 'bg-white border-slate-200'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
              hasDue
                ? 'bg-amber-100 text-amber-700'
                : 'bg-emerald-50 text-emerald-600'
            }`}
            aria-hidden="true"
          >
            {hasDue ? <BellRing className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="font-display text-base font-semibold text-slate-900">
                待复习单词提醒
              </h3>
              <span className="text-xs font-medium text-slate-500">
                {hasDue ? '状态：已到遗忘临界点，建议立即巩固' : '状态：当前暂无逾期词汇'}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <div className="flex items-baseline gap-1.5">
                <span
                  data-testid="due-reminder-count"
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    hasDue ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {summary.dueCount}
                </span>
                <span className="text-sm text-slate-700">
                  个单词需要立即复习
                </span>
              </div>

              <span className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {hasDue ? (
                  <>
                    <span>
                      逾期超 24 小时：
                      <strong className="font-mono tabular-nums text-slate-800">
                        {summary.overdueMoreThan24hCount}
                      </strong>{' '}
                      词
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      未来 24 小时将到期：
                      <strong className="font-mono tabular-nums text-slate-800">
                        {summary.upcomingIn24hCount}
                      </strong>{' '}
                      词
                    </span>
                  </>
                ) : summary.nextUpcomingAt !== null ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>
                      下次计划复习：{formatTimeUntilNextReviewZh(summary.nextUpcomingAt, now)}
                      {summary.upcomingIn24hCount > 0
                        ? `（未来 24 小时共 ${summary.upcomingIn24hCount} 词）`
                        : ''}
                    </span>
                  </span>
                ) : (
                  <span>完成首次词汇记忆后，系统将按 1/3/7/15/30 天记忆曲线自动推送到期提醒</span>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasDue ? (
            <>
              <button
                type="button"
                data-testid="due-reminder-start-btn"
                onClick={() =>
                  onJumpToReview({
                    statusFilter: 'due',
                    sortMode: 'due_first',
                    mode: 'browse',
                  })
                }
                className="px-4 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
              >
                <span>立即复习 ({summary.dueCount})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="due-reminder-quiz-btn"
                onClick={() =>
                  onJumpToReview({
                    statusFilter: 'due',
                    sortMode: 'due_first',
                    mode: 'en_to_zh',
                  })
                }
                className="px-3.5 py-2 text-sm font-medium text-amber-900 bg-white hover:bg-amber-100/70 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                <span>快速抽测</span>
              </button>
              <button
                type="button"
                data-testid="due-reminder-dictation-btn"
                onClick={() =>
                  onJumpToReview({
                    statusFilter: 'due',
                    sortMode: 'due_first',
                    mode: 'dictation',
                  })
                }
                className="px-3.5 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                <span>盲听听写</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-testid="due-reminder-dictation-btn"
                onClick={() =>
                  onJumpToReview({
                    statusFilter: 'all',
                    sortMode: 'due_first',
                    mode: 'dictation',
                  })
                }
                className="px-3.5 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                <span>盲听听写</span>
              </button>
              <button
                type="button"
                data-testid="due-reminder-start-btn"
                onClick={() =>
                  onJumpToReview({
                    statusFilter: 'all',
                    sortMode: 'due_first',
                    mode: 'browse',
                  })
                }
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
              >
                <span>前往单词复习中心</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Urgent Due Word Previews */}
      {previewItems.length > 0 && (
        <div
          data-testid="due-reminder-preview-list"
          className="mt-4 pt-3.5 border-t border-amber-200/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
        >
          {previewItems.map(({ word, record, overdueMs }) => (
            <button
              key={word.id}
              type="button"
              data-testid={`due-preview-word-${word.id}`}
              onClick={() =>
                onJumpToReview({
                  statusFilter: 'due',
                  sortMode: 'due_first',
                  mode: 'browse',
                  wordId: word.id,
                })
              }
              className="text-left px-3 py-2.5 rounded-lg bg-white border border-amber-200/80 hover:border-amber-400 transition-colors flex flex-col justify-between gap-1"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-sm text-slate-900 truncate">
                  {word.word}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-amber-700 shrink-0">
                  {formatOverdueDurationZh(overdueMs)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="truncate">
                  {word.pos} {word.meaningZh}
                </span>
                <span className="font-mono tabular-nums shrink-0 text-slate-400">
                  Lv.{record.masteryLevel}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
