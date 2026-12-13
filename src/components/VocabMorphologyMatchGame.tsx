import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Gamepad2,
  Lightbulb,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { VocabularyWord } from '../types/learning';
import type { MorphemeRole } from '../utils/vocabMorphology';
import {
  buildMorphemeGameWave,
  calculateMorphemeMatchPoints,
  collectMorphologyGameTargets,
  evaluateMorphemeAssembly,
  type MorphemeGameTile,
  type MorphemeGameWave,
} from '../utils/vocabMorphologyGame';
import { speakEnglishText, speakMorphemeSegment } from '../utils/audioSpeech';
import {
  playAnswerFeedbackSound,
  playInteractiveSound,
  updateComboStreak,
} from '../utils/interactiveFeedback';
import { ComboFeedbackBanner } from './ComboFeedbackBanner';
import { ComboParticleBurst } from './ComboParticleBurst';

interface VocabMorphologyMatchGameProps {
  words: VocabularyWord[];
  ttsRate: number;
  soundEffectsEnabled?: boolean;
  comboAnimationsEnabled?: boolean;
  onRecordVocabReview: (wordId: string, isCorrect: boolean) => void;
  onBackToBrowse?: () => void;
}

type GamePhase = 'ready' | 'playing' | 'finished';

const DURATION_OPTIONS = [45, 60, 90] as const;
const BEST_SCORE_STORAGE_KEY = 'em_morphology_game_best_score';

const TILE_TONE_MAP: Record<MorphemeRole, string> = {
  prefix: 'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100 hover:border-indigo-300',
  root: 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100 hover:border-blue-300',
  suffix: 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-300',
  stem: 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 hover:border-slate-300',
};

const SLOT_TONE_MAP: Record<MorphemeRole, string> = {
  prefix: 'bg-indigo-600 border-indigo-600 text-white',
  root: 'bg-blue-600 border-blue-600 text-white',
  suffix: 'bg-emerald-600 border-emerald-600 text-white',
  stem: 'bg-slate-800 border-slate-800 text-white',
};

function loadBestScore(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(score));
  } catch {
    // Ignore quota errors
  }
}

export const VocabMorphologyMatchGame: React.FC<VocabMorphologyMatchGameProps> = ({
  words,
  ttsRate,
  soundEffectsEnabled = true,
  comboAnimationsEnabled = true,
  onRecordVocabReview,
  onBackToBrowse,
}) => {
  const availableTargets = useMemo(() => collectMorphologyGameTargets(words), [words]);

  const [durationSec, setDurationSec] = useState<number>(60);
  const [phase, setPhase] = useState<GamePhase>('ready');
  const [seed, setSeed] = useState(1);
  const [waveNumber, setWaveNumber] = useState(1);
  const [targetIndexInWave, setTargetIndexInWave] = useState(0);
  const [wave, setWave] = useState<MorphemeGameWave>(() =>
    buildMorphemeGameWave({ vocabulary: words, waveNumber: 1, wordsPerWave: 3, seed: 1 }),
  );
  const [selectedTiles, setSelectedTiles] = useState<MorphemeGameTile[]>([]);
  const [remainingSec, setRemainingSec] = useState<number>(60);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => loadBestScore());
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [combo, setCombo] = useState({ streak: 0, bestStreak: 0 });
  const [burstKey, setBurstKey] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [speakOnTilePick, setSpeakOnTilePick] = useState(true);
  const [matchedWords, setMatchedWords] = useState<
    Array<{ word: string; meaningZh: string; equation: string; points: number }>
  >([]);
  const [roundFeedback, setRoundFeedback] = useState<{
    type: 'match' | 'miss' | 'wave_bonus';
    text: string;
  } | null>(null);

  const usedWordIdsRef = useRef<Set<string>>(new Set());
  const transitionTimerRef = useRef<number | null>(null);
  const isResolvingRef = useRef(false);

  const clearTransitionTimer = () => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTransitionTimer();
  }, []);

  // Reset cleanly if pool shrinks or shifts
  useEffect(() => {
    clearTransitionTimer();
    isResolvingRef.current = false;
    usedWordIdsRef.current = new Set();
    setPhase('ready');
    setWaveNumber(1);
    setTargetIndexInWave(0);
    setSelectedTiles([]);
    setWave(buildMorphemeGameWave({ vocabulary: words, waveNumber: 1, wordsPerWave: 3, seed }));
  }, [words.length]);

  // Countdown tick during active gameplay
  useEffect(() => {
    if (phase !== 'playing') return;
    const timerId = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timerId);
          setPhase('finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [phase]);

  // Persist high score upon finish
  useEffect(() => {
    if (phase === 'finished' && score > bestScore) {
      setBestScore(score);
      setIsNewRecord(true);
      saveBestScore(score);
    }
  }, [phase, score, bestScore]);

  const startNewGame = useCallback(
    (chosenDuration = durationSec) => {
      clearTransitionTimer();
      isResolvingRef.current = false;
      const nextSeed = seed + 1;
      usedWordIdsRef.current = new Set();
      const firstWave = buildMorphemeGameWave({
        vocabulary: words,
        waveNumber: 1,
        wordsPerWave: 3,
        seed: nextSeed,
      });

      setSeed(nextSeed);
      setDurationSec(chosenDuration);
      setRemainingSec(chosenDuration);
      setWaveNumber(1);
      setTargetIndexInWave(0);
      setWave(firstWave);
      setSelectedTiles([]);
      setScore(0);
      setIsNewRecord(false);
      setCombo({ streak: 0, bestStreak: 0 });
      setBurstKey(0);
      setAttempts(0);
      setMatchedWords([]);
      setRoundFeedback(null);
      setPhase('playing');
    },
    [durationSec, seed, words],
  );

  const currentTarget = wave.targets[targetIndexInWave] ?? null;

  const advanceToNextTarget = useCallback(
    (bonusWaveSeconds = false) => {
      const nextIdx = targetIndexInWave + 1;
      if (nextIdx < wave.targets.length) {
        setTargetIndexInWave(nextIdx);
        setSelectedTiles([]);
        isResolvingRef.current = false;
        return;
      }

      // Spawn next wave and grant +3s time bonus!
      const nextWaveNum = waveNumber + 1;
      const nextWave = buildMorphemeGameWave({
        vocabulary: words,
        waveNumber: nextWaveNum,
        wordsPerWave: 3,
        seed,
        excludeWordIds: usedWordIdsRef.current,
      });
      setWaveNumber(nextWaveNum);
      setTargetIndexInWave(0);
      setWave(nextWave);
      setSelectedTiles([]);
      if (bonusWaveSeconds) {
        setRemainingSec((prev) => Math.min(durationSec + 15, prev + 3));
        setRoundFeedback({ type: 'wave_bonus', text: '整波通关！时间奖励 +3 秒' });
      }
      isResolvingRef.current = false;
    },
    [targetIndexInWave, wave.targets.length, waveNumber, words, seed, durationSec],
  );

  const handleSelectTile = (tile: MorphemeGameTile) => {
    if (phase !== 'playing' || !currentTarget || isResolvingRef.current) return;
    if (selectedTiles.some((t) => t.tileId === tile.tileId)) return;
    if (selectedTiles.length >= currentTarget.requiredSegments.length) return;

    if (speakOnTilePick) {
      speakMorphemeSegment(tile.text, tile.role, ttsRate);
    } else {
      playInteractiveSound('flip', { enabled: soundEffectsEnabled });
    }

    const nextSelected = [...selectedTiles, tile];
    setSelectedTiles(nextSelected);

    const evaluation = evaluateMorphemeAssembly(currentTarget, nextSelected);
    if (!evaluation.isComplete) return;

    isResolvingRef.current = true;
    setAttempts((prev) => prev + 1);

    if (evaluation.isCorrect) {
      const nextCombo = updateComboStreak(combo.streak, combo.bestStreak, true);
      const earned = calculateMorphemeMatchPoints({
        segmentCount: currentTarget.requiredSegments.length,
        nextStreak: nextCombo.streak,
      });

      usedWordIdsRef.current.add(currentTarget.word.id);
      setScore((prev) => prev + earned);
      setCombo({ streak: nextCombo.streak, bestStreak: nextCombo.bestStreak });
      setMatchedWords((prev) => [
        {
          word: currentTarget.word.word,
          meaningZh: currentTarget.hintZh,
          equation: currentTarget.analysis.mnemonicEquation,
          points: earned,
        },
        ...prev,
      ]);
      setRoundFeedback({
        type: 'match',
        text: `拼对 ${currentTarget.word.word}！+${earned} 分`,
      });
      playAnswerFeedbackSound(true, nextCombo.streak, soundEffectsEnabled);
      if (comboAnimationsEnabled) {
        setBurstKey((prev) => prev + 1);
      }
      onRecordVocabReview(currentTarget.word.id, true);

      const completingWave = targetIndexInWave + 1 >= wave.targets.length;
      clearTransitionTimer();
      transitionTimerRef.current = window.setTimeout(() => {
        advanceToNextTarget(completingWave);
      }, 380);
    } else {
      const nextCombo = updateComboStreak(combo.streak, combo.bestStreak, false);
      setCombo({ streak: nextCombo.streak, bestStreak: nextCombo.bestStreak });
      setRoundFeedback({
        type: 'miss',
        text: `「${evaluation.assembledText}」组合有误，请调整顺序再试！`,
      });
      playAnswerFeedbackSound(false, 0, soundEffectsEnabled);

      clearTransitionTimer();
      transitionTimerRef.current = window.setTimeout(() => {
        setSelectedTiles([]);
        isResolvingRef.current = false;
      }, 420);
    }
  };

  const handleRemoveSlotTile = (slotIdx: number) => {
    if (phase !== 'playing' || isResolvingRef.current) return;
    setSelectedTiles((prev) => prev.filter((_, idx) => idx !== slotIdx));
  };

  const handleHintFirstPiece = () => {
    if (phase !== 'playing' || !currentTarget || isResolvingRef.current) return;
    const neededSeg = currentTarget.requiredSegments[selectedTiles.length];
    if (!neededSeg) return;

    const matchingTile = wave.tiles.find(
      (t) =>
        t.text === neededSeg.part &&
        !selectedTiles.some((chosen) => chosen.tileId === t.tileId),
    );
    if (matchingTile) {
      handleSelectTile(matchingTile);
    }
  };

  const handleSkipTarget = () => {
    if (phase !== 'playing' || !currentTarget || isResolvingRef.current) return;
    setCombo((prev) => ({ streak: 0, bestStreak: prev.bestStreak }));
    setRemainingSec((prev) => Math.max(1, prev - 3));
    setRoundFeedback({
      type: 'miss',
      text: `已跳过「${currentTarget.word.word}」(-3秒)`,
    });
    advanceToNextTarget(false);
  };

  if (availableTargets.length < 3) {
    return (
      <div
        data-testid="vocab-morphology-game-panel"
        className="bg-white border border-slate-200 rounded-2xl p-8 max-w-2xl mx-auto text-center space-y-3"
      >
        <Gamepad2 className="w-8 h-8 text-emerald-600 mx-auto" aria-hidden="true" />
        <div className="text-sm font-semibold text-slate-900">
          当前筛选词库中的构词词汇不足以开启闯关
        </div>
        <p className="text-xs text-slate-500">
          请切回“全部册别”或放宽筛选条件，需至少包含 3 个具备前缀/词根/后缀结构的单词。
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

  const timeProgressPct = Math.max(0, Math.min(100, (remainingSec / durationSec) * 100));
  const timerUrgent = remainingSec <= 7;
  const timerWarn = !timerUrgent && remainingSec <= 15;
  const accuracyPct = attempts > 0 ? Math.round((matchedWords.length / attempts) * 100) : 100;

  return (
    <div
      data-testid="vocab-morphology-game-panel"
      data-phase={phase}
      className="relative overflow-hidden bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-3xl mx-auto space-y-5"
    >
      <ComboParticleBurst
        burstKey={burstKey}
        streak={combo.streak}
        enabled={comboAnimationsEnabled}
      />

      {phase === 'ready' && (
        <div data-testid="morph-game-ready" className="py-6 text-center space-y-5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>构词积木限时挑战</span>
          </div>

          <div className="space-y-2 max-w-lg mx-auto">
            <h3 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              词根词缀极速拼词闯关
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              根据中文词义提示，从下方词块池中快速点选匹配的<strong>前缀 + 词根 + 后缀</strong>拼出正确单词。连击越高得分越快，每通关一组（3 词）额外奖励 +3 秒！
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-600">
            <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg">
              <Trophy className="w-4 h-4 text-amber-500" aria-hidden="true" />
              <span>
                历史最高分：<strong className="font-mono text-slate-900">{bestScore}</strong>
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg">
              <span>可用构词词库：</span>
              <strong className="font-mono text-indigo-700">{availableTargets.length} 词</strong>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-500">选择挑战倒计时长</div>
            <div className="inline-flex items-center gap-2" role="group" aria-label="倒计时时长">
              {DURATION_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  data-testid={`morph-game-duration-${sec}`}
                  onClick={() => setDurationSec(sec)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                    durationSec === sec
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              data-testid="morph-game-start-btn"
              onClick={() => startNewGame(durationSec)}
              className="px-7 py-3 text-sm sm:text-base font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-2 shadow-sm transition-colors"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>开始 {durationSec} 秒挑战</span>
            </button>
          </div>
        </div>
      )}

      {phase === 'playing' && currentTarget && (
        <div data-testid="morph-game-stage" className="space-y-5">
          {/* HUD Bar */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
                <div
                  data-testid="morph-game-timer"
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border font-mono font-bold tabular-nums transition-colors ${
                    timerUrgent
                      ? 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse'
                      : timerWarn
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                >
                  <Clock className="w-4 h-4" aria-hidden="true" />
                  <span>{remainingSec}s</span>
                </div>

                <div className="font-mono tabular-nums text-slate-700">
                  得分：<strong data-testid="morph-game-score" className="text-indigo-700 text-base">{score}</strong>
                </div>

                <div className="font-mono tabular-nums text-slate-600">
                  已拼：<strong data-testid="morph-game-matched-count" className="text-emerald-700">{matchedWords.length}</strong> 词
                </div>

                <ComboFeedbackBanner
                  streak={combo.streak}
                  bestStreak={combo.bestStreak}
                  enabled={comboAnimationsEnabled}
                  compact
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={speakOnTilePick}
                  data-testid="morph-game-sound-toggle"
                  onClick={() => setSpeakOnTilePick((prev) => !prev)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                    speakOnTilePick
                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {speakOnTilePick ? (
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>点选读音：{speakOnTilePick ? '开' : '关'}</span>
                </button>
              </div>
            </div>

            {/* Smooth Timer Bar */}
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                style={{ width: `${timeProgressPct}%` }}
                className={`h-full transition-all duration-300 ${
                  timerUrgent
                    ? 'bg-rose-500'
                    : timerWarn
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
              />
            </div>
          </div>

          {/* Active Target Meaning & Assembly Slots */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded whitespace-nowrap shrink-0">
                  第 {waveNumber} 波 · {targetIndexInWave + 1} / {wave.targets.length}
                </span>
                <span>请拼出下方词义对应的英文单词：</span>
              </div>
              <button
                type="button"
                data-testid="morph-game-speak-target"
                onClick={() => speakEnglishText(currentTarget.word.word, ttsRate)}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-blue-200 hover:bg-blue-50 transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>听目标读音提示</span>
              </button>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div
                data-testid="morph-game-target-meaning"
                className="font-display text-xl sm:text-2xl font-bold text-slate-900"
              >
                {currentTarget.hintZh}
              </div>
              <div className="text-xs text-slate-500 font-mono">
                共 {currentTarget.requiredSegments.length} 块词素 · {currentTarget.word.word.length} 字母
              </div>
            </div>

            {/* Interactive Assembly Slots */}
            <div
              data-testid="morph-game-slots"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {currentTarget.requiredSegments.map((seg, slotIdx) => {
                const chosen = selectedTiles[slotIdx];
                return (
                  <React.Fragment key={`slot-${slotIdx}`}>
                    {slotIdx > 0 && (
                      <span className="text-sm font-bold text-slate-400 select-none" aria-hidden="true">
                        +
                      </span>
                    )}
                    {chosen ? (
                      <button
                        type="button"
                        data-testid={`morph-game-slot-filled-${slotIdx}`}
                        onClick={() => handleRemoveSlotTile(slotIdx)}
                        title="点击退回该词块"
                        className={`px-3.5 py-2 rounded-xl border text-left shadow-xs transition-all hover:opacity-90 ${SLOT_TONE_MAP[chosen.role]}`}
                      >
                        <div className="text-[10px] opacity-85">{chosen.roleLabel}</div>
                        <div className="font-mono text-sm font-bold leading-tight mt-0.5">
                          {chosen.text}
                        </div>
                      </button>
                    ) : (
                      <div
                        data-testid={`morph-game-slot-empty-${slotIdx}`}
                        className="px-3.5 py-2 rounded-xl border-2 border-dashed border-slate-300 bg-white text-slate-400 min-w-[84px]"
                      >
                        <div className="text-[10px] font-medium">{seg.roleLabel}</div>
                        <div className="font-mono text-sm font-semibold mt-0.5">待选择</div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Utility Controls & Inline Feedback */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="morph-game-hint-btn"
                  onClick={handleHintFirstPiece}
                  className="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                >
                  <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>提示下一块</span>
                </button>
                <button
                  type="button"
                  data-testid="morph-game-clear-btn"
                  disabled={selectedTiles.length === 0}
                  onClick={() => setSelectedTiles([])}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium disabled:opacity-40 transition-colors"
                >
                  清空重选
                </button>
                <button
                  type="button"
                  data-testid="morph-game-skip-btn"
                  onClick={handleSkipTarget}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                >
                  <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>跳过 (-3s)</span>
                </button>
              </div>

              {roundFeedback && (
                <div
                  data-testid="morph-game-feedback"
                  aria-live="polite"
                  className={`text-xs font-semibold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg ${
                    roundFeedback.type === 'match' || roundFeedback.type === 'wave_bonus'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {roundFeedback.type === 'miss' ? (
                    <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{roundFeedback.text}</span>
                </div>
              )}
            </div>
          </div>

          {/* Shuffled Morpheme Tile Pool */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>词根词缀积木池（点选词块按顺序拼出目标单词）</span>
              <span className="hidden sm:inline">蓝色：词根 · 靛蓝：前缀 · 绿色：后缀</span>
            </div>

            <div
              data-testid="morph-game-tile-tray"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5"
            >
              {wave.tiles.map((tile, idx) => {
                const isUsed = selectedTiles.some((t) => t.tileId === tile.tileId);
                return (
                  <div
                    key={tile.tileId}
                    className={`flex items-stretch rounded-xl border overflow-hidden transition-all duration-150 ${
                      isUsed
                        ? 'opacity-35 border-slate-200 bg-slate-100'
                        : `${TILE_TONE_MAP[tile.role]} hover:-translate-y-0.5 hover:shadow-xs`
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`morph-game-tile-${idx}`}
                      data-tile-text={tile.text}
                      disabled={isUsed}
                      onClick={() => handleSelectTile(tile)}
                      className="flex-1 min-w-0 px-3 py-2.5 text-left disabled:cursor-not-allowed"
                    >
                      <div className="text-[10px] opacity-80 font-medium truncate">
                        {tile.roleLabel}
                      </div>
                      <div className="font-mono text-sm sm:text-base font-bold leading-tight mt-0.5">
                        {tile.text}
                      </div>
                      <div className="text-[10px] opacity-75 truncate mt-0.5">
                        {tile.meaningZh.split(/[；;：]/).pop()}
                      </div>
                    </button>
                    <button
                      type="button"
                      data-testid={`morph-game-tile-speak-${idx}`}
                      aria-label={`朗读词块 ${tile.text}`}
                      title={`听 ${tile.text} 发音`}
                      onClick={() => speakMorphemeSegment(tile.text, tile.role, ttsRate)}
                      className="px-2 border-l border-current/15 flex items-center justify-center opacity-75 hover:opacity-100 transition-opacity"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {phase === 'finished' && (
        <div data-testid="morph-game-summary" className="py-4 space-y-5">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isNewRecord ? '打破纪录！限时拼词挑战结束' : '限时拼词挑战时间到'}</span>
            </div>

            <h3 className="font-display text-3xl font-bold text-slate-900 font-mono tabular-nums">
              {score} 分
            </h3>

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs sm:text-sm text-slate-600">
              <span>
                成功拼词：<strong className="font-mono text-emerald-700">{matchedWords.length}</strong> 词
              </span>
              <span aria-hidden="true">·</span>
              <span>
                准确率：<strong className="font-mono text-blue-700">{accuracyPct}%</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                最高连击：<strong className="font-mono text-indigo-700">{combo.bestStreak}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                最高纪录：<strong className="font-mono text-amber-700">{bestScore}</strong>
              </span>
            </div>
          </div>

          {matchedWords.length > 0 ? (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/70 max-h-60 overflow-y-auto">
              {matchedWords.map((item, idx) => (
                <div
                  key={`${item.word}-${idx}`}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">
                      {item.word}
                      <span className="font-normal text-slate-500 ml-2">{item.meaningZh}</span>
                    </div>
                    <div className="text-[11px] font-mono text-blue-700 truncate">
                      {item.equation}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-xs text-emerald-700 font-semibold">
                      +{item.points}
                    </span>
                    <button
                      type="button"
                      aria-label={`朗读 ${item.word}`}
                      onClick={() => speakEnglishText(item.word, ttsRate)}
                      className="p-1.5 rounded-lg border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 transition-colors"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center text-xs text-slate-500 py-4 border border-slate-200 rounded-xl bg-slate-50">
              本局暂未拼出完整单词，调整节奏再试一次吧！
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-testid="morph-game-restart-btn"
              onClick={() => startNewGame(durationSec)}
              className="px-5 py-2.5 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>再来一局 ({durationSec}s)</span>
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
      )}
    </div>
  );
};
