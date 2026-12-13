import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { VocabularyWord } from '../types/learning';
import {
  buildMorphologyQuizSession,
  gradeMorphologyAnswer,
  type MorphologyQuizMode,
  type MorphologyTaskType,
} from '../utils/vocabMorphologyQuiz';
import { speakEnglishText } from '../utils/audioSpeech';
import {
  playAnswerFeedbackSound,
  updateComboStreak,
} from '../utils/interactiveFeedback';
import { ComboFeedbackBanner } from './ComboFeedbackBanner';
import { ComboParticleBurst } from './ComboParticleBurst';
import { VocabMorphologyCard } from './VocabMorphologyCard';

interface VocabMorphologyQuizPanelProps {
  words: VocabularyWord[];
  ttsRate: number;
  soundEffectsEnabled?: boolean;
  comboAnimationsEnabled?: boolean;
  onRecordVocabReview: (wordId: string, isCorrect: boolean) => void;
  onBackToBrowse?: () => void;
}

const TASK_TYPE_LABELS: Record<MorphologyTaskType, string> = {
  affix_meaning_choice: '词缀/词根释义选择',
  morpheme_blank_choice: '构词词素补全选择',
  morpheme_blank_fill: '词缀/词根填空',
  word_synthesis_fill: '构词综合拼写',
};

const MODE_OPTIONS: Array<{ id: MorphologyQuizMode; label: string }> = [
  { id: 'mixed', label: '混合测验' },
  { id: 'choice', label: '词根词缀选择' },
  { id: 'fill', label: '构词填空' },
];

export const VocabMorphologyQuizPanel: React.FC<VocabMorphologyQuizPanelProps> = ({
  words,
  ttsRate,
  soundEffectsEnabled = true,
  comboAnimationsEnabled = true,
  onRecordVocabReview,
  onBackToBrowse,
}) => {
  const [quizMode, setQuizMode] = useState<MorphologyQuizMode>('mixed');
  const [seed, setSeed] = useState(1);
  const [qIndex, setQIndex] = useState(0);
  const [chosenOption, setChosenOption] = useState<string | null>(null);
  const [fillInput, setFillInput] = useState('');
  const [answered, setAnswered] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [results, setResults] = useState<Array<{ word: string; meaningZh: string; ok: boolean; correctAnswer: string }>>([]);
  const [combo, setCombo] = useState({ streak: 0, bestStreak: 0 });
  const [burstKey, setBurstKey] = useState(0);
  const [finished, setFinished] = useState(false);

  const fillInputRef = useRef<HTMLInputElement | null>(null);

  const questions = useMemo(
    () =>
      buildMorphologyQuizSession({
        vocabulary: words,
        mode: quizMode,
        count: 10,
        seed,
      }),
    [words, quizMode, seed],
  );

  const currentQuestion = questions[qIndex] ?? null;

  const resetSession = (nextMode: MorphologyQuizMode, nextSeed: number) => {
    setQuizMode(nextMode);
    setSeed(nextSeed);
    setQIndex(0);
    setChosenOption(null);
    setFillInput('');
    setAnswered(false);
    setIsCorrect(false);
    setResults([]);
    setCombo({ streak: 0, bestStreak: 0 });
    setBurstKey(0);
    setFinished(false);
  };

  useEffect(() => {
    setQIndex(0);
    setChosenOption(null);
    setFillInput('');
    setAnswered(false);
    setIsCorrect(false);
    setResults([]);
    setFinished(false);
  }, [words.length]);

  useEffect(() => {
    if (currentQuestion?.kind === 'fill' && !answered && !finished) {
      fillInputRef.current?.focus();
    }
  }, [currentQuestion?.id, answered, finished]);

  const submitAnswer = (rawAnswer: string, selectedOpt: string | null = null) => {
    if (!currentQuestion || answered) return;
    const ok = gradeMorphologyAnswer(currentQuestion, rawAnswer);
    const nextCombo = updateComboStreak(combo.streak, combo.bestStreak, ok);

    setChosenOption(selectedOpt);
    setAnswered(true);
    setIsCorrect(ok);
    setCombo({ streak: nextCombo.streak, bestStreak: nextCombo.bestStreak });
    setResults((prev) => [
      ...prev,
      {
        word: currentQuestion.word.word,
        meaningZh: currentQuestion.word.meaningZh,
        ok,
        correctAnswer: currentQuestion.correctAnswer,
      },
    ]);

    playAnswerFeedbackSound(ok, nextCombo.streak, soundEffectsEnabled);
    if (ok && comboAnimationsEnabled) {
      setBurstKey((prev) => prev + 1);
    }
    onRecordVocabReview(currentQuestion.word.id, ok);
  };

  const handleFillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fillInput.trim() || answered) return;
    submitAnswer(fillInput, null);
  };

  const handleNext = () => {
    if (qIndex + 1 >= questions.length) {
      setFinished(true);
      return;
    }
    setQIndex((prev) => prev + 1);
    setChosenOption(null);
    setFillInput('');
    setAnswered(false);
    setIsCorrect(false);
  };

  if (questions.length === 0) {
    return (
      <div
        data-testid="vocab-morphology-quiz-panel"
        className="bg-white border border-slate-200 rounded-2xl p-8 max-w-2xl mx-auto text-center space-y-3"
      >
        <Puzzle className="w-8 h-8 text-indigo-500 mx-auto" aria-hidden="true" />
        <div className="text-sm font-semibold text-slate-900">
          当前筛选词库中暂无适合词根词缀拆解的题目
        </div>
        <p className="text-xs text-slate-500">
          请放宽册别、单元或搜索筛选条件（需要含前缀、后缀或复合词结构的词汇）。
        </p>
        {onBackToBrowse && (
          <button
            type="button"
            onClick={onBackToBrowse}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            返回词卡浏览
          </button>
        )}
      </div>
    );
  }

  const correctCount = results.filter((r) => r.ok).length;
  const accuracyPct = results.length > 0 ? Math.round((correctCount / results.length) * 100) : 0;

  return (
    <div
      data-testid="vocab-morphology-quiz-panel"
      data-quiz-mode={quizMode}
      className="relative overflow-hidden bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-2xl mx-auto space-y-5"
    >
      <ComboParticleBurst
        burstKey={burstKey}
        streak={combo.streak}
        enabled={comboAnimationsEnabled}
      />

      {/* Top Controls & Mode Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="词根词缀测验题型">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`morph-quiz-mode-${opt.id}`}
              aria-pressed={quizMode === opt.id}
              onClick={() => resetSession(opt.id, seed + 1)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                quizMode === opt.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 text-xs text-slate-500">
          <ComboFeedbackBanner
            streak={combo.streak}
            bestStreak={combo.bestStreak}
            enabled={comboAnimationsEnabled}
            compact
          />
          <button
            type="button"
            data-testid="morph-quiz-refresh-btn"
            onClick={() => resetSession(quizMode, seed + 1)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium inline-flex items-center gap-1 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>换一批题</span>
          </button>
        </div>
      </div>

      {finished ? (
        /* Completion Summary */
        <div data-testid="morph-quiz-summary" className="py-4 space-y-5">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full">
              <Puzzle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>词根词缀专项测验完成</span>
            </div>
            <h3 className="font-display text-2xl font-bold text-slate-900">
              本组答对 {correctCount} / {questions.length} 题
            </h3>
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs sm:text-sm text-slate-600">
              <span>
                正确率：<strong className="font-mono text-emerald-700 tabular-nums">{accuracyPct}%</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                最高连击：<strong className="font-mono text-indigo-700 tabular-nums">{combo.bestStreak}</strong>
              </span>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/70 max-h-64 overflow-y-auto">
            {results.map((item, idx) => (
              <div
                key={`${item.word}-${idx}`}
                className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 mr-2">{item.word}</span>
                  <span className="text-slate-500">{item.meaningZh}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs text-slate-600">{item.correctAnswer}</span>
                  {item.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-label="正确" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-500" aria-label="错误" />
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-testid="morph-quiz-retry-btn"
              onClick={() => resetSession(quizMode, seed + 1)}
              className="px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>再来一组新题</span>
            </button>
            {onBackToBrowse && (
              <button
                type="button"
                onClick={onBackToBrowse}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
              >
                返回词卡浏览
              </button>
            )}
          </div>
        </div>
      ) : currentQuestion ? (
        <div className="space-y-5">
          {/* Progress & Task Type Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span
                data-testid="morph-quiz-progress"
                className="font-mono tabular-nums font-semibold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md"
              >
                第 {qIndex + 1} / {questions.length} 题
              </span>
              <span
                data-testid="morph-quiz-task-badge"
                className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-medium"
              >
                {TASK_TYPE_LABELS[currentQuestion.taskType]}
              </span>
              {results.length > 0 && (
                <span className="tabular-nums text-slate-500">
                  当前正确率 {accuracyPct}%
                </span>
              )}
            </div>

            <button
              type="button"
              data-testid="morph-quiz-speak-btn"
              onClick={() => speakEnglishText(currentQuestion.word.word, ttsRate)}
              className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium inline-flex items-center gap-1 transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>听读音辅助</span>
            </button>
          </div>

          {/* Prompt */}
          <div className="space-y-3">
            <h3
              data-testid="morph-quiz-prompt"
              className="text-base sm:text-lg font-semibold text-slate-900 leading-snug"
            >
              {currentQuestion.promptZh}
            </h3>

            {/* Interactive Morpheme Equation Strip */}
            <div
              data-testid="morph-quiz-formula"
              className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center gap-2"
            >
              {currentQuestion.formulaParts.map((part, idx) => {
                const isBlankTarget = Boolean(part.isBlank);
                const revealValue = isBlankTarget
                  ? answered
                    ? currentQuestion.correctAnswer
                    : '___'
                  : part.text;

                return (
                  <React.Fragment key={`${part.text}-${idx}`}>
                    {idx > 0 && (
                      <span className="text-sm font-bold text-slate-400 select-none" aria-hidden="true">
                        +
                      </span>
                    )}
                    <div
                      className={`px-3 py-1.5 rounded-lg border text-left transition-colors ${
                        isBlankTarget
                          ? answered
                            ? isCorrect
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                              : 'bg-indigo-50 border-indigo-400 text-indigo-800'
                            : 'bg-amber-50 border-dashed border-amber-400 text-amber-900'
                          : 'bg-white border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="text-[10px] text-slate-500 font-medium">{part.roleLabel}</div>
                      <div className="font-mono text-sm font-bold mt-0.5">{revealValue}</div>
                    </div>
                  </React.Fragment>
                );
              })}

              <span className="text-sm font-bold text-slate-400 select-none" aria-hidden="true">
                →
              </span>

              <div className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white">
                <div className="text-[10px] text-slate-400 font-medium">
                  {currentQuestion.taskType === 'word_synthesis_fill' ? '目标拼写' : '词义'}
                </div>
                <div className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5">
                  {currentQuestion.taskType === 'word_synthesis_fill'
                    ? answered
                      ? currentQuestion.word.word
                      : `${'_ '.repeat(Math.min(currentQuestion.word.word.length, 10)).trim()} (${currentQuestion.word.word.length}字母)`
                    : currentQuestion.word.meaningZh.split(/[；;]/)[0]}
                </div>
              </div>
            </div>
          </div>

          {/* Question Input Area: Choice OR Fill */}
          {currentQuestion.kind === 'choice' && currentQuestion.options ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentQuestion.options.map((opt, idx) => {
                const isSelected = chosenOption === opt;
                const isRightOption = opt === currentQuestion.correctAnswer;
                let btnTone =
                  'border-slate-200 bg-white hover:bg-indigo-50/50 hover:border-indigo-300 text-slate-800';
                if (answered) {
                  if (isRightOption) {
                    btnTone = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold';
                  } else if (isSelected) {
                    btnTone = 'border-red-400 bg-red-50 text-red-900';
                  } else {
                    btnTone = 'border-slate-200 bg-slate-50 text-slate-400';
                  }
                }
                return (
                  <button
                    key={`${opt}-${idx}`}
                    type="button"
                    data-testid={`morph-quiz-option-${idx}`}
                    disabled={answered}
                    onClick={() => submitAnswer(opt, opt)}
                    className={`p-3.5 rounded-xl border text-left text-sm transition-all duration-150 ${btnTone}`}
                  >
                    <span className="font-mono text-xs text-slate-400 mr-2">
                      {String.fromCharCode(65 + idx)}.
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <form onSubmit={handleFillSubmit} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  ref={fillInputRef}
                  type="text"
                  data-testid="morph-quiz-fill-input"
                  aria-label="填写词根词缀或完整构词"
                  value={fillInput}
                  onChange={(e) => setFillInput(e.target.value)}
                  disabled={answered}
                  placeholder={
                    currentQuestion.taskType === 'morpheme_blank_fill'
                      ? '输入空白处词缀或词根（如 un 或 un-）...'
                      : '根据词素公式拼写出完整英文单词...'
                  }
                  className="flex-1 border border-slate-200 rounded-xl px-4 py-2.5 text-base font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 disabled:bg-slate-50"
                />
                {!answered && (
                  <button
                    type="submit"
                    data-testid="morph-quiz-fill-submit"
                    disabled={!fillInput.trim()}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 rounded-xl whitespace-nowrap transition-colors"
                  >
                    检查答案
                  </button>
                )}
              </div>
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                <span>
                  {currentQuestion.taskType === 'morpheme_blank_fill'
                    ? `提示：词缀填写支持带或不带连字符 "-"（参考长度 ${currentQuestion.correctAnswer.replace(/^-+|-+$/g, '').length} 个字母）。`
                    : `提示：完整单词共 ${currentQuestion.word.word.length} 个字母，不区分大小写。`}
                </span>
              </div>
            </form>
          )}

          {/* Post-Answer Feedback & Morphology Breakdown */}
          {answered && (
            <div data-testid="morph-quiz-feedback" className="space-y-4 pt-1">
              <div
                className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  isCorrect
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex items-start gap-2.5 text-sm">
                  {isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div>
                    <div className="font-semibold">
                      {isCorrect
                        ? '回答正确！已强化该构词规则记忆。'
                        : `参考答案：${currentQuestion.correctAnswer}`}
                    </div>
                    <div className="text-xs opacity-85 mt-0.5 font-mono">
                      构词方程：{currentQuestion.explanationZh}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="morph-quiz-next-btn"
                  onClick={handleNext}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                >
                  <span>{qIndex + 1 >= questions.length ? '查看成绩' : '下一题'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <VocabMorphologyCard
                word={currentQuestion.word}
                variant="compact"
                ttsRate={ttsRate}
                animationsEnabled={comboAnimationsEnabled}
              />
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};
