import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { VocabularyWord } from '../types/learning';
import { speakEnglishText, stopEnglishSpeech } from '../utils/audioSpeech';
import {
  buildDictationQueue,
  estimateSpeechDurationMs,
  evaluateDictationAnswer,
  formatSpokenLetterSpelling,
  summarizeDictationSession,
  type DictationAttemptRecord,
  type DictationLetterDiffItem,
} from '../utils/vocabDictation';
import {
  playAnswerFeedbackSound,
  updateComboStreak,
} from '../utils/interactiveFeedback';
import { ComboFeedbackBanner } from './ComboFeedbackBanner';
import { ComboParticleBurst } from './ComboParticleBurst';

interface VocabAudioDictationPanelProps {
  words: VocabularyWord[];
  defaultRate: number;
  soundEffectsEnabled?: boolean;
  comboAnimationsEnabled?: boolean;
  onRecordVocabReview: (wordId: string, isCorrect: boolean) => void;
}

type DictationSubMode = 'interactive' | 'autostream';

export const VocabAudioDictationPanel: React.FC<VocabAudioDictationPanelProps> = ({
  words,
  defaultRate,
  soundEffectsEnabled = true,
  comboAnimationsEnabled = true,
  onRecordVocabReview,
}) => {
  const [subMode, setSubMode] = useState<DictationSubMode>('interactive');
  const [speechRate, setSpeechRate] = useState<number>(defaultRate || 0.95);
  const [repeatCount, setRepeatCount] = useState<1 | 2 | 3>(2);
  const [blindMode, setBlindMode] = useState<boolean>(true);
  const [voiceSpellFeedback, setVoiceSpellFeedback] = useState<boolean>(true);
  const [showMeaningPeek, setShowMeaningPeek] = useState<boolean>(false);

  // Interactive dictation state
  const [queueLimit, setQueueLimit] = useState<number>(15);
  const [customRetryWordIds, setCustomRetryWordIds] = useState<string[] | null>(null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [answerInput, setAnswerInput] = useState<string>('');
  const [submittedResult, setSubmittedResult] = useState<{
    isCorrect: boolean;
    expected: string;
    matchedPrefixChars: number;
    letterDiff: DictationLetterDiffItem[];
  } | null>(null);
  const [attempts, setAttempts] = useState<DictationAttemptRecord[]>([]);
  const [activeRepeatStep, setActiveRepeatStep] = useState<number>(0);
  const [comboState, setComboState] = useState<{ streak: number; bestStreak: number }>({
    streak: 0,
    bestStreak: 0,
  });
  const [burstTrigger, setBurstTrigger] = useState<{ key: number; streak: number }>({
    key: 0,
    streak: 0,
  });

  // Auto-read continuous stream state
  const [pauseSeconds, setPauseSeconds] = useState<number>(4);
  const [streamStatus, setStreamStatus] = useState<'idle' | 'playing' | 'paused' | 'completed'>('idle');
  const [streamIndex, setStreamIndex] = useState<number>(0);
  const [streamPhase, setStreamPhase] = useState<string>('待命');
  const [revealStreamAnswerKey, setRevealStreamAnswerKey] = useState<boolean>(false);
  const [paperSelfChecks, setPaperSelfChecks] = useState<Record<string, boolean>>({});
  const [isReadingAnswerKey, setIsReadingAnswerKey] = useState<boolean>(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const playbackRunIdRef = useRef<number>(0);
  const activeTimersRef = useRef<number[]>([]);

  const clearScheduledPlayback = useCallback(() => {
    playbackRunIdRef.current += 1;
    for (const tid of activeTimersRef.current) {
      window.clearTimeout(tid);
    }
    activeTimersRef.current = [];
    setActiveRepeatStep(0);
    setIsReadingAnswerKey(false);
    stopEnglishSpeech();
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    activeTimersRef.current.push(id);
    return id;
  }, []);

  const queue = useMemo(() => {
    if (customRetryWordIds && customRetryWordIds.length > 0) {
      const idSet = new Set(customRetryWordIds);
      const matched = words.filter((w) => idSet.has(w.id));
      if (matched.length > 0) return matched;
    }
    return buildDictationQueue(words, queueLimit);
  }, [words, queueLimit, customRetryWordIds]);

  const currentWord = queue.length > 0 ? queue[currentIndex % queue.length] : null;
  const sessionSummary = useMemo(() => summarizeDictationSession(attempts), [attempts]);

  // Reset when base word pool changes significantly
  useEffect(() => {
    clearScheduledPlayback();
    setCurrentIndex(0);
    setAnswerInput('');
    setSubmittedResult(null);
    setShowMeaningPeek(false);
    setStreamStatus('idle');
    setStreamIndex(0);
    setStreamPhase('待命');
    setRevealStreamAnswerKey(false);
    setPaperSelfChecks({});
  }, [words.length, clearScheduledPlayback]);

  useEffect(() => {
    return () => {
      clearScheduledPlayback();
    };
  }, [clearScheduledPlayback]);

  const playWordRepeats = useCallback(
    (wordText: string, repeats: number, rate: number, onAllDone?: () => void) => {
      clearScheduledPlayback();
      const runId = playbackRunIdRef.current;

      const playStep = (step: number) => {
        if (playbackRunIdRef.current !== runId) return;
        if (step > repeats) {
          setActiveRepeatStep(0);
          onAllDone?.();
          return;
        }
        setActiveRepeatStep(step);

        let advanced = false;
        const advanceNext = () => {
          if (advanced || playbackRunIdRef.current !== runId) return;
          advanced = true;
          scheduleTimer(() => playStep(step + 1), step < repeats ? 750 : 250);
        };

        const res = speakEnglishText(wordText, rate, undefined, {
          onEnd: advanceNext,
          onError: advanceNext,
        });

        // Deterministic fallback timer in case headless or muted speechSynthesis skips onend
        const fallbackMs = res.ok ? estimateSpeechDurationMs(wordText, rate) + 450 : 900;
        scheduleTimer(advanceNext, fallbackMs);
      };

      playStep(1);
    },
    [clearScheduledPlayback, scheduleTimer],
  );

  // Interactive mode: auto-read when moving to an unanswered word
  useEffect(() => {
    if (subMode !== 'interactive' || !currentWord || submittedResult) return;
    playWordRepeats(currentWord.word, repeatCount, speechRate);
    inputRef.current?.focus();
    return () => {
      clearScheduledPlayback();
    };
  }, [subMode, currentWord?.id, currentIndex, submittedResult, repeatCount, speechRate, playWordRepeats, clearScheduledPlayback]);

  // Auto-read continuous stream loop
  useEffect(() => {
    if (subMode !== 'autostream' || streamStatus !== 'playing') return;
    if (queue.length === 0) {
      setStreamStatus('completed');
      return;
    }
    if (streamIndex >= queue.length) {
      setStreamStatus('completed');
      setStreamPhase('本轮听写报词已完成，可核对下方答案卡');
      setRevealStreamAnswerKey(true);
      return;
    }

    const word = queue[streamIndex];
    const runId = playbackRunIdRef.current + 1;
    playbackRunIdRef.current = runId;
    setStreamPhase(`正在连读第 ${streamIndex + 1}/${queue.length} 词（共 ${repeatCount} 遍）`);

    playWordRepeats(word.word, repeatCount, speechRate, () => {
      setStreamPhase(`书写停顿中（${pauseSeconds} 秒后自动切换下一词）`);
      scheduleTimer(() => {
        setStreamIndex((prev) => prev + 1);
      }, pauseSeconds * 1000);
    });

    return () => {
      clearScheduledPlayback();
    };
  }, [
    subMode,
    streamStatus,
    streamIndex,
    queue,
    repeatCount,
    speechRate,
    pauseSeconds,
    playWordRepeats,
    scheduleTimer,
    clearScheduledPlayback,
  ]);

  const speakLetterSpellingCue = useCallback(
    (wordText: string) => {
      const cue = formatSpokenLetterSpelling(wordText);
      if (cue) {
        speakEnglishText(cue, Math.max(0.75, speechRate * 0.92));
      }
    },
    [speechRate],
  );

  const handleSubmitInteractive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentWord) return;

    if (submittedResult) {
      handleNextInteractive();
      return;
    }

    const evalRes = evaluateDictationAnswer(answerInput, currentWord.word);
    clearScheduledPlayback();
    setSubmittedResult({
      isCorrect: evalRes.isCorrect,
      expected: currentWord.word,
      matchedPrefixChars: evalRes.matchedPrefixChars,
      letterDiff: evalRes.letterDiff,
    });
    setAttempts((prev) => [
      ...prev,
      {
        wordId: currentWord.id,
        word: currentWord.word,
        input: answerInput.trim(),
        isCorrect: evalRes.isCorrect,
      },
    ]);
    onRecordVocabReview(currentWord.id, evalRes.isCorrect);

    const nextCombo = updateComboStreak(comboState.streak, comboState.bestStreak, evalRes.isCorrect);
    setComboState({ streak: nextCombo.streak, bestStreak: nextCombo.bestStreak });
    if (evalRes.isCorrect) {
      setBurstTrigger((prev) => ({ key: prev.key + 1, streak: nextCombo.streak }));
    } else {
      setBurstTrigger((prev) => ({ key: prev.key, streak: 0 }));
    }
    playAnswerFeedbackSound(evalRes.isCorrect, nextCombo.streak, soundEffectsEnabled);

    if (voiceSpellFeedback) {
      if (evalRes.isCorrect) {
        speakEnglishText(`Correct! ${currentWord.word}`, speechRate);
      } else {
        speakLetterSpellingCue(currentWord.word);
      }
    }
  };

  const handleNextInteractive = () => {
    setAnswerInput('');
    setSubmittedResult(null);
    setShowMeaningPeek(false);
    setBurstTrigger((prev) => ({ key: prev.key, streak: 0 }));
    setCurrentIndex((prev) => (prev + 1 < queue.length ? prev + 1 : 0));
  };

  const handleRetryMistakesOnly = () => {
    if (sessionSummary.wrongWordIds.length === 0) return;
    clearScheduledPlayback();
    setSubMode('interactive');
    setCustomRetryWordIds(sessionSummary.wrongWordIds);
    setCurrentIndex(0);
    setAnswerInput('');
    setSubmittedResult(null);
    setShowMeaningPeek(false);
  };

  const handlePaperSelfCheck = (word: VocabularyWord, isCorrect: boolean) => {
    setPaperSelfChecks((prev) => ({ ...prev, [word.id]: isCorrect }));
    setAttempts((prev) => {
      const filtered = prev.filter((item) => item.wordId !== word.id);
      return [
        ...filtered,
        {
          wordId: word.id,
          word: word.word,
          input: isCorrect ? word.word : '[纸笔听写错词]',
          isCorrect,
        },
      ];
    });
    onRecordVocabReview(word.id, isCorrect);
    const nextCombo = updateComboStreak(comboState.streak, comboState.bestStreak, isCorrect);
    setComboState({ streak: nextCombo.streak, bestStreak: nextCombo.bestStreak });
    if (isCorrect) {
      setBurstTrigger((prev) => ({ key: prev.key + 1, streak: nextCombo.streak }));
    } else {
      setBurstTrigger((prev) => ({ key: prev.key, streak: 0 }));
    }
    playAnswerFeedbackSound(isCorrect, nextCombo.streak, soundEffectsEnabled);
  };

  const handleReadAnswerKeyAloud = () => {
    if (isReadingAnswerKey) {
      clearScheduledPlayback();
      return;
    }
    if (queue.length === 0) return;

    clearScheduledPlayback();
    const runId = playbackRunIdRef.current;
    setIsReadingAnswerKey(true);
    setRevealStreamAnswerKey(true);

    const readItem = (idx: number) => {
      if (playbackRunIdRef.current !== runId) return;
      if (idx >= queue.length) {
        setIsReadingAnswerKey(false);
        return;
      }
      const w = queue[idx];
      const cue = `Number ${idx + 1}. ${formatSpokenLetterSpelling(w.word)}`;
      let advanced = false;
      const next = () => {
        if (advanced || playbackRunIdRef.current !== runId) return;
        advanced = true;
        scheduleTimer(() => readItem(idx + 1), 600);
      };
      const res = speakEnglishText(cue, Math.max(0.75, speechRate * 0.9), undefined, {
        onEnd: next,
        onError: next,
      });
      const fallbackMs = res.ok ? estimateSpeechDurationMs(cue, speechRate * 0.9) + 700 : 1200;
      scheduleTimer(next, fallbackMs);
    };

    readItem(0);
  };

  // F2 / Alt+R shortcut to replay audio cleanly; Enter advances to next word after result is shown
  useEffect(() => {
    if (subMode !== 'interactive' || !currentWord) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2' || (e.altKey && (e.key === 'r' || e.key === 'R'))) {
        e.preventDefault();
        playWordRepeats(currentWord.word, 1, speechRate);
        return;
      }
      if (e.key === 'Enter' && submittedResult) {
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
        if (activeTag !== 'BUTTON' && activeTag !== 'A' && activeTag !== 'SELECT') {
          e.preventDefault();
          setAnswerInput('');
          setSubmittedResult(null);
          setShowMeaningPeek(false);
          setBurstTrigger((prev) => ({ key: prev.key, streak: 0 }));
          setCurrentIndex((prev) => (prev + 1 < queue.length ? prev + 1 : 0));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subMode, currentWord, speechRate, playWordRepeats, submittedResult, queue.length]);

  if (words.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        当前筛选词库为空，请先调整册别或搜索条件后开始听写自测。
      </div>
    );
  }

  return (
    <div
      data-testid="vocab-dictation-panel"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-3xl mx-auto space-y-5"
    >
      {/* Header + Submode Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Headphones className="w-5 h-5 text-blue-600" aria-hidden="true" />
            <h3 className="font-display text-lg font-bold text-slate-900">
              自动连读与英文拼写听写自测（Audio Dictation）
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            支持无屏幕盲听即时核对拼写与逐字母纠错，同时提供离线纸笔自动连读报词模式
          </p>
        </div>

        <div className="inline-flex self-start sm:self-auto rounded-lg border border-slate-200 bg-slate-50 p-1 shrink-0">
          <button
            type="button"
            data-testid="dictation-submode-interactive"
            onClick={() => {
              clearScheduledPlayback();
              setStreamStatus('idle');
              setSubMode('interactive');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subMode === 'interactive'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            盲听拼写自测
          </button>
          <button
            type="button"
            data-testid="dictation-submode-autostream"
            onClick={() => {
              clearScheduledPlayback();
              setSubMode('autostream');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subMode === 'autostream'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            自动连读报听写
          </button>
        </div>
      </div>

      {/* Shared Audio Settings Strip */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-slate-700">
            <span>词量：</span>
            <select
              aria-label="听写词量"
              value={queueLimit}
              onChange={(e) => {
                setCustomRetryWordIds(null);
                setQueueLimit(Number(e.target.value));
                setCurrentIndex(0);
                setStreamIndex(0);
              }}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-900"
            >
              <option value={10}>10 词</option>
              <option value={15}>15 词</option>
              <option value={20}>20 词</option>
              <option value={30}>30 词</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-700">
            <span>连读次数：</span>
            <select
              aria-label="每词自动连读次数"
              data-testid="dictation-repeat-select"
              value={repeatCount}
              onChange={(e) => setRepeatCount(Number(e.target.value) as 1 | 2 | 3)}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-900"
            >
              <option value={1}>读 1 遍</option>
              <option value={2}>连读 2 遍</option>
              <option value={3}>连读 3 遍</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-700">
            <span>语速：</span>
            <select
              aria-label="听写朗读语速"
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-900"
            >
              <option value={0.75}>0.75x 慢速清晰</option>
              <option value={0.95}>0.95x 标准语速</option>
              <option value={1.15}>1.15x 常速挑战</option>
            </select>
          </label>

          {subMode === 'autostream' && (
            <label className="inline-flex items-center gap-1.5 text-slate-700">
              <span>书写停顿：</span>
              <select
                aria-label="自动连读每词书写间隔"
                value={pauseSeconds}
                onChange={(e) => setPauseSeconds(Number(e.target.value))}
                className="border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-900"
              >
                <option value={2}>2 秒</option>
                <option value={4}>4 秒</option>
                <option value={6}>6 秒</option>
                <option value={8}>8 秒</option>
              </select>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subMode === 'interactive' && (
            <button
              type="button"
              role="switch"
              aria-checked={voiceSpellFeedback}
              data-testid="dictation-voice-spell-toggle"
              onClick={() => setVoiceSpellFeedback((prev) => !prev)}
              className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 transition-colors ${
                voiceSpellFeedback
                  ? 'bg-blue-50 border-blue-200 text-blue-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {voiceSpellFeedback ? (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{voiceSpellFeedback ? '语音报拼写：开' : '语音报拼写：关'}</span>
            </button>
          )}

          <button
            type="button"
            role="switch"
            aria-checked={blindMode}
            data-testid="dictation-blind-toggle"
            onClick={() => setBlindMode((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 transition-colors ${
              blindMode
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            {blindMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{blindMode ? '盲听遮屏：开' : '盲听遮屏：关'}</span>
          </button>
        </div>
      </div>

      {subMode === 'interactive' && currentWord ? (
        <div data-testid="dictation-combo-stage" className="relative overflow-hidden space-y-5">
          <ComboParticleBurst
            burstKey={burstTrigger.key}
            streak={burstTrigger.streak}
            enabled={comboAnimationsEnabled}
          />
          {/* Session Stats Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="dictation-progress-counter"
                className="font-mono tabular-nums font-semibold bg-slate-100 text-slate-800 px-2.5 py-1 rounded-md"
              >
                词序 {(currentIndex % queue.length) + 1} / {queue.length}
              </span>
              <ComboFeedbackBanner
                streak={comboState.streak}
                bestStreak={comboState.bestStreak}
                enabled={comboAnimationsEnabled}
                compact
              />
              {comboAnimationsEnabled && comboState.streak < 2 && comboState.bestStreak >= 2 && (
                <span
                  data-testid="dictation-best-streak-label"
                  className="text-[11px] font-medium text-slate-500 tabular-nums"
                >
                  最高 {comboState.bestStreak} 连击
                </span>
              )}
              {customRetryWordIds && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomRetryWordIds(null);
                    setCurrentIndex(0);
                  }}
                  className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200"
                >
                  仅练错词中（点此恢复全列）
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span data-testid="dictation-session-stats">
                已测 <strong>{sessionSummary.total}</strong> · 正确{' '}
                <strong className="text-emerald-700">{sessionSummary.correctCount}</strong> · 正确率{' '}
                <strong className="text-blue-700">{sessionSummary.accuracyPct}%</strong>
              </span>
              {sessionSummary.wrongWordIds.length > 0 && (
                <button
                  type="button"
                  data-testid="dictation-retry-mistakes-btn"
                  onClick={handleRetryMistakesOnly}
                  className="px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-medium inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>错词重听 ({sessionSummary.wrongWordIds.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* Blind Audio Prompt Box */}
          <div
            data-testid="dictation-prompt-box"
            data-blind-mode={blindMode ? 'true' : 'false'}
            className="border border-slate-200 rounded-2xl p-6 text-center space-y-4 bg-slate-50/70"
          >
            <div className="flex flex-col items-center gap-2.5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  data-testid="dictation-replay-btn"
                  onClick={() => playWordRepeats(currentWord.word, repeatCount, speechRate)}
                  className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors"
                >
                  <Volume2 className="w-5 h-5" aria-hidden="true" />
                  <span>
                    {activeRepeatStep > 0
                      ? `正在自动连读 (${activeRepeatStep}/${repeatCount})`
                      : `播放听写发音（连读 ${repeatCount} 遍）`}
                  </span>
                </button>
                {currentWord.exampleEn && (
                  <button
                    type="button"
                    data-testid="dictation-play-example-btn"
                    onClick={() => speakEnglishText(currentWord.exampleEn, speechRate)}
                    className="px-3.5 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Headphones className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                    <span>听例句语境</span>
                  </button>
                )}
              </div>
              <span className="text-[11px] text-slate-400">
                快捷键：F2 或 Alt+R 重听发音 · Enter 提交 / 下一词
              </span>
            </div>

            {!blindMode || showMeaningPeek || submittedResult ? (
              <div data-testid="dictation-clue-visible" className="space-y-1 pt-1">
                <div className="text-sm font-medium text-slate-800">
                  <span className="font-mono text-blue-700 mr-1.5">{currentWord.pos}</span>
                  <span>{currentWord.meaningZh}</span>
                </div>
                <div className="text-xs font-mono text-slate-500">{currentWord.ipa}</div>
              </div>
            ) : (
              <div data-testid="dictation-blind-mask" className="space-y-2 pt-1">
                <div className="text-xs text-slate-500">
                  无屏幕盲听已开启：英文词形、音标与中文释义已隐藏，请听音拼写
                </div>
                <button
                  type="button"
                  data-testid="dictation-peek-btn"
                  onClick={() => setShowMeaningPeek(true)}
                  className="text-xs text-blue-600 hover:text-blue-700 font-medium underline underline-offset-2"
                >
                  听不清？临时查看中文提示
                </button>
              </div>
            )}
          </div>

          {/* Spelling Input Form */}
          <form onSubmit={handleSubmitInteractive} className="space-y-3">
            <input
              ref={inputRef}
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-label="盲听拼写英文单词"
              data-testid="dictation-answer-input"
              value={answerInput}
              onChange={(e) => setAnswerInput(e.target.value)}
              disabled={Boolean(submittedResult)}
              placeholder="请根据语音直接输入英文单词拼写..."
              className="w-full border-2 border-slate-200 focus:border-blue-500 rounded-xl px-4 py-3.5 text-center text-base sm:text-xl font-mono text-slate-900 bg-white outline-none"
            />

            {!submittedResult ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  data-testid="dictation-submit-btn"
                  disabled={!answerInput.trim()}
                  className="flex-1 py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl disabled:opacity-40"
                >
                  提交拼写校验 (Enter)
                </button>
                <button
                  type="button"
                  data-testid="dictation-skip-btn"
                  onClick={() => {
                    clearScheduledPlayback();
                    const evalRes = evaluateDictationAnswer('', currentWord.word);
                    onRecordVocabReview(currentWord.id, false);
                    const nextCombo = updateComboStreak(
                      comboState.streak,
                      comboState.bestStreak,
                      false,
                    );
                    setComboState({
                      streak: nextCombo.streak,
                      bestStreak: nextCombo.bestStreak,
                    });
                    setBurstTrigger((prev) => ({ key: prev.key, streak: 0 }));
                    playAnswerFeedbackSound(false, 0, soundEffectsEnabled);
                    setSubmittedResult({
                      isCorrect: false,
                      expected: currentWord.word,
                      matchedPrefixChars: 0,
                      letterDiff: evalRes.letterDiff,
                    });
                    setAttempts((prev) => [
                      ...prev,
                      {
                        wordId: currentWord.id,
                        word: currentWord.word,
                        input: '',
                        isCorrect: false,
                      },
                    ]);
                    if (voiceSpellFeedback) {
                      speakLetterSpellingCue(currentWord.word);
                    }
                  }}
                  className="px-4 py-2.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  不会，看答案
                </button>
              </div>
            ) : (
              <div
                data-testid="dictation-result-banner"
                className={`rounded-xl border p-4 space-y-3 ${
                  submittedResult.isCorrect
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-sm">
                    {submittedResult.isCorrect ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {submittedResult.isCorrect
                          ? `拼写完全正确！${currentWord.word}`
                          : `正确拼写：${currentWord.word}（${currentWord.pos} ${currentWord.meaningZh}）`}
                      </div>
                      <div className="text-xs opacity-85 font-mono">
                        {currentWord.ipa}
                        {!submittedResult.isCorrect && submittedResult.matchedPrefixChars > 0
                          ? ` · 已匹配前 ${submittedResult.matchedPrefixChars} 个字母`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="dictation-speak-letters-btn"
                      onClick={() => speakLetterSpellingCue(currentWord.word)}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>朗读拼写字母</span>
                    </button>
                    <button
                      type="button"
                      data-testid="dictation-next-btn"
                      onClick={handleNextInteractive}
                      className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
                    >
                      下一词 (Enter)
                    </button>
                  </div>
                </div>

                {/* Letter-by-letter instant verification pills */}
                {!submittedResult.isCorrect && submittedResult.letterDiff.length > 0 && (
                  <div
                    data-testid="dictation-letter-diff"
                    className="pt-2 border-t border-rose-200/70 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] opacity-85">
                      <span>逐字母拼写核对（对照正确拼写）：</span>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> 正确
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> 字母误写
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> 漏写
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-slate-400 inline-block" /> 多写
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                      {submittedResult.letterDiff.map((item, idx) => {
                        if (item.targetChar === ' ') {
                          return (
                            <span
                              key={`space-${idx}`}
                              className="px-1.5 py-0.5 text-[10px] text-slate-400 border border-dashed border-slate-300 rounded"
                            >
                              空格
                            </span>
                          );
                        }
                        if (item.status === 'match') {
                          return (
                            <span
                              key={`${item.targetChar}-${idx}`}
                              className="px-2 py-1 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold"
                            >
                              {item.targetChar}
                            </span>
                          );
                        }
                        if (item.status === 'wrong') {
                          return (
                            <span
                              key={`${item.targetChar}-${idx}`}
                              title={`你输入了 ${item.inputChar}，应为 ${item.targetChar}`}
                              className="px-2 py-1 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold"
                            >
                              {item.inputChar}→{item.targetChar}
                            </span>
                          );
                        }
                        if (item.status === 'missing') {
                          return (
                            <span
                              key={`${item.targetChar}-${idx}`}
                              title={`漏写字母 ${item.targetChar}`}
                              className="px-2 py-1 rounded bg-white text-rose-700 border border-dashed border-rose-400 font-bold"
                            >
                              +{item.targetChar}
                            </span>
                          );
                        }
                        return (
                          <span
                            key={`extra-${item.inputChar}-${idx}`}
                            title={`多写字母 ${item.inputChar}`}
                            className="px-2 py-1 rounded bg-slate-100 text-slate-500 border border-slate-300 line-through"
                          >
                            {item.inputChar}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {currentWord.exampleEn && (
                  <div className="pt-2 border-t border-black/10 flex flex-wrap items-center justify-between gap-2 text-xs opacity-90">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div>例句：{currentWord.exampleEn}</div>
                      {currentWord.exampleZh && <div className="opacity-80">{currentWord.exampleZh}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(currentWord.exampleEn, speechRate)}
                      className="px-2.5 py-1 rounded bg-white/80 hover:bg-white border border-slate-200 text-slate-700 inline-flex items-center gap-1 shrink-0"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>朗读例句</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </form>
        </div>
      ) : (
        /* Sub-mode 2: Auto-Read Continuous Stream (Screen-free Paper Dictation / Listening) */
        <div data-testid="dictation-autostream-box" className="space-y-4">
          <div className="border border-slate-200 rounded-2xl p-6 text-center space-y-4 bg-slate-50/70">
            <div className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg">
              <Headphones className="w-3.5 h-3.5" />
              <span data-testid="autostream-status-text">{streamPhase}</span>
            </div>

            <div className="py-2">
              {blindMode && streamStatus === 'playing' && !revealStreamAnswerKey ? (
                <div data-testid="autostream-blind-shield" className="space-y-2 py-4">
                  <div className="text-2xl font-bold text-slate-800">
                    第 {Math.min(streamIndex + 1, queue.length)} / {queue.length} 词 · 盲听书写中
                  </div>
                  <p className="text-xs text-slate-500">
                    无屏幕盲听防偷看已开启，请专注听读并在纸上写下英文单词，报词结束后自动显示答案核对卡
                  </p>
                </div>
              ) : queue[Math.min(streamIndex, queue.length - 1)] ? (
                <div className="space-y-1.5">
                  <div className="font-display text-3xl font-bold text-slate-900">
                    {queue[Math.min(streamIndex, queue.length - 1)].word}
                  </div>
                  <div className="text-sm font-mono text-slate-500">
                    {queue[Math.min(streamIndex, queue.length - 1)].ipa}
                  </div>
                  <div className="text-sm text-slate-700">
                    {queue[Math.min(streamIndex, queue.length - 1)].pos}{' '}
                    {queue[Math.min(streamIndex, queue.length - 1)].meaningZh}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Playback Transport Controls */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                disabled={streamIndex <= 0}
                onClick={() => setStreamIndex((i) => Math.max(0, i - 1))}
                aria-label="上一词"
                className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              {streamStatus === 'playing' ? (
                <button
                  type="button"
                  data-testid="autostream-pause-btn"
                  onClick={() => {
                    clearScheduledPlayback();
                    setStreamStatus('paused');
                    setStreamPhase('已暂停连读，点击继续恢复报词');
                  }}
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Pause className="w-4 h-4" />
                  <span>暂停连读</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="autostream-start-btn"
                  onClick={() => {
                    if (streamStatus === 'completed' || streamIndex >= queue.length) {
                      setStreamIndex(0);
                      setRevealStreamAnswerKey(false);
                    }
                    setStreamStatus('playing');
                  }}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  <span>
                    {streamStatus === 'paused'
                      ? '继续自动连读'
                      : streamStatus === 'completed'
                        ? '重新开始连读'
                        : `开始自动连读 (${queue.length} 词)`}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={streamIndex >= queue.length - 1}
                onClick={() => setStreamIndex((i) => Math.min(queue.length - 1, i + 1))}
                aria-label="下一词"
                className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                data-testid="autostream-stop-reveal-btn"
                onClick={() => {
                  clearScheduledPlayback();
                  setStreamStatus('completed');
                  setStreamPhase('已停止连读，下方为本轮答案核对卡');
                  setRevealStreamAnswerKey(true);
                }}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                <span>结束并核对答案</span>
              </button>
            </div>
          </div>

          {/* Paper Dictation Answer Key Sheet */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
            <span>纸笔听写即时核对卡（共 {queue.length} 词，可逐词自判写对/写错并导入错词重听）</span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="autostream-read-spelling-key-btn"
                onClick={handleReadAnswerKeyAloud}
                className="text-indigo-600 hover:text-indigo-700 font-medium inline-flex items-center gap-1"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{isReadingAnswerKey ? '停止语音核对' : '语音逐词报拼写核对'}</span>
              </button>
              <button
                type="button"
                data-testid="autostream-toggle-key-btn"
                onClick={() => setRevealStreamAnswerKey((prev) => !prev)}
                className="text-blue-600 hover:text-blue-700 font-medium"
              >
                {revealStreamAnswerKey ? '隐藏答案核对卡' : '展开答案核对卡'}
              </button>
            </div>
          </div>

          {revealStreamAnswerKey && (
            <div className="space-y-2.5">
              {sessionSummary.wrongWordIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 text-xs text-rose-900">
                  <span>
                    已记录 <strong>{sessionSummary.wrongWordIds.length}</strong> 个听写错词到遗忘曲线复习队列
                  </span>
                  <button
                    type="button"
                    data-testid="autostream-retry-mistakes-btn"
                    onClick={handleRetryMistakesOnly}
                    className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>将错词转入盲听拼写重练</span>
                  </button>
                </div>
              )}

              <div className="relative overflow-hidden">
                <ComboParticleBurst
                  burstKey={burstTrigger.key}
                  streak={burstTrigger.streak}
                  enabled={comboAnimationsEnabled}
                />
                <div
                  data-testid="autostream-answer-key"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 border border-slate-200 rounded-xl p-4 bg-slate-50"
                >
                {queue.map((w, idx) => {
                  const mark = paperSelfChecks[w.id];
                  return (
                    <div
                      key={w.id}
                      className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-mono text-slate-400 mr-1.5">{idx + 1}.</span>
                        <strong className="text-slate-900">{w.word}</strong>
                        <span className="text-slate-500 ml-1.5 truncate">
                          {w.pos} {w.meaningZh}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-testid={`autostream-mark-correct-${w.id}`}
                          aria-label={`标记 ${w.word} 写对`}
                          onClick={() => handlePaperSelfCheck(w, true)}
                          className={`px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
                            mark === true
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700'
                          }`}
                        >
                          写对
                        </button>
                        <button
                          type="button"
                          data-testid={`autostream-mark-wrong-${w.id}`}
                          aria-label={`标记 ${w.word} 写错`}
                          onClick={() => handlePaperSelfCheck(w, false)}
                          className={`px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
                            mark === false
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-700'
                          }`}
                        >
                          写错
                        </button>
                        <button
                          type="button"
                          aria-label={`重听 ${w.word}`}
                          onClick={() => speakEnglishText(w.word, speechRate)}
                          className="p-1 text-blue-600 hover:bg-blue-50 rounded shrink-0"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
