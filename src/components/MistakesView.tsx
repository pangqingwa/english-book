import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Loader2,
  Printer,
  RotateCcw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { MistakePrintCardsModal } from './MistakePrintCardsModal';
import type {
  MistakeAiExplanation,
  MistakeCategoryTag,
  MistakeRecord,
  NavSectionId,
  QuizAttemptRecord,
  QuizQuestion,
} from '../types/learning';
import { analyzeWeaknesses } from '../utils/quizEngine';
import {
  ALL_MISTAKE_CATEGORY_TAGS,
  countMistakesByTag,
  deriveMistakeTags,
  filterMistakesByTag,
} from '../utils/mistakeTags';

interface MistakesViewProps {
  mistakes: MistakeRecord[];
  questions: QuizQuestion[];
  quizAttempts: QuizAttemptRecord[];
  onMarkMastered: (mistakeId: string, mastered: boolean) => void;
  onToggleFavorite: (mistakeId: string) => void;
  onDeleteMistake: (mistakeId: string) => void;
  onStartMistakeQuiz: () => void;
  onNavigateModule: (section: NavSectionId) => void;
}

const MODULE_LABELS: Record<string, string> = {
  vocabulary: '词汇',
  grammar: '语法',
  pronunciation: '发音',
  listening: '听力',
  reading: '阅读',
  zhongkao: '中考专项',
};

const TAG_BADGE_STYLES: Record<MistakeCategoryTag, string> = {
  语法: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  词汇: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  完形填空: 'bg-amber-50 text-amber-800 border-amber-200',
  阅读理解: 'bg-sky-50 text-sky-700 border-sky-200',
  听力理解: 'bg-purple-50 text-purple-700 border-purple-200',
  发音音标: 'bg-rose-50 text-rose-700 border-rose-200',
};

const SAMPLE_TYPICAL_MISTAKES: MistakeRecord[] = [
  {
    id: 'demo-mistake-grammar-1',
    questionId: 'demo-q-grammar-1',
    prompt: '— Where is your father, Leo?\n— He ____ to Shanghai on business. He will come back in three days.',
    knowledgeId: 'grammar-present-perfect-gone-been',
    knowledgeLabel: '语法：现在完成时 (have gone to / have been to)',
    module: 'grammar',
    correctAnswer: 'has gone',
    lastUserAnswer: 'has been',
    wrongCount: 3,
    firstWrongAt: Date.now() - 86400000 * 3,
    lastWrongAt: Date.now() - 3600000 * 4,
    mastered: false,
    isFavorite: true,
    explanationZh:
      '根据“He will come back in three days”可知爸爸去了上海还没回来，应用 has gone to；has been to 表示“去过某地（人已回来）”。',
  },
  {
    id: 'demo-mistake-vocab-1',
    questionId: 'demo-q-vocab-1',
    prompt: 'To protect our eyes, we should ____ using smartphones for too long in the dark.',
    knowledgeId: 'vocab-verb-collocation-avoid',
    knowledgeLabel: '词汇：高频动词词义辨析与 avoid doing 搭配',
    module: 'vocabulary',
    correctAnswer: 'avoid',
    lastUserAnswer: 'refuse',
    wrongCount: 2,
    firstWrongAt: Date.now() - 86400000 * 2,
    lastWrongAt: Date.now() - 3600000 * 8,
    mastered: false,
    isFavorite: false,
    explanationZh:
      'avoid doing sth. 表示“避免做某事”，后接动名词 using；refuse 后需接不定式 to do sth.。',
  },
  {
    id: 'demo-mistake-cloze-1',
    questionId: 'demo-q-cloze-1',
    prompt:
      '【完形填空语篇节选】At first, Lin Tao felt nervous about speaking English in public. ____, with his teacher’s warm encouragement, he practiced every morning and finally won first prize.',
    knowledgeId: 'zhongkao-cloze-transition-however',
    knowledgeLabel: '完形填空：上下文逻辑转折连词辨析',
    module: 'zhongkao',
    correctAnswer: 'However',
    lastUserAnswer: 'Therefore',
    wrongCount: 2,
    firstWrongAt: Date.now() - 86400000 * 2,
    lastWrongAt: Date.now() - 3600000 * 12,
    mastered: false,
    isFavorite: true,
    explanationZh:
      '前文说“起初在公共场合说英语很紧张”，后文说“在老师鼓励下每天晨练并获一等奖”，前后为转折关系且后有逗号，故选 However。',
  },
  {
    id: 'demo-mistake-reading-1',
    questionId: 'demo-q-reading-1',
    prompt:
      '【阅读理解·推理判断】According to Paragraph 3, why did the community set up the "Shared Book Corner" in the old neighborhood?',
    knowledgeId: 'reading-inference-purpose',
    knowledgeLabel: '阅读理解：细节理解与目的推理判断',
    module: 'reading',
    correctAnswer: 'To encourage neighbors to read together and share idle books',
    lastUserAnswer: 'To sell second-hand textbooks to primary students',
    wrongCount: 1,
    firstWrongAt: Date.now() - 86400000,
    lastWrongAt: Date.now() - 3600000 * 18,
    mastered: false,
    isFavorite: false,
    explanationZh:
      '由第三段首句“make full use of idle books and bring neighbors closer through reading”可知社区设立共享图书角是为了鼓励邻里共读并分享闲置书籍，而非售卖二手教材。',
  },
];

export const MistakesView: React.FC<MistakesViewProps> = ({
  mistakes,
  questions,
  quizAttempts,
  onMarkMastered,
  onToggleFavorite,
  onDeleteMistake,
  onStartMistakeQuiz,
  onNavigateModule,
}) => {
  const [selectedTag, setSelectedTag] = useState<'all' | MistakeCategoryTag>('all');
  const [selectedTopicTag, setSelectedTopicTag] = useState<string>('all');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'mastered' | 'all'>('active');
  const [sortBy, setSortBy] = useState<'recent' | 'count'>('recent');
  const [showSampleMistakes, setShowSampleMistakes] = useState<boolean>(false);
  const [sampleMasteredMap, setSampleMasteredMap] = useState<Record<string, boolean>>({});
  const [sampleFavoriteMap, setSampleFavoriteMap] = useState<Record<string, boolean>>({});

  const [retryInputs, setRetryInputs] = useState<Record<string, string>>({});
  const [retryFeedback, setRetryFeedback] = useState<Record<string, boolean | null>>({});

  // AI Deep Explanation state per mistake ID
  const [aiExplanations, setAiExplanations] = useState<Record<string, MistakeAiExplanation>>({});
  const [aiLoadingMap, setAiLoadingMap] = useState<Record<string, boolean>>({});
  const [aiErrorMap, setAiErrorMap] = useState<Record<string, string>>({});
  const [expandedExplainMap, setExpandedExplainMap] = useState<Record<string, boolean>>({});
  // Interactive answers for similar practice questions inside AI explanation: key = `${mistakeId}-${idx}`
  const [similarAnswers, setSimilarAnswers] = useState<Record<string, string>>({});
  const [printModalOpen, setPrintModalOpen] = useState<boolean>(false);

  const questionsById = useMemo(() => {
    const map = new Map<string, QuizQuestion>();
    for (const q of questions) {
      map.set(q.id, q);
    }
    return map;
  }, [questions]);

  // Combine user mistakes or show built-in typical mistakes when user has 0 mistakes or toggles example mode
  const usingSampleMode = mistakes.length === 0 || showSampleMistakes;
  const effectiveMistakes = useMemo(() => {
    if (!usingSampleMode) return mistakes;
    const decoratedSamples = SAMPLE_TYPICAL_MISTAKES.map((item) => ({
      ...item,
      mastered: sampleMasteredMap[item.id] ?? item.mastered,
      isFavorite: sampleFavoriteMap[item.id] ?? item.isFavorite,
    }));
    if (mistakes.length === 0) return decoratedSamples;
    const existingIds = new Set(mistakes.map((m) => m.id));
    return [...mistakes, ...decoratedSamples.filter((s) => !existingIds.has(s.id))];
  }, [mistakes, usingSampleMode, sampleMasteredMap, sampleFavoriteMap]);

  const weaknesses = useMemo(
    () => analyzeWeaknesses(effectiveMistakes, quizAttempts),
    [effectiveMistakes, quizAttempts],
  );

  // Pre-filter by status & module before counting tags so tag counts reflect current status tab
  const statusAndModuleFiltered = useMemo(() => {
    return effectiveMistakes.filter((m) => {
      if (moduleFilter !== 'all' && m.module !== moduleFilter) return false;
      if (statusFilter === 'active' && m.mastered) return false;
      if (statusFilter === 'mastered' && !m.mastered) return false;
      return true;
    });
  }, [effectiveMistakes, moduleFilter, statusFilter]);

  const tagCounts = useMemo(
    () => countMistakesByTag(statusAndModuleFiltered, questionsById),
    [statusAndModuleFiltered, questionsById],
  );

  const tagFilteredMistakes = useMemo(
    () => filterMistakesByTag(statusAndModuleFiltered, selectedTag, questionsById),
    [statusAndModuleFiltered, selectedTag, questionsById],
  );

  // Extract available sub-topic tags within the currently selected category tag
  const availableTopicTags = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of tagFilteredMistakes) {
      const { topicTag } = deriveMistakeTags(m, questionsById.get(m.questionId));
      map.set(topicTag, (map.get(topicTag) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [tagFilteredMistakes, questionsById]);

  const filteredMistakes = useMemo(() => {
    const list = tagFilteredMistakes.filter((m) => {
      if (selectedTopicTag !== 'all') {
        const { topicTag } = deriveMistakeTags(m, questionsById.get(m.questionId));
        if (topicTag !== selectedTopicTag) return false;
      }
      return true;
    });
    return [...list].sort((a, b) =>
      sortBy === 'count' ? b.wrongCount - a.wrongCount : b.lastWrongAt - a.lastWrongAt,
    );
  }, [tagFilteredMistakes, selectedTopicTag, sortBy, questionsById]);

  const activeCount = effectiveMistakes.filter((m) => !m.mastered).length;

  const handleToggleMastered = (m: MistakeRecord, nextMastered: boolean) => {
    if (m.id.startsWith('demo-mistake-')) {
      setSampleMasteredMap((prev) => ({ ...prev, [m.id]: nextMastered }));
    } else {
      onMarkMastered(m.id, nextMastered);
    }
  };

  const handleToggleFav = (m: MistakeRecord) => {
    if (m.id.startsWith('demo-mistake-')) {
      setSampleFavoriteMap((prev) => ({ ...prev, [m.id]: !(prev[m.id] ?? m.isFavorite) }));
    } else {
      onToggleFavorite(m.id);
    }
  };

  const handleInlineRetry = (m: MistakeRecord) => {
    const input = (retryInputs[m.id] ?? '').trim().toLowerCase();
    if (!input) return;
    const linkedQ = questionsById.get(m.questionId);
    const validTargets = linkedQ
      ? Array.isArray(linkedQ.correctAnswer)
        ? linkedQ.correctAnswer
        : [linkedQ.correctAnswer]
      : [m.correctAnswer];
    const isOk = validTargets.some((ans) => ans.trim().toLowerCase() === input);
    setRetryFeedback((prev) => ({ ...prev, [m.id]: isOk }));
    if (isOk) {
      handleToggleMastered(m, true);
    }
  };

  const handleRequestAiExplain = async (m: MistakeRecord, forceRefresh = false) => {
    // If already loaded and not forcing refresh, just toggle expand/collapse
    if (aiExplanations[m.id] && !forceRefresh) {
      setExpandedExplainMap((prev) => ({ ...prev, [m.id]: !prev[m.id] }));
      return;
    }

    const linkedQ = questionsById.get(m.questionId);
    const derived = deriveMistakeTags(m, linkedQ);

    setExpandedExplainMap((prev) => ({ ...prev, [m.id]: true }));
    setAiLoadingMap((prev) => ({ ...prev, [m.id]: true }));
    setAiErrorMap((prev) => ({ ...prev, [m.id]: '' }));

    try {
      const response = await fetch('/api/mistakes/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: m.prompt,
          options: linkedQ?.options ?? [],
          lastUserAnswer: m.lastUserAnswer,
          correctAnswer: m.correctAnswer,
          knowledgeLabel: m.knowledgeLabel,
          explanationZh: m.explanationZh,
          tags: derived.allTags,
        }),
      });

      const data = (await response.json()) as MistakeAiExplanation & { error?: string };
      if (!response.ok || data.error) {
        throw new Error(data.error || '获取智能解析失败，请稍后重试');
      }

      setAiExplanations((prev) => ({ ...prev, [m.id]: data }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : '智能解析请求失败';
      setAiErrorMap((prev) => ({ ...prev, [m.id]: msg }));
    } finally {
      setAiLoadingMap((prev) => ({ ...prev, [m.id]: false }));
    }
  };

  return (
    <div className="space-y-6">
      {/* Weakness Insights Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-bold text-slate-900">
                错题本与考点智能诊断中心
              </h2>
              {mistakes.length === 0 && (
                <span className="px-2.5 py-0.5 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-md">
                  已载入中考典型易错题示例
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              当前待订正错题{' '}
              <strong className="font-mono tabular-nums text-slate-900">{activeCount}</strong> 题 ·
              已掌握{' '}
              <strong className="font-mono tabular-nums text-emerald-700">
                {effectiveMistakes.length - activeCount}
              </strong>{' '}
              题 · 支持按自动考点标签归类筛选与 AI 深度举一反三解析
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="mistake-open-print-btn"
              onClick={() => setPrintModalOpen(true)}
              className="px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>打印清单 / PDF 纠错小卡片</span>
            </button>
            {mistakes.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSampleMistakes((prev) => !prev)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                {showSampleMistakes ? '隐藏典型易错题示例' : '叠加中考典型易错题示例'}
              </button>
            )}
            {mistakes.filter((m) => !m.mastered).length > 0 && (
              <button
                type="button"
                onClick={onStartMistakeQuiz}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>一键重练所有错题</span>
              </button>
            )}
          </div>
        </div>

        {weaknesses.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {weaknesses.map((w, idx) => (
              <div
                key={idx}
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2"
              >
                <div className="text-xs text-amber-800 font-medium">
                  薄弱项 · 累计错误 {w.mistakeCount} 次
                </div>
                <div className="text-sm font-semibold text-slate-900">{w.knowledgeLabel}</div>
                <div className="text-xs text-slate-600">{w.recommendedAction}</div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigateModule(
                      w.module === 'grammar'
                        ? 'grammar'
                        : w.module === 'pronunciation'
                          ? 'pronunciation'
                          : w.module === 'vocabulary'
                            ? 'vocabulary'
                            : w.module === 'reading'
                              ? 'reading'
                              : w.module === 'listening'
                                ? 'listening'
                                : 'quiz',
                    )
                  }
                  className="text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  前往对应模块巩固 →
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-4">
            暂无薄弱项告警。当你完成测验并出现错题时，系统将自动聚合高频错因并推荐针对性复习路径。
          </div>
        )}
      </section>

      {/* Quick Tag Filter Bar & Secondary Filters */}
      <section
        aria-label="错题考点标签快捷筛选"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-blue-600" />
            <span className="text-sm font-semibold text-slate-900">按自动考点标签快捷筛选</span>
            <span className="text-xs text-slate-500">
              （系统已自动识别每道错题的题型与核心语法/词汇考点）
            </span>
          </div>
          {selectedTag !== 'all' && (
            <button
              type="button"
              onClick={() => {
                setSelectedTag('all');
                setSelectedTopicTag('all');
              }}
              className="text-xs text-blue-600 hover:text-blue-700 font-medium"
            >
              重置标签筛选
            </button>
          )}
        </div>

        {/* Category Tag Quick Filter Buttons */}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="考点分类标签">
          <button
            type="button"
            data-testid="mistake-tag-filter-all"
            onClick={() => {
              setSelectedTag('all');
              setSelectedTopicTag('all');
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
              selectedTag === 'all'
                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <span>全部考点</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[11px] font-mono tabular-nums ${
                selectedTag === 'all' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {tagCounts.all}
            </span>
          </button>

          {ALL_MISTAKE_CATEGORY_TAGS.map((tag) => {
            const count = tagCounts[tag] ?? 0;
            const isActive = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                data-testid={`mistake-tag-filter-${tag}`}
                onClick={() => {
                  setSelectedTag(tag);
                  setSelectedTopicTag('all');
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{tag}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[11px] font-mono tabular-nums ${
                    isActive ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Sub-topic quick chips */}
        {availableTopicTags.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <span className="text-xs text-slate-500 mr-1">细分考点：</span>
            <button
              type="button"
              onClick={() => setSelectedTopicTag('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                selectedTopicTag === 'all'
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              全部细分 ({tagFilteredMistakes.length})
            </button>
            {availableTopicTags.map(([topic, count]) => (
              <button
                key={topic}
                type="button"
                onClick={() => setSelectedTopicTag(topic)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  selectedTopicTag === topic
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {topic} ({count})
              </button>
            ))}
          </div>
        )}

        {/* Secondary dropdown filters */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="按知识点模块筛选错题"
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-700"
            >
              <option value="all">全部来源模块</option>
              <option value="vocabulary">词汇模块</option>
              <option value="grammar">语法模块</option>
              <option value="pronunciation">发音模块</option>
              <option value="listening">听力模块</option>
              <option value="reading">阅读模块</option>
              <option value="zhongkao">中考专项模块</option>
            </select>

            <select
              aria-label="按掌握状态筛选错题"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'active' | 'mastered' | 'all')}
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-700"
            >
              <option value="active">待订正 ({activeCount})</option>
              <option value="mastered">已掌握</option>
              <option value="all">全部记录 ({effectiveMistakes.length})</option>
            </select>
          </div>

          <select
            aria-label="错题排序方式"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'count')}
            className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-700"
          >
            <option value="recent">按最近错误时间排序</option>
            <option value="count">按错误次数由高到低</option>
          </select>
        </div>
      </section>

      {/* Mistakes List */}
      {filteredMistakes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <div className="text-sm text-slate-600 font-medium">
            当前「{selectedTag === 'all' ? '全部考点' : selectedTag}」筛选条件下没有错题记录。
          </div>
          {selectedTag !== 'all' && (
            <button
              type="button"
              onClick={() => {
                setSelectedTag('all');
                setSelectedTopicTag('all');
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg"
            >
              查看全部考点错题
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredMistakes.map((m) => {
            const linkedQ = questionsById.get(m.questionId);
            const fb = retryFeedback[m.id];
            const derived = deriveMistakeTags(m, linkedQ);
            const aiExplain = aiExplanations[m.id];
            const isAiLoading = Boolean(aiLoadingMap[m.id]);
            const aiError = aiErrorMap[m.id];
            const isExpanded = Boolean(expandedExplainMap[m.id]);
            const isDemoItem = m.id.startsWith('demo-mistake-');

            return (
              <div
                key={m.id}
                data-testid={`mistake-card-${m.id}`}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 shadow-2xs"
              >
                {/* Top Metadata & Auto Tags Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {derived.categoryTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          setSelectedTag(tag);
                          setSelectedTopicTag('all');
                        }}
                        title={`点击筛选「${tag}」类错题`}
                        className={`px-2.5 py-0.5 text-xs font-semibold rounded-md border transition-opacity hover:opacity-85 ${TAG_BADGE_STYLES[tag]}`}
                      >
                        #{tag}
                      </button>
                    ))}
                    <span className="px-2.5 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md">
                      考点：{derived.topicTag}
                    </span>
                    <span className="text-xs text-slate-500 ml-1">
                      来源：{MODULE_LABELS[m.module] ?? m.module} · 累计错{' '}
                      <strong className="font-mono tabular-nums text-red-700">
                        {m.wrongCount}
                      </strong>{' '}
                      次
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* AI Deep Explanation Button */}
                    <button
                      type="button"
                      data-testid={`ai-explain-btn-${m.id}`}
                      onClick={() => handleRequestAiExplain(m, false)}
                      disabled={isAiLoading}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all border ${
                        isExpanded && aiExplain
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                      }`}
                    >
                      {isAiLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{isAiLoading ? 'AI 深度解析中...' : '智能解析'}</span>
                      {aiExplain &&
                        (isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ))}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleFav(m)}
                      aria-label="收藏错题"
                      className={`p-1.5 rounded-lg border ${
                        m.isFavorite
                          ? 'border-amber-300 bg-amber-50 text-amber-600'
                          : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleMastered(m, !m.mastered)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 ${
                        m.mastered
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{m.mastered ? '已掌握' : '标为已掌握'}</span>
                    </button>

                    {!isDemoItem && (
                      <button
                        type="button"
                        onClick={() => onDeleteMistake(m.id)}
                        aria-label="删除错题"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Question Prompt */}
                <div className="text-sm font-medium text-slate-900 whitespace-pre-line leading-relaxed">
                  {m.prompt}
                </div>

                {/* User Answer vs Correct Answer & Base Explanation */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                  <div>
                    上次作答：<span className="text-red-700 font-medium">{m.lastUserAnswer}</span>
                    <span className="mx-2 text-slate-300">|</span>
                    正确答案：<strong className="text-emerald-700">{m.correctAnswer}</strong>
                  </div>
                  <div className="text-slate-600">基础解析：{m.explanationZh}</div>
                </div>

                {/* AI Smart Deep Explanation Panel */}
                {isExpanded && (
                  <div
                    data-testid={`ai-explain-panel-${m.id}`}
                    className="bg-indigo-50/50 border border-indigo-200 rounded-xl p-4 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2.5">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        <span className="text-xs font-bold text-indigo-950">
                          AI 名师深度解析与同类题举一反三
                        </span>
                        {aiExplain?.providerLabel && (
                          <span className="px-2 py-0.5 text-[11px] bg-white text-indigo-700 border border-indigo-200 rounded">
                            {aiExplain.providerLabel}
                          </span>
                        )}
                      </div>
                      {aiExplain && !isAiLoading && (
                        <button
                          type="button"
                          onClick={() => handleRequestAiExplain(m, true)}
                          className="text-xs text-indigo-700 hover:text-indigo-900 font-medium"
                        >
                          重新生成解析
                        </button>
                      )}
                    </div>

                    {isAiLoading && (
                      <div className="py-6 flex items-center justify-center gap-2 text-xs text-indigo-700">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>正在深度拆解该题考点、诊断错因并生成同类变式题...</span>
                      </div>
                    )}

                    {aiError && !isAiLoading && (
                      <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700 flex items-center justify-between">
                        <span>{aiError}</span>
                        <button
                          type="button"
                          onClick={() => handleRequestAiExplain(m, true)}
                          className="px-2.5 py-1 bg-white border border-red-200 rounded font-medium hover:bg-red-100"
                        >
                          重试
                        </button>
                      </div>
                    )}

                    {aiExplain && !isAiLoading && (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="bg-white border border-indigo-100 rounded-lg p-3.5 space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                              <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                              <span>核心考点深度剖析</span>
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed">
                              {aiExplain.corePointZh}
                            </p>
                          </div>

                          <div className="bg-white border border-amber-200 rounded-lg p-3.5 space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                              <span>错误原因与陷阱诊断</span>
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed">
                              {aiExplain.errorReasonZh}
                            </p>
                          </div>

                          <div className="bg-white border border-emerald-200 rounded-lg p-3.5 space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                              <Lightbulb className="w-3.5 h-3.5 text-emerald-600" />
                              <span>解题技巧与记忆口诀</span>
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed">
                              {aiExplain.ruleSummaryZh}
                            </p>
                          </div>
                        </div>

                        {/* Similar Practice Questions */}
                        {aiExplain.similarQuestions.length > 0 && (
                          <div className="space-y-2.5">
                            <div className="text-xs font-bold text-indigo-950 flex items-center justify-between">
                              <span>相似题型举一反三即时练（点击选项检验是否真正掌握）</span>
                              <span className="text-[11px] font-normal text-slate-500">
                                共 {aiExplain.similarQuestions.length} 题
                              </span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {aiExplain.similarQuestions.map((sq, idx) => {
                                const answerKey = `${m.id}-${idx}`;
                                const chosen = similarAnswers[answerKey];
                                const isAnswered = Boolean(chosen);
                                const isCorrect =
                                  isAnswered &&
                                  chosen.trim().toLowerCase() ===
                                    sq.correctAnswer.trim().toLowerCase();

                                return (
                                  <div
                                    key={answerKey}
                                    className="bg-white border border-indigo-100 rounded-lg p-3.5 space-y-2.5"
                                  >
                                    <div className="text-xs font-semibold text-slate-900 leading-relaxed">
                                      {idx + 1}. {sq.prompt}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      {sq.options.map((opt) => {
                                        const isThisChosen = chosen === opt;
                                        const isThisCorrect =
                                          opt.trim().toLowerCase() ===
                                          sq.correctAnswer.trim().toLowerCase();
                                        let btnStyle =
                                          'bg-slate-50 border-slate-200 text-slate-700 hover:bg-indigo-50 hover:border-indigo-200';
                                        if (isAnswered) {
                                          if (isThisCorrect) {
                                            btnStyle =
                                              'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold';
                                          } else if (isThisChosen) {
                                            btnStyle =
                                              'bg-red-50 border-red-300 text-red-800 line-through';
                                          }
                                        }
                                        return (
                                          <button
                                            key={opt}
                                            type="button"
                                            onClick={() =>
                                              setSimilarAnswers((prev) => ({
                                                ...prev,
                                                [answerKey]: opt,
                                              }))
                                            }
                                            className={`px-2.5 py-1.5 text-left text-xs rounded-md border transition-colors ${btnStyle}`}
                                          >
                                            {opt}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    {isAnswered && (
                                      <div
                                        className={`text-xs rounded-md p-2 border ${
                                          isCorrect
                                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                            : 'bg-amber-50/70 border-amber-200 text-amber-900'
                                        }`}
                                      >
                                        <div className="font-semibold">
                                          {isCorrect
                                            ? '回答正确！已掌握该同类变式考点。'
                                            : `回答有误，正确答案为：${sq.correctAnswer}`}
                                        </div>
                                        <div className="mt-0.5 text-slate-700">
                                          解析：{sq.explanationZh}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Retry */}
                {!m.mastered && (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    {linkedQ?.options ? (
                      <select
                        aria-label={`重选 ${m.knowledgeLabel} 答案`}
                        value={retryInputs[m.id] ?? ''}
                        onChange={(e) =>
                          setRetryInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white"
                      >
                        <option value="">选择正确答案重练...</option>
                        {linkedQ.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        aria-label="输入订正答案"
                        value={retryInputs[m.id] ?? ''}
                        onChange={(e) =>
                          setRetryInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        placeholder="输入订正答案..."
                        className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white w-56"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => handleInlineRetry(m)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                    >
                      提交重做
                    </button>
                    {fb === false && (
                      <span className="text-xs text-red-700">仍不一致，请查看上方解析再试一次</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <MistakePrintCardsModal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        filteredMistakes={filteredMistakes}
        allEffectiveMistakes={effectiveMistakes}
        questionsById={questionsById}
      />
    </div>
  );
};
