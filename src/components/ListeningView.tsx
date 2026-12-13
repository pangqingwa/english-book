import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  BookId,
  ListeningExercise,
  QuizQuestion,
  TextbookVolume,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning';
import { speakEnglishText, stopEnglishSpeech } from '../utils/audioSpeech';
import { InteractiveWordText } from './InteractiveWordText';
import { ListeningMockExamPanel } from './ListeningMockExamPanel';
import { computeMaxCorrectStreak, playAnswerFeedbackSound } from '../utils/interactiveFeedback';
import { ComboFeedbackBanner } from './ComboFeedbackBanner';

interface ListeningViewProps {
  books?: TextbookVolume[];
  listenings: ListeningExercise[];
  questions: QuizQuestion[];
  vocabulary?: VocabularyWord[];
  vocabProgress?: Record<string, VocabProgressRecord>;
  completedListeningIds: string[];
  ttsRate: number;
  soundEffectsEnabled?: boolean;
  comboAnimationsEnabled?: boolean;
  onMarkListeningCompleted: (id: string) => void;
  onRecordQuestionResult: (question: QuizQuestion, userAnswer: string, isCorrect: boolean) => void;
  onAddWordToVocab?: (word: VocabularyWord) => void;
}

type CategoryTab = 'all' | 'zhongkao' | 'textbook' | 'mock_exam';

export const ListeningView: React.FC<ListeningViewProps> = ({
  books = [],
  listenings,
  questions,
  vocabulary = [],
  vocabProgress = {},
  completedListeningIds,
  ttsRate,
  soundEffectsEnabled = true,
  comboAnimationsEnabled = true,
  onMarkListeningCompleted,
  onRecordQuestionResult,
  onAddWordToVocab,
}) => {
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('all');
  const [yearFilter, setYearFilter] = useState<'all' | number>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ListeningExercise['type']>('all');
  const [regionFilter, setRegionFilter] = useState<'all' | string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [bookFilter, setBookFilter] = useState<'all' | BookId>('all');
  const [selectedId, setSelectedId] = useState<string>(listenings[0]?.id ?? '');
  const [speed, setSpeed] = useState<number>(ttsRate);
  const [showScript, setShowScript] = useState(false);
  const [showKeywords, setShowKeywords] = useState(false);
  const [activeLineIdx, setActiveLineIdx] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const zhongkaoItems = useMemo(
    () =>
      listenings
        .filter((l) => l.source === '中考真题')
        .slice()
        .sort((a, b) => (b.examYear ?? 0) - (a.examYear ?? 0)),
    [listenings],
  );
  const textbookItems = useMemo(
    () => listenings.filter((l) => l.source !== '中考真题'),
    [listenings],
  );

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const item of zhongkaoItems) {
      if (typeof item.examYear === 'number') yrs.add(item.examYear);
    }
    return Array.from(yrs).sort((a, b) => b - a);
  }, [zhongkaoItems]);

  const availableRegions = useMemo(() => {
    const regs = new Set<string>();
    for (const item of zhongkaoItems) {
      if (item.examRegion) regs.add(item.examRegion);
    }
    return Array.from(regs);
  }, [zhongkaoItems]);

  const totalZhongkaoQuestions = useMemo(
    () => zhongkaoItems.reduce((sum, item) => sum + item.questionIds.length, 0),
    [zhongkaoItems],
  );

  const zhongkaoTypeCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: zhongkaoItems.length,
      对话理解: 0,
      短文理解: 0,
      句子听辨: 0,
    };
    for (const item of zhongkaoItems) {
      counts[item.type] = (counts[item.type] ?? 0) + 1;
    }
    return counts;
  }, [zhongkaoItems]);

  const filteredListenings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch = (l: ListeningExercise) => {
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        (l.examRegion ?? '').toLowerCase().includes(q) ||
        l.keywords.some((k) => k.toLowerCase().includes(q))
      );
    };

    if (categoryTab === 'zhongkao') {
      return zhongkaoItems.filter((l) => {
        if (yearFilter !== 'all' && l.examYear !== yearFilter) return false;
        if (typeFilter !== 'all' && l.type !== typeFilter) return false;
        if (regionFilter !== 'all' && l.examRegion !== regionFilter) return false;
        return matchesSearch(l);
      });
    }
    if (categoryTab === 'textbook') {
      return textbookItems.filter((l) => {
        if (bookFilter !== 'all' && l.bookId !== bookFilter) return false;
        return matchesSearch(l);
      });
    }
    return listenings.filter((l) => {
      if (bookFilter !== 'all' && l.bookId !== bookFilter) return false;
      return matchesSearch(l);
    });
  }, [
    categoryTab,
    yearFilter,
    typeFilter,
    regionFilter,
    searchQuery,
    bookFilter,
    zhongkaoItems,
    textbookItems,
    listenings,
  ]);

  const activeItem = filteredListenings.find((l) => l.id === selectedId) ?? filteredListenings[0];
  const linkedQuestions = activeItem
    ? questions.filter((q) => activeItem.questionIds.includes(q.id))
    : [];

  const resetAttempt = () => {
    setSubmitted(false);
    setAnswers({});
  };

  const handleSwitchCategory = (tab: CategoryTab) => {
    stopEnglishSpeech();
    setCategoryTab(tab);
    setYearFilter('all');
    setTypeFilter('all');
    setRegionFilter('all');
    setSearchQuery('');
    setBookFilter('all');
    resetAttempt();
    setShowScript(false);
    setActiveLineIdx(null);
    if (tab === 'zhongkao' && zhongkaoItems[0]) {
      setSelectedId(zhongkaoItems[0].id);
    } else if (tab === 'textbook' && textbookItems[0]) {
      setSelectedId(textbookItems[0].id);
    }
  };

  const handlePlayAll = () => {
    if (!activeItem) return;
    const fullText = activeItem.scriptLines.map((l) => l.text).join(' ');
    setActiveLineIdx(null);
    speakEnglishText(fullText, speed);
  };

  const handlePlayLine = (idx: number, text: string) => {
    setActiveLineIdx(idx);
    speakEnglishText(text, speed);
  };

  const handleSubmit = () => {
    if (!activeItem) return;
    setSubmitted(true);
    let allCorrect = true;
    const itemResults: boolean[] = [];
    for (const q of linkedQuestions) {
      const userAns = answers[q.id] ?? '';
      const expected = Array.isArray(q.correctAnswer) ? q.correctAnswer[0] : q.correctAnswer;
      const ok = userAns === expected;
      if (!ok) allCorrect = false;
      itemResults.push(ok);
      onRecordQuestionResult(q, userAns, ok);
    }
    const maxStreak = computeMaxCorrectStreak(itemResults);
    if (linkedQuestions.length > 0) {
      const correct = itemResults.filter(Boolean).length;
      playAnswerFeedbackSound(correct / linkedQuestions.length >= 0.6, maxStreak, soundEffectsEnabled);
    }
    if (allCorrect || linkedQuestions.length > 0) {
      onMarkListeningCompleted(activeItem.id);
    }
  };

  const correctCount = submitted
    ? linkedQuestions.reduce((acc, q) => {
        const expected = Array.isArray(q.correctAnswer) ? q.correctAnswer[0] : q.correctAnswer;
        return acc + ((answers[q.id] ?? '') === expected ? 1 : 0);
      }, 0)
    : 0;
  const maxCorrectStreak = submitted
    ? computeMaxCorrectStreak(
        linkedQuestions.map((q) => {
          const expected = Array.isArray(q.correctAnswer) ? q.correctAnswer[0] : q.correctAnswer;
          return (answers[q.id] ?? '') === expected;
        }),
      )
    : 0;
  const accuracyPct =
    submitted && linkedQuestions.length > 0
      ? Math.round((correctCount / linkedQuestions.length) * 100)
      : 0;

  const zhongkaoCompletedCount = zhongkaoItems.filter((item) =>
    completedListeningIds.includes(item.id),
  ).length;

  return (
    <div className="space-y-5">
      {/* Top Section Switcher & Zhongkao Real Exam Featured Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="听力资源板块">
            <button
              type="button"
              role="tab"
              aria-selected={categoryTab === 'all'}
              data-testid="listening-tab-all"
              onClick={() => handleSwitchCategory('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                categoryTab === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              全部听力 ({listenings.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryTab === 'zhongkao'}
              data-testid="listening-tab-zhongkao"
              onClick={() => handleSwitchCategory('zhongkao')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1.5 transition-colors ${
                categoryTab === 'zhongkao'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>中考真题精选 ({zhongkaoItems.length} 套)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryTab === 'textbook'}
              data-testid="listening-tab-textbook"
              onClick={() => handleSwitchCategory('textbook')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors ${
                categoryTab === 'textbook'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>教材同步听力 ({textbookItems.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryTab === 'mock_exam'}
              data-testid="listening-tab-mock_exam"
              onClick={() => handleSwitchCategory('mock_exam')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1.5 transition-colors ${
                categoryTab === 'mock_exam'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>全真模拟考试</span>
            </button>
          </div>

          <div className="text-xs text-slate-500">
            近三年各地中考真题已完成{' '}
            <strong className="font-mono text-amber-700">
              {zhongkaoCompletedCount}/{zhongkaoItems.length}
            </strong>{' '}
            套 · 共收录 <strong className="font-mono text-amber-700">{totalZhongkaoQuestions}</strong> 道考场客观题
          </div>
        </div>

        {/* Dedicated Zhongkao Real Exam Multi-Dimensional Filter Bar */}
        {categoryTab === 'zhongkao' && (
          <div
            data-testid="listening-zhongkao-banner"
            className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-amber-950">
                    中考真题精选 · 近三年全国多省市英语听力题库（2024–2026）
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-200/80 text-amber-950">
                    覆盖 {availableRegions.length} 个省市考区 · {zhongkaoItems.length} 套真题 · {totalZhongkaoQuestions} 道选择题
                  </span>
                </div>
                <p className="text-xs text-amber-800">
                  系统整理北京、上海、广东、天津、重庆、南京、杭州、成都、西安、河北、安徽、河南、福建、青岛、深圳、武汉、济南、南昌、沈阳、昆明、南宁等省市高频考点真题，支持按年份、题型、地区精准检索。
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    data-testid="listening-zhongkao-enter-mock-btn"
                    onClick={() => handleSwitchCategory('mock_exam')}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>开启中考全真听力模考计时（自动连播 + 答题卡暂存） →</span>
                  </button>
                </div>
              </div>

              {/* Year Filter Buttons */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按真题年份筛选">
                <button
                  type="button"
                  data-testid="zhongkao-year-all"
                  onClick={() => {
                    setYearFilter('all');
                    resetAttempt();
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                    yearFilter === 'all'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  全部年份 ({zhongkaoItems.length})
                </button>
                {availableYears.map((yr) => {
                  const yrCount = zhongkaoItems.filter((i) => i.examYear === yr).length;
                  return (
                    <button
                      key={yr}
                      type="button"
                      data-testid={`zhongkao-year-${yr}`}
                      onClick={() => {
                        setYearFilter(yr);
                        resetAttempt();
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                        yearFilter === yr
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      {yr} 年真题 ({yrCount})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Question Type + Region + Keyword Search Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-amber-200/70">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按中考听力题型筛选">
                <span className="text-xs font-semibold text-amber-900 mr-1">考场题型：</span>
                {(['all', '对话理解', '短文理解', '句子听辨'] as const).map((t) => {
                  const label = t === 'all' ? '全部题型' : t;
                  const count = zhongkaoTypeCounts[t] ?? 0;
                  const active = typeFilter === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      data-testid={`zhongkao-type-${t}`}
                      onClick={() => {
                        setTypeFilter(t);
                        resetAttempt();
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                        active
                          ? 'bg-amber-800 text-white border-amber-800'
                          : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      {label} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="按省市考区筛选中考真题"
                  data-testid="zhongkao-region-select"
                  value={regionFilter}
                  onChange={(e) => {
                    setRegionFilter(e.target.value);
                    resetAttempt();
                  }}
                  className="border border-amber-300 rounded-lg px-2.5 py-1 text-xs bg-white text-amber-950 font-medium"
                >
                  <option value="all">全部省市考区 ({availableRegions.length} 地)</option>
                  {availableRegions.map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}真题
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索省市、话题或关键词..."
                  aria-label="搜索中考听力真题"
                  data-testid="zhongkao-search-input"
                  className="border border-amber-300 rounded-lg px-2.5 py-1 text-xs bg-white text-slate-900 placeholder:text-slate-400 w-44 sm:w-52"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {categoryTab === 'mock_exam' ? (
        <ListeningMockExamPanel
          listenings={listenings}
          questions={questions}
          defaultRate={ttsRate}
          soundEffectsEnabled={soundEffectsEnabled}
          comboAnimationsEnabled={comboAnimationsEnabled}
          onRecordQuestionResult={onRecordQuestionResult}
          onMarkListeningCompleted={onMarkListeningCompleted}
          onExitToLibrary={() => handleSwitchCategory('zhongkao')}
        />
      ) : !activeItem ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          当前筛选条件下暂无听力材料，请尝试切换年份、题型或省市筛选条件。
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left List */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col max-h-[680px]">
            {categoryTab === 'zhongkao' && (
              <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-amber-50/40">
                <span className="font-medium text-amber-950">
                  当前真题列表（共 {filteredListenings.length} 套）
                </span>
                {(yearFilter !== 'all' ||
                  typeFilter !== 'all' ||
                  regionFilter !== 'all' ||
                  searchQuery.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setYearFilter('all');
                      setTypeFilter('all');
                      setRegionFilter('all');
                      setSearchQuery('');
                    }}
                    className="text-amber-700 hover:underline font-medium"
                  >
                    重置筛选
                  </button>
                )}
              </div>
            )}
            {categoryTab !== 'zhongkao' && books.length > 0 && (
              <div className="p-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <select
                  aria-label="按教材册别筛选听力"
                  value={bookFilter}
                  onChange={(e) => {
                    setBookFilter(e.target.value as 'all' | BookId);
                    resetAttempt();
                  }}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white text-slate-900"
                >
                  <option value="all">
                    {categoryTab === 'textbook'
                      ? `全部教材听力 (${textbookItems.length} 篇)`
                      : `全部听力 (${listenings.length} 篇)`}
                  </option>
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
              {filteredListenings.map((item) => {
                const isSelected = item.id === activeItem.id;
                const done = completedListeningIds.includes(item.id);
                const isZhongkao = item.source === '中考真题';
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`listening-item-${item.id}`}
                    onClick={() => {
                      stopEnglishSpeech();
                      setSelectedId(item.id);
                      resetAttempt();
                      setShowScript(false);
                      setActiveLineIdx(null);
                    }}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected
                        ? isZhongkao
                          ? 'bg-amber-50/90'
                          : 'bg-blue-50'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isZhongkao && item.examYear && item.examRegion ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[11px]">
                            {item.examYear} · {item.examRegion}
                          </span>
                        ) : (
                          <span>
                            {item.level} · {item.source}
                          </span>
                        )}
                        <span>{item.type}</span>
                        {item.questionIds.length > 0 && (
                          <span className="text-[11px] text-indigo-700 font-medium">
                            {item.questionIds.length} 题
                          </span>
                        )}
                      </div>
                      {done && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    </div>
                    <div className="font-semibold text-sm text-slate-900 mt-1.5 leading-snug">
                      {item.title}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Player & Questions */}
          <div className="lg:col-span-8 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {activeItem.source === '中考真题' && activeItem.examYear && activeItem.examRegion && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                      {activeItem.examYear} 年 {activeItem.examRegion} 中考真题
                    </span>
                  )}
                  <span>
                    {activeItem.level} · {activeItem.type} · 来源：{activeItem.source}（注：浏览器合成语音预览）
                  </span>
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-1.5">
                  {activeItem.title}
                </h2>
              </div>

              {/* Audio Controls */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePlayAll}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
                  >
                    <Play className="w-4 h-4" />
                    <span>全文连播</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stopEnglishSpeech()}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg flex items-center gap-1.5"
                  >
                    <Pause className="w-4 h-4" />
                    <span>停止播放</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                  <label className="flex items-center gap-2">
                    <span>语速 {speed.toFixed(2)}x</span>
                    <input
                      type="range"
                      min={0.7}
                      max={1.25}
                      step={0.05}
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowKeywords((k) => !k)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                  >
                    {showKeywords ? '隐藏关键词' : '关键词提示'}
                  </button>

                  <button
                    type="button"
                    data-testid="listening-toggle-script"
                    onClick={() => setShowScript((s) => !s)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 flex items-center gap-1"
                  >
                    {showScript ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showScript ? '隐藏原文' : '查看听力原文'}</span>
                  </button>
                </div>
              </div>

              {showKeywords && (
                <div className="text-xs text-slate-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  关键词提示：{activeItem.keywords.join(' · ')}
                </div>
              )}

              {showScript && (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  <div className="px-3.5 py-2 bg-blue-50/60 text-xs text-blue-700">
                    提示：点击听力原文中的任意英文单词，即可弹出音标与中文词义卡片并一键加入词汇复习库
                  </div>
                  {activeItem.scriptLines.map((line, idx) => (
                    <div
                      key={idx}
                      className={`p-3.5 flex items-center justify-between gap-3 ${
                        activeLineIdx === idx ? 'bg-blue-50' : ''
                      }`}
                    >
                      <div className="space-y-1 text-base leading-7">
                        <div className="font-medium text-slate-900">
                          {line.speaker && <span className="text-blue-700 mr-2">{line.speaker}:</span>}
                          <InteractiveWordText
                            text={line.text}
                            vocabulary={vocabulary}
                            vocabProgress={vocabProgress}
                            ttsRate={ttsRate}
                            onAddWordToVocab={(word) => onAddWordToVocab?.(word)}
                          />
                        </div>
                        {line.zh && <div className="text-sm text-slate-500">{line.zh}</div>}
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePlayLine(idx, line.text)}
                        aria-label={`逐句播放第 ${idx + 1} 句`}
                        className="p-2 text-slate-500 hover:text-blue-600 rounded-lg shrink-0"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Questions or Direct Completion */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  {linkedQuestions.length > 0
                    ? activeItem.source === '中考真题'
                      ? `中考真题客观选择题（共 ${linkedQuestions.length} 题）`
                      : `听力理解答题（共 ${linkedQuestions.length} 题）`
                    : '教材听力原文精听训练'}
                </h3>
                <div className="flex items-center gap-3">
                  {submitted && linkedQuestions.length > 0 && (
                    <button
                      type="button"
                      data-testid="listening-reset-btn"
                      onClick={resetAttempt}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>重新作答</span>
                    </button>
                  )}
                  {completedListeningIds.includes(activeItem.id) && (
                    <span className="text-xs font-medium text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>已完成</span>
                    </span>
                  )}
                </div>
              </div>

              {submitted && linkedQuestions.length > 0 && (
                <div
                  data-testid="listening-score-summary"
                  className={`rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                    accuracyPct === 100
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-blue-50 border-blue-200 text-blue-900'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      本次客观题成绩：{correctCount} / {linkedQuestions.length} 题（正确率 {accuracyPct}%）
                    </span>
                    <ComboFeedbackBanner
                      streak={maxCorrectStreak}
                      enabled={comboAnimationsEnabled}
                      compact
                    />
                  </div>
                  <span>错题已自动同步至「错题本」，可点击上方「查看听力原文」精听复盘。</span>
                </div>
              )}

              {linkedQuestions.length === 0 ? (
                <div className="space-y-4">
                  <p className="text-sm text-slate-600">
                    本篇为教材原版 Listening Scripts 精听文本，建议先关闭原文盲听并跟读，再点击上方「查看听力原文」核对细节。
                  </p>
                  <button
                    type="button"
                    disabled={completedListeningIds.includes(activeItem.id)}
                    onClick={() => onMarkListeningCompleted(activeItem.id)}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-emerald-600 rounded-lg"
                  >
                    {completedListeningIds.includes(activeItem.id) ? '本篇已标记完成' : '标记本篇听力已完成'}
                  </button>
                </div>
              ) : (
                <>
                  {linkedQuestions.map((q, idx) => {
                    const chosen = answers[q.id] ?? '';
                    const expected = Array.isArray(q.correctAnswer)
                      ? q.correctAnswer[0]
                      : q.correctAnswer;
                    const isCorrect = submitted && chosen === expected;
                    return (
                      <div
                        key={q.id}
                        className="space-y-2.5 border-b border-slate-100 pb-4 last:border-b-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-medium text-slate-900">
                            {idx + 1}. {q.prompt}
                          </div>
                          {q.knowledgeLabel && (
                            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              {q.knowledgeLabel}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options?.map((opt) => {
                            let optionStyle =
                              chosen === opt
                                ? 'border-blue-600 bg-blue-50 text-blue-900 font-medium'
                                : 'border-slate-200 bg-white hover:bg-slate-50';
                            if (submitted) {
                              if (opt === expected) {
                                optionStyle =
                                  'border-emerald-600 bg-emerald-50 text-emerald-900 font-medium';
                              } else if (chosen === opt && opt !== expected) {
                                optionStyle = 'border-rose-500 bg-rose-50 text-rose-900';
                              } else {
                                optionStyle = 'border-slate-200 bg-slate-50/50 text-slate-500';
                              }
                            }
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={submitted}
                                onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                                className={`p-3 text-left text-sm rounded-lg border transition-colors ${optionStyle}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {submitted && (
                          <div className="text-xs space-y-1 pt-1">
                            <div
                              className={`flex items-center gap-1.5 font-medium ${
                                isCorrect ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {isCorrect ? (
                                <CheckCircle2 className="w-4 h-4" />
                              ) : (
                                <XCircle className="w-4 h-4" />
                              )}
                              <span>{isCorrect ? '回答正确' : `正确答案：${expected}`}</span>
                            </div>
                            <div className="text-slate-600 leading-relaxed">{q.explanationZh}</div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {!submitted && (
                    <button
                      type="button"
                      data-testid="listening-submit-btn"
                      onClick={handleSubmit}
                      className="px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                    >
                      提交听力答案并判分
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
