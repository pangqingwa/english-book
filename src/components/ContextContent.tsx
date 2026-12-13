import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Headphones,
  Languages,
  Loader2,
  Pause,
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import {
  extractContextContentFromQuestion,
  type ContextContentQuestionLike,
  type QuizMaterialSources,
} from '../utils/quizMaterialResolver';
import {
  pauseEnglishSpeech,
  resumeEnglishSpeech,
  speakEnglishText,
  stopEnglishSpeech,
} from '../utils/audioSpeech';

export interface ContextContentProps {
  /** 题目对象（支持 QuizQuestion 或 CorePracticeEngine 的 PracticeExercise/BaseExercise） */
  question: ContextContentQuestionLike;
  /** 可选 bundle 数据回查源：当题目尚未预注入 context 时自动按 ID 匹配 */
  fallbackSources?: Partial<QuizMaterialSources>;
  /** TTS 语速（默认 0.95） */
  ttsRate?: number;
  /** 阅读模块朗读按钮文案（默认「朗读短文」） */
  readingSpeakLabel?: string;
  /** 受控译文显示状态（可选，用于按需加载译文场景） */
  showTranslationOverride?: boolean;
  /** 点击参考译文切换按钮回调（可选） */
  onToggleTranslation?: () => void;
  /** 是否正在生成/加载参考译文 */
  translationLoading?: boolean;
  /** 译文加载错误提示 */
  translationError?: string | null;
  /** 点击重试/按需生成逐段译文回调 */
  onRetryTranslation?: () => void;
  /** 是否已有逐段译文（用于控制是否展示按需生成按钮） */
  hasParagraphTranslation?: boolean;
  /** 即使尚未加载译文文本也始终在朗读按钮旁显示「查看/隐藏参考译文」按钮 */
  alwaysShowTranslationButton?: boolean;
  /** 原书配套语篇解读（在逐段译文加载中或暂不可用时提供即时官方参考） */
  referenceSummaryZh?: string;
  /** 原书配套长难句译文（如有） */
  referenceSentenceTranslations?: Array<{ original: string; translation: string }>;
  className?: string;
}

/**
 * 题目情境与前置材料渲染组件（ContextContent）
 * 自动从传入的 question 对象读取阅读文本、听力脚本、语音听读材料或情境背景，
 * 在展示题目题干之前渲染，确保用户在所有题型中都有据可依。
 */
export const ContextContent: React.FC<ContextContentProps> = ({
  question,
  fallbackSources,
  ttsRate = 0.95,
  readingSpeakLabel = '朗读短文',
  showTranslationOverride,
  onToggleTranslation,
  translationLoading = false,
  translationError = null,
  onRetryTranslation,
  hasParagraphTranslation = false,
  alwaysShowTranslationButton = false,
  referenceSummaryZh,
  referenceSentenceTranslations = [],
  className = '',
}) => {
  const [showTranslation, setShowTranslation] = useState(false);
  const [hideListeningScript, setHideListeningScript] = useState(false);
  const [slowPronPlayback, setSlowPronPlayback] = useState(false);
  const [speechState, setSpeechState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [playingLineIdx, setPlayingLineIdx] = useState<number | null>(null);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const playbackRunIdRef = useRef(0);

  const isPlayingAudio = speechState !== 'idle';

  const normalized = useMemo(
    () => extractContextContentFromQuestion(question, fallbackSources),
    [question, fallbackSources],
  );

  const stopAudio = () => {
    playbackRunIdRef.current += 1;
    stopEnglishSpeech();
    setSpeechState('idle');
    setPlayingLineIdx(null);
  };

  const handleTogglePauseReading = () => {
    if (speechState === 'playing') {
      pauseEnglishSpeech();
      setSpeechState('paused');
    } else if (speechState === 'paused') {
      resumeEnglishSpeech();
      setSpeechState('playing');
    }
  };

  useEffect(() => {
    stopAudio();
    setShowTranslation(false);
    setAudioNotice(null);
  }, [question.id]);

  useEffect(() => {
    return () => {
      playbackRunIdRef.current += 1;
      stopEnglishSpeech();
    };
  }, []);

  if (!normalized.hasContent) {
    return null;
  }

  const handlePlayReading = (rateMultiplier = 1) => {
    if (!normalized.reading) return;
    stopAudio();
    const runId = playbackRunIdRef.current;
    const text = normalized.reading.sentences.map((s) => s.en).join(' ');
    setSpeechState('playing');
    setAudioNotice(null);
    const res = speakEnglishText(text, ttsRate * rateMultiplier, undefined, {
      onEnd: () => {
        if (playbackRunIdRef.current === runId) {
          setSpeechState('idle');
        }
      },
      onError: () => {
        if (playbackRunIdRef.current === runId) {
          setSpeechState('idle');
        }
      },
    });
    if (!res.ok) {
      setSpeechState('idle');
      setAudioNotice(res.reason ?? '当前浏览器不支持语音播放，请直接阅读英文原文。');
    }
  };

  const handlePlayListening = (rateMultiplier = 1) => {
    if (!normalized.listening) return;
    stopAudio();
    const runId = playbackRunIdRef.current;
    const lines = normalized.listening.scriptLines;
    if (lines.length === 0) return;

    setSpeechState('playing');
    setAudioNotice(null);

    const speakLineAt = (idx: number) => {
      if (playbackRunIdRef.current !== runId) return;
      if (idx >= lines.length) {
        setSpeechState('idle');
        setPlayingLineIdx(null);
        return;
      }
      setPlayingLineIdx(idx);
      const res = speakEnglishText(lines[idx].text, ttsRate * rateMultiplier, undefined, {
        onEnd: () => {
          if (playbackRunIdRef.current === runId) {
            speakLineAt(idx + 1);
          }
        },
        onError: () => {
          if (playbackRunIdRef.current === runId) {
            setSpeechState('idle');
            setPlayingLineIdx(null);
          }
        },
      });
      if (!res.ok) {
        setSpeechState('idle');
        setPlayingLineIdx(null);
        setAudioNotice(res.reason ?? '当前浏览器不支持语音播放，请对照下方听力原文作答。');
      }
    };

    speakLineAt(0);
  };

  const handlePlayShortText = (text: string, useSlowToggle = false) => {
    stopAudio();
    const runId = playbackRunIdRef.current;
    const rate =
      useSlowToggle && slowPronPlayback ? Math.max(0.65, ttsRate * 0.78) : ttsRate;
    setSpeechState('playing');
    setAudioNotice(null);
    const res = speakEnglishText(text, rate, undefined, {
      onEnd: () => {
        if (playbackRunIdRef.current === runId) {
          setSpeechState('idle');
        }
      },
      onError: () => {
        if (playbackRunIdRef.current === runId) {
          setSpeechState('idle');
        }
      },
    });
    if (!res.ok) {
      setSpeechState('idle');
      setAudioNotice(res.reason ?? '当前浏览器不支持语音播放，请结合文本或音标提示作答。');
    }
  };

  const hasReadingTranslation = Boolean(
    normalized.reading?.sentences.some((s) => Boolean(s.zh && s.zh.trim())),
  );
  const hasListeningTranslation = Boolean(
    normalized.listening?.scriptLines.some((l) => Boolean(l.zh && l.zh.trim())),
  );
  const effectiveShowReadingTranslation =
    showTranslationOverride !== undefined ? showTranslationOverride : showTranslation;
  const handleToggleReadingTranslation = () => {
    if (onToggleTranslation) {
      onToggleTranslation();
    } else {
      setShowTranslation((v) => !v);
    }
  };

  return (
    <div
      data-testid="quiz-context-content"
      className={`space-y-3 ${className}`.trim()}
    >
      {/* 1. 阅读理解文本 */}
      {normalized.reading && (
        <div
          data-testid="context-content-reading"
          className="rounded-xl border border-slate-200 bg-slate-50/80 p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-200/80">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                <span>阅读材料：{normalized.reading.title}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {normalized.reading.meta && <span>{normalized.reading.meta}</span>}
                {normalized.reading.meta && <span aria-hidden="true">·</span>}
                <span>共 {normalized.reading.sentences.length} 段</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {speechState === 'idle' ? (
                <button
                  type="button"
                  data-testid="context-reading-play-btn"
                  onClick={() => handlePlayReading(1)}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{readingSpeakLabel}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="context-reading-pause-btn"
                    onClick={handleTogglePauseReading}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      speechState === 'paused'
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                        : 'text-amber-700 bg-amber-50 border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    {speechState === 'paused' ? (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>继续</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>暂停</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="context-reading-stop-btn"
                    onClick={stopAudio}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>停止朗读</span>
                  </button>
                </>
              )}
              {(hasReadingTranslation || alwaysShowTranslationButton) && (
                <button
                  type="button"
                  data-testid="context-reading-toggle-zh"
                  onClick={handleToggleReadingTranslation}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {translationLoading && effectiveShowReadingTranslation ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Languages className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {effectiveShowReadingTranslation ? '隐藏参考译文' : '查看参考译文'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {effectiveShowReadingTranslation && translationLoading && (
            <div className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>正在生成本篇逐段参考译文，请稍候...</span>
            </div>
          )}

          {effectiveShowReadingTranslation && hasParagraphTranslation && !translationLoading && (
            <div
              data-testid="zk150-saved-translation-banner"
              className="text-xs text-emerald-800 bg-emerald-50/80 border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>已保存逐段精译 · 下次打开将自动显示，无需重新生成</span>
              </span>
              {onRetryTranslation && (
                <button
                  type="button"
                  data-testid="zk150-regenerate-paragraph-zh"
                  onClick={onRetryTranslation}
                  className="text-slate-600 hover:text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                >
                  重新生成译文
                </button>
              )}
            </div>
          )}

          {effectiveShowReadingTranslation &&
            (referenceSummaryZh || referenceSentenceTranslations.length > 0) && (
              <div
                data-testid="context-reading-reference-zh"
                className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 text-xs leading-relaxed"
              >
                {referenceSummaryZh && (
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">参考译文导读（语篇解读）</span>
                      {onRetryTranslation && !hasParagraphTranslation && !translationLoading && (
                        <button
                          type="button"
                          data-testid="zk150-generate-paragraph-zh"
                          onClick={onRetryTranslation}
                          className="text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                        >
                          生成逐段精译
                        </button>
                      )}
                    </div>
                    <p className="text-slate-700">{referenceSummaryZh}</p>
                  </div>
                )}
                {!referenceSummaryZh &&
                  onRetryTranslation &&
                  !hasParagraphTranslation &&
                  !translationLoading && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">逐段精译</span>
                      <button
                        type="button"
                        data-testid="zk150-generate-paragraph-zh"
                        onClick={onRetryTranslation}
                        className="text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                      >
                        生成逐段精译
                      </button>
                    </div>
                  )}
                {referenceSentenceTranslations.length > 0 && (
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-100">
                    <div className="font-semibold text-slate-800">重点长难句参考译文</div>
                    {referenceSentenceTranslations.map((item, idx) => (
                      <div key={`ref-sn-${idx}`} className="space-y-0.5 text-slate-700">
                        <div className="text-slate-500">{item.original}</div>
                        <div>{item.translation}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          {effectiveShowReadingTranslation && translationError && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
              <span>AI 逐段精译暂不可用：{translationError}</span>
              <button
                type="button"
                onClick={onRetryTranslation ?? handleToggleReadingTranslation}
                className="text-blue-700 font-medium hover:underline whitespace-nowrap shrink-0"
              >
                重试
              </button>
            </div>
          )}

          <div className="space-y-2.5 text-sm sm:text-[15px] leading-relaxed text-slate-900">
            {normalized.reading.sentences.map((s, idx) => (
              <div key={s.id || `rd-${idx}`} className="space-y-1">
                <p>{s.en}</p>
                {effectiveShowReadingTranslation && s.zh && (
                  <p className="text-xs sm:text-[13px] text-slate-600 pl-3 border-l border-slate-300 leading-relaxed">
                    {s.zh}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. 听力对话 / 短文脚本 */}
      {normalized.listening && (
        <div
          data-testid="context-content-listening"
          className="rounded-xl border border-slate-200 bg-slate-50/80 p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-200/80">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Headphones className="w-4 h-4 text-sky-600 shrink-0" />
                <span>听力材料：{normalized.listening.title}</span>
              </div>
              {normalized.listening.meta && (
                <div className="text-xs text-slate-500">{normalized.listening.meta}</div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isPlayingAudio ? (
                <>
                  <button
                    type="button"
                    data-testid="context-listening-play-btn"
                    onClick={() => handlePlayListening(1)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>播放听力材料</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePlayListening(0.8)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                  >
                    0.8x 慢速
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={stopAudio}
                  className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>停止播放</span>
                </button>
              )}

              <button
                type="button"
                data-testid="context-listening-toggle-script"
                onClick={() => setHideListeningScript((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {hideListeningScript ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>展开听力原文</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>盲听模式（收起原文）</span>
                  </>
                )}
              </button>

              {!hideListeningScript && hasListeningTranslation && (
                <button
                  type="button"
                  data-testid="context-listening-toggle-zh"
                  onClick={() => setShowTranslation((v) => !v)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Languages className="w-3.5 h-3.5" />
                  <span>{showTranslation ? '隐藏译文' : '显示译文'}</span>
                </button>
              )}
            </div>
          </div>

          {hideListeningScript ? (
            <div className="text-xs text-slate-600 py-2">
              已开启盲听模式：请点击「播放听力材料」或「0.8x 慢速」听辨对话内容作答，如需核对可随时点击「展开听力原文」。
            </div>
          ) : (
            <div className="space-y-2">
              {normalized.listening.scriptLines.map((line, lineIdx) => {
                const isCurrentLine = playingLineIdx === lineIdx;
                return (
                  <div
                    key={`${line.speaker}-${lineIdx}`}
                    className={`rounded-lg px-3.5 py-2.5 text-sm transition-colors ${
                      isCurrentLine
                        ? 'bg-blue-50 border border-blue-200 text-blue-950'
                        : 'bg-white border border-slate-200/80 text-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <span className="font-semibold text-slate-900 mr-2">
                          {line.speaker}:
                        </span>
                        <span>{line.text}</span>
                        {showTranslation && line.zh && (
                          <div className="text-xs text-slate-500 mt-1">{line.zh}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`朗读第 ${lineIdx + 1} 句对话`}
                        onClick={() => handlePlayShortText(line.text)}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-md shrink-0"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. 语音辨析听读材料 */}
      {normalized.pronunciation && (
        <div
          data-testid="context-content-pronunciation"
          className="rounded-xl border border-slate-200 bg-slate-50/80 p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-200/80">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Volume2 className="w-4 h-4 text-amber-600 shrink-0" />
              <span>语音辨析听读材料 · {normalized.pronunciation.title}</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSlowPronPlayback((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  slowPronPlayback
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {slowPronPlayback ? '当前：0.78x 慢速精听' : '切换慢速精听'}
              </button>
              {isPlayingAudio && (
                <button
                  type="button"
                  onClick={stopAudio}
                  className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg inline-flex items-center gap-1"
                >
                  <Square className="w-3 h-3" />
                  <span>停止</span>
                </button>
              )}
            </div>
          </div>

          {normalized.pronunciation.playableItems.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs text-slate-600">
                点击下方单词或例句试听标准发音，仔细辨别元音/辅音或语调差异：
              </div>
              <div className="flex flex-wrap gap-2">
                {normalized.pronunciation.playableItems.map((item) => (
                  <button
                    key={item.speakText}
                    type="button"
                    data-testid={`context-pron-play-${item.speakText.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    onClick={() => handlePlayShortText(item.speakText, true)}
                    className="px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 text-xs sm:text-sm font-medium text-slate-900 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>{item.label}</span>
                    {item.ipa && (
                      <span className="font-mono text-slate-500 text-xs">{item.ipa}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-lg bg-white border border-slate-200/80 p-3.5 space-y-2 text-xs text-slate-700 leading-relaxed">
            <div>
              <strong className="text-slate-900">语音考点参考：</strong>
              {normalized.pronunciation.guideHintZh}
            </div>
            {normalized.pronunciation.meta && (
              <div className="text-slate-600">{normalized.pronunciation.meta}</div>
            )}
            {normalized.pronunciation.examples &&
              normalized.pronunciation.examples.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-slate-500">示范例句听辨：</span>
                  {normalized.pronunciation.examples.map((ex) => (
                    <button
                      key={ex.sentence}
                      type="button"
                      onClick={() => handlePlayShortText(ex.sentence, true)}
                      className="px-2.5 py-1 rounded bg-slate-100 hover:bg-blue-50 text-slate-800 inline-flex items-center gap-1"
                    >
                      <Volume2 className="w-3 h-3 text-blue-600" />
                      <span>{ex.markedText}</span>
                    </button>
                  ))}
                </div>
              )}
          </div>
        </div>
      )}

      {/* 4. 情境背景（用于词汇/语法/填空/完形/中考等无独立阅读或听力正文时的前置语境说明） */}
      {normalized.background && (
        <div
          data-testid="context-content-background"
          className="rounded-xl border border-slate-200 bg-slate-50/75 px-4 py-3.5 space-y-1"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Compass className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>情境背景 · {normalized.background.title}</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {normalized.background.text}
          </p>
        </div>
      )}

      {audioNotice && (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {audioNotice}
        </div>
      )}
    </div>
  );
};
