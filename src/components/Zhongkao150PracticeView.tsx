import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Languages,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  Zhongkao150ContentBlock,
  Zhongkao150PartId,
  Zhongkao150Passage,
  Zhongkao150PassageType,
} from '../utils/zhongkao150Parser';
import {
  gradeZhongkao150Passage,
  type Zhongkao150GradeItem,
  type Zhongkao150GradeReport,
  type Zhongkao150PassageAnswerKey,
} from '../utils/zhongkao150AnswerParser';
import {
  clearCachedZhongkao150Bundle,
  getCachedZhongkao150Bundle,
  loadZhongkao150Bundle,
  type LoadedZhongkao150Bundle,
} from '../utils/zhongkao150Loader';
import {
  alignParagraphTranslations,
  extractPassageParagraphTexts,
  formatTranslationToggleLabel,
  hasSavedPassageTranslation,
  hydrateAllCachedPassageTranslationsAsync,
  isValidTranslationList,
  loadAllCachedPassageTranslationsSync,
  loadCachedPassageTranslation,
  saveCachedPassageTranslationAsync,
} from '../utils/zhongkao150Translation';
import { ContextContent } from './ContextContent';
import {
  pauseEnglishSpeech,
  resumeEnglishSpeech,
  speakEnglishText,
  stopEnglishSpeech,
} from '../utils/audioSpeech';
import type { QuizQuestion } from '../types/learning';

const STORAGE_KEY = 'zk150_practice_progress_v1';
const PAGE_SIZE = 24;

interface SavedPassageScore {
  correct: number;
  gradable: number;
  selfCheck: number;
  accuracyPct: number;
}

interface SavedProgressState {
  completedIds: string[];
  savedAnswers: Record<string, Record<number, string>>;
  gradeScores: Record<string, SavedPassageScore>;
}


function loadSavedProgress(): SavedProgressState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { completedIds: [], savedAnswers: {}, gradeScores: {} };
    const parsed = JSON.parse(raw) as Partial<SavedProgressState>;
    return {
      completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
      savedAnswers:
        parsed.savedAnswers && typeof parsed.savedAnswers === 'object'
          ? parsed.savedAnswers
          : {},
      gradeScores:
        parsed.gradeScores && typeof parsed.gradeScores === 'object'
          ? parsed.gradeScores
          : {},
    };
  } catch {
    return { completedIds: [], savedAnswers: {}, gradeScores: {} };
  }
}

function saveProgressToStorage(state: SavedProgressState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function formatStars(count: number): string {
  const filled = Math.max(1, Math.min(5, count));
  return `${'★'.repeat(filled)}${'☆'.repeat(5 - filled)}`;
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderStructuredTable(block: Zhongkao150ContentBlock, tableIdx: number) {
  const headers = block.headers ?? [];
  const rows = block.rows ?? [];
  if (headers.length === 0 && rows.length === 0) return null;
  return (
    <div
      key={`table-${tableIdx}`}
      className="overflow-x-auto rounded-lg border border-slate-200 bg-white"
    >
      <table className="w-full text-left text-xs sm:text-sm border-collapse">
        {headers.length > 0 && (
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              {headers.map((h, i) => (
                <th
                  key={`th-${i}`}
                  className="px-3.5 py-2.5 font-semibold text-slate-900 whitespace-nowrap"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, rIdx) => (
            <tr key={`tr-${rIdx}`} className="align-top">
              {row.map((cell, cIdx) => (
                <td key={`td-${rIdx}-${cIdx}`} className="px-3.5 py-2.5 text-slate-800 leading-relaxed">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface Zhongkao150PracticeViewProps {
  ttsRate?: number;
  onBack: () => void;
  onLogStudy?: (title: string, minutes: number) => void;
}

export const Zhongkao150PracticeView: React.FC<Zhongkao150PracticeViewProps> = ({
  ttsRate = 0.95,
  onBack,
  onLogStudy,
}) => {
  const [bundle, setBundle] = useState<LoadedZhongkao150Bundle | null>(() =>
    getCachedZhongkao150Bundle(),
  );
  const [loading, setLoading] = useState(() => !getCachedZhongkao150Bundle());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dataset = bundle?.dataset ?? null;
  const answerKeys = bundle?.answerKeys ?? {};

  const [progress, setProgress] = useState<SavedProgressState>(() =>
    typeof window !== 'undefined'
      ? loadSavedProgress()
      : { completedIds: [], savedAnswers: {}, gradeScores: {} },
  );

  // Directory filters
  const [partFilter, setPartFilter] = useState<Zhongkao150PartId | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<Zhongkao150PassageType | 'all'>('all');
  const [testFilter, setTestFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'todo' | 'done'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  // Active passage practice state
  const [activePassageId, setActivePassageId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong'>('all');
  const [showVocabNotes, setShowVocabNotes] = useState(false);
  const [activeBlankNum, setActiveBlankNum] = useState<number>(1);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [speechState, setSpeechState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [translationMap, setTranslationMap] = useState<Record<string, string[]>>(() =>
    loadAllCachedPassageTranslationsSync(),
  );
  const [translationLoading, setTranslationLoading] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const audioRunIdRef = useRef(0);
  const translationReqIdRef = useRef(0);
  const userToggledHideRef = useRef<Record<string, boolean>>({});
  const blankInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  useEffect(() => {
    let cancelled = false;
    const existing = getCachedZhongkao150Bundle();
    if (existing) {
      setBundle(existing);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    loadZhongkao150Bundle()
      .then((loaded) => {
        if (!cancelled) {
          setBundle(loaded);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : '加载题库与答案失败，请稍后重试');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate all saved 逐段精译 records from IndexedDB + localStorage on mount
  useEffect(() => {
    let cancelled = false;
    void hydrateAllCachedPassageTranslationsAsync().then((hydrated) => {
      if (cancelled || Object.keys(hydrated).length === 0) return;
      setTranslationMap((prev) => ({ ...hydrated, ...prev }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const stopAudio = () => {
    audioRunIdRef.current += 1;
    stopEnglishSpeech();
    setSpeechState('idle');
  };

  const handleTogglePauseAudio = () => {
    if (speechState === 'playing') {
      pauseEnglishSpeech();
      setSpeechState('paused');
    } else if (speechState === 'paused') {
      resumeEnglishSpeech();
      setSpeechState('playing');
    }
  };

  useEffect(() => {
    return () => {
      audioRunIdRef.current += 1;
      stopEnglishSpeech();
    };
  }, []);

  // Reset pagination when filters change
  useEffect(() => {
    setPage(1);
  }, [partFilter, typeFilter, testFilter, statusFilter, searchQuery]);

  const completedSet = useMemo(() => new Set(progress.completedIds), [progress.completedIds]);

  const activePassage = useMemo<Zhongkao150Passage | null>(() => {
    if (!dataset || !activePassageId) return null;
    return dataset.passages.find((p) => p.id === activePassageId) ?? null;
  }, [dataset, activePassageId]);

  const activeAnswerKey = useMemo<Zhongkao150PassageAnswerKey | undefined>(() => {
    if (!activePassage) return undefined;
    return answerKeys[activePassage.id];
  }, [activePassage, answerKeys]);

  // Timer for active passage
  useEffect(() => {
    if (!activePassage || submitted) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [activePassage?.id, submitted]);

  // If IndexedDB finishes hydrating while an active passage is open, auto-show its saved translation
  useEffect(() => {
    if (!activePassage) return;
    if (userToggledHideRef.current[activePassage.id]) return;
    const paragraphs = extractPassageParagraphTexts(activePassage);
    const saved = translationMap[activePassage.id];
    if (isValidTranslationList(saved, paragraphs.length)) {
      setShowTranslation(true);
    }
  }, [activePassage, translationMap]);

  const openPassage = (passage: Zhongkao150Passage) => {
    stopAudio();
    translationReqIdRef.current += 1;
    delete userToggledHideRef.current[passage.id];
    setAudioNotice(null);
    setTranslationLoading(false);
    setTranslationError(null);

    const paragraphs = extractPassageParagraphTexts(passage);
    const inMemoryZh = translationMap[passage.id];
    const cachedZh = isValidTranslationList(inMemoryZh, paragraphs.length)
      ? inMemoryZh
      : loadCachedPassageTranslation(passage.id, paragraphs.length);

    if (cachedZh) {
      if (!isValidTranslationList(inMemoryZh, paragraphs.length)) {
        setTranslationMap((prev) => ({ ...prev, [passage.id]: cachedZh }));
      }
      // Saved 逐段精译 exists: auto-display immediately without requiring user to click again
      setShowTranslation(true);
    } else {
      setShowTranslation(false);
    }

    setActivePassageId(passage.id);
    const saved = progress.savedAnswers[passage.id] ?? {};
    setAnswers({ ...saved });
    setSubmitted(false);
    setReviewFilter('all');
    setShowVocabNotes(false);
    setActiveBlankNum(passage.questions[0]?.number ?? 1);
    setElapsedSec(0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClosePassage = () => {
    stopAudio();
    setActivePassageId(null);
  };

  const handleRetryLoad = () => {
    clearCachedZhongkao150Bundle();
    setLoading(true);
    setErrorMsg(null);
    loadZhongkao150Bundle()
      .then((loaded) => {
        setBundle(loaded);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setErrorMsg(err instanceof Error ? err.message : '加载题库与答案失败，请稍后重试');
        setLoading(false);
      });
  };

  const handleSpeakPassage = (text: string) => {
    stopAudio();
    const runId = audioRunIdRef.current;
    const cleanText = text.replace(/_{2,}\s*\d+\s*_{1,}/g, ' blank ');
    setSpeechState('playing');
    setAudioNotice(null);
    const res = speakEnglishText(cleanText, ttsRate, undefined, {
      onEnd: () => {
        if (audioRunIdRef.current === runId) setSpeechState('idle');
      },
      onError: () => {
        if (audioRunIdRef.current === runId) setSpeechState('idle');
      },
    });
    if (!res.ok) {
      setSpeechState('idle');
      setAudioNotice(res.reason ?? '当前浏览器不支持语音朗读，请直接阅读英文原文。');
    }
  };

  const handleSpeakWord = (term: string) => {
    stopAudio();
    const runId = audioRunIdRef.current;
    setSpeechState('playing');
    const res = speakEnglishText(term, ttsRate, undefined, {
      onEnd: () => {
        if (audioRunIdRef.current === runId) setSpeechState('idle');
      },
      onError: () => {
        if (audioRunIdRef.current === runId) setSpeechState('idle');
      },
    });
    if (!res.ok) {
      setSpeechState('idle');
    }
  };

  const filteredPassages = useMemo(() => {
    if (!dataset) return [];
    const q = searchQuery.trim().toLowerCase();
    return dataset.passages.filter((p) => {
      if (partFilter !== 'all' && p.partId !== partFilter) return false;
      if (typeFilter !== 'all' && p.type !== typeFilter) return false;
      if (testFilter !== 'all' && p.testNumber !== testFilter) return false;
      if (statusFilter === 'done' && !completedSet.has(p.id)) return false;
      if (statusFilter === 'todo' && completedSet.has(p.id)) return false;
      if (q) {
        const haystack = [
          `test ${p.testNumber}`,
          `test${p.testNumber}`,
          p.slot,
          p.typeLabel,
          p.topicZh,
          p.themeCategory,
          p.genre,
          p.examOrigin ?? '',
          ...p.questionSkillTags,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [dataset, partFilter, typeFilter, testFilter, statusFilter, searchQuery, completedSet]);

  const totalPages = Math.max(1, Math.ceil(filteredPassages.length / PAGE_SIZE));
  const pagedPassages = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredPassages.slice(start, start + PAGE_SIZE);
  }, [filteredPassages, page]);

  const activeParagraphs = useMemo<string[]>(() => {
    if (!activePassage) return [];
    return extractPassageParagraphTexts(activePassage);
  }, [activePassage]);

  const activeTranslations = activePassage ? translationMap[activePassage.id] : undefined;

  const activeReferenceSentenceTranslations = useMemo(() => {
    if (!activePassage) return [];
    return activePassage.sentenceNotes
      .filter((sn) => Boolean(sn.translation && sn.translation.trim()))
      .map((sn) => ({
        original: sn.original,
        translation: (sn.translation ?? '').trim(),
      }));
  }, [activePassage]);

  const fetchPassageParagraphTranslations = async (passage: Zhongkao150Passage) => {
    const paragraphs = extractPassageParagraphTexts(passage);
    if (paragraphs.length === 0) return;

    const reqId = translationReqIdRef.current + 1;
    translationReqIdRef.current = reqId;
    const targetPassageId = passage.id;

    setTranslationLoading(true);
    setTranslationError(null);

    try {
      const resp = await fetch('/api/zhongkao150/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passageId: targetPassageId,
          title: passage.topicZh,
          passageType: passage.typeLabel,
          paragraphs,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        translations?: string[];
        error?: string;
      };
      if (translationReqIdRef.current !== reqId) return;

      if (!resp.ok || !Array.isArray(data.translations)) {
        throw new Error(data.error || `参考译文加载失败（HTTP ${resp.status}）`);
      }

      const aligned = alignParagraphTranslations(paragraphs, data.translations);
      if (aligned.every((line) => !line.trim())) {
        throw new Error('未能获取有效参考译文，请稍后重试。');
      }

      setTranslationMap((prev) => ({ ...prev, [targetPassageId]: aligned }));
      delete userToggledHideRef.current[targetPassageId];
      setShowTranslation(true);
      await saveCachedPassageTranslationAsync(targetPassageId, aligned);
    } catch (err: unknown) {
      if (translationReqIdRef.current !== reqId) return;
      setTranslationError(
        err instanceof Error ? err.message : '参考译文生成失败，请稍后重试。',
      );
    } finally {
      if (translationReqIdRef.current === reqId) {
        setTranslationLoading(false);
      }
    }
  };

  const handleToggleTranslation = () => {
    if (!activePassage) return;

    if (showTranslation) {
      translationReqIdRef.current += 1;
      userToggledHideRef.current[activePassage.id] = true;
      setTranslationLoading(false);
      setShowTranslation(false);
      return;
    }

    userToggledHideRef.current[activePassage.id] = false;
    setShowTranslation(true);
    setTranslationError(null);

    const paragraphs = extractPassageParagraphTexts(activePassage);
    if (paragraphs.length === 0) return;

    const existing = isValidTranslationList(translationMap[activePassage.id], paragraphs.length)
      ? translationMap[activePassage.id]
      : loadCachedPassageTranslation(activePassage.id, paragraphs.length);

    if (existing) {
      if (!isValidTranslationList(translationMap[activePassage.id], paragraphs.length)) {
        setTranslationMap((prev) => ({ ...prev, [activePassage.id]: existing }));
      }
      return;
    }

    // If neither workbook summary nor sentence notes exist, automatically request paragraph translation
    if (!activeAnswerKey?.summaryZh && activeReferenceSentenceTranslations.length === 0) {
      void fetchPassageParagraphTranslations(activePassage);
    }
  };

  const handleRetryTranslation = () => {
    if (!activePassage || translationLoading) return;
    userToggledHideRef.current[activePassage.id] = false;
    setShowTranslation(true);
    void fetchPassageParagraphTranslations(activePassage);
  };

  const activeContextQuestion = useMemo<QuizQuestion | null>(() => {
    if (!activePassage) return null;

    const metaParts = [
      activePassage.themeCategory,
      activePassage.genre,
      activePassage.wordCount > 0 ? `${activePassage.wordCount} 词` : '',
      `建议 ${activePassage.suggestedMinutes} 分钟`,
      activePassage.examOrigin ?? '',
    ].filter(Boolean);

    const difficulty: 1 | 2 | 3 =
      activePassage.difficultyStars <= 2
        ? 1
        : activePassage.difficultyStars >= 4
          ? 3
          : 2;

    return {
      id: activePassage.id,
      module: 'reading',
      type: 'single_choice',
      difficulty,
      source: activePassage.examOrigin ? '中考真题' : '教师补充',
      knowledgeId: activePassage.id,
      knowledgeLabel: `${activePassage.themeCategory} · ${activePassage.typeLabel}`,
      prompt: activePassage.topicZh,
      correctAnswer: '',
      explanationZh: '',
      points: activePassage.questions.length,
      context: {
        readingTitle: `TEST ${activePassage.testNumber} · ${activePassage.slot} ${activePassage.typeLabel} · ${activePassage.topicZh}`,
        readingMeta: metaParts.join(' · '),
        readingSentences: activeParagraphs.map((text, idx) => ({
          id: `${activePassage.id}-p-${idx + 1}`,
          en: text,
          zh: activeTranslations?.[idx] || undefined,
        })),
      },
    };
  }, [activePassage, activeParagraphs, activeTranslations]);

  // Loading state
  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
        <div className="text-sm font-semibold text-slate-900">
          正在加载《2027 中考英语完形填空与阅读理解 150 篇》试题与答案解析...
        </div>
        <div className="text-xs text-slate-500">
          正在解析全部 25 套 TEST、150 篇语篇、官方参考答案与详细解析，请稍候。
        </div>
      </div>
    );
  }

  // Error state
  if (errorMsg || !dataset) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <div className="text-base font-semibold text-slate-900">题库加载失败</div>
        <p className="text-sm text-slate-600">{errorMsg ?? '未能读取本地题库文件'}</p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleRetryLoad}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            重新加载
          </button>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            返回练习大厅
          </button>
        </div>
      </div>
    );
  }

  // Interactive Passage Practice View
  if (activePassage) {
    const activeIndexInAll = dataset.passages.findIndex((p) => p.id === activePassage.id);
    const prevPassage = activeIndexInAll > 0 ? dataset.passages[activeIndexInAll - 1] : null;
    const nextPassage =
      activeIndexInAll >= 0 && activeIndexInAll < dataset.passages.length - 1
        ? dataset.passages[activeIndexInAll + 1]
        : null;

    const answeredCount = activePassage.questions.filter((q) => {
      const val = answers[q.number];
      return Boolean(val && val.trim());
    }).length;

    const handleSelectChoice = (qNum: number, key: string) => {
      const next = { ...answers, [qNum]: key };
      setAnswers(next);
      if (activePassage.type === 'cloze') {
        const nextUnanswered = activePassage.questions.find(
          (q) => q.number > qNum && !next[q.number],
        );
        if (nextUnanswered) {
          setActiveBlankNum(nextUnanswered.number);
        }
      }
    };

    const gradeReport: Zhongkao150GradeReport | null = submitted
      ? gradeZhongkao150Passage(activePassage, activeAnswerKey, answers)
      : null;

    const gradeByNumber = new Map<number, Zhongkao150GradeItem>();
    if (gradeReport) {
      for (const item of gradeReport.items) {
        gradeByNumber.set(item.number, item);
      }
    }

    const handleSubmitPassage = () => {
      const report = gradeZhongkao150Passage(activePassage, activeAnswerKey, answers);
      const updatedCompleted = progress.completedIds.includes(activePassage.id)
        ? progress.completedIds
        : [...progress.completedIds, activePassage.id];
      const updatedState: SavedProgressState = {
        completedIds: updatedCompleted,
        savedAnswers: {
          ...progress.savedAnswers,
          [activePassage.id]: answers,
        },
        gradeScores: {
          ...progress.gradeScores,
          [activePassage.id]: {
            correct: report.correctCount,
            gradable: report.gradableCount,
            selfCheck: report.selfCheckCount,
            accuracyPct: report.accuracyPct,
          },
        },
      };
      setProgress(updatedState);
      saveProgressToStorage(updatedState);
      setSubmitted(true);
      setReviewFilter('all');
      setShowVocabNotes(true);
      const mins = Math.max(1, Math.round(elapsedSec / 60));
      const scoreSuffix =
        report.gradableCount > 0
          ? `，正确 ${report.correctCount}/${report.gradableCount}（${report.accuracyPct}%）`
          : '';
      onLogStudy?.(
        `2027中考150篇：TEST ${activePassage.testNumber} ${activePassage.slot} ${activePassage.typeLabel}（${activePassage.topicZh}${scoreSuffix}）`,
        mins,
      );
    };

    const handleResetPassage = () => {
      setAnswers({});
      setSubmitted(false);
      setReviewFilter('all');
      setElapsedSec(0);
      setActiveBlankNum(activePassage.questions[0]?.number ?? 1);
    };

    const tableBlocks = activePassage.blocks.filter((b) => b.kind === 'table');

    // Render Cloze inline passage with interactive blank buttons
    const renderClozeParagraph = (paragraph: string, pIdx: number) => {
      const parts = paragraph.split(/(_{2,}\s*\d+\s*_{1,})/g);
      return (
        <p key={`cloze-p-${pIdx}`} className="text-sm sm:text-[15px] leading-8 text-slate-900">
          {parts.map((part, idx) => {
            const m = part.match(/^_{2,}\s*(\d+)\s*_{1,}$/);
            if (!m) return <React.Fragment key={idx}>{part}</React.Fragment>;
            const num = parseInt(m[1], 10);
            const chosenKey = answers[num];
            const qObj = activePassage.questions.find((q) => q.number === num);
            const chosenOpt = qObj?.options.find((o) => o.key === chosenKey);
            const isActive = activeBlankNum === num;
            const gItem = gradeByNumber.get(num);
            const officialOpt = gItem
              ? qObj?.options.find((o) => o.key.toUpperCase() === gItem.officialAnswer.toUpperCase())
              : undefined;

            let btnStyle =
              'border-slate-300 bg-white text-slate-600 hover:border-blue-400';
            if (submitted && gItem) {
              if (gItem.status === 'correct') {
                btnStyle = isActive
                  ? 'border-emerald-600 bg-emerald-100 text-emerald-950 ring-1 ring-emerald-500'
                  : 'border-emerald-400 bg-emerald-50 text-emerald-900';
              } else {
                btnStyle = isActive
                  ? 'border-red-600 bg-red-100 text-red-950 ring-1 ring-red-500'
                  : 'border-red-300 bg-red-50 text-red-900';
              }
            } else if (isActive) {
              btnStyle = 'border-blue-600 bg-blue-50 text-blue-800';
            } else if (chosenOpt) {
              btnStyle = 'border-emerald-300 bg-emerald-50 text-emerald-900';
            }

            return (
              <button
                key={`blank-${num}-${idx}`}
                type="button"
                onClick={() => setActiveBlankNum(num)}
                className={`inline-flex items-baseline gap-1 mx-1 px-2 py-0.5 rounded-md border text-xs sm:text-sm font-medium transition-colors align-baseline ${btnStyle}`}
              >
                <span className="font-mono tabular-nums text-[11px]">{num}.</span>
                <span>
                  {chosenOpt ? `${chosenOpt.key} ${chosenOpt.text}` : '_____'}
                </span>
                {submitted && gItem?.status === 'correct' && (
                  <span className="text-emerald-700 font-semibold" aria-label="正确">
                    ✓
                  </span>
                )}
                {submitted && gItem && gItem.status !== 'correct' && (
                  <span className="text-red-700 font-semibold" aria-label="错误">
                    ✗{officialOpt ? `→${officialOpt.key}` : ''}
                  </span>
                )}
              </button>
            );
          })}
        </p>
      );
    };

    const renderClozeParagraphWithTranslation = (
      paragraph: string,
      blockIdx: number,
      paraIdx: number,
    ) => {
      const zhText = showTranslation ? activeTranslations?.[paraIdx] : undefined;
      return (
        <div key={`cloze-wrap-${blockIdx}`} className="space-y-1.5">
          {renderClozeParagraph(paragraph, blockIdx)}
          {zhText && (
            <p
              data-testid={`zk150-translation-p-${paraIdx}`}
              className="text-xs sm:text-[13px] text-slate-600 pl-3 border-l border-slate-300 leading-relaxed"
            >
              {zhText}
            </p>
          )}
        </div>
      );
    };

    // Render Short-Fill inline passage with clickable highlighted blanks
    const renderShortFillParagraph = (paragraph: string, pIdx: number) => {
      const parts = paragraph.split(/([a-zA-Z]?_{2,}\s*\d+\s*_{1,})/g);
      return (
        <p key={`fill-p-${pIdx}`} className="text-sm sm:text-[15px] leading-8 text-slate-900">
          {parts.map((part, idx) => {
            const m = part.match(/^([a-zA-Z])?_{2,}\s*(\d+)\s*_{1,}$/);
            if (!m) return <React.Fragment key={idx}>{part}</React.Fragment>;
            const firstLetter = m[1] ?? '';
            const num = parseInt(m[2], 10);
            const typedVal = answers[num]?.trim();
            const gItem = gradeByNumber.get(num);

            let btnStyle =
              'border-slate-300 bg-white text-slate-700 hover:border-blue-400';
            if (submitted && gItem) {
              if (gItem.status === 'correct') {
                btnStyle =
                  activeBlankNum === num
                    ? 'border-emerald-600 bg-emerald-100 text-emerald-950'
                    : 'border-emerald-400 bg-emerald-50 text-emerald-900';
              } else {
                btnStyle =
                  activeBlankNum === num
                    ? 'border-red-600 bg-red-100 text-red-950'
                    : 'border-red-300 bg-red-50 text-red-900';
              }
            } else if (activeBlankNum === num) {
              btnStyle = 'border-blue-600 bg-blue-50 text-blue-800';
            } else if (typedVal) {
              btnStyle = 'border-emerald-300 bg-emerald-50 text-emerald-900';
            }

            return (
              <button
                key={`sf-blank-${num}-${idx}`}
                type="button"
                onClick={() => {
                  setActiveBlankNum(num);
                  blankInputRefs.current[num]?.focus();
                }}
                className={`inline-flex items-baseline gap-1 mx-0.5 px-2 py-0.5 rounded-md border text-xs sm:text-sm font-medium transition-colors ${btnStyle}`}
              >
                <span className="font-mono tabular-nums text-[11px]">({num})</span>
                <span>{typedVal ? typedVal : `${firstLetter}____`}</span>
                {submitted && gItem?.status === 'correct' && (
                  <span className="text-emerald-700 font-semibold" aria-label="正确">
                    ✓
                  </span>
                )}
                {submitted && gItem && gItem.status !== 'correct' && (
                  <span className="text-red-700 font-semibold" aria-label="错误">
                    ✗{gItem.officialAnswer ? `→${gItem.officialAnswer}` : ''}
                  </span>
                )}
              </button>
            );
          })}
        </p>
      );
    };

    const renderShortFillParagraphWithTranslation = (
      paragraph: string,
      blockIdx: number,
      paraIdx: number,
    ) => {
      const zhText = showTranslation ? activeTranslations?.[paraIdx] : undefined;
      return (
        <div key={`sf-wrap-${blockIdx}`} className="space-y-1.5">
          {renderShortFillParagraph(paragraph, blockIdx)}
          {zhText && (
            <p
              data-testid={`zk150-translation-p-${paraIdx}`}
              className="text-xs sm:text-[13px] text-slate-600 pl-3 border-l border-slate-300 leading-relaxed"
            >
              {zhText}
            </p>
          )}
        </div>
      );
    };

    const usedSharedLetters = new Set(
      Object.values(answers)
        .map((v) => v.trim().toUpperCase())
        .filter((v) => /^[A-G]$/.test(v)),
    );

    const usedBankWords = new Set(
      Object.values(answers)
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean),
    );

    const activeClozeQuestion =
      activePassage.type === 'cloze'
        ? activePassage.questions.find((q) => q.number === activeBlankNum) ??
          activePassage.questions[0]
        : null;

    return (
      <div className="space-y-6" data-testid="zhongkao150-practice-view">
        {/* Top Passage Header Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{activePassage.partLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                TEST {activePassage.testNumber} · {activePassage.slot} {activePassage.typeLabel}
              </span>
              {activePassage.examOrigin && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-700 font-medium">{activePassage.examOrigin}</span>
                </>
              )}
              {activePassage.answerPageRef && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>参考答案：{activePassage.answerPageRef}</span>
                </>
              )}
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
              {activePassage.topicZh}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span>{activePassage.themeCategory}</span>
              <span aria-hidden="true">·</span>
              <span>{activePassage.genre}</span>
              {activePassage.wordCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{activePassage.wordCount} 词</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                难度{' '}
                <span className="text-amber-600 tracking-wide">
                  {formatStars(activePassage.difficultyStars)}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>建议 {activePassage.suggestedMinutes} 分钟</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-xs font-mono tabular-nums text-slate-600 inline-flex items-center gap-1.5 mr-1">
              <Clock className="w-4 h-4 text-slate-400" />
              <span>用时 {formatTimer(elapsedSec)}</span>
            </span>
            <button
              type="button"
              disabled={!prevPassage}
              onClick={() => prevPassage && openPassage(prevPassage)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>上一篇</span>
            </button>
            <button
              type="button"
              disabled={!nextPassage}
              onClick={() => nextPassage && openPassage(nextPassage)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>下一篇</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClosePassage}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              返回 150 篇目录
            </button>
          </div>
        </div>

        {/* Two-Zone Educational Layout: Passage Stage (Left) + Interactive Questions (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Zone: Reading / Cloze / Short-Fill Passage Stage */}
          <div className="lg:col-span-7 space-y-4">
            {/* B/C/D Reading & E Task-based Reading use unified ContextContent */}
            {(activePassage.type === 'reading' || activePassage.type === 'task_reading') &&
              activeContextQuestion && (
                <>
                  <ContextContent
                    question={activeContextQuestion}
                    ttsRate={ttsRate}
                    readingSpeakLabel="朗读全文"
                    alwaysShowTranslationButton
                    showTranslationOverride={showTranslation}
                    onToggleTranslation={handleToggleTranslation}
                    onRetryTranslation={handleRetryTranslation}
                    hasParagraphTranslation={Boolean(
                      activeTranslations && activeTranslations.some((t) => t.trim().length > 0),
                    )}
                    translationLoading={translationLoading}
                    translationError={translationError}
                    referenceSummaryZh={activeAnswerKey?.summaryZh}
                    referenceSentenceTranslations={activeReferenceSentenceTranslations}
                  />
                  {tableBlocks.length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                      <div className="text-xs font-semibold text-slate-700">
                        语篇配套信息表
                      </div>
                      {tableBlocks.map((tb, idx) => renderStructuredTable(tb, idx))}
                    </div>
                  )}
                </>
              )}

            {/* A Cloze Interactive Passage Stage */}
            {activePassage.type === 'cloze' && (
              <div
                data-testid="zhongkao150-cloze-passage"
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>完形填空语篇（点击文中空格即可切换选项）</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {speechState === 'idle' ? (
                      <button
                        type="button"
                        data-testid="zk150-audio-play-btn"
                        onClick={() => handleSpeakPassage(activePassage.paragraphs.join(' '))}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>朗读全文</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid="zk150-audio-pause-btn"
                          onClick={handleTogglePauseAudio}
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
                          data-testid="zk150-audio-stop-btn"
                          onClick={stopAudio}
                          className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>停止朗读</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      data-testid="zk150-toggle-translation"
                      onClick={handleToggleTranslation}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {translationLoading && showTranslation ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Languages className="w-3.5 h-3.5" />
                      )}
                      <span>{formatTranslationToggleLabel(showTranslation, false)}</span>
                    </button>
                  </div>
                </div>

                {showTranslation && translationLoading && (
                  <div className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>正在生成本篇逐段参考译文，请稍候...</span>
                  </div>
                )}

                {showTranslation &&
                  hasSavedPassageTranslation(activeTranslations) &&
                  !translationLoading && (
                    <div
                      data-testid="zk150-saved-translation-banner"
                      className="text-xs text-emerald-800 bg-emerald-50/80 border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>已保存逐段精译 · 下次打开将自动显示，无需重新生成</span>
                      </span>
                      <button
                        type="button"
                        data-testid="zk150-regenerate-paragraph-zh"
                        onClick={handleRetryTranslation}
                        className="text-slate-600 hover:text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                      >
                        重新生成译文
                      </button>
                    </div>
                  )}

                {showTranslation &&
                  (activeAnswerKey?.summaryZh || activeReferenceSentenceTranslations.length > 0) && (
                    <div
                      data-testid="zk150-reference-zh"
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs leading-relaxed"
                    >
                      {activeAnswerKey?.summaryZh && (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">参考译文导读（语篇解读）</span>
                            {!hasSavedPassageTranslation(activeTranslations) &&
                              !translationLoading && (
                                <button
                                  type="button"
                                  data-testid="zk150-generate-paragraph-zh"
                                  onClick={handleRetryTranslation}
                                  className="text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                                >
                                  生成逐段精译
                                </button>
                              )}
                          </div>
                          <p className="text-slate-700">{activeAnswerKey.summaryZh}</p>
                        </div>
                      )}
                      {!activeAnswerKey?.summaryZh &&
                        !hasSavedPassageTranslation(activeTranslations) &&
                        !translationLoading && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">逐段精译</span>
                            <button
                              type="button"
                              data-testid="zk150-generate-paragraph-zh"
                              onClick={handleRetryTranslation}
                              className="text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                            >
                              生成逐段精译
                            </button>
                          </div>
                        )}
                      {activeReferenceSentenceTranslations.length > 0 && (
                        <div className="space-y-1.5 pt-1.5 border-t border-slate-200/80">
                          <div className="font-semibold text-slate-800">重点长难句参考译文</div>
                          {activeReferenceSentenceTranslations.map((item, idx) => (
                            <div key={`cloze-ref-sn-${idx}`} className="space-y-0.5 text-slate-700">
                              <div className="text-slate-500">{item.original}</div>
                              <div>{item.translation}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                {showTranslation && translationError && (
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <span>AI 逐段精译暂不可用：{translationError}</span>
                    <button
                      type="button"
                      onClick={handleRetryTranslation}
                      className="text-blue-700 font-medium hover:underline whitespace-nowrap shrink-0"
                    >
                      重试
                    </button>
                  </div>
                )}

                <div className="space-y-3.5">
                  {(() => {
                    let paraCounter = 0;
                    return activePassage.blocks.map((block, idx) => {
                      if (block.kind === 'table') {
                        return renderStructuredTable(block, idx);
                      }
                      const pIdx = paraCounter;
                      if (block.text?.trim()) {
                        paraCounter += 1;
                      }
                      return renderClozeParagraphWithTranslation(block.text ?? '', idx, pIdx);
                    });
                  })()}
                </div>

                {audioNotice && (
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    {audioNotice}
                  </div>
                )}
              </div>
            )}

            {/* F Short-Fill Interactive Passage Stage */}
            {activePassage.type === 'short_fill' && (
              <div
                data-testid="zhongkao150-shortfill-passage"
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>短文填空语篇（点击文中题号快速定位输入框）</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {speechState === 'idle' ? (
                      <button
                        type="button"
                        data-testid="zk150-audio-play-btn"
                        onClick={() => handleSpeakPassage(activePassage.paragraphs.join(' '))}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>朗读全文</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid="zk150-audio-pause-btn"
                          onClick={handleTogglePauseAudio}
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
                          data-testid="zk150-audio-stop-btn"
                          onClick={stopAudio}
                          className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>停止朗读</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      data-testid="zk150-toggle-translation"
                      onClick={handleToggleTranslation}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {translationLoading && showTranslation ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Languages className="w-3.5 h-3.5" />
                      )}
                      <span>{formatTranslationToggleLabel(showTranslation, false)}</span>
                    </button>
                  </div>
                </div>

                {showTranslation && translationLoading && (
                  <div className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>正在生成本篇逐段参考译文，请稍候...</span>
                  </div>
                )}

                {showTranslation &&
                  hasSavedPassageTranslation(activeTranslations) &&
                  !translationLoading && (
                    <div
                      data-testid="zk150-saved-translation-banner"
                      className="text-xs text-emerald-800 bg-emerald-50/80 border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>已保存逐段精译 · 下次打开将自动显示，无需重新生成</span>
                      </span>
                      <button
                        type="button"
                        data-testid="zk150-regenerate-paragraph-zh"
                        onClick={handleRetryTranslation}
                        className="text-slate-600 hover:text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                      >
                        重新生成译文
                      </button>
                    </div>
                  )}

                {showTranslation &&
                  (activeAnswerKey?.summaryZh || activeReferenceSentenceTranslations.length > 0) && (
                    <div
                      data-testid="zk150-reference-zh"
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs leading-relaxed"
                    >
                      {activeAnswerKey?.summaryZh && (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">参考译文导读（语篇解读）</span>
                            {!hasSavedPassageTranslation(activeTranslations) &&
                              !translationLoading && (
                                <button
                                  type="button"
                                  data-testid="zk150-generate-paragraph-zh"
                                  onClick={handleRetryTranslation}
                                  className="text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                                >
                                  生成逐段精译
                                </button>
                              )}
                          </div>
                          <p className="text-slate-700">{activeAnswerKey.summaryZh}</p>
                        </div>
                      )}
                      {!activeAnswerKey?.summaryZh &&
                        !hasSavedPassageTranslation(activeTranslations) &&
                        !translationLoading && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">逐段精译</span>
                            <button
                              type="button"
                              data-testid="zk150-generate-paragraph-zh"
                              onClick={handleRetryTranslation}
                              className="text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                            >
                              生成逐段精译
                            </button>
                          </div>
                        )}
                      {activeReferenceSentenceTranslations.length > 0 && (
                        <div className="space-y-1.5 pt-1.5 border-t border-slate-200/80">
                          <div className="font-semibold text-slate-800">重点长难句参考译文</div>
                          {activeReferenceSentenceTranslations.map((item, idx) => (
                            <div key={`sf-ref-sn-${idx}`} className="space-y-0.5 text-slate-700">
                              <div className="text-slate-500">{item.original}</div>
                              <div>{item.translation}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                {showTranslation && translationError && (
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <span>AI 逐段精译暂不可用：{translationError}</span>
                    <button
                      type="button"
                      onClick={handleRetryTranslation}
                      className="text-blue-700 font-medium hover:underline whitespace-nowrap shrink-0"
                    >
                      重试
                    </button>
                  </div>
                )}

                {activePassage.wordBank && activePassage.wordBank.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">方框备选词</div>
                    <div className="flex flex-wrap gap-2">
                      {activePassage.wordBank.map((word) => {
                        const isUsed = usedBankWords.has(word.toLowerCase());
                        return (
                          <span
                            key={word}
                            className={`px-2.5 py-1 rounded-md border text-xs sm:text-sm font-medium ${
                              isUsed
                                ? 'border-slate-200 bg-slate-100 text-slate-400 line-through'
                                : 'border-slate-200 bg-white text-slate-800'
                            }`}
                          >
                            {word}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-3.5">
                  {(() => {
                    let paraCounter = 0;
                    return activePassage.blocks.map((block, idx) => {
                      if (block.kind === 'table') {
                        return renderStructuredTable(block, idx);
                      }
                      const pIdx = paraCounter;
                      if (block.text?.trim()) {
                        paraCounter += 1;
                      }
                      return renderShortFillParagraphWithTranslation(block.text ?? '', idx, pIdx);
                    });
                  })()}
                </div>

                {audioNotice && (
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    {audioNotice}
                  </div>
                )}
              </div>
            )}

            {/* Post-Submit Auto-Graded Report + 语篇解读 + 答案详析 */}
            {submitted && gradeReport && (() => {
              const wrongOrUnansweredCount = gradeReport.wrongCount + gradeReport.unansweredCount;
              const visibleItems =
                reviewFilter === 'wrong'
                  ? gradeReport.items.filter(
                      (it) => it.status === 'wrong' || it.status === 'unanswered',
                    )
                  : gradeReport.items;

              return (
                <div
                  data-testid="zhongkao150-submit-summary"
                  className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
                >
                  {/* Score Summary Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div className="space-y-1">
                      <div className="text-xs text-slate-500">
                        自动批改报告 · TEST {activePassage.testNumber} {activePassage.slot}{' '}
                        {activePassage.typeLabel}
                      </div>
                      {gradeReport.gradableCount > 0 ? (
                        <div className="flex flex-wrap items-baseline gap-3">
                          <span
                            data-testid="zhongkao150-score-headline"
                            className={`font-display text-2xl font-bold font-mono tabular-nums ${
                              gradeReport.accuracyPct >= 80
                                ? 'text-emerald-700'
                                : gradeReport.accuracyPct >= 60
                                  ? 'text-blue-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            正确 {gradeReport.correctCount} / {gradeReport.gradableCount} 题
                          </span>
                          <span className="text-sm font-medium text-slate-700 tabular-nums">
                            正确率 {gradeReport.accuracyPct}%
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            · 用时 {formatTimer(elapsedSec)}
                            {gradeReport.selfCheckCount > 0
                              ? ` · 另含 ${gradeReport.selfCheckCount} 题开放问答核对`
                              : ''}
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-baseline gap-2.5">
                          <span
                            data-testid="zhongkao150-score-headline"
                            className="font-display text-xl font-bold text-blue-700"
                          >
                            已完成提交 · 共 {gradeReport.totalCount} 题参考答案核对
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            · 已作答 {answeredCount} / {gradeReport.totalCount} 题 · 用时{' '}
                            {formatTimer(elapsedSec)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleResetPassage}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>重新作答</span>
                      </button>
                      {nextPassage && (
                        <button
                          type="button"
                          onClick={() => openPassage(nextPassage)}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>
                            下一篇（TEST {nextPassage.testNumber} {nextPassage.slot}）
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 语篇解读 */}
                  {activeAnswerKey?.summaryZh && (
                    <div
                      data-testid="zhongkao150-passage-summary"
                      className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>语篇解读</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {activeAnswerKey.summaryZh}
                      </p>
                    </div>
                  )}

                  {/* 答案详析 Header + Filter Toggle */}
                  <div className="space-y-3" data-testid="zhongkao150-explanations-panel">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        答案详析（共 {gradeReport.items.length} 题）
                      </h3>
                      {wrongOrUnansweredCount > 0 && (
                        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                          <button
                            type="button"
                            data-testid="zk150-filter-all-explanations"
                            onClick={() => setReviewFilter('all')}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              reviewFilter === 'all'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            全部解析 ({gradeReport.items.length})
                          </button>
                          <button
                            type="button"
                            data-testid="zk150-filter-wrong-explanations"
                            onClick={() => setReviewFilter('wrong')}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              reviewFilter === 'wrong'
                                ? 'bg-white text-red-700 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            仅看错题 ({wrongOrUnansweredCount})
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {visibleItems.map((item) => {
                        const qObj = activePassage.questions.find(
                          (q) => q.number === item.number,
                        );
                        const officialOptText =
                          qObj?.answerMode === 'choice'
                            ? qObj.options.find(
                                (o) => o.key.toUpperCase() === item.officialAnswer.toUpperCase(),
                              )?.text
                            : undefined;
                        const userOptText =
                          qObj?.answerMode === 'choice' && item.userAnswer
                            ? qObj.options.find(
                                (o) => o.key.toUpperCase() === item.userAnswer.toUpperCase(),
                              )?.text
                            : undefined;

                        return (
                          <div
                            key={`explain-item-${item.number}`}
                            data-testid={`zk150-explain-${item.number}`}
                            className={`rounded-lg border p-3.5 space-y-2 text-xs sm:text-sm ${
                              item.status === 'correct'
                                ? 'border-emerald-200 bg-emerald-50/40'
                                : item.status === 'self_check'
                                  ? 'border-blue-200 bg-blue-50/30'
                                  : 'border-red-200 bg-red-50/40'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono tabular-nums font-semibold text-slate-900">
                                第 {item.number} 题
                              </span>
                              {item.status === 'correct' && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>正确</span>
                                </span>
                              )}
                              {item.status === 'wrong' && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>错误</span>
                                </span>
                              )}
                              {item.status === 'unanswered' && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>未作答</span>
                                </span>
                              )}
                              {item.status === 'self_check' && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
                                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                  <span>参考核对</span>
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs">
                              <span className="text-slate-600">
                                你的答案：
                                <strong className="text-slate-900">
                                  {item.userAnswer
                                    ? userOptText
                                      ? `${item.userAnswer}. ${userOptText}`
                                      : item.userAnswer
                                    : '（未作答）'}
                                </strong>
                              </span>
                              <span className="text-slate-600">
                                参考答案：
                                <strong className="text-emerald-800">
                                  {item.officialAnswer
                                    ? officialOptText
                                      ? `${item.officialAnswer}. ${officialOptText}`
                                      : item.officialAnswer
                                    : '见下方详析'}
                                </strong>
                              </span>
                            </div>

                            {item.explanationZh && (
                              <p className="text-xs text-slate-700 leading-relaxed pt-1 border-t border-slate-200/60">
                                {item.explanationZh}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Vocab & Long-Sentence Notes Panel (词句积累) */}
            {(activePassage.vocabNotes.length > 0 || activePassage.sentenceNotes.length > 0) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">本篇词句积累</h3>
                    <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      核心词汇短语 {activePassage.vocabNotes.length} 条
                      {activePassage.sentenceNotes.length > 0
                        ? ` · 长难句解析 ${activePassage.sentenceNotes.length} 句`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="zhongkao150-toggle-vocab"
                    onClick={() => setShowVocabNotes((v) => !v)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {showVocabNotes ? '收起词句积累' : '展开词句积累'}
                  </button>
                </div>

                {showVocabNotes && (
                  <div className="space-y-4 pt-2 border-t border-slate-100" data-testid="zhongkao150-vocab-panel">
                    {activePassage.vocabNotes.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-700">词汇短语</div>
                        <ul className="divide-y divide-slate-100">
                          {activePassage.vocabNotes.map((item, idx) => (
                            <li
                              key={`${item.term}-${idx}`}
                              className="py-2.5 flex items-start justify-between gap-3 text-xs sm:text-sm"
                            >
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-baseline gap-2">
                                  <span className="font-semibold text-slate-900">{item.term}</span>
                                  {item.phonetic && (
                                    <span className="font-mono text-xs text-slate-500">
                                      {item.phonetic}
                                    </span>
                                  )}
                                </div>
                                {item.detail && (
                                  <div className="text-slate-600 leading-relaxed">{item.detail}</div>
                                )}
                              </div>
                              <button
                                type="button"
                                aria-label={`朗读 ${item.term}`}
                                onClick={() => handleSpeakWord(item.term)}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-md shrink-0"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activePassage.sentenceNotes.length > 0 && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-100">
                        <div className="text-xs font-semibold text-slate-700">长难句分析</div>
                        {activePassage.sentenceNotes.map((sn, idx) => (
                          <div
                            key={`sn-${idx}`}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs sm:text-sm"
                          >
                            <div className="text-slate-900 font-medium leading-relaxed">
                              原句：{sn.original}
                            </div>
                            {sn.translation && (
                              <div className="text-slate-700">译文：{sn.translation}</div>
                            )}
                            {sn.analysis && (
                              <div className="text-slate-600 leading-relaxed">
                                分析：{sn.analysis}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Zone: Interactive Answering Deck */}
          <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    作答区 · {activePassage.typeLabel}
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    已作答 {answeredCount} / {activePassage.questions.length} 题
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetPassage}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
                >
                  清空重做
                </button>
              </div>

              {activePassage.instructionZh && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 leading-relaxed">
                  {activePassage.instructionZh}
                </p>
              )}

              {/* A. Cloze Answering Controls */}
              {activePassage.type === 'cloze' && activeClozeQuestion && (() => {
                const activeGrade = gradeByNumber.get(activeClozeQuestion.number);
                return (
                  <div className="space-y-4">
                    {/* Blank Number Grid */}
                    <div className="space-y-1.5">
                      <div className="text-xs text-slate-500">选择题号切换当前空格</div>
                      <div className="flex flex-wrap gap-1.5">
                        {activePassage.questions.map((q) => {
                          const isCur = q.number === activeClozeQuestion.number;
                          const isDone = Boolean(answers[q.number]);
                          const gItem = gradeByNumber.get(q.number);
                          let tileClass =
                            'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
                          if (submitted && gItem) {
                            if (gItem.status === 'correct') {
                              tileClass = isCur
                                ? 'border-emerald-600 bg-emerald-600 text-white font-semibold'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-800';
                            } else {
                              tileClass = isCur
                                ? 'border-red-600 bg-red-600 text-white font-semibold'
                                : 'border-red-300 bg-red-50 text-red-800';
                            }
                          } else if (isCur) {
                            tileClass = 'border-blue-600 bg-blue-600 text-white font-semibold';
                          } else if (isDone) {
                            tileClass = 'border-emerald-300 bg-emerald-50 text-emerald-800';
                          }
                          return (
                            <button
                              key={`cloze-nav-${q.number}`}
                              type="button"
                              onClick={() => setActiveBlankNum(q.number)}
                              className={`w-8 h-8 rounded-lg text-xs font-mono tabular-nums border transition-colors ${tileClass}`}
                            >
                              {q.number}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Active Blank Option Cards */}
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                        <span>第 {activeClozeQuestion.number} 空选项</span>
                        {submitted && activeGrade ? (
                          activeGrade.status === 'correct' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>回答正确</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-700">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>正确答案：{activeGrade.officialAnswer}</span>
                            </span>
                          )
                        ) : (
                          answers[activeClozeQuestion.number] && (
                            <span className="text-blue-700">
                              已选 {answers[activeClozeQuestion.number]}
                            </span>
                          )
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {activeClozeQuestion.options.map((opt) => {
                          const chosen = answers[activeClozeQuestion.number] === opt.key;
                          const isOfficial =
                            submitted &&
                            activeGrade?.officialAnswer.toUpperCase() === opt.key.toUpperCase();
                          const isWrongChosen = submitted && chosen && !isOfficial;

                          let optStyle =
                            'border-slate-200 bg-white text-slate-800 hover:bg-slate-50';
                          if (submitted) {
                            if (isOfficial) {
                              optStyle =
                                'border-emerald-500 bg-emerald-50 text-emerald-950 font-medium';
                            } else if (isWrongChosen) {
                              optStyle = 'border-red-400 bg-red-50 text-red-950 font-medium';
                            }
                          } else if (chosen) {
                            optStyle = 'border-blue-600 bg-blue-50 text-blue-950 font-medium';
                          }

                          return (
                            <button
                              key={`${activeClozeQuestion.number}-${opt.key}`}
                              type="button"
                              onClick={() =>
                                handleSelectChoice(activeClozeQuestion.number, opt.key)
                              }
                              className={`px-3.5 py-2.5 text-left text-sm rounded-lg border transition-colors flex items-center justify-between gap-2 ${optStyle}`}
                            >
                              <span className="flex items-baseline gap-2.5">
                                <span className="font-mono font-semibold text-xs shrink-0">
                                  {opt.key}.
                                </span>
                                <span>{opt.text}</span>
                              </span>
                              {isOfficial && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              )}
                              {isWrongChosen && (
                                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {submitted && activeGrade?.explanationZh && (
                        <div className="pt-2.5 border-t border-slate-200 text-xs text-slate-700 leading-relaxed">
                          <span className="font-semibold text-slate-900">详析：</span>
                          {activeGrade.explanationZh}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* B/C/D. Reading Comprehension Questions */}
              {activePassage.type === 'reading' && (
                <div className="space-y-4">
                  {activePassage.questions.map((q) => {
                    const gItem = gradeByNumber.get(q.number);
                    return (
                      <div
                        key={`rq-${q.number}`}
                        className="rounded-lg border border-slate-200 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-medium text-slate-900 leading-relaxed">
                            <span className="font-mono tabular-nums font-semibold mr-1.5">
                              {q.number}.
                            </span>
                            <span>{q.stem}</span>
                          </div>
                          {submitted && gItem && (
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
                                gItem.status === 'correct' ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {gItem.status === 'correct' ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>正确</span>
                                </>
                              ) : (
                                <>
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>答案 {gItem.officialAnswer}</span>
                                </>
                              )}
                            </span>
                          )}
                        </div>

                        {q.statements && q.statements.length > 0 && (
                          <div className="space-y-1 text-xs sm:text-sm text-slate-700 bg-slate-50 rounded-lg p-3">
                            {q.statements.map((st, idx) => (
                              <div key={`st-${idx}`}>{st}</div>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2">
                          {q.options.map((opt) => {
                            const chosen = answers[q.number] === opt.key;
                            const isOfficial =
                              submitted &&
                              gItem?.officialAnswer.toUpperCase() === opt.key.toUpperCase();
                            const isWrongChosen = submitted && chosen && !isOfficial;

                            let optStyle =
                              'border-slate-200 bg-white text-slate-800 hover:bg-slate-50';
                            if (submitted) {
                              if (isOfficial) {
                                optStyle =
                                  'border-emerald-500 bg-emerald-50 text-emerald-950 font-medium';
                              } else if (isWrongChosen) {
                                optStyle = 'border-red-400 bg-red-50 text-red-950 font-medium';
                              }
                            } else if (chosen) {
                              optStyle = 'border-blue-600 bg-blue-50 text-blue-950 font-medium';
                            }

                            return (
                              <button
                                key={`rq-${q.number}-${opt.key}`}
                                type="button"
                                onClick={() => handleSelectChoice(q.number, opt.key)}
                                className={`px-3.5 py-2.5 text-left text-xs sm:text-sm rounded-lg border transition-colors flex items-center justify-between gap-2 ${optStyle}`}
                              >
                                <span className="flex items-baseline gap-2">
                                  <span className="font-mono font-semibold text-xs shrink-0">
                                    {opt.key}.
                                  </span>
                                  <span className="leading-relaxed">{opt.text}</span>
                                </span>
                                {isOfficial && (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                )}
                                {isWrongChosen && (
                                  <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {submitted && gItem?.explanationZh && (
                          <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-700 leading-relaxed">
                            <span className="font-semibold text-slate-900">解析：</span>
                            {gItem.explanationZh}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* E. Task-Based Reading Questions */}
              {activePassage.type === 'task_reading' && (
                <div className="space-y-4">
                  {activePassage.sharedOptions && activePassage.sharedOptions.length > 0 && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                      <div className="text-xs font-semibold text-slate-800">方框备选句子</div>
                      <div className="space-y-1.5 text-xs sm:text-sm">
                        {activePassage.sharedOptions.map((opt) => {
                          const isUsed = usedSharedLetters.has(opt.key);
                          return (
                            <div
                              key={`shared-${opt.key}`}
                              className={`flex items-baseline gap-2 leading-relaxed ${
                                isUsed ? 'text-slate-400' : 'text-slate-800'
                              }`}
                            >
                              <span className="font-mono font-semibold shrink-0">{opt.key}.</span>
                              <span>{opt.text}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    {activePassage.questions.map((q) => {
                      const gItem = gradeByNumber.get(q.number);
                      return (
                        <div
                          key={`tq-${q.number}`}
                          className="rounded-lg border border-slate-200 p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs sm:text-sm font-medium text-slate-900 leading-relaxed">
                              <span className="font-mono tabular-nums font-semibold mr-1.5">
                                {q.number}.
                              </span>
                              <span>{q.stem}</span>
                            </div>
                            {submitted && gItem && (
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
                                  gItem.status === 'correct'
                                    ? 'text-emerald-700'
                                    : gItem.status === 'self_check'
                                      ? 'text-blue-700'
                                      : 'text-red-700'
                                }`}
                              >
                                {gItem.status === 'correct' ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>正确</span>
                                  </>
                                ) : gItem.status === 'self_check' ? (
                                  <>
                                    <BookOpen className="w-3.5 h-3.5" />
                                    <span>参考核对</span>
                                  </>
                                ) : (
                                  <>
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>错误</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>

                          {q.answerMode === 'choice' && q.options.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {q.options.map((opt) => {
                                const chosen = answers[q.number] === opt.key;
                                const isOfficial =
                                  submitted &&
                                  gItem?.officialAnswer.toUpperCase() === opt.key.toUpperCase();
                                const isWrongChosen = submitted && chosen && !isOfficial;

                                let btnClass =
                                  'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
                                if (submitted) {
                                  if (isOfficial) {
                                    btnClass = 'border-emerald-600 bg-emerald-600 text-white';
                                  } else if (isWrongChosen) {
                                    btnClass = 'border-red-500 bg-red-50 text-red-800';
                                  }
                                } else if (chosen) {
                                  btnClass = 'border-blue-600 bg-blue-600 text-white';
                                }

                                return (
                                  <button
                                    key={`tq-${q.number}-${opt.key}`}
                                    type="button"
                                    aria-label={`第 ${q.number} 空选择 ${opt.key}`}
                                    onClick={() => handleSelectChoice(q.number, opt.key)}
                                    className={`min-w-[40px] px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-colors ${btnClass}`}
                                  >
                                    {opt.key}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div>
                              <label htmlFor={`task-q-${q.number}`} className="sr-only">
                                第 {q.number} 题答案
                              </label>
                              <input
                                id={`task-q-${q.number}`}
                                type="text"
                                value={answers[q.number] ?? ''}
                                onChange={(e) =>
                                  setAnswers((prev) => ({
                                    ...prev,
                                    [q.number]: e.target.value,
                                  }))
                                }
                                placeholder="请输入你的回答..."
                                className={`w-full border rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none ${
                                  submitted && gItem
                                    ? gItem.status === 'correct'
                                      ? 'border-emerald-400 bg-emerald-50/40'
                                      : gItem.status === 'self_check'
                                        ? 'border-blue-300 bg-blue-50/20'
                                        : 'border-red-400 bg-red-50/40'
                                    : 'border-slate-200 focus:border-blue-500'
                                }`}
                              />
                            </div>
                          )}

                          {submitted && gItem && (
                            <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                              {gItem.officialAnswer && (
                                <div className="text-slate-700">
                                  参考答案：
                                  <strong className="text-emerald-800">
                                    {gItem.officialAnswer}
                                  </strong>
                                </div>
                              )}
                              {gItem.explanationZh && (
                                <div className="text-slate-600 leading-relaxed">
                                  {gItem.explanationZh}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* F. Short-Fill Blank Inputs */}
              {activePassage.type === 'short_fill' && (
                <div className="space-y-2.5">
                  {activePassage.questions.map((q) => {
                    const gItem = gradeByNumber.get(q.number);
                    let cardBorder =
                      activeBlankNum === q.number
                        ? 'border-blue-400 bg-blue-50/40'
                        : 'border-slate-200 bg-white';
                    if (submitted && gItem) {
                      cardBorder =
                        gItem.status === 'correct'
                          ? 'border-emerald-300 bg-emerald-50/40'
                          : 'border-red-300 bg-red-50/40';
                    }

                    return (
                      <div
                        key={`sf-${q.number}`}
                        className={`rounded-lg border p-3 flex flex-col gap-1.5 transition-colors ${cardBorder}`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <label
                            htmlFor={`sf-input-${q.number}`}
                            className="font-semibold text-slate-900 font-mono tabular-nums"
                          >
                            第 {q.number} 空
                          </label>
                          {submitted && gItem ? (
                            gItem.status === 'correct' ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>正确</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-red-700">
                                <XCircle className="w-3.5 h-3.5" />
                                <span>参考答案：{gItem.officialAnswer}</span>
                              </span>
                            )
                          ) : (
                            q.blankHint && <span className="text-slate-500">{q.blankHint}</span>
                          )}
                        </div>
                        <input
                          ref={(el) => {
                            blankInputRefs.current[q.number] = el;
                          }}
                          id={`sf-input-${q.number}`}
                          type="text"
                          value={answers[q.number] ?? ''}
                          onFocus={() => setActiveBlankNum(q.number)}
                          onChange={(e) =>
                            setAnswers((prev) => ({ ...prev, [q.number]: e.target.value }))
                          }
                          placeholder="输入单词或正确形式..."
                          className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:border-blue-500"
                        />
                        {submitted && gItem?.explanationZh && (
                          <div className="text-xs text-slate-600 leading-relaxed pt-1">
                            {gItem.explanationZh}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Primary Submit Button */}
              <div className="pt-3 border-t border-slate-100">
                <button
                  type="button"
                  data-testid="zhongkao150-submit-btn"
                  onClick={handleSubmitPassage}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  {submitted ? '重新批改并更新记录' : '提交作答并自动批改'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Directory / Browser View
  return (
    <div className="space-y-6" data-testid="zhongkao150-directory">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs text-slate-500">
              专项真题与名师原创题库 · 完整收录 150 篇试题、官方答案、自动批改与详析
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              {dataset.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-600 tabular-nums">
              <span>共 {dataset.stats.totalTests} 套 TEST</span>
              <span aria-hidden="true">·</span>
              <span>{dataset.stats.totalPassages} 篇语篇</span>
              <span aria-hidden="true">·</span>
              <span>完形填空 {dataset.stats.byType.cloze} 篇</span>
              <span aria-hidden="true">·</span>
              <span>阅读理解 {dataset.stats.byType.reading} 篇</span>
              <span aria-hidden="true">·</span>
              <span>任务型阅读 {dataset.stats.byType.task_reading} 篇</span>
              <span aria-hidden="true">·</span>
              <span>短文填空 {dataset.stats.byType.short_fill} 篇</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-blue-700">
                已完成 {completedSet.size} / {dataset.stats.totalPassages} 篇
              </span>
              {Object.keys(translationMap).length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    data-testid="zk150-saved-translations-total"
                    className="font-medium text-emerald-700"
                  >
                    已存精译{' '}
                    {
                      dataset.passages.filter((p) =>
                        hasSavedPassageTranslation(translationMap[p.id]),
                      ).length
                    }{' '}
                    篇
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回练习大厅</span>
          </button>
        </div>

        {/* Part Segmented Filter */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(
            [
              { id: 'all', label: `全部阶段 (${dataset.stats.totalPassages})` },
              { id: 'basic', label: `基础训练 (${dataset.stats.byPart.basic})` },
              { id: 'intermediate', label: `提升训练 (${dataset.stats.byPart.intermediate})` },
              { id: 'sprint', label: `冲刺训练 (${dataset.stats.byPart.sprint})` },
              { id: 'exam', label: `实战考场 (${dataset.stats.byPart.exam})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPartFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                partFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Secondary Filter Bar: Type, TEST, Status, Search */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: '全部题型' },
                { id: 'cloze', label: '完形填空' },
                { id: 'reading', label: '阅读理解' },
                { id: 'task_reading', label: '任务型阅读' },
                { id: 'short_fill', label: '短文填空' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTypeFilter(item.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === item.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <label className="text-xs text-slate-600 flex items-center gap-1.5">
            <span className="sr-only">按 TEST 筛选</span>
            <select
              aria-label="按 TEST 套卷筛选"
              value={testFilter}
              onChange={(e) =>
                setTestFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-900"
            >
              <option value="all">全部套卷 (TEST 1–25)</option>
              {dataset.tests.map((t) => (
                <option key={t.testNumber} value={t.testNumber}>
                  {t.label} · {t.partLabel.replace(/^第[一二三四]部分\s*/, '')}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs text-slate-600 flex items-center gap-1.5">
            <span className="sr-only">按完成状态筛选</span>
            <select
              aria-label="按完成状态筛选"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'todo' | 'done')}
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-900"
            >
              <option value="all">全部状态</option>
              <option value="todo">未完成</option>
              <option value="done">已完成</option>
            </select>
          </label>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="搜索150篇主题、题型或地区"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索主题、考点或真题地区（如 跳伞 / 长沙 / 词义猜测）"
              className="w-full border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Results Count + Pagination Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
        <span>
          当前筛选共 {filteredPassages.length} 篇语篇（第 {page} / {totalPages} 页）
        </span>
        {(partFilter !== 'all' ||
          typeFilter !== 'all' ||
          testFilter !== 'all' ||
          statusFilter !== 'all' ||
          searchQuery.trim() !== '') && (
          <button
            type="button"
            onClick={() => {
              setPartFilter('all');
              setTypeFilter('all');
              setTestFilter('all');
              setStatusFilter('all');
              setSearchQuery('');
            }}
            className="text-blue-600 hover:underline font-medium"
          >
            重置全部筛选
          </button>
        )}
      </div>

      {/* Passage Cards Grid */}
      {pagedPassages.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <div className="text-sm font-medium text-slate-800">没有找到符合条件的语篇</div>
          <p className="text-xs text-slate-500">请尝试更换关键词或清除筛选条件。</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {pagedPassages.map((passage) => {
            const isDone = completedSet.has(passage.id);
            const savedScore = progress.gradeScores[passage.id];
            const hasSavedZh = hasSavedPassageTranslation(translationMap[passage.id]);
            return (
              <div
                key={passage.id}
                data-testid={`zk150-card-${passage.id}`}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                    <span>
                      TEST {passage.testNumber} · {passage.slot} {passage.typeLabel} · 建议{' '}
                      {passage.suggestedMinutes} 分钟
                      {passage.wordCount > 0 ? ` · ${passage.wordCount} 词` : ''}
                      {hasSavedZh && (
                        <>
                          {' · '}
                          <span
                            data-testid={`zk150-has-translation-${passage.id}`}
                            className="text-blue-700 font-medium"
                          >
                            已存精译
                          </span>
                        </>
                      )}
                    </span>
                    {isDone && (
                      <span
                        data-testid={`zk150-status-${passage.id}`}
                        className="inline-flex items-center gap-1 text-emerald-700 font-medium"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {savedScore && savedScore.gradable > 0
                            ? `已完成 · ${savedScore.correct}/${savedScore.gradable} (${savedScore.accuracyPct}%)`
                            : '已完成 · 已核对参考答案'}
                        </span>
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-base font-semibold text-slate-900 leading-snug">
                    {passage.topicZh}
                  </h3>

                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{passage.themeCategory}</span>
                    <span aria-hidden="true">·</span>
                    <span>{passage.genre}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      难度{' '}
                      <span className="text-amber-600 tracking-wide">
                        {formatStars(passage.difficultyStars)}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {passage.questions.length} 题 / {passage.vocabNotes.length} 词条
                    </span>
                    {passage.examOrigin && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-800 font-medium">{passage.examOrigin}</span>
                      </>
                    )}
                  </div>

                  {passage.questionSkillTags.length > 0 && (
                    <div className="text-xs text-slate-500">
                      核心考法：{passage.questionSkillTags.join(' · ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <span className="text-xs text-slate-400">
                    {passage.partLabel.replace(/^第[一二三四]部分\s*/, '')} · 含自动批改与详析
                  </span>
                  <button
                    type="button"
                    data-testid={`zk150-start-${passage.id}`}
                    onClick={() => openPassage(passage)}
                    className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {isDone ? '再次练习' : '开始作答'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => {
              setPage((p) => Math.max(1, p - 1));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg"
          >
            上一页
          </button>
          <span className="text-xs text-slate-600 font-mono tabular-nums">
            第 {page} / {totalPages} 页
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => {
              setPage((p) => Math.min(totalPages, p + 1));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg"
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
};
