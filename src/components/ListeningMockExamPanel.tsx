import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookmarkCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Flag,
  Headphones,
  ListChecks,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { ListeningExercise, QuizQuestion } from '../types/learning';
import { speakEnglishText, stopEnglishSpeech } from '../utils/audioSpeech';
import {
  buildListeningMockPaper,
  clearListeningMockDraftFromStorage,
  estimateListeningPartDurationMs,
  formatMockClock,
  getListeningTimerUrgency,
  gradeListeningMockExam,
  LISTENING_MOCK_PRESETS,
  loadListeningMockDraftFromStorage,
  saveListeningMockDraftToStorage,
  type ListeningMockDraft,
  type ListeningMockGradeReport,
  type ListeningMockPaper,
  type ListeningMockPresetId,
  type ListeningMockScope,
} from '../utils/listeningMockExam';
import {
  computeMaxCorrectStreak,
  playAnswerFeedbackSound,
  playInteractiveSound,
} from '../utils/interactiveFeedback';
import { ComboFeedbackBanner } from './ComboFeedbackBanner';

interface ListeningMockExamPanelProps {
  listenings: ListeningExercise[];
  questions: QuizQuestion[];
  defaultRate: number;
  soundEffectsEnabled?: boolean;
  comboAnimationsEnabled?: boolean;
  onRecordQuestionResult: (question: QuizQuestion, userAnswer: string, isCorrect: boolean) => void;
  onMarkListeningCompleted: (id: string) => void;
  onExitToLibrary?: () => void;
}

type ExamStage = 'setup' | 'exam' | 'report';

function formatSavedTimeZh(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const ListeningMockExamPanel: React.FC<ListeningMockExamPanelProps> = ({
  listenings,
  questions,
  defaultRate,
  soundEffectsEnabled = true,
  comboAnimationsEnabled = true,
  onRecordQuestionResult,
  onMarkListeningCompleted,
  onExitToLibrary,
}) => {
  const [stage, setStage] = useState<ExamStage>('setup');
  const [presetId, setPresetId] = useState<ListeningMockPresetId>('standard');
  const [scope, setScope] = useState<ListeningMockScope>('zhongkao_all');
  const [repeatCount, setRepeatCount] = useState<1 | 2>(2);
  const [speechRate, setSpeechRate] = useState<number>(defaultRate || 0.95);
  const [autoAdvancePart, setAutoAdvancePart] = useState<boolean>(true);

  const [savedDraft, setSavedDraft] = useState<ListeningMockDraft | null>(() =>
    loadListeningMockDraftFromStorage(),
  );

  // Active exam state
  const [paper, setPaper] = useState<ListeningMockPaper | null>(null);
  const [currentPartIndex, setCurrentPartIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [remainingSec, setRemainingSec] = useState<number>(900);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isExamPaused, setIsExamPaused] = useState<boolean>(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState<boolean>(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);

  // Auto-play audio state
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [audioStatusText, setAudioStatusText] = useState<string>('点击「开始自动连播」按考场节奏连读全卷');
  const [currentPass, setCurrentPass] = useState<number>(0);

  // Report state
  const [report, setReport] = useState<ListeningMockGradeReport | null>(null);
  const [reportFilter, setReportFilter] = useState<'all' | 'wrong'>('all');
  const [expandedScripts, setExpandedScripts] = useState<Record<number, boolean>>({});

  const playbackRunIdRef = useRef<number>(0);
  const activeTimersRef = useRef<number[]>([]);
  const questionCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const submittedGuardRef = useRef<boolean>(false);
  const remainingSecRef = useRef<number>(900);
  const elapsedSecRef = useRef<number>(0);

  useEffect(() => {
    remainingSecRef.current = remainingSec;
  }, [remainingSec]);

  useEffect(() => {
    elapsedSecRef.current = elapsedSec;
  }, [elapsedSec]);

  const eligibleCounts = useMemo(() => {
    const qSet = new Set(questions.map((q) => q.id));
    const allWithQ = listenings.filter((l) => l.questionIds.some((id) => qSet.has(id)));
    const zhongkaoAll = allWithQ.filter((l) => l.source === '中考真题');
    const zhongkaoRecent = zhongkaoAll.filter((l) => (l.examYear ?? 0) >= 2025);
    return {
      zhongkaoAll: zhongkaoAll.length,
      zhongkaoRecent: zhongkaoRecent.length,
      allWithQ: allWithQ.length,
    };
  }, [listenings, questions]);

  const clearScheduledAudio = useCallback(() => {
    playbackRunIdRef.current += 1;
    for (const id of activeTimersRef.current) {
      window.clearTimeout(id);
    }
    activeTimersRef.current = [];
    stopEnglishSpeech();
    setIsAudioPlaying(false);
    setCurrentPass(0);
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    activeTimersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledAudio();
    };
  }, [clearScheduledAudio]);

  const buildCurrentDraftPayload = useCallback((): ListeningMockDraft | null => {
    if (!paper) return null;
    return {
      version: 1,
      savedAt: Date.now(),
      paper,
      answers,
      flaggedIds,
      currentPartIndex,
      remainingSec: remainingSecRef.current,
      elapsedSec: elapsedSecRef.current,
      repeatCount,
      speechRate,
      autoAdvancePart,
    };
  }, [
    paper,
    answers,
    flaggedIds,
    currentPartIndex,
    repeatCount,
    speechRate,
    autoAdvancePart,
  ]);

  const persistDraftNow = useCallback(
    (showBanner: boolean) => {
      const payload = buildCurrentDraftPayload();
      if (!payload) return;
      const ok = saveListeningMockDraftToStorage(payload);
      if (ok) {
        setSavedDraft(payload);
        if (showBanner) {
          setDraftNotice(`已暂存答题卡（${formatSavedTimeZh(payload.savedAt)}），刷新或切换模块后可随时恢复`);
        }
      }
    },
    [buildCurrentDraftPayload],
  );

  // Auto-persist active exam draft whenever answers, flags, part index, or playback settings change
  useEffect(() => {
    if (stage !== 'exam' || !paper || submittedGuardRef.current) return;
    persistDraftNow(false);
  }, [stage, paper, answers, flaggedIds, currentPartIndex, repeatCount, speechRate, autoAdvancePart, persistDraftNow]);

  // Periodic background draft snapshot every 5s so timer stays up-to-date across reloads
  useEffect(() => {
    if (stage !== 'exam' || !paper || isExamPaused) return;
    const id = window.setInterval(() => {
      persistDraftNow(false);
    }, 5000);
    return () => window.clearInterval(id);
  }, [stage, paper, isExamPaused, persistDraftNow]);

  const finalizeSubmitExam = useCallback(
    (timedOut: boolean) => {
      if (!paper || submittedGuardRef.current) return;
      submittedGuardRef.current = true;
      clearScheduledAudio();
      setShowSubmitConfirm(false);

      const graded = gradeListeningMockExam(paper, answers, elapsedSec, timedOut);
      for (const item of graded.items) {
        onRecordQuestionResult(item.slot.question, item.userAnswer, item.isCorrect);
      }
      for (const part of paper.parts) {
        onMarkListeningCompleted(part.listening.id);
      }

      const maxStreak = computeMaxCorrectStreak(graded.items.map((item) => item.isCorrect));
      playAnswerFeedbackSound(graded.accuracyPct >= 60, maxStreak, soundEffectsEnabled);

      clearListeningMockDraftFromStorage();
      setSavedDraft(null);
      setReport(graded);
      setReportFilter('all');
      setExpandedScripts({});
      setStage('report');
    },
    [
      paper,
      answers,
      elapsedSec,
      soundEffectsEnabled,
      clearScheduledAudio,
      onRecordQuestionResult,
      onMarkListeningCompleted,
    ],
  );

  // Exam countdown clock
  useEffect(() => {
    if (stage !== 'exam' || !paper || isExamPaused) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      setRemainingSec((prev) => {
        if (prev <= 1) {
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage, paper, isExamPaused]);

  // Auto-submit when countdown hits 0
  useEffect(() => {
    if (stage === 'exam' && paper && remainingSec === 0 && !submittedGuardRef.current) {
      finalizeSubmitExam(true);
    }
  }, [stage, paper, remainingSec, finalizeSubmitExam]);

  const startAutoPlayFromPart = useCallback(
    (targetPartIdx: number) => {
      if (!paper || targetPartIdx < 0 || targetPartIdx >= paper.parts.length) return;
      clearScheduledAudio();
      setIsExamPaused(false);
      setCurrentPartIndex(targetPartIdx);
      setIsAudioPlaying(true);

      const runId = playbackRunIdRef.current;

      const playPart = (partIdx: number, pass: number) => {
        if (playbackRunIdRef.current !== runId) return;
        const part = paper.parts[partIdx];
        if (!part) {
          setIsAudioPlaying(false);
          setCurrentPass(0);
          setAudioStatusText('全卷听力材料连播完毕，请检查答题卡后交卷');
          return;
        }

        setCurrentPartIndex(partIdx);
        setCurrentPass(pass);
        setAudioStatusText(
          `正在自动连播 · 第 ${partIdx + 1}/${paper.parts.length} 段（第 ${pass}/${repeatCount} 遍）`,
        );

        const fullScript = part.listening.scriptLines.map((l) => l.text).join(' ');
        const fallbackMs = estimateListeningPartDurationMs(part.listening, speechRate);

        let advanced = false;
        const proceedAfterPassage = () => {
          if (advanced || playbackRunIdRef.current !== runId) return;
          advanced = true;

          if (pass < repeatCount) {
            setAudioStatusText(`第 ${partIdx + 1} 段第 1 遍结束 · 2 秒后自动重播第 2 遍`);
            scheduleTimer(() => playPart(partIdx, pass + 1), 2000);
          } else if (autoAdvancePart && partIdx + 1 < paper.parts.length) {
            setAudioStatusText(`第 ${partIdx + 1} 段播完 · 3 秒后自动切换下一段`);
            scheduleTimer(() => playPart(partIdx + 1, 1), 3000);
          } else {
            setIsAudioPlaying(false);
            setCurrentPass(0);
            setAudioStatusText(
              partIdx + 1 >= paper.parts.length
                ? '全卷听力连播完毕，请核对答题卡并交卷'
                : '本段连播结束，可手动点击下一段继续',
            );
          }
        };

        const res = speakEnglishText(fullScript, speechRate, undefined, {
          onEnd: () => {
            scheduleTimer(proceedAfterPassage, 350);
          },
          onError: () => {
            scheduleTimer(proceedAfterPassage, fallbackMs);
          },
        });

        scheduleTimer(proceedAfterPassage, res.ok ? fallbackMs + 1500 : fallbackMs);
      };

      playPart(targetPartIdx, 1);
    },
    [paper, clearScheduledAudio, repeatCount, speechRate, autoAdvancePart, scheduleTimer],
  );

  const handleStartFreshExam = (overrideSeed?: number) => {
    clearScheduledAudio();
    const newPaper = buildListeningMockPaper(listenings, questions, {
      presetId,
      scope,
      seed: overrideSeed ?? Date.now(),
    });
    if (newPaper.parts.length === 0) return;
    submittedGuardRef.current = false;
    setPaper(newPaper);
    setAnswers({});
    setFlaggedIds({});
    setCurrentPartIndex(0);
    setRemainingSec(newPaper.timeLimitMin * 60);
    setElapsedSec(0);
    setIsExamPaused(false);
    setShowSubmitConfirm(false);
    setDraftNotice(null);
    setReport(null);
    setAudioStatusText('准备就绪 · 点击「开始自动连播」按考场节奏播音');
    setRepeatCount(newPaper.defaultRepeats);
    setStage('exam');
  };

  const handleResumeDraft = () => {
    if (!savedDraft) return;
    clearScheduledAudio();
    submittedGuardRef.current = false;
    setPaper(savedDraft.paper);
    setAnswers(savedDraft.answers);
    setFlaggedIds(savedDraft.flaggedIds);
    setCurrentPartIndex(savedDraft.currentPartIndex);
    setRemainingSec(
      savedDraft.remainingSec > 0 ? savedDraft.remainingSec : savedDraft.paper.timeLimitMin * 60,
    );
    setElapsedSec(savedDraft.elapsedSec);
    setRepeatCount(savedDraft.repeatCount);
    setSpeechRate(savedDraft.speechRate);
    setAutoAdvancePart(savedDraft.autoAdvancePart);
    setIsExamPaused(false);
    setShowSubmitConfirm(false);
    setDraftNotice('已恢复暂存的答题卡与剩余计时，可点击自动连播继续作答');
    setAudioStatusText('已恢复暂存进度 · 点击「开始自动连播」继续播音');
    setStage('exam');
  };

  const handleDiscardDraft = () => {
    clearListeningMockDraftFromStorage();
    setSavedDraft(null);
  };

  const handleSaveAndPauseToSetup = () => {
    clearScheduledAudio();
    persistDraftNow(true);
    setStage('setup');
  };

  const handleSelectOption = (questionId: string, option: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: option }));
    setDraftNotice(null);
    playInteractiveSound('flip', { enabled: soundEffectsEnabled });
  };

  const handleToggleFlag = (questionId: string) => {
    setFlaggedIds((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  const handleJumpToSlot = (partIdx: number, questionId: string) => {
    if (partIdx !== currentPartIndex) {
      clearScheduledAudio();
      setCurrentPartIndex(partIdx);
      setAudioStatusText(`已切换至第 ${partIdx + 1} 段 · 点击「开始自动连播」从本段播音`);
    }
    window.setTimeout(() => {
      questionCardRefs.current[questionId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const answeredCount = useMemo(() => {
    if (!paper) return 0;
    return paper.slots.reduce(
      (sum, slot) => sum + ((answers[slot.question.id] ?? '').trim().length > 0 ? 1 : 0),
      0,
    );
  }, [paper, answers]);

  const unansweredCount = paper ? paper.totalQuestions - answeredCount : 0;

  // ==================== STAGE 1: SETUP & DRAFT RESUME ====================
  if (stage === 'setup') {
    const draftAnsweredCount = savedDraft
      ? savedDraft.paper.slots.reduce(
          (sum, s) => sum + ((savedDraft.answers[s.question.id] ?? '').trim() ? 1 : 0),
          0,
        )
      : 0;

    return (
      <div data-testid="listening-mock-setup" className="space-y-5">
        {savedDraft && (
          <div
            data-testid="listening-mock-resume-card"
            className="bg-blue-50 border border-blue-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-semibold">
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  <span>检测到已暂存答题卡</span>
                </span>
                <span className="text-sm font-bold text-slate-900">{savedDraft.paper.title}</span>
              </div>
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
                <span>
                  卷号：<strong className="font-mono">{savedDraft.paper.paperCode}</strong>
                </span>
                <span>
                  作答进度：
                  <strong className="font-mono text-blue-700">
                    {draftAnsweredCount} / {savedDraft.paper.totalQuestions} 题
                  </strong>
                </span>
                <span>
                  剩余时间：<strong className="font-mono">{formatMockClock(savedDraft.remainingSec)}</strong>
                </span>
                <span>暂存时间：{formatSavedTimeZh(savedDraft.savedAt)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="listening-mock-discard-draft-btn"
                onClick={handleDiscardDraft}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg"
              >
                清除暂存
              </button>
              <button
                type="button"
                data-testid="listening-mock-resume-btn"
                onClick={handleResumeDraft}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                <span>继续暂存模考</span>
              </button>
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  中考全真听力模拟考场（计时 · 自动连播 · 答题卡暂存）
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                考场模式将自动隐藏听力原文，按「句子听辨 → 对话理解 → 短文理解」顺序逐段连播 1–2 遍，支持随时暂存答题卡并同步错题到错题本。
              </p>
            </div>
            {onExitToLibrary && (
              <button
                type="button"
                onClick={onExitToLibrary}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                返回自由精听列表
              </button>
            )}
          </div>

          {/* Preset Selection */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">1. 选择听力模考规格</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {LISTENING_MOCK_PRESETS.map((preset) => {
                const selected = presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`listening-mock-preset-${preset.id}`}
                    onClick={() => {
                      setPresetId(preset.id);
                      setRepeatCount(preset.defaultRepeats);
                    }}
                    className={`text-left rounded-xl border p-4 space-y-2 transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900">{preset.label}</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          selected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {preset.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{preset.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audio & Pool Config */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">2. 考场音频与抽题配置</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
              <label className="space-y-1 block">
                <span className="text-slate-600 font-medium">真题抽题范围</span>
                <select
                  aria-label="听力模考抽题范围"
                  data-testid="listening-mock-scope-select"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as ListeningMockScope)}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-2 bg-white text-slate-900"
                >
                  <option value="zhongkao_all">全部中考真题（{eligibleCounts.zhongkaoAll} 套）</option>
                  <option value="zhongkao_recent">
                    近两年中考真题 2025–2026（{eligibleCounts.zhongkaoRecent} 套）
                  </option>
                  <option value="all_with_questions">
                    真题 + 系统原创新题（{eligibleCounts.allWithQ} 套）
                  </option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-slate-600 font-medium">每段连读遍数</span>
                <select
                  aria-label="每段听力连读遍数"
                  data-testid="listening-mock-repeat-select"
                  value={repeatCount}
                  onChange={(e) => setRepeatCount(Number(e.target.value) as 1 | 2)}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-2 bg-white text-slate-900"
                >
                  <option value={2}>连播 2 遍（中考标准考场）</option>
                  <option value={1}>仅播 1 遍（高难度速练）</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-slate-600 font-medium">播音语速</span>
                <select
                  aria-label="模考播音语速"
                  data-testid="listening-mock-rate-select"
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-2 bg-white text-slate-900"
                >
                  <option value={0.85}>0.85x 清晰慢速</option>
                  <option value={0.95}>0.95x 中考标准</option>
                  <option value={1.1}>1.10x 略快挑战</option>
                </select>
              </label>

              <div className="space-y-1">
                <span className="text-slate-600 font-medium block">连播切段方式</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoAdvancePart}
                  data-testid="listening-mock-autoadvance-toggle"
                  onClick={() => setAutoAdvancePart((prev) => !prev)}
                  className={`w-full px-3 py-2 rounded-lg border font-medium text-left transition-colors ${
                    autoAdvancePart
                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {autoAdvancePart ? '自动连播下一段：开' : '自动连播下一段：关'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-500">
              点击开始后即刻生成独立考卷并开启倒计时，可随时暂存答题卡。
            </span>
            <button
              type="button"
              data-testid="listening-mock-start-btn"
              disabled={eligibleCounts.allWithQ === 0}
              onClick={() => handleStartFreshExam()}
              className="px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center gap-2 disabled:opacity-40"
            >
              <Headphones className="w-4 h-4" />
              <span>开始全真听力模拟考试</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STAGE 3: SCORED REPORT & TRANSCRIPT REVIEW ====================
  if (stage === 'report' && report && paper) {
    const filteredItems =
      reportFilter === 'wrong'
        ? report.items.filter((it) => !it.isCorrect)
        : report.items;

    return (
      <div data-testid="listening-mock-report" className="space-y-6">
        {/* Hero Score Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                  {report.gradeLabel}
                </span>
                <span className="font-mono text-slate-500">{report.paperCode}</span>
                {report.timedOut && (
                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                    计时结束自动交卷
                  </span>
                )}
                <ComboFeedbackBanner
                  streak={computeMaxCorrectStreak(report.items.map((it) => it.isCorrect))}
                  enabled={comboAnimationsEnabled}
                  compact
                />
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900">{report.title}</h2>
              <p className="text-xs text-slate-500">
                本次答错及未作答题目已自动记入「错题本」，各段双语听力原文现已解锁供精听复盘。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="listening-mock-back-setup-btn"
                onClick={() => setStage('setup')}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                返回模考设置
              </button>
              <button
                type="button"
                data-testid="listening-mock-reroll-btn"
                onClick={() => handleStartFreshExam(Date.now() + 17)}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>再组一套模考卷</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">听力总得分</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
                {report.earnedPoints}{' '}
                <span className="text-sm font-normal text-slate-500">/ {report.totalPoints} 分</span>
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">客观题正确率</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {report.accuracyPct}%
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">答对 / 总题数</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {report.correctCount} / {report.totalCount}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">考试实际用时</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatMockClock(report.elapsedSec)}
              </div>
            </div>
          </div>

          {/* Section Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {report.typeSummaries.map((sec) => (
              <div
                key={sec.type}
                className="border border-slate-200 rounded-xl p-3.5 space-y-2 bg-white"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{sec.type}</span>
                  <span className="font-mono tabular-nums text-slate-600">
                    {sec.correctCount}/{sec.totalCount} 题 ({sec.accuracyPct}%)
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      sec.accuracyPct >= 80
                        ? 'bg-emerald-500'
                        : sec.accuracyPct >= 60
                          ? 'bg-blue-500'
                          : 'bg-amber-500'
                    }`}
                    style={{ width: `${sec.accuracyPct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Question Review & Unlocked Transcripts */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <h3 className="font-display text-base font-bold text-slate-900">
              逐题判分详情与解锁原文复盘
            </h3>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setReportFilter('all')}
                className={`px-3 py-1 rounded-md font-medium ${
                  reportFilter === 'all' ? 'bg-blue-600 text-white' : 'text-slate-600'
                }`}
              >
                全部题目 ({report.totalCount})
              </button>
              <button
                type="button"
                onClick={() => setReportFilter('wrong')}
                className={`px-3 py-1 rounded-md font-medium ${
                  reportFilter === 'wrong' ? 'bg-rose-600 text-white' : 'text-slate-600'
                }`}
              >
                只看错题/未答 ({report.totalCount - report.correctCount})
              </button>
            </div>
          </div>

          {paper.parts.map((part) => {
            const partItems = filteredItems.filter((it) => it.slot.partIndex === part.partIndex);
            if (partItems.length === 0) return null;
            const scriptOpen = Boolean(expandedScripts[part.partIndex]);

            return (
              <div
                key={part.listening.id}
                className="border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-amber-700 font-semibold">
                      第 {part.partIndex + 1} 段 · {part.listening.type}（第 {part.startNumber}–
                      {part.endNumber} 题）
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {part.listening.title}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        speakEnglishText(
                          part.listening.scriptLines.map((l) => l.text).join(' '),
                          speechRate,
                        )
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>整段重听</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`listening-report-script-${part.partIndex}`}
                      onClick={() =>
                        setExpandedScripts((prev) => ({
                          ...prev,
                          [part.partIndex]: !prev[part.partIndex],
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1"
                    >
                      {scriptOpen ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{scriptOpen ? '收起双语原文' : '查看双语原文'}</span>
                    </button>
                  </div>
                </div>

                {scriptOpen && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg divide-y divide-slate-200/70">
                    {part.listening.scriptLines.map((line, lIdx) => (
                      <div key={lIdx} className="p-3 flex items-start justify-between gap-3 text-xs">
                        <div className="space-y-1">
                          <div className="font-medium text-slate-900">
                            {line.speaker && (
                              <span className="text-blue-700 font-semibold mr-1.5">
                                {line.speaker}:
                              </span>
                            )}
                            {line.text}
                          </div>
                          {line.zh && <div className="text-slate-500">{line.zh}</div>}
                        </div>
                        <button
                          type="button"
                          aria-label={`朗读第 ${lIdx + 1} 句`}
                          onClick={() => speakEnglishText(line.text, speechRate)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 rounded shrink-0"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-3">
                  {partItems.map((item) => (
                    <div
                      key={item.slot.question.id}
                      className={`rounded-lg border p-3.5 text-xs space-y-1.5 ${
                        item.isCorrect
                          ? 'border-emerald-200 bg-emerald-50/40'
                          : 'border-rose-200 bg-rose-50/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900">
                          {item.slot.globalNumber}. {item.slot.question.prompt}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            item.isCorrect ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {item.isCorrect ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <XCircle className="w-4 h-4" />
                          )}
                          <span>
                            {item.isCorrect ? '正确' : item.isUnanswered ? '未作答' : '答错'}
                          </span>
                        </span>
                      </div>
                      <div className="text-slate-700 flex flex-wrap gap-x-4 gap-y-1">
                        <span>
                          你的作答：
                          <strong className={item.isCorrect ? 'text-emerald-700' : 'text-rose-700'}>
                            {item.userAnswer || '未填写'}
                          </strong>
                        </span>
                        {!item.isCorrect && (
                          <span>
                            正确答案：
                            <strong className="text-emerald-700">{item.correctAnswer}</strong>
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 leading-relaxed">
                        解析：{item.slot.question.explanationZh}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {filteredItems.length === 0 && (
            <div className="text-center py-8 text-sm text-emerald-700 font-medium">
              太棒了！本次模考全部题目均回答正确，无错题记录。
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== STAGE 2: ACTIVE TIMED EXAM & ANSWER SHEET ====================
  if (!paper) return null;
  const currentPart = paper.parts[currentPartIndex] ?? paper.parts[0];
  const urgency = getListeningTimerUrgency(remainingSec, paper.timeLimitMin * 60);

  return (
    <div data-testid="listening-mock-exam" className="space-y-5 relative">
      {/* Top Exam Status & Timer Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[11px] font-semibold">
              {paper.paperCode}
            </span>
            <h2 className="font-display text-base font-bold text-slate-900">{paper.title}</h2>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            第 {currentPartIndex + 1} / {paper.parts.length} 段 · 已作答{' '}
            <strong className="text-blue-700">{answeredCount}</strong> / {paper.totalQuestions} 题
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            data-testid="listening-mock-timer"
            className={`px-3 py-1.5 rounded-lg border font-mono text-sm font-bold tabular-nums inline-flex items-center gap-1.5 ${
              urgency === 'critical'
                ? 'bg-rose-50 border-rose-300 text-rose-700'
                : urgency === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatMockClock(remainingSec)}</span>
          </div>

          <button
            type="button"
            data-testid="listening-mock-pause-btn"
            onClick={() => {
              if (!isExamPaused) {
                clearScheduledAudio();
                setIsExamPaused(true);
                setAudioStatusText('考试与音频已暂停，点击恢复后继续计时');
                persistDraftNow(false);
              } else {
                setIsExamPaused(false);
              }
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1"
          >
            {isExamPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{isExamPaused ? '恢复计时' : '暂停'}</span>
          </button>

          <button
            type="button"
            data-testid="listening-mock-save-draft-btn"
            onClick={() => persistDraftNow(true)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>暂存答题卡</span>
          </button>

          <button
            type="button"
            data-testid="listening-mock-submit-btn"
            onClick={() => {
              if (unansweredCount > 0) {
                setShowSubmitConfirm(true);
              } else {
                finalizeSubmitExam(false);
              }
            }}
            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>交卷判分</span>
          </button>
        </div>
      </div>

      {draftNotice && (
        <div
          data-testid="listening-mock-draft-saved-badge"
          className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{draftNotice}</span>
          </span>
          <button
            type="button"
            onClick={handleSaveAndPauseToSetup}
            className="underline font-semibold hover:text-emerald-950 shrink-0"
          >
            暂存并退出考场
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Auto-Play Audio Console + Active Part Questions */}
        <div className="lg:col-span-8 space-y-5">
          {/* Audio Auto-Play Console */}
          <div
            data-testid="listening-mock-audio-console"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                    第 {currentPartIndex + 1} / {paper.parts.length} 段 · {currentPart.listening.type}
                  </span>
                  {currentPart.listening.examYear && currentPart.listening.examRegion && (
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-medium border border-amber-200">
                      {currentPart.listening.examYear} {currentPart.listening.examRegion}
                    </span>
                  )}
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 mt-1">
                  {currentPart.listening.title}
                </h3>
              </div>

              <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                <EyeOff className="w-3.5 h-3.5" />
                <span>考场模式已锁定原文（交卷后解锁）</span>
              </span>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span
                  data-testid="listening-mock-audio-status"
                  className="font-medium text-blue-700 inline-flex items-center gap-1.5"
                >
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>{audioStatusText}</span>
                </span>
                {currentPass > 0 && (
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
                    第 {currentPass}/{repeatCount} 遍
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="listening-mock-prev-part-btn"
                    disabled={currentPartIndex <= 0}
                    onClick={() => {
                      clearScheduledAudio();
                      setCurrentPartIndex((i) => Math.max(0, i - 1));
                      setAudioStatusText('已切换上一段，点击开始连播');
                    }}
                    className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>上一段</span>
                  </button>

                  {isAudioPlaying ? (
                    <button
                      type="button"
                      data-testid="listening-mock-autoplay-btn"
                      onClick={() => {
                        clearScheduledAudio();
                        setAudioStatusText('自动连播已暂停，点击可重新播放本段');
                      }}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white inline-flex items-center gap-1.5"
                    >
                      <Pause className="w-4 h-4" />
                      <span>停止自动连播</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="listening-mock-autoplay-btn"
                      onClick={() => startAutoPlayFromPart(currentPartIndex)}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5"
                    >
                      <Play className="w-4 h-4" />
                      <span>开始自动连播</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="listening-mock-next-part-btn"
                    disabled={currentPartIndex >= paper.parts.length - 1}
                    onClick={() => {
                      clearScheduledAudio();
                      setCurrentPartIndex((i) => Math.min(paper.parts.length - 1, i + 1));
                      setAudioStatusText('已切换下一段，点击开始连播');
                    }}
                    className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <span>下一段</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <select
                    aria-label="调整当前模考语速"
                    value={speechRate}
                    onChange={(e) => setSpeechRate(Number(e.target.value))}
                    className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-800"
                  >
                    <option value={0.85}>0.85x</option>
                    <option value={0.95}>0.95x</option>
                    <option value={1.1}>1.10x</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setAutoAdvancePart((prev) => !prev)}
                    className={`px-2.5 py-1.5 rounded-lg border font-medium ${
                      autoAdvancePart
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {autoAdvancePart ? '自动切段：开' : '自动切段：关'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Questions for Current Part */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="font-display text-sm font-bold text-slate-900">
                本段考题（第 {currentPart.startNumber}–{currentPart.endNumber} 题）
              </h4>
              <span className="text-xs text-slate-500">请根据音频选择最佳选项</span>
            </div>

            {currentPart.questions.map((q, qIdx) => {
              const globalNo = currentPart.startNumber + qIdx;
              const chosen = answers[q.id] ?? '';
              const isFlagged = Boolean(flaggedIds[q.id]);

              return (
                <div
                  key={q.id}
                  ref={(el) => {
                    questionCardRefs.current[q.id] = el;
                  }}
                  data-testid={`listening-mock-question-${globalNo}`}
                  className="space-y-3 border-b border-slate-100 pb-5 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-semibold text-slate-900 leading-relaxed">
                      <span className="font-mono text-blue-700 mr-1.5">{globalNo}.</span>
                      {q.prompt}
                    </div>
                    <button
                      type="button"
                      data-testid={`listening-mock-flag-${q.id}`}
                      onClick={() => handleToggleFlag(q.id)}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md border inline-flex items-center gap-1 shrink-0 ${
                        isFlagged
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <Flag className="w-3 h-3" />
                      <span>{isFlagged ? '已标记' : '标记'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(q.options ?? []).map((opt, optIdx) => {
                      const isSelected = chosen === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          data-testid={`listening-mock-opt-${q.id}-${optIdx}`}
                          onClick={() => handleSelectOption(q.id, opt)}
                          className={`p-3 text-left text-sm rounded-lg border transition-colors ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={currentPartIndex <= 0}
                onClick={() => {
                  clearScheduledAudio();
                  setCurrentPartIndex((i) => Math.max(0, i - 1));
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40"
              >
                ← 上一段考题
              </button>

              {currentPartIndex < paper.parts.length - 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    clearScheduledAudio();
                    setCurrentPartIndex((i) => Math.min(paper.parts.length - 1, i + 1));
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  下一段考题 →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (unansweredCount > 0) setShowSubmitConfirm(true);
                    else finalizeSubmitExam(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  已完成全卷，立即交卷
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Sticky Answer Sheet (答题卡) */}
        <aside
          data-testid="listening-mock-answer-sheet"
          aria-label="听力答题卡"
          className="lg:col-span-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-1.5">
                <ListChecks className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-sm font-bold text-slate-900">模考答题卡</h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {answeredCount}/{paper.totalQuestions} 已答
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                已作答
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block" />
                标记疑问
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-200 inline-block" />
                未作答
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {paper.slots.map((slot) => {
                const isAnswered = (answers[slot.question.id] ?? '').trim().length > 0;
                const isFlagged = Boolean(flaggedIds[slot.question.id]);
                const inCurrentPart = slot.partIndex === currentPartIndex;

                let pillClass =
                  'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200';
                if (isFlagged) {
                  pillClass =
                    'bg-amber-100 text-amber-900 border-amber-300 font-semibold';
                } else if (isAnswered) {
                  pillClass = 'bg-blue-600 text-white border-blue-600 font-semibold';
                }

                return (
                  <button
                    key={slot.question.id}
                    type="button"
                    data-testid={`listening-sheet-q-${slot.globalNumber}`}
                    aria-label={`第 ${slot.globalNumber} 题${isAnswered ? '（已作答）' : '（未作答）'}`}
                    onClick={() => handleJumpToSlot(slot.partIndex, slot.question.id)}
                    className={`h-9 rounded-lg border text-xs font-mono tabular-nums transition-colors ${pillClass} ${
                      inCurrentPart ? 'ring-2 ring-blue-400/60 ring-offset-1' : ''
                    }`}
                  >
                    {slot.globalNumber}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2">
              <button
                type="button"
                onClick={handleSaveAndPauseToSetup}
                className="w-full py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>暂存答题卡并稍后继续</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (unansweredCount > 0) setShowSubmitConfirm(true);
                  else finalizeSubmitExam(false);
                }}
                className="w-full py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                交卷并查看听力评分
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Submit Confirmation Modal */}
      {showSubmitConfirm && (
        <div
          data-testid="listening-mock-confirm-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="listening-submit-confirm-title"
            className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3
                  id="listening-submit-confirm-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  仍有 {unansweredCount} 道听力题未作答，确认交卷？
                </h3>
                <p className="text-xs text-slate-600">
                  交卷后将立即生成得分报告、解锁全部双语原文，并将错题/未答题加入错题本；你也可以先暂存答题卡稍后再练。
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                返回继续检查
              </button>
              <button
                type="button"
                data-testid="listening-mock-confirm-submit-btn"
                onClick={() => finalizeSubmitExam(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                确认交卷判分
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
