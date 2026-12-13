import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Flag,
  Headphones,
  Keyboard,
  RotateCcw,
  RotateCw,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import { getMasteryLabel } from '../utils/spacedRepetition';
import { speakEnglishText } from '../utils/audioSpeech';
import {
  computeSwipeDragPreview,
  isEditableKeyboardTarget,
  resolveFlashcardKeyboardAction,
  resolveSwipeAxisLock,
  SWIPE_DECISION_THRESHOLD_PX,
  type SwipeAxisLock,
  type SwipeDecisionOutcome,
} from '../utils/vocabSwipeGestures';
import {
  playAnswerFeedbackSound,
  playInteractiveSound,
  updateComboStreak,
} from '../utils/interactiveFeedback';
import { ComboFeedbackBanner } from './ComboFeedbackBanner';
import { VocabMorphologyCard } from './VocabMorphologyCard';

interface VocabSwipeFlashcardDeckProps {
  words: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  showPhoneticUs: boolean;
  ttsRate: number;
  autoPlayAudio: boolean;
  soundEffectsEnabled?: boolean;
  comboAnimationsEnabled?: boolean;
  onToggleAutoPlayAudio: () => void;
  onRecordVocabReview: (wordId: string, isCorrect: boolean) => void;
  onToggleFavorite: (wordId: string) => void;
  onToggleHardWord: (wordId: string) => void;
  onSwitchToBrowseWord?: (wordId: string) => void;
  onSwitchToDictation?: () => void;
}

interface SessionHistoryEntry {
  wordId: string;
  word: string;
  outcome: SwipeDecisionOutcome;
  previousIndex: number;
  prevStreak: number;
  prevBestStreak: number;
}

export const VocabSwipeFlashcardDeck: React.FC<VocabSwipeFlashcardDeckProps> = ({
  words,
  vocabProgress,
  showPhoneticUs,
  ttsRate,
  autoPlayAudio,
  soundEffectsEnabled = true,
  comboAnimationsEnabled = true,
  onToggleAutoPlayAudio,
  onRecordVocabReview,
  onToggleFavorite,
  onToggleHardWord,
  onSwitchToBrowseWord,
  onSwitchToDictation,
}) => {
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDirection, setExitDirection] = useState<SwipeDecisionOutcome | null>(null);
  const [history, setHistory] = useState<SessionHistoryEntry[]>([]);
  const [comboState, setComboState] = useState<{ streak: number; bestStreak: number }>({
    streak: 0,
    bestStreak: 0,
  });
  const [lastFeedback, setLastFeedback] = useState<{
    word: string;
    outcome: SwipeDecisionOutcome;
  } | null>(null);

  const dragOriginRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    axisLock: SwipeAxisLock;
    moved: boolean;
  } | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const ttsRateRef = useRef(ttsRate);
  ttsRateRef.current = ttsRate;

  const safePoolLength = words.length;
  const normalizedIndex = safePoolLength > 0 ? cardIndex % safePoolLength : 0;
  const currentWord = safePoolLength > 0 ? words[normalizedIndex] : null;
  const nextPreviewWord =
    safePoolLength > 1 ? words[(normalizedIndex + 1) % safePoolLength] : null;

  // Reset index cleanly if filtered pool shrinks to empty or changes drastically
  useEffect(() => {
    setCardIndex(0);
    setIsFlipped(false);
    setDragOffsetX(0);
    setExitDirection(null);
  }, [words.length]);

  useEffect(() => {
    if (!autoPlayAudio || !currentWord || exitDirection) return;
    speakEnglishText(currentWord.word, ttsRateRef.current);
  }, [autoPlayAudio, currentWord?.id, normalizedIndex, exitDirection]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  const sessionCounts = useMemo(() => {
    let mastered = 0;
    let review = 0;
    for (const item of history) {
      if (item.outcome === 'mastered') mastered += 1;
      else review += 1;
    }
    return { mastered, review };
  }, [history]);

  const toggleFlipCard = useCallback(() => {
    if (!currentWord || exitDirection) return;
    playInteractiveSound('flip', { enabled: soundEffectsEnabled });
    setIsFlipped((prev) => !prev);
  }, [currentWord, exitDirection, soundEffectsEnabled]);

  const commitCardDecision = useCallback(
    (outcome: SwipeDecisionOutcome) => {
      if (!currentWord || exitDirection) return;
      const committedWord = currentWord;
      const previousIndex = normalizedIndex;
      const isMastered = outcome === 'mastered';

      const prevStreak = comboState.streak;
      const prevBestStreak = comboState.bestStreak;
      const nextCombo = updateComboStreak(prevStreak, prevBestStreak, isMastered);

      setComboState({
        streak: nextCombo.streak,
        bestStreak: nextCombo.bestStreak,
      });
      playAnswerFeedbackSound(isMastered, nextCombo.streak, soundEffectsEnabled);

      setExitDirection(outcome);
      setIsDragging(false);
      setDragOffsetX(isMastered ? 320 : -320);

      onRecordVocabReview(committedWord.id, isMastered);
      setHistory((prev) =>
        [
          ...prev,
          {
            wordId: committedWord.id,
            word: committedWord.word,
            outcome,
            previousIndex,
            prevStreak,
            prevBestStreak,
          },
        ].slice(-30),
      );
      setLastFeedback({ word: committedWord.word, outcome });

      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      exitTimerRef.current = window.setTimeout(() => {
        setExitDirection(null);
        setDragOffsetX(0);
        setIsFlipped(false);
        setCardIndex((idx) => idx + 1);
      }, 170);
    },
    [
      currentWord,
      exitDirection,
      normalizedIndex,
      comboState.streak,
      comboState.bestStreak,
      soundEffectsEnabled,
      onRecordVocabReview,
    ],
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0 || exitDirection) return;
    const latest = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setCardIndex(latest.previousIndex);
    setComboState({
      streak: latest.prevStreak,
      bestStreak: latest.prevBestStreak,
    });
    setIsFlipped(false);
    setDragOffsetX(0);
    setLastFeedback(null);
  }, [history, exitDirection]);

  // Global keyboard shortcuts while flashcard deck is mounted
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = resolveFlashcardKeyboardAction(event, {
        hasActiveWord: Boolean(currentWord),
        isEditableTarget: isEditableKeyboardTarget(event.target as HTMLElement | null),
      });
      if (!action) return;

      event.preventDefault();
      if (action === 'mark_mastered') {
        commitCardDecision('mastered');
      } else if (action === 'mark_review') {
        commitCardDecision('review');
      } else if (action === 'flip_card') {
        toggleFlipCard();
      } else if (action === 'speak_word' && currentWord) {
        speakEnglishText(currentWord.word, ttsRateRef.current);
      } else if (action === 'undo_last') {
        handleUndo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentWord, commitCardDecision, toggleFlipCard, handleUndo]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!currentWord || exitDirection) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, a, input, select, textarea')) {
      return;
    }

    dragOriginRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      axisLock: 'undecided',
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;

    const dx = e.clientX - origin.startX;
    const dy = e.clientY - origin.startY;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      origin.moved = true;
    }

    if (origin.axisLock === 'undecided') {
      const lock = resolveSwipeAxisLock(dx, dy);
      if (lock === 'undecided') return;
      origin.axisLock = lock;
      if (lock === 'horizontal') {
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Safe ignore on synthetic events
        }
      } else {
        // Yield immediately to vertical page scrolling on mobile
        dragOriginRef.current = null;
        return;
      }
    }

    if (origin.axisLock === 'horizontal') {
      setDragOffsetX(dx);
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    dragOriginRef.current = null;

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }

    if (cancelled) {
      setIsDragging(false);
      setDragOffsetX(0);
      return;
    }

    if (origin.axisLock === 'horizontal') {
      const dx = e.clientX - origin.startX;
      const preview = computeSwipeDragPreview(dx, SWIPE_DECISION_THRESHOLD_PX);
      if (preview.intent) {
        commitCardDecision(preview.intent);
      } else {
        setIsDragging(false);
        setDragOffsetX(0);
      }
      return;
    }

    setIsDragging(false);
    setDragOffsetX(0);
    if (!origin.moved) {
      toggleFlipCard();
    }
  };

  const dragPreview = useMemo(
    () => computeSwipeDragPreview(dragOffsetX, SWIPE_DECISION_THRESHOLD_PX),
    [dragOffsetX],
  );

  if (!currentWord) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        当前筛选条件下暂无词卡，请切换筛选条件或搜索词后开始经典正反面词卡背诵。
      </div>
    );
  }

  const progressRec = vocabProgress[currentWord.id];
  const masteryLevel = progressRec?.masteryLevel ?? 0;
  const activeIntent = exitDirection ?? dragPreview.nearIntent;
  const cardBorderClass =
    activeIntent === 'mastered'
      ? 'border-emerald-500'
      : activeIntent === 'review'
        ? 'border-amber-500'
        : isFlipped
          ? 'border-blue-300'
          : 'border-slate-200';

  return (
    <div
      data-testid="vocab-swipe-deck"
      data-current-word-id={currentWord.id}
      data-current-word={currentWord.word}
      data-flipped={isFlipped ? 'true' : 'false'}
      data-combo-streak={comboState.streak}
      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 max-w-2xl mx-auto space-y-4 overflow-x-hidden"
    >
      {/* Top Status & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="flashcard-counter"
            className="font-mono tabular-nums font-semibold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md"
          >
            {normalizedIndex + 1} / {safePoolLength}
          </span>
          <span
            data-testid="flashcard-session-mastered"
            className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium tabular-nums"
          >
            已掌握 {sessionCounts.mastered}
          </span>
          <span
            data-testid="flashcard-session-review"
            className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-medium tabular-nums"
          >
            需复习 {sessionCounts.review}
          </span>
          <ComboFeedbackBanner
            streak={comboState.streak}
            bestStreak={comboState.bestStreak}
            enabled={comboAnimationsEnabled}
            compact
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={autoPlayAudio}
            data-testid="flashcard-autoplay-toggle"
            onClick={onToggleAutoPlayAudio}
            className={`px-2.5 py-1 rounded-lg border font-medium inline-flex items-center gap-1 transition-colors ${
              autoPlayAudio
                ? 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            {autoPlayAudio ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>自动读音：{autoPlayAudio ? '开' : '关'}</span>
          </button>

          {onSwitchToDictation && (
            <button
              type="button"
              data-testid="flashcard-open-dictation-btn"
              onClick={onSwitchToDictation}
              className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium inline-flex items-center gap-1 transition-colors"
            >
              <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
              <span>盲听听写</span>
            </button>
          )}

          <button
            type="button"
            data-testid="flashcard-undo-btn"
            disabled={history.length === 0 || Boolean(exitDirection)}
            onClick={handleUndo}
            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium inline-flex items-center gap-1 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>撤销</span>
          </button>
        </div>
      </div>

      {/* Subtle Direction Cue Strip for Mobile & Desktop */}
      <div className="flex items-center justify-between text-[11px] font-medium px-1">
        <span className="inline-flex items-center gap-1 text-amber-700">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>左滑 / ← 标为需复习</span>
        </span>
        <span className="text-slate-400">
          {isFlipped ? '背面 · 音标 / 释义 / 例句' : '正面 · 点击卡片翻转'}
        </span>
        <span className="inline-flex items-center gap-1 text-emerald-700">
          <span>右滑 / → 已掌握 +1</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </div>

      {/* Classic 3D Two-Sided Stacked Card Stage */}
      <div className="relative pt-1 pb-2 select-none">
        {nextPreviewWord && (
          <div
            aria-hidden="true"
            className="absolute inset-x-3 top-3 bottom-0 rounded-2xl border border-slate-200 bg-slate-50/90 opacity-75 pointer-events-none"
          />
        )}

        <div
          data-testid="flashcard-swipe-surface"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishPointerDrag(e, false)}
          onPointerCancel={(e) => finishPointerDrag(e, true)}
          style={{
            touchAction: 'pan-y',
            transform: `translate3d(${dragPreview.offsetX}px, 0, 0) rotate(${dragPreview.rotationDeg}deg)`,
            opacity: exitDirection ? 0.15 : 1,
            transition: isDragging
              ? 'none'
              : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 170ms ease',
          }}
          className="relative z-10 cursor-grab active:cursor-grabbing flashcard-3d-scene"
        >
          {/* Floating Stamp Overlays while Swiping */}
          {activeIntent === 'mastered' && (
            <div
              data-testid="swipe-stamp-mastered"
              style={{ opacity: exitDirection ? 1 : Math.max(0.35, dragPreview.progressRatio) }}
              className="absolute top-4 left-4 z-30 px-3 py-1 rounded-lg border-2 border-emerald-500 bg-emerald-50 text-emerald-700 font-bold text-xs tracking-wide pointer-events-none -rotate-6"
            >
              已掌握 (+1级)
            </div>
          )}
          {activeIntent === 'review' && (
            <div
              data-testid="swipe-stamp-review"
              style={{ opacity: exitDirection ? 1 : Math.max(0.35, dragPreview.progressRatio) }}
              className="absolute top-4 right-4 z-30 px-3 py-1 rounded-lg border-2 border-amber-500 bg-amber-50 text-amber-700 font-bold text-xs tracking-wide pointer-events-none rotate-6"
            >
              需复习巩固
            </div>
          )}

          {/* Two-Sided 3D Flipper */}
          <div className="flashcard-3d-inner" data-flipped={isFlipped ? 'true' : 'false'}>
            {/* FRONT FACE: Word Prompt Only (Active Recall) */}
            <div
              data-testid="flashcard-front-face"
              aria-hidden={isFlipped}
              className={`flashcard-3d-face min-h-[300px] sm:min-h-[330px] rounded-2xl border-2 p-5 sm:p-7 flex flex-col justify-between bg-white shadow-sm transition-colors ${cardBorderClass} ${
                isFlipped ? 'pointer-events-none' : ''
              }`}
            >
              {/* Front Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span
                    data-testid="flashcard-side-badge-front"
                    className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold"
                  >
                    正面 · 识词回忆
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                    {currentWord.bookId.toUpperCase()}
                  </span>
                  <span className="px-2 py-0.5 rounded border border-slate-200 text-slate-600 tabular-nums">
                    Lv.{masteryLevel} · {getMasteryLabel(masteryLevel)}
                  </span>
                  {progressRec?.wrongCount ? (
                    <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                      错 {progressRec.wrongCount} 次
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="flashcard-speak-btn"
                    aria-label="朗读当前单词"
                    tabIndex={isFlipped ? -1 : 0}
                    onClick={() => speakEnglishText(currentWord.word, ttsRate)}
                    className="p-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="收藏或取消收藏单词"
                    tabIndex={isFlipped ? -1 : 0}
                    onClick={() => onToggleFavorite(currentWord.id)}
                    className={`p-2 rounded-lg border transition-colors ${
                      progressRec?.isFavorite
                        ? 'border-amber-300 bg-amber-50 text-amber-600'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <Star className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="标记或取消难词"
                    tabIndex={isFlipped ? -1 : 0}
                    onClick={() => onToggleHardWord(currentWord.id)}
                    className={`p-2 rounded-lg border transition-colors ${
                      progressRec?.isHardWord
                        ? 'border-red-300 bg-red-50 text-red-600'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Front Center Body (Strictly hides IPA, meaning & examples for true Flashcard recall) */}
              <div className="my-auto py-6 text-center space-y-4">
                <div
                  data-testid="flashcard-word-title"
                  className="font-display text-4xl sm:text-5xl font-bold text-slate-900 tracking-tight break-words"
                >
                  {currentWord.word}
                </div>

                <p className="text-xs text-slate-400">
                  先尝试回想读音、中文释义与用法，再翻转背面核对
                </p>

                <div>
                  <button
                    type="button"
                    data-testid="flashcard-front-flip-cta"
                    tabIndex={isFlipped ? -1 : 0}
                    onClick={toggleFlipCard}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3.5 py-2 rounded-lg transition-colors"
                  >
                    <RotateCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>一键翻转查看音标、释义与例句</span>
                  </button>
                </div>
              </div>

              {/* Front Footer */}
              <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-100">
                <span className="truncate">{currentWord.unitLabel ?? currentWord.topic}</span>
                {onSwitchToBrowseWord && (
                  <button
                    type="button"
                    tabIndex={isFlipped ? -1 : 0}
                    onClick={() => onSwitchToBrowseWord(currentWord.id)}
                    className="text-blue-600 hover:text-blue-700 font-medium shrink-0 ml-2"
                  >
                    查看完整词条
                  </button>
                )}
              </div>
            </div>

            {/* BACK FACE: Phonetics (IPA), Meaning, Collocations & Bilingual Examples */}
            <div
              data-testid="flashcard-back-face"
              aria-hidden={!isFlipped}
              className={`flashcard-3d-face flashcard-3d-face-back min-h-[300px] sm:min-h-[330px] rounded-2xl border-2 p-5 sm:p-7 flex flex-col justify-between bg-white shadow-sm transition-colors ${cardBorderClass} ${
                !isFlipped ? 'pointer-events-none invisible' : ''
              }`}
            >
              {/* Back Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span
                    data-testid="flashcard-side-badge-back"
                    className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold"
                  >
                    背面 · 音标与释义例句
                  </span>
                  <span className="font-display font-bold text-slate-900 text-sm ml-1">
                    {currentWord.word}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label="朗读当前单词"
                    tabIndex={!isFlipped ? -1 : 0}
                    onClick={() => speakEnglishText(currentWord.word, ttsRate)}
                    className="p-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="flashcard-back-flip-cta"
                    aria-label="翻回正面"
                    tabIndex={!isFlipped ? -1 : 0}
                    onClick={toggleFlipCard}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>翻回正面</span>
                  </button>
                </div>
              </div>

              {/* Back Content Body (Mounted only when flipped so hidden info never leaks before flip) */}
              {isFlipped && (
                <div
                  data-testid="flashcard-back-details"
                  className="my-auto py-3 space-y-3 max-w-lg mx-auto w-full"
                >
                  {/* IPA Phonetics Block */}
                  <div
                    data-testid="flashcard-back-ipa"
                    className="flex flex-wrap items-center justify-center gap-3 text-sm font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2"
                  >
                    <span>英 {currentWord.ipa || '暂无音标'}</span>
                    {showPhoneticUs && currentWord.ipaUs && <span>美 {currentWord.ipaUs}</span>}
                  </div>

                  {/* POS + Meaning */}
                  <div
                    data-testid="flashcard-back-meaning"
                    className="text-center text-lg sm:text-xl font-semibold text-slate-900"
                  >
                    <span className="font-mono text-blue-700 mr-2">{currentWord.pos}</span>
                    <span>{currentWord.meaningZh}</span>
                  </div>

                  {/* Example Sentence + Read Aloud */}
                  {currentWord.exampleEn && (
                    <div
                      data-testid="flashcard-back-example"
                      className="bg-blue-50/50 border border-blue-200/80 rounded-xl p-3.5 space-y-1.5 text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700">
                          <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>语境例句</span>
                        </div>
                        <button
                          type="button"
                          data-testid="flashcard-speak-example-btn"
                          onClick={() => speakEnglishText(currentWord.exampleEn, ttsRate)}
                          className="text-[11px] font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 shrink-0"
                        >
                          <Volume2 className="w-3 h-3" aria-hidden="true" />
                          <span>朗读例句</span>
                        </button>
                      </div>
                      <div className="text-xs sm:text-sm text-slate-900 font-medium leading-relaxed">
                        {currentWord.exampleEn}
                      </div>
                      {currentWord.exampleZh && (
                        <div className="text-xs text-slate-600 leading-relaxed">
                          {currentWord.exampleZh}
                        </div>
                      )}
                    </div>
                  )}

                  {currentWord.collocations && currentWord.collocations.length > 0 && (
                    <div className="text-xs text-slate-500 text-center">
                      常用搭配：{currentWord.collocations.slice(0, 3).join(' · ')}
                    </div>
                  )}

                  <VocabMorphologyCard
                    word={currentWord}
                    variant="compact"
                    ttsRate={ttsRate}
                    animationsEnabled={comboAnimationsEnabled}
                  />
                </div>
              )}

              {/* Back Footer */}
              <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-100">
                <span className="truncate">{currentWord.unitLabel ?? currentWord.topic}</span>
                {onSwitchToBrowseWord && (
                  <button
                    type="button"
                    tabIndex={!isFlipped ? -1 : 0}
                    onClick={() => onSwitchToBrowseWord(currentWord.id)}
                    className="text-blue-600 hover:text-blue-700 font-medium shrink-0 ml-2"
                  >
                    查看完整词条
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {lastFeedback && (
        <div
          data-testid="flashcard-last-feedback"
          aria-live="polite"
          className={`text-xs px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${
            lastFeedback.outcome === 'mastered'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <span>
            {lastFeedback.outcome === 'mastered'
              ? `已将「${lastFeedback.word}」标为已掌握 (+1级)`
              : `已将「${lastFeedback.word}」标为需复习`}
          </span>
          <span className="text-[11px] opacity-80">可点击右上「撤销」回退</span>
        </div>
      )}

      {/* Thumb-Friendly Bottom Action Controls */}
      <div className="grid grid-cols-3 gap-2.5 pt-1">
        <button
          type="button"
          data-testid="flashcard-review-btn"
          disabled={Boolean(exitDirection)}
          onClick={() => commitCardDecision('review')}
          className="py-3 px-2 sm:px-4 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>需复习</span>
        </button>

        <button
          type="button"
          data-testid="flashcard-flip-btn"
          disabled={Boolean(exitDirection)}
          onClick={toggleFlipCard}
          className="py-3 px-2 sm:px-4 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <RotateCw className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{isFlipped ? '翻回正面' : '翻转卡片'}</span>
        </button>

        <button
          type="button"
          data-testid="flashcard-mastered-btn"
          disabled={Boolean(exitDirection)}
          onClick={() => commitCardDecision('mastered')}
          className="py-3 px-2 sm:px-4 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <span>已掌握</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
      </div>

      {/* Keyboard Shortcuts Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-400 pt-1">
        <span className="inline-flex items-center gap-1">
          <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
          <span>快捷键：</span>
        </span>
        <span>← 标为需复习</span>
        <span>→ 已掌握 (+1)</span>
        <span>空格 / ↑ / ↓ 翻面</span>
        <span>R 朗读</span>
        <span>Z 撤销</span>
      </div>
    </div>
  );
};
