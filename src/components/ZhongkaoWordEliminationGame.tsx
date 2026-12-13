import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  RotateCcw,
  Timer,
  Trophy,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { BookId, VocabProgressRecord, VocabularyWord } from '../types/learning';
import { speakEnglishText } from '../utils/audioSpeech';
import {
  buildWordEliminationDeck,
  computeEliminationSummary,
  evaluateEliminationMatch,
  type EliminationScope,
} from '../utils/zhongkaoWordElimination';

interface ZhongkaoWordEliminationGameProps {
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  currentBookId: BookId;
  ttsRate: number;
  onRecordVocabReview: (wordId: string, isCorrect: boolean) => void;
}

const SCOPE_OPTIONS: { id: EliminationScope; label: string }[] = [
  { id: 'weak_due', label: '易错词与到期词优先' },
  { id: 'current_book', label: '当前册别高频词' },
  { id: 'all_zhongkao', label: '七至九年级综合词库' },
];

export const ZhongkaoWordEliminationGame: React.FC<ZhongkaoWordEliminationGameProps> = ({
  vocabulary,
  vocabProgress,
  currentBookId,
  ttsRate,
  onRecordVocabReview,
}) => {
  const [scope, setScope] = useState<EliminationScope>('weak_due');
  const [pairCount, setPairCount] = useState<6 | 8 | 10>(8);
  const [roundNonce, setRoundNonce] = useState(1);
  const [roundVocabSnapshot, setRoundVocabSnapshot] = useState<Record<string, VocabProgressRecord>>(
    () => vocabProgress,
  );

  const [selectedEnId, setSelectedEnId] = useState<string | null>(null);
  const [selectedZhId, setSelectedZhId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [mismatchPair, setMismatchPair] = useState<{ enId: string; zhId: string } | null>(null);

  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [score, setScore] = useState(0);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [wrongWordIds, setWrongWordIds] = useState<string[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);

  const deck = useMemo(
    () =>
      buildWordEliminationDeck({
        vocabulary,
        vocabProgress: roundVocabSnapshot,
        currentBookId,
        scope,
        pairCount,
        seed: `${scope}-${pairCount}-${roundNonce}`,
      }),
    [vocabulary, roundVocabSnapshot, currentBookId, scope, pairCount, roundNonce],
  );

  const isCompleted = deck.pairCount > 0 && matchedIds.length >= deck.pairCount;

  useEffect(() => {
    if (isCompleted || deck.pairCount === 0) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCompleted, deck.pairCount, roundNonce]);

  const startNewRound = (nextScope?: EliminationScope, nextPairs?: 6 | 8 | 10) => {
    if (nextScope) setScope(nextScope);
    if (nextPairs) setPairCount(nextPairs);
    setRoundVocabSnapshot(vocabProgress);
    setSelectedEnId(null);
    setSelectedZhId(null);
    setMatchedIds([]);
    setMismatchPair(null);
    setCombo(0);
    setBestCombo(0);
    setScore(0);
    setWrongAttempts(0);
    setWrongWordIds([]);
    setElapsedSec(0);
    setRoundNonce((n) => n + 1);
  };

  const tryEvaluatePair = (enId: string, zhId: string) => {
    const res = evaluateEliminationMatch(enId, zhId, combo);
    if (res.isMatch) {
      setMatchedIds((prev) => (prev.includes(enId) ? prev : [...prev, enId]));
      setCombo(res.nextCombo);
      setBestCombo((prev) => Math.max(prev, res.nextCombo));
      setScore((prev) => prev + res.pointsEarned);
      setSelectedEnId(null);
      setSelectedZhId(null);
      setMismatchPair(null);
      onRecordVocabReview(enId, true);
    } else {
      setMismatchPair({ enId, zhId });
      setCombo(0);
      setWrongAttempts((prev) => prev + 1);
      setWrongWordIds((prev) => [...prev, enId]);
      setSelectedEnId(null);
      setSelectedZhId(null);
      onRecordVocabReview(enId, false);
    }
  };

  const handleSelectEnglish = (wordId: string) => {
    if (matchedIds.includes(wordId)) return;
    setMismatchPair(null);
    if (selectedZhId) {
      tryEvaluatePair(wordId, selectedZhId);
    } else {
      setSelectedEnId((prev) => (prev === wordId ? null : wordId));
    }
  };

  const handleSelectMeaning = (wordId: string) => {
    if (matchedIds.includes(wordId)) return;
    setMismatchPair(null);
    if (selectedEnId) {
      tryEvaluatePair(selectedEnId, wordId);
    } else {
      setSelectedZhId((prev) => (prev === wordId ? null : wordId));
    }
  };

  const summary = useMemo(
    () =>
      computeEliminationSummary({
        totalPairs: deck.pairCount,
        matchedPairs: matchedIds.length,
        wrongAttempts,
        bestCombo,
        elapsedSec,
        wrongWordIds,
        wordMap: deck.wordMap,
      }),
    [deck.pairCount, deck.wordMap, matchedIds.length, wrongAttempts, bestCombo, elapsedSec, wrongWordIds],
  );

  const matchedSet = useMemo(() => new Set(matchedIds), [matchedIds]);

  return (
    <section
      data-testid="zhongkao-word-elimination"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500">
            中考核心词汇快消训练 · 点击左侧英文词卡与右侧中文释义配对消除
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            中考单词消除挑战
          </h3>
          <p className="text-xs text-slate-600">
            每次消除自动同步词库艾宾浩斯熟练度；配对失误的词汇会自动降低熟练度并加入本局错词清单。
          </p>
        </div>

        {/* Live Telemetry */}
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 shrink-0">
          <span data-testid="elim-matched-count" className="text-slate-800 font-semibold">
            已消除 {matchedIds.length}/{deck.pairCount}
          </span>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>连击 {combo}</span>
          </span>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <span className="text-blue-700 font-semibold">积分 {score}</span>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <span className="inline-flex items-center gap-1 text-slate-600">
            <Timer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{elapsedSec}s</span>
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="词库范围筛选"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => startNewRound(opt.id, pairCount)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  scope === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="每局配对题量"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {([6, 8, 10] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => startNewRound(scope, cnt)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md font-mono tabular-nums transition-colors ${
                  pairCount === cnt
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cnt}对
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          data-testid="elim-restart-btn"
          onClick={() => startNewRound()}
          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>重新洗牌</span>
        </button>
      </div>

      {/* Mismatch Feedback */}
      {mismatchPair && (
        <div
          role="status"
          data-testid="elim-error-banner"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 flex items-center gap-2"
        >
          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>配对不匹配，已记录错词并重置连击，请重新选择正确的英文与中文释义。</span>
        </div>
      )}

      {/* Board or Summary */}
      {isCompleted ? (
        <div
          data-testid="elim-summary-card"
          className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                <Trophy className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-slate-900">
                  本局单词消除完成
                </h4>
                <p className="text-xs text-slate-600">
                  共消除 {summary.matchedPairs} 对词汇 · 用时 {summary.elapsedSec} 秒 · 准确率{' '}
                  {summary.accuracyPct}% · 最高连击 {summary.bestCombo}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => startNewRound()}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              再来一局
            </button>
          </div>

          {summary.weakWords.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-emerald-200/70">
              <div className="text-xs font-semibold text-slate-800">
                本局失误待巩固词汇 ({summary.weakWords.length})：
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {summary.weakWords.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">{w.word}</span>
                      <span className="ml-2 text-slate-500">{w.ipa}</span>
                    </div>
                    <span className="text-slate-700">
                      {w.pos} {w.meaningZh}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* English Column */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-500 px-1">
              英文词卡（点击选中）
            </div>
            {deck.englishTiles.map((tile) => {
              const isMatched = matchedSet.has(tile.wordId);
              const isSelected = selectedEnId === tile.wordId;
              const isMismatch = mismatchPair?.enId === tile.wordId;

              return (
                <div key={tile.tileId} className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    disabled={isMatched}
                    data-testid={`elim-en-${tile.wordId}`}
                    onClick={() => handleSelectEnglish(tile.wordId)}
                    className={`flex-1 text-left rounded-xl border px-4 py-3 transition-colors flex items-center justify-between gap-2 ${
                      isMatched
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 opacity-85 cursor-default'
                        : isMismatch
                          ? 'border-red-400 bg-red-50 text-red-800'
                          : isSelected
                            ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-500/40 text-slate-900'
                            : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{tile.word}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {tile.ipa} · {tile.pos}
                      </div>
                    </div>
                    {isMatched && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    aria-label={`朗读 ${tile.word}`}
                    onClick={() => speakEnglishText(tile.word, ttsRate)}
                    className="px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-center shrink-0"
                  >
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Meaning Column */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-500 px-1">
              中文释义（点击配对消除）
            </div>
            {deck.meaningTiles.map((tile) => {
              const isMatched = matchedSet.has(tile.wordId);
              const isSelected = selectedZhId === tile.wordId;
              const isMismatch = mismatchPair?.zhId === tile.wordId;

              return (
                <button
                  key={tile.tileId}
                  type="button"
                  disabled={isMatched}
                  data-testid={`elim-zh-${tile.wordId}`}
                  onClick={() => handleSelectMeaning(tile.wordId)}
                  className={`w-full text-left rounded-xl border px-4 py-3 transition-colors flex items-center justify-between gap-2 min-h-[62px] ${
                    isMatched
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 opacity-85 cursor-default'
                      : isMismatch
                        ? 'border-red-400 bg-red-50 text-red-800'
                        : isSelected
                          ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-500/40 text-slate-900'
                          : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50 text-slate-900'
                  }`}
                >
                  <div className="text-sm font-medium">
                    <span className="text-xs text-slate-500 mr-1.5">{tile.pos}</span>
                    <span>{tile.meaningZh}</span>
                  </div>
                  {isMatched && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
