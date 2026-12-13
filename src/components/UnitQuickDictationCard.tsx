import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  Eye,
  Flame,
  Layers,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import { speakEnglishText } from '../utils/audioSpeech';
import { playAnswerFeedbackSound, playInteractiveSound } from '../utils/interactiveFeedback';
import {
  buildUnitDictationDeck,
  evaluateUnitFlashcardAnswer,
  summarizeUnitQuickDictation,
  type QuickDictationAttemptRecord,
  type QuickDictationDeckScope,
  type QuickDictationDirection,
  type QuickDictationEvaluation,
} from '../utils/unitQuickDictation';
import {
  analyzeWordPhonicsAndSyllables,
  type IpaSyllableSegment,
} from '../utils/vocabPhonicsSyllables';

interface UnitQuickDictationCardProps {
  unitId: string;
  unitNumber: string;
  unitTitle: string;
  unitWords: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  ttsRate: number;
  soundEffectsEnabled?: boolean;
  isExpanded: boolean;
  onToggleExpanded: (expanded: boolean) => void;
  onRecordVocabReview?: (wordId: string, isCorrect: boolean) => void;
  onOpenVocabularyCenter?: () => void;
}

export const UnitQuickDictationCard: React.FC<UnitQuickDictationCardProps> = ({
  unitId,
  unitNumber,
  unitTitle,
  unitWords,
  vocabProgress,
  ttsRate,
  soundEffectsEnabled = true,
  isExpanded,
  onToggleExpanded,
  onRecordVocabReview,
  onOpenVocabularyCenter,
}) => {
  const [direction, setDirection] = useState<QuickDictationDirection>('zh_to_en');
  const [scope, setScope] = useState<QuickDictationDeckScope>('all');
  const [cardIndex, setCardIndex] = useState(0);
  const [inputValue, setInputValue] = useState('');
  const [isFlipped, setIsFlipped] = useState(false);
  const [showFirstLetterHint, setShowFirstLetterHint] = useState(false);
  const [showPhonicsClue, setShowPhonicsClue] = useState(false);
  const [showEnPhonicsDetails, setShowEnPhonicsDetails] = useState(true);
  const [evaluation, setEvaluation] = useState<QuickDictationEvaluation | null>(null);
  const [attempts, setAttempts] = useState<QuickDictationAttemptRecord[]>([]);
  const [roundCompleted, setRoundCompleted] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const deckInfo = useMemo(
    () => buildUnitDictationDeck(unitWords, vocabProgress, scope),
    [unitWords, vocabProgress, scope],
  );
  const deckWords = deckInfo.words;
  const activeWord = deckWords[cardIndex] ?? null;
  const phonicsAnalysis = useMemo(
    () => (activeWord ? analyzeWordPhonicsAndSyllables(activeWord.word, activeWord.ipa) : null),
    [activeWord],
  );
  const summary = useMemo(() => summarizeUnitQuickDictation(attempts), [attempts]);

  // Reset session when unit changes
  useEffect(() => {
    setCardIndex(0);
    setInputValue('');
    setIsFlipped(false);
    setShowFirstLetterHint(false);
    setShowPhonicsClue(false);
    setEvaluation(null);
    setAttempts([]);
    setRoundCompleted(false);
  }, [unitId]);

  // Clamp index if deck scope shrinks
  useEffect(() => {
    if (cardIndex >= deckWords.length && deckWords.length > 0) {
      setCardIndex(0);
    }
  }, [deckWords.length, cardIndex]);

  const handleResetCardInputs = () => {
    setInputValue('');
    setIsFlipped(false);
    setShowFirstLetterHint(false);
    setShowPhonicsClue(false);
    setEvaluation(null);
  };

  const handleRestartSession = (nextScope?: QuickDictationDeckScope) => {
    if (nextScope) setScope(nextScope);
    setCardIndex(0);
    setAttempts([]);
    setRoundCompleted(false);
    handleResetCardInputs();
  };

  const handleSwitchDirection = (nextDir: QuickDictationDirection) => {
    if (nextDir === direction) return;
    setDirection(nextDir);
    handleResetCardInputs();
    window.setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleToggleFlip = () => {
    setIsFlipped((prev) => {
      const next = !prev;
      playInteractiveSound('flip', { enabled: soundEffectsEnabled });
      return next;
    });
  };

  const handleNextCard = () => {
    if (deckWords.length === 0) return;
    if (cardIndex + 1 >= deckWords.length) {
      setRoundCompleted(true);
      return;
    }
    setCardIndex((idx) => idx + 1);
    handleResetCardInputs();
    window.setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleSubmitScore = () => {
    if (!activeWord) return;
    if (evaluation && evaluation.matchQuality !== 'empty') {
      handleNextCard();
      return;
    }

    const result = evaluateUnitFlashcardAnswer(direction, inputValue, activeWord);
    setEvaluation(result);

    if (result.matchQuality === 'empty') {
      inputRef.current?.focus();
      return;
    }

    const nextAttempts: QuickDictationAttemptRecord[] = [
      ...attempts,
      {
        wordId: activeWord.id,
        direction,
        input: inputValue,
        isCorrect: result.isCorrect,
        score: result.score,
      },
    ];
    setAttempts(nextAttempts);

    const nextSummary = summarizeUnitQuickDictation(nextAttempts);
    playAnswerFeedbackSound(result.isCorrect, nextSummary.currentStreak, soundEffectsEnabled);
    onRecordVocabReview?.(activeWord.id, result.isCorrect);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmitScore();
    }
  };

  // Collapsed Floating Trigger Bar (compact, <= 48px high on mobile)
  if (!isExpanded) {
    return (
      <div
        data-testid="unit-quick-dictation-collapsed"
        className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 print:hidden"
      >
        <button
          type="button"
          data-testid="unit-quick-dictation-open-btn"
          onClick={() => onToggleExpanded(true)}
          className="h-11 px-4 rounded-xl bg-slate-900 text-white hover:bg-slate-800 shadow-lg border border-slate-700/80 flex items-center gap-2.5 text-sm font-medium transition-transform duration-150 active:scale-[0.98] whitespace-nowrap"
        >
          <Layers className="w-4 h-4 text-blue-300 shrink-0" />
          <span>单元词汇闪卡默写</span>
          <span className="text-xs text-slate-300 tabular-nums">
            {unitWords.length} 词
            {summary.total > 0 ? ` · 均分 ${summary.averageScore}` : ''}
          </span>
        </button>
      </div>
    );
  }

  const renderIpaSyllableChips = (syllables: IpaSyllableSegment[], includeSpelling = false) => {
    if (syllables.length === 0) return null;
    return (
      <div
        data-testid="quick-dictation-ipa-syllables"
        className="flex flex-wrap items-center gap-1 font-mono text-xs"
      >
        <span className="text-slate-400" aria-hidden="true">/</span>
        {syllables.map((seg, idx) => (
          <React.Fragment key={seg.index}>
            {idx > 0 && (
              <span className="text-slate-400 select-none" aria-hidden="true">·</span>
            )}
            <span
              title={
                seg.stress === 'primary'
                  ? '主重音音节'
                  : seg.stress === 'secondary'
                    ? '次重音音节'
                    : '非重读音节'
              }
              className={`px-1 py-0.5 rounded inline-flex items-baseline gap-1 ${
                seg.stress === 'primary'
                  ? 'bg-blue-100 text-blue-800 font-bold'
                  : seg.stress === 'secondary'
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-600'
              }`}
            >
              <span>{seg.ipaChunk}</span>
              {includeSpelling && seg.spellingChunk && (
                <span className="text-[11px] font-sans font-normal opacity-80">
                  ({seg.spellingChunk})
                </span>
              )}
            </span>
          </React.Fragment>
        ))}
        <span className="text-slate-400" aria-hidden="true">/</span>
      </div>
    );
  };

  return (
    <aside
      data-testid="unit-quick-dictation-card"
      aria-label="单元词汇闪卡快速默写浮动卡片"
      className="fixed bottom-3 right-3 left-3 sm:left-auto sm:bottom-6 sm:right-6 sm:w-[424px] z-40 print:hidden bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="font-display text-sm font-bold text-slate-900 truncate">
              单元词汇闪卡快速默写
            </h4>
            {summary.currentStreak >= 2 && (
              <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0 tabular-nums">
                <Flame className="w-3.5 h-3.5 text-amber-500" />
                {summary.currentStreak}连对
              </span>
            )}
          </div>
          <div className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
            {unitNumber} · {unitTitle}
            {deckWords.length > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span>
                  第 {Math.min(cardIndex + 1, deckWords.length)}/{deckWords.length} 词
                </span>
              </>
            )}
            {summary.total > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span>均分 {summary.averageScore}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          data-testid="unit-quick-dictation-collapse-btn"
          onClick={() => onToggleExpanded(false)}
          aria-label="收起单元词汇闪卡默写卡片"
          className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 flex items-center gap-1 shrink-0 whitespace-nowrap"
        >
          <ChevronDown className="w-3.5 h-3.5" />
          <span>收起</span>
        </button>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3.5 overflow-y-auto">
        {unitWords.length === 0 ? (
          <div className="py-4 text-center space-y-3">
            <p className="text-sm text-slate-600 leading-relaxed">
              当前单元暂无关联词汇条目，可前往单词学习中心按册别默写。
            </p>
            {onOpenVocabularyCenter && (
              <button
                type="button"
                onClick={onOpenVocabularyCenter}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <BookMarked className="w-3.5 h-3.5" />
                <span>前往单词学习中心</span>
              </button>
            )}
          </div>
        ) : roundCompleted ? (
          <div
            data-testid="unit-quick-dictation-summary"
            className="space-y-4 py-2"
          >
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
              <div className="text-xs text-slate-500">本轮单元闪卡默写结算</div>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-2xl font-display font-bold text-slate-900 tabular-nums">
                  平均 {summary.averageScore} 分
                </div>
                <div className="text-xs text-emerald-700 font-medium tabular-nums">
                  答对 {summary.correctCount} / {summary.total} ({summary.accuracyPct}%)
                </div>
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                累计得分 {summary.totalScore} / {summary.maxScore} · 最高连对 {summary.bestStreak} 词 · 已同步至复习记忆记录
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="unit-quick-dictation-restart-btn"
                onClick={() => handleRestartSession()}
                className="flex-1 py-2 px-3 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>再默写一轮</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSwitchDirection(direction === 'zh_to_en' ? 'en_to_zh' : 'zh_to_en')
                }
                className="py-2 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
              >
                切换{direction === 'zh_to_en' ? '英译中' : '中译英'}
              </button>
            </div>
          </div>
        ) : activeWord ? (
          <>
            {/* Mode & Deck Filter Row */}
            <div className="flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="选择默写翻译方向"
                className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={direction === 'zh_to_en'}
                  data-testid="quick-dictation-dir-zh-to-en"
                  onClick={() => handleSwitchDirection('zh_to_en')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    direction === 'zh_to_en'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  看中写英
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={direction === 'en_to_zh'}
                  data-testid="quick-dictation-dir-en-to-zh"
                  onClick={() => handleSwitchDirection('en_to_zh')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    direction === 'en_to_zh'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  看英写中
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    handleRestartSession(scope === 'all' ? 'due_or_hard' : 'all')
                  }
                  className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md whitespace-nowrap"
                  title="在全部词汇与待复习词汇间切换"
                >
                  {scope === 'all' ? '全部词汇' : '优先待复习'}
                </button>
                <button
                  type="button"
                  data-testid="quick-dictation-flip-btn"
                  onClick={handleToggleFlip}
                  className="px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isFlipped ? '返回默写' : '翻看答案'}</span>
                </button>
              </div>
            </div>

            {deckInfo.usedFallbackAll && scope === 'due_or_hard' && (
              <div className="text-xs text-slate-500">
                本单元词汇已全部巩固，当前自动展示全部单元词汇。
              </div>
            )}

            {/* Flashcard 3D Flip Stage */}
            <div className="flashcard-3d-scene">
              <div
                className="flashcard-3d-inner"
                data-flipped={isFlipped ? 'true' : 'false'}
              >
                {/* Front Face: Prompt */}
                <div className="flashcard-3d-face bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {direction === 'zh_to_en'
                        ? '请根据中文释义拼写英文单词'
                        : '请根据英文单词写出中文释义'}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(activeWord.word, ttsRate)}
                      aria-label={`朗读单词 ${activeWord.word}`}
                      className="p-1 text-slate-500 hover:text-blue-600 hover:bg-white rounded shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>

                  {direction === 'zh_to_en' ? (
                    <div className="space-y-2">
                      <div className="text-lg font-display font-bold text-slate-900 leading-snug">
                        <span className="text-sm font-mono text-blue-700 mr-1.5">
                          {activeWord.pos}
                        </span>
                        {activeWord.meaningZh}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <span className="text-xs font-mono text-slate-500">
                          {showFirstLetterHint
                            ? `首字母：${activeWord.word.slice(0, 1)}${'_'.repeat(Math.max(1, activeWord.word.length - 1))} (${activeWord.word.length}字母)`
                            : `${activeWord.word.length} 个字母 · ${phonicsAnalysis?.syllableCount ?? 1} 音节`}
                        </span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            data-testid="quick-dictation-phonics-clue-btn"
                            onClick={() => setShowPhonicsClue((v) => !v)}
                            className="text-xs text-indigo-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>{showPhonicsClue ? '收起拼读提示' : '音节与拼读提示'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowFirstLetterHint((v) => !v)}
                            className="text-xs text-blue-700 hover:underline whitespace-nowrap"
                          >
                            {showFirstLetterHint ? '隐藏首字母' : '提示首字母'}
                          </button>
                        </div>
                      </div>

                      {showPhonicsClue && phonicsAnalysis && (
                        <div
                          data-testid="quick-dictation-phonics-clue-box"
                          className="rounded-md border border-indigo-200 bg-white p-2.5 space-y-1.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-slate-700">音标分节读音</span>
                            <span className="text-slate-500">{phonicsAnalysis.summaryLineZh}</span>
                          </div>
                          {renderIpaSyllableChips(phonicsAnalysis.syllables, false)}
                          {phonicsAnalysis.phonicsHints.length > 0 && (
                            <ul className="space-y-1 pt-1 border-t border-slate-100 text-slate-600">
                              {phonicsAnalysis.phonicsHints.map((hint) => (
                                <li key={hint.id}>
                                  <span className="font-medium text-indigo-700">
                                    {hint.categoryLabel}：
                                  </span>
                                  <span>{hint.clueOnlyZh}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <div className="text-xl font-display font-bold text-slate-900 tracking-tight">
                          {phonicsAnalysis
                            ? phonicsAnalysis.highlightRuns.map((run, idx) =>
                                run.hint ? (
                                  <span
                                    key={idx}
                                    title={`${run.hint.categoryLabel}：${run.hint.soundIpa}`}
                                    className="text-blue-700 underline decoration-blue-400 decoration-2 underline-offset-4"
                                  >
                                    {run.text}
                                  </span>
                                ) : (
                                  <span key={idx}>{run.text}</span>
                                ),
                              )
                            : activeWord.word}
                        </div>
                        <span className="text-xs font-mono text-slate-500">
                          {activeWord.pos}
                        </span>
                      </div>

                      {phonicsAnalysis && (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {renderIpaSyllableChips(phonicsAnalysis.syllables, true)}
                            <button
                              type="button"
                              data-testid="quick-dictation-en-phonics-toggle"
                              onClick={() => setShowEnPhonicsDetails((v) => !v)}
                              className="text-xs text-blue-700 hover:underline whitespace-nowrap"
                            >
                              {showEnPhonicsDetails ? '收起拼读规律' : '展开拼读规律'}
                            </button>
                          </div>

                          {showEnPhonicsDetails && (
                            <div
                              data-testid="quick-dictation-phonics-panel"
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-2 space-y-1 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                                <span>
                                  分节拼读：
                                  <span className="font-mono font-semibold text-slate-900 ml-1">
                                    {phonicsAnalysis.spellingChunks.join(' · ')}
                                  </span>
                                </span>
                                <span className="text-slate-500">{phonicsAnalysis.summaryLineZh}</span>
                              </div>
                              {phonicsAnalysis.phonicsHints.length > 0 && (
                                <div className="space-y-1 pt-1 border-t border-slate-100">
                                  {phonicsAnalysis.phonicsHints.map((hint) => (
                                    <div key={hint.id} className="text-slate-600 leading-relaxed">
                                      <span className="font-mono font-semibold text-blue-700 mr-1">
                                        {hint.pattern} → {hint.soundIpa}
                                      </span>
                                      <span>{hint.ruleZh}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Back Face: Full Answer Card */}
                <div className="flashcard-3d-face flashcard-3d-face-back bg-blue-50/40 border border-blue-200 rounded-lg p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="text-lg font-display font-bold text-slate-900">
                        {activeWord.word}
                        <span className="ml-2 text-xs font-mono font-normal text-slate-500">
                          {activeWord.pos}
                        </span>
                      </div>
                      {phonicsAnalysis && phonicsAnalysis.syllables.length > 0 ? (
                        renderIpaSyllableChips(phonicsAnalysis.syllables, true)
                      ) : (
                        <div className="text-xs font-mono text-slate-600">{activeWord.ipa}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(activeWord.word, ttsRate)}
                      aria-label={`朗读 ${activeWord.word}`}
                      className="p-1.5 text-blue-700 hover:bg-blue-100 rounded-lg shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="text-sm font-medium text-slate-900">
                    {activeWord.meaningZh}
                  </div>
                  {phonicsAnalysis && phonicsAnalysis.phonicsHints.length > 0 && (
                    <div className="text-xs text-slate-600 bg-white/80 border border-blue-200/70 rounded px-2.5 py-1.5 space-y-0.5">
                      {phonicsAnalysis.phonicsHints.map((hint) => (
                        <div key={hint.id}>
                          <span className="font-mono font-semibold text-blue-700 mr-1">
                            {hint.pattern} {hint.soundIpa}
                          </span>
                          <span>{hint.ruleZh}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {activeWord.exampleEn && (
                    <div className="text-xs text-slate-600 leading-relaxed border-t border-blue-200/70 pt-2">
                      <div>{activeWord.exampleEn}</div>
                      <div className="text-slate-500 mt-0.5">{activeWord.exampleZh}</div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Answer Input & Instant Grade Action */}
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                data-testid="quick-dictation-input"
                aria-label={direction === 'zh_to_en' ? '输入英文单词拼写' : '输入中文释义'}
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  if (evaluation?.matchQuality === 'empty') {
                    setEvaluation(null);
                  }
                }}
                onKeyDown={handleInputKeyDown}
                placeholder={
                  direction === 'zh_to_en'
                    ? '输入英文拼写，按回车即时打分...'
                    : '输入中文释义（如：交谈），按回车打分...'
                }
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
              />
              <button
                type="button"
                data-testid="quick-dictation-submit-btn"
                onClick={handleSubmitScore}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {evaluation && evaluation.matchQuality !== 'empty' ? (
                  <>
                    <span>{cardIndex + 1 >= deckWords.length ? '看结算' : '下一词'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>即时打分</span>
                  </>
                )}
              </button>
            </div>

            {/* Instant Grading Feedback Panel */}
            {evaluation && (
              <div
                data-testid="quick-dictation-feedback"
                className={`rounded-lg border p-3 space-y-2 text-xs ${
                  evaluation.isCorrect
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : evaluation.matchQuality === 'empty'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    {evaluation.isCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle
                        className={`w-4 h-4 shrink-0 ${
                          evaluation.matchQuality === 'empty' ? 'text-amber-600' : 'text-red-600'
                        }`}
                      />
                    )}
                    <span>{evaluation.feedbackLabel}</span>
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {evaluation.score} 分
                  </span>
                </div>

                {evaluation.matchQuality !== 'empty' && (
                  <>
                    {direction === 'zh_to_en' && evaluation.letterDiff ? (
                      <div className="space-y-1.5 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1 font-mono text-sm">
                          {evaluation.letterDiff.map((item, idx) => (
                            <span
                              key={idx}
                              className={`px-1 py-0.5 rounded ${
                                item.status === 'match'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : item.status === 'missing'
                                    ? 'bg-amber-100 text-amber-900 underline'
                                    : item.status === 'extra'
                                      ? 'bg-red-100 text-red-700 line-through'
                                      : 'bg-red-100 text-red-900 font-semibold'
                              }`}
                            >
                              {item.status === 'extra'
                                ? item.inputChar
                                : item.targetChar || item.inputChar}
                            </span>
                          ))}
                        </div>
                        <div className="text-slate-600">
                          标准拼写：<span className="font-semibold text-slate-900">{activeWord.word}</span>
                          {' · '}
                          {activeWord.meaningZh}
                        </div>
                        {phonicsAnalysis && (
                          <div className="pt-1.5 border-t border-black/10 space-y-1">
                            {renderIpaSyllableChips(phonicsAnalysis.syllables, true)}
                            {phonicsAnalysis.phonicsHints[0] && (
                              <div className="text-slate-600">
                                拼读规律：
                                <span className="font-mono font-semibold text-slate-900 mr-1">
                                  {phonicsAnalysis.phonicsHints[0].pattern} ({phonicsAnalysis.phonicsHints[0].soundIpa})
                                </span>
                                {phonicsAnalysis.phonicsHints[0].ruleZh}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-slate-700 leading-relaxed">
                        参考释义：<span className="font-semibold text-slate-900">{activeWord.pos} {activeWord.meaningZh}</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Footer Controls */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 text-xs text-slate-500">
              <div className="tabular-nums">
                已测 {summary.total} 词 · 正确 {summary.correctCount} · 总分 {summary.totalScore}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRestartSession()}
                  className="text-slate-500 hover:text-slate-900 whitespace-nowrap"
                >
                  重置
                </button>
                <button
                  type="button"
                  data-testid="quick-dictation-skip-btn"
                  onClick={handleNextCard}
                  className="text-blue-700 hover:underline font-medium whitespace-nowrap"
                >
                  {cardIndex + 1 >= deckWords.length ? '查看结算' : '跳过下一词'}
                </button>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </aside>
  );
};
