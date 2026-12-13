import React, { useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, Sparkles, Volume2, XCircle } from 'lucide-react';
import type { BookId, VocabProgressRecord, VocabularyWord } from '../types/learning';
import { speakEnglishText } from '../utils/audioSpeech';
import {
  buildDailyVocabChallenge,
  gradeVocabChallengeAnswer,
  type DailyVocabChallengeItem,
} from '../utils/vocabChallenge';
import {
  computeMaxCorrectStreak,
  playAnswerFeedbackSound,
} from '../utils/interactiveFeedback';
import { ComboFeedbackBanner } from './ComboFeedbackBanner';

interface DailyVocabChallengeCardProps {
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  currentBookId: BookId;
  ttsRate: number;
  soundEffectsEnabled?: boolean;
  comboAnimationsEnabled?: boolean;
  onRecordVocabReview: (wordId: string, isCorrect: boolean) => void;
  onGoToVocabulary: () => void;
}

export const DailyVocabChallengeCard: React.FC<DailyVocabChallengeCardProps> = ({
  vocabulary,
  vocabProgress,
  currentBookId,
  ttsRate,
  soundEffectsEnabled = true,
  comboAnimationsEnabled = true,
  onRecordVocabReview,
  onGoToVocabulary,
}) => {
  const [batchOffset, setBatchOffset] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [results, setResults] = useState<Record<string, boolean>>({});
  // Freeze the current 5-question batch while the user is answering so updating vocabProgress doesn't shift the questions mid-review
  const [frozenBatch, setFrozenBatch] = useState<DailyVocabChallengeItem[] | null>(null);

  const liveItems = useMemo(
    () => buildDailyVocabChallenge(vocabulary, vocabProgress, currentBookId, 5, batchOffset),
    [vocabulary, vocabProgress, currentBookId, batchOffset],
  );

  const items = frozenBatch ?? liveItems;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    const snapshot = [...items];
    setFrozenBatch(snapshot);

    const nextResults: Record<string, boolean> = {};
    const orderedOutcomes: boolean[] = [];
    for (const item of snapshot) {
      const ok = gradeVocabChallengeAnswer(item.expectedWord, answers[item.id] ?? '');
      nextResults[item.id] = ok;
      orderedOutcomes.push(ok);
      onRecordVocabReview(item.wordId, ok);
    }
    const maxStreak = computeMaxCorrectStreak(orderedOutcomes);
    const anyCorrect = orderedOutcomes.some(Boolean);
    playAnswerFeedbackSound(anyCorrect, maxStreak, soundEffectsEnabled);
    setResults(nextResults);
    setSubmitted(true);
  };

  const handleNextBatch = () => {
    setFrozenBatch(null);
    setBatchOffset((prev) => prev + 1);
    setAnswers({});
    setResults({});
    setSubmitted(false);
  };

  const correctCount = Object.values(results).filter(Boolean).length;

  return (
    <section
      data-testid="daily-vocab-challenge"
      aria-label="每日核心词汇挑战"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Sparkles className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              每日核心词汇挑战（5 题快速填空）
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              基于遗忘曲线自动筛选高频易错词、到期复习词与尚未掌握词汇，作答结果将实时同步至词汇记忆进度
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleNextBatch}
            data-testid="vocab-challenge-refresh"
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>换一组 5 题</span>
          </button>
          <button
            type="button"
            onClick={onGoToVocabulary}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 px-2 py-1.5"
          >
            去词库复习
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {items.map((item, idx) => {
            const isCorrect = results[item.id];
            const tagColor =
              item.tag === '高频易错'
                ? 'text-red-700 bg-red-50 border-red-200/80'
                : item.tag === '到期复习'
                  ? 'text-amber-700 bg-amber-50 border-amber-200/80'
                  : 'text-blue-700 bg-blue-50 border-blue-200/80';

            return (
              <div
                key={item.id}
                data-testid={`vocab-challenge-item-${idx}`}
                className={`border rounded-xl p-3.5 flex flex-col justify-between gap-2.5 ${
                  submitted
                    ? isCorrect
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : 'border-red-300 bg-red-50/30'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded border ${tagColor}`}>
                      {item.tag}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(item.expectedWord, ttsRate)}
                      aria-label={`朗读第 ${idx + 1} 题提示单词`}
                      className="p-1 text-slate-500 hover:text-blue-600 rounded"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className="text-sm text-slate-900 leading-snug font-medium">
                    {idx + 1}. {item.sentenceWithBlank}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {item.displayPos} {item.meaningZh}
                  </p>
                  <div className="text-[11px] font-mono text-slate-500">
                    拼写提示：{item.hintMask}
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <label htmlFor={`vch-input-${idx}`} className="sr-only">
                    第 {idx + 1} 题填空答案（{item.meaningZh}）
                  </label>
                  <input
                    id={`vch-input-${idx}`}
                    data-testid={`vocab-challenge-input-${idx}`}
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={submitted}
                    value={answers[item.id] ?? ''}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="输入英文单词..."
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500 disabled:bg-slate-100"
                  />

                  {submitted && (
                    <div
                      className={`text-xs font-medium flex items-center gap-1 ${
                        isCorrect ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {isCorrect ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>拼写正确</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>正解：{item.expectedWord}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {submitted ? (
            <div
              data-testid="vocab-challenge-result"
              className="text-sm font-medium text-slate-800 flex flex-wrap items-center gap-2"
            >
              <span>
                本次得分：
                <strong className="font-mono text-blue-700">
                  {correctCount} / {items.length}
                </strong>
                （已自动更新间隔复习记录与今日学习热力图）
              </span>
              <ComboFeedbackBanner
                streak={computeMaxCorrectStreak(items.map((it) => Boolean(results[it.id])))}
                enabled={comboAnimationsEnabled}
                compact
              />
            </div>
          ) : (
            <span className="text-xs text-slate-500">
              根据中文释义与例句语境拼出完整单词，点击右侧按钮一次批改
            </span>
          )}

          {!submitted ? (
            <button
              type="submit"
              data-testid="vocab-challenge-submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              提交 5 题校验
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNextBatch}
              className="px-4 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors"
            >
              再来一组 5 题
            </button>
          )}
        </div>
      </form>
    </section>
  );
};
