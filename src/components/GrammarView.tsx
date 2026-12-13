import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Grid,
  Lightbulb,
  RotateCcw,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { GrammarPoint, QuizQuestion } from '../types/learning';
import {
  SIXTEEN_TENSE_MATRIX,
  TENSE_ASPECT_LABELS,
  TENSE_TIME_LABELS,
} from '../data/englishInUseGrammar';
import { speakEnglishText } from '../utils/audioSpeech';
import { isQuestionCorrect } from '../utils/quizEngine';
import { GrammarSvgAnimator } from './GrammarSvgAnimator';

type GrammarCategory = GrammarPoint['category'];

interface GrammarViewProps {
  grammar: GrammarPoint[];
  questions: QuizQuestion[];
  completedGrammarIds: string[];
  ttsRate: number;
  initialGrammarId?: string | null;
  initialGrammarNonce?: number;
  onMarkGrammarCompleted: (grammarId: string) => void;
  onRecordQuestionResult: (question: QuizQuestion, userAnswer: string, isCorrect: boolean) => void;
}

const CATEGORIES: ('全部语法' | GrammarCategory)[] = [
  '全部语法',
  '时态体系',
  '基础语法',
  '动词体系',
  '句子结构',
  '重要句型',
];

export const GrammarView: React.FC<GrammarViewProps> = ({
  grammar,
  questions,
  completedGrammarIds,
  ttsRate,
  initialGrammarId,
  initialGrammarNonce,
  onMarkGrammarCompleted,
  onRecordQuestionResult,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'全部语法' | GrammarCategory>('全部语法');
  const [searchQuery, setSearchQuery] = useState('');
  const [showTenseMatrix, setShowTenseMatrix] = useState(true);
  const [activeGrammarId, setActiveGrammarId] = useState<string>(
    () => initialGrammarId || grammar[0]?.id || '',
  );
  const [practiceAnswers, setPracticeAnswers] = useState<Record<string, string>>({});
  const [practiceSubmitted, setPracticeSubmitted] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!initialGrammarId) return;
    const matched = grammar.find((g) => g.id === initialGrammarId);
    if (!matched) return;
    setSelectedCategory(matched.category);
    setSearchQuery('');
    setActiveGrammarId(matched.id);
    setShowTenseMatrix(false);
  }, [initialGrammarId, initialGrammarNonce, grammar]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { 全部语法: grammar.length };
    for (const cat of CATEGORIES) {
      if (cat !== '全部语法') {
        counts[cat] = grammar.filter((g) => g.category === cat).length;
      }
    }
    return counts;
  }, [grammar]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return grammar.filter((g) => {
      const matchCat = selectedCategory === '全部语法' || g.category === selectedCategory;
      if (!matchCat) return false;
      if (!q) return true;
      const inTitle = g.title.toLowerCase().includes(q);
      const inSubtitle = g.subtitle.toLowerCase().includes(q);
      const inPlain = g.plainExplanation.toLowerCase().includes(q);
      const inStruct = g.structures.some((s) => s.toLowerCase().includes(q));
      const inEx = g.examples.some(
        (ex) => ex.en.toLowerCase().includes(q) || ex.zh.toLowerCase().includes(q),
      );
      return inTitle || inSubtitle || inPlain || inStruct || inEx;
    });
  }, [grammar, selectedCategory, searchQuery]);

  const activePoint = useMemo(() => {
    return (
      filteredList.find((g) => g.id === activeGrammarId) ??
      grammar.find((g) => g.id === activeGrammarId) ??
      filteredList[0] ??
      grammar[0]
    );
  }, [filteredList, grammar, activeGrammarId]);

  const linkedQuestions = useMemo(() => {
    if (!activePoint) return [];
    const byId = new Map(questions.map((q) => [q.id, q]));
    const ordered: QuizQuestion[] = [];
    const seen = new Set<string>();

    for (const exId of activePoint.exerciseIds) {
      const found = byId.get(exId);
      if (found && !seen.has(found.id)) {
        ordered.push(found);
        seen.add(found.id);
      }
    }

    for (const q of questions) {
      if (q.knowledgeId === activePoint.id && !seen.has(q.id)) {
        ordered.push(q);
        seen.add(q.id);
      }
    }

    return ordered;
  }, [activePoint, questions]);

  const sectionPracticeStats = useMemo(() => {
    let answered = 0;
    let correct = 0;
    for (const q of linkedQuestions) {
      if (practiceSubmitted[q.id]) {
        answered += 1;
        if (isQuestionCorrect(q, practiceAnswers[q.id] ?? '')) {
          correct += 1;
        }
      }
    }
    return { answered, correct, total: linkedQuestions.length };
  }, [linkedQuestions, practiceAnswers, practiceSubmitted]);

  const handleResetSectionPractice = () => {
    if (linkedQuestions.length === 0) return;
    setPracticeAnswers((prev) => {
      const next = { ...prev };
      for (const q of linkedQuestions) delete next[q.id];
      return next;
    });
    setPracticeSubmitted((prev) => {
      const next = { ...prev };
      for (const q of linkedQuestions) delete next[q.id];
      return next;
    });
  };

  const activeMatrixCell = useMemo(() => {
    if (!activePoint) return undefined;
    return SIXTEEN_TENSE_MATRIX.find((cell) => cell.grammarId === activePoint.id);
  }, [activePoint]);

  if (!activePoint) return null;

  const isDone = completedGrammarIds.includes(activePoint.id);

  const handleSelectFromMatrix = (grammarId: string) => {
    if (selectedCategory !== '全部语法' && selectedCategory !== '时态体系') {
      setSelectedCategory('时态体系');
    }
    setSearchQuery('');
    setActiveGrammarId(grammarId);
  };

  return (
    <div className="space-y-6">
      {/* Header & Search Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">语法学习中心</h1>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
              参考 English Grammar in Use 体系 · 16 大完整时态 + 5 大核心模块
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            涵盖英语全部 16 大时态（4 时间 × 4 体态）及基础词法、动词体系、从句结构与特殊句型，配标志词典型例句与即时互动练习
          </p>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索时态、公式、标志词或例句..."
            aria-label="搜索语法知识点"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Category Filter Tabs with Item Counts */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            const count = categoryCounts[cat] ?? 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  const first = grammar.find((g) => cat === '全部语法' || g.category === cat);
                  if (first) setActiveGrammarId(first.id);
                }}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`text-xs px-1.5 py-0.5 rounded ${
                    active ? 'bg-blue-700 text-blue-100' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowTenseMatrix((prev) => !prev)}
          className="px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 transition-colors"
        >
          <Grid className="w-3.5 h-3.5" />
          <span>{showTenseMatrix ? '收起 16 大时态全景矩阵' : '展开 16 大时态全景矩阵 (4×4)'}</span>
          {showTenseMatrix ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* 16 English Tenses 4x4 Interactive Matrix (4 Times x 4 Aspects) */}
      {showTenseMatrix && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Grid className="w-4 h-4 text-blue-600" />
                <span>英语 16 大时态全景矩阵（4 时间维度 × 4 动作体态）</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                点击矩阵中任意一个时态方格，即可直接跳转到该时态的详细结构、标志词、典型例句与专练题目
              </p>
            </div>
            <div className="text-xs text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md font-medium">
              当前选中：<span className="font-bold text-blue-700">{activePoint.title}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr>
                  <th className="p-2.5 text-xs font-bold text-slate-600 bg-slate-100 border border-slate-200 w-36">
                    时间 \ 体态 (Aspect)
                  </th>
                  {TENSE_ASPECT_LABELS.map((asp) => (
                    <th
                      key={asp.key}
                      className="p-2.5 bg-slate-50 border border-slate-200 align-top"
                    >
                      <div className="text-xs font-bold text-slate-900">{asp.zh}</div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">{asp.en}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TENSE_TIME_LABELS.map((tm) => (
                  <tr key={tm.key}>
                    <td className="p-2.5 bg-slate-50 border border-slate-200 align-middle">
                      <div className="text-xs font-bold text-slate-900">{tm.zh}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{tm.desc}</div>
                    </td>
                    {TENSE_ASPECT_LABELS.map((asp) => {
                      const cell = SIXTEEN_TENSE_MATRIX.find(
                        (c) => c.time === tm.key && c.aspect === asp.key,
                      );
                      if (!cell) return <td key={asp.key} className="border border-slate-200" />;
                      const isCellActive = activePoint.id === cell.grammarId;
                      const isCellDone = completedGrammarIds.includes(cell.grammarId);
                      return (
                        <td
                          key={cell.grammarId}
                          className="p-1.5 border border-slate-200 align-top"
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectFromMatrix(cell.grammarId)}
                            className={`w-full text-left p-2.5 rounded-lg border transition-all ${
                              isCellActive
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-white hover:bg-blue-50/60 text-slate-800 border-slate-200/80'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold">{cell.zhName}</span>
                              {isCellDone && (
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isCellActive ? 'text-emerald-200' : 'text-emerald-600'
                                  }`}
                                />
                              )}
                            </div>
                            <div
                              className={`text-[11px] font-mono font-semibold mt-1 px-1.5 py-0.5 rounded inline-block ${
                                isCellActive
                                  ? 'bg-blue-700 text-blue-100'
                                  : 'bg-slate-100 text-blue-700'
                              }`}
                            >
                              {cell.formula}
                            </div>
                            <div
                              className={`text-[11px] mt-1 line-clamp-1 ${
                                isCellActive ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              标志: {cell.timeSignal}
                            </div>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Navigation List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3 space-y-1.5 max-h-[820px] overflow-y-auto">
          <div className="px-2 py-1.5 flex items-center justify-between text-xs text-slate-500 border-b border-slate-100">
            <span>
              当前列表 ({filteredList.length} 项)
            </span>
            <span>已完成 {completedGrammarIds.length}/{grammar.length}</span>
          </div>
          {filteredList.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              未找到匹配的语法点，请尝试其他关键词或切换分类。
            </div>
          ) : (
            filteredList.map((item) => {
              const active = item.id === activePoint.id;
              const done = completedGrammarIds.includes(item.id);
              const matrixInfo = SIXTEEN_TENSE_MATRIX.find((m) => m.grammarId === item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveGrammarId(item.id)}
                  className={`w-full text-left p-3 rounded-lg transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? 'bg-blue-50 border border-blue-200 text-blue-950'
                      : 'hover:bg-slate-50 text-slate-800 border border-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {item.category}
                      </span>
                      {matrixInfo && (
                        <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-blue-100/80 text-blue-800">
                          {matrixInfo.formula}
                        </span>
                      )}
                      {item.exerciseIds.length > 0 && (
                        <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                          {item.exerciseIds.length} 题专练
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-semibold truncate">{item.title}</div>
                    <div className="text-xs text-slate-500 line-clamp-1 mt-0.5">{item.subtitle}</div>
                  </div>
                  {done && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />}
                </button>
              );
            })
          )}
        </div>

        {/* Right 9-Section Detail Card */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          {/* Top Title & Status */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-blue-50 text-blue-700">
                  {activePoint.category}
                </span>
                {activeMatrixCell && (
                  <>
                    <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                      核心公式：{activeMatrixCell.formula}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                      English in Use {activeMatrixCell.egiuUnits}
                    </span>
                  </>
                )}
                <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  来源：{activePoint.source}
                </span>
              </div>
              <h2 className="text-xl font-bold text-slate-900">{activePoint.title}</h2>
              <p className="text-sm text-slate-600 mt-0.5">{activePoint.subtitle}</p>
            </div>

            <button
              type="button"
              onClick={() => onMarkGrammarCompleted(activePoint.id)}
              disabled={isDone}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                isDone
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isDone ? '已掌握该语法' : '标记为已掌握'}</span>
            </button>
          </div>

          {/* Interactive SVG Diagram */}
          <GrammarSvgAnimator type={activePoint.animationType} title={activePoint.title} />

          {/* 1. 概念白话解释 */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600" />
              <span>1. 概念白话解释（English in Use 核心语境）</span>
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 border border-slate-200/80 rounded-lg p-3.5">
              {activePoint.plainExplanation}
            </p>
          </section>

          {/* 2. 结构公式 & 3. 适用条件与标志词 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="bg-blue-50/50 border border-blue-200 rounded-xl p-4 space-y-2">
              <h3 className="text-sm font-bold text-blue-950">2. 核心结构公式</h3>
              <ul className="space-y-1.5 text-sm text-blue-900 font-medium">
                {activePoint.structures.map((st, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-blue-600 font-bold">•</span>
                    <span>{st}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">3. 适用条件与时间标志词</h3>
              <ul className="space-y-1.5 text-sm text-slate-700">
                {activePoint.usageConditions.map((cond, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-slate-400 font-bold">•</span>
                    <span>{cond}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* 4. 典型例句（体现时态/语法标志，支持发音与高亮对照） */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                4. 典型例句（含时态/语法标志高亮与语音朗读）
              </h3>
              <span className="text-xs text-slate-500">
                点击右侧喇叭可按当前口音朗读整句
              </span>
            </div>
            <div className="space-y-2.5">
              {activePoint.examples.map((ex, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-lg border border-slate-200 bg-white flex items-start justify-between gap-3 hover:border-blue-200 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-slate-900">{ex.en}</div>
                    <div className="text-xs text-slate-600">{ex.zh}</div>
                    {ex.highlight && (
                      <div className="pt-0.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                          <span>核心结构与时间标志：</span>
                          <span className="text-blue-700">{ex.highlight}</span>
                        </span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => speakEnglishText(ex.en, ttsRate)}
                    aria-label={`朗读例句 ${ex.en}`}
                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg shrink-0"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* 5. 肯定 / 否定 / 疑问句转换 */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">5. 肯定 / 否定 / 疑问句转换</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
              <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200">
                <div className="text-xs font-bold text-emerald-800 mb-1">肯定句 (Affirmative)</div>
                <div className="font-medium text-slate-900">{activePoint.sentenceForms.affirmative}</div>
              </div>
              <div className="p-3 rounded-lg bg-rose-50/60 border border-rose-200">
                <div className="text-xs font-bold text-rose-800 mb-1">否定句 (Negative)</div>
                <div className="font-medium text-slate-900">{activePoint.sentenceForms.negative}</div>
              </div>
              <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200">
                <div className="text-xs font-bold text-blue-800 mb-1">疑问句 (Question)</div>
                <div className="font-medium text-slate-900">{activePoint.sentenceForms.question}</div>
              </div>
            </div>
          </section>

          {/* 6. 常见错误对比 & 7. 易混点辨析 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="space-y-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>6. 常见错误对比</span>
              </h3>
              <div className="space-y-2">
                {activePoint.commonMistakes.map((m, idx) => (
                  <div key={idx} className="p-3 rounded-lg border border-amber-200 bg-amber-50/40 text-xs space-y-1">
                    <div className="text-rose-700 line-through">❌ 错误：{m.wrong}</div>
                    <div className="text-emerald-800 font-semibold">✅ 正确：{m.right}</div>
                    <div className="text-slate-700 pt-1">{m.reason}</div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>7. 易混点对比</span>
              </h3>
              <div className="space-y-2">
                {activePoint.comparison.map((c, idx) => (
                  <div key={idx} className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1">
                    <div className="font-bold text-slate-900">{c.vsTopic}</div>
                    <div className="text-slate-700 leading-relaxed">{c.difference}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* 8. 记忆技巧 */}
          <section className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start gap-3">
            <Lightbulb className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-amber-900">8. 速记口诀与技巧</div>
              <div className="text-sm font-medium text-amber-950 mt-0.5">{activePoint.memoryTip}</div>
            </div>
          </section>

          {/* 9. 即时小练习 */}
          <section className="space-y-3.5 border-t border-slate-200 pt-5" data-testid="grammar-instant-practice">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>9. 即时小练习（阅读完语法规则后立即检验）</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                    共 {linkedQuestions.length} 道典型考题
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  精选该时态/语法点的标志词辨析、句型转换与中考易错陷阱题，点击选项即可即时判分并查看解析
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sectionPracticeStats.total > 0 && (
                  <span
                    data-testid="grammar-practice-progress"
                    className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                      sectionPracticeStats.answered === sectionPracticeStats.total &&
                      sectionPracticeStats.correct === sectionPracticeStats.total
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    已练习 {sectionPracticeStats.answered}/{sectionPracticeStats.total} 题 · 答对{' '}
                    {sectionPracticeStats.correct} 题
                  </span>
                )}
                {sectionPracticeStats.answered > 0 && (
                  <button
                    type="button"
                    data-testid="grammar-practice-reset"
                    onClick={handleResetSectionPractice}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>重新练习本节</span>
                  </button>
                )}
              </div>
            </div>

            {sectionPracticeStats.total > 0 &&
              sectionPracticeStats.answered === sectionPracticeStats.total && (
                <div
                  className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
                    sectionPracticeStats.correct === sectionPracticeStats.total
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-blue-50 border-blue-200 text-blue-900'
                  }`}
                >
                  <div className="font-semibold">
                    {sectionPracticeStats.correct === sectionPracticeStats.total
                      ? `太棒了！本节 ${sectionPracticeStats.total} 道典型练习题全部答对（正确率 100%）！`
                      : `本节练习已完成：共答对 ${sectionPracticeStats.correct} / ${sectionPracticeStats.total} 题（正确率 ${Math.round(
                          (sectionPracticeStats.correct / sectionPracticeStats.total) * 100,
                        )}%），错题已自动记入错题本。`}
                  </div>
                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => onMarkGrammarCompleted(activePoint.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1 transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>标记本节语法已掌握</span>
                    </button>
                  )}
                </div>
              )}

            {linkedQuestions.length === 0 ? (
              <p className="text-xs text-slate-500">可在综合练习题库中继续完成专项训练。</p>
            ) : (
              <div className="space-y-3">
                {linkedQuestions.map((q, idx) => {
                  const chosen = practiceAnswers[q.id] ?? '';
                  const submitted = Boolean(practiceSubmitted[q.id]);
                  const isCorrect = submitted && isQuestionCorrect(q, chosen);
                  const ansDisplay = Array.isArray(q.correctAnswer)
                    ? q.correctAnswer.join(' / ')
                    : q.correctAnswer;
                  const diffLabel =
                    q.difficulty === 1 ? '基础必会' : q.difficulty === 2 ? '核心应用' : '高频易错陷阱';

                  return (
                    <div
                      key={q.id}
                      data-testid={`grammar-question-card-${idx + 1}`}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-blue-600 text-white">
                            第 {idx + 1} 题
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                              q.difficulty === 3
                                ? 'bg-amber-100 text-amber-900'
                                : q.difficulty === 2
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {diffLabel}
                          </span>
                          {q.knowledgeLabel && (
                            <span className="text-[11px] text-slate-500 font-medium">
                              考点：{q.knowledgeLabel}
                            </span>
                          )}
                        </div>
                        {submitted && (
                          <span
                            className={`text-xs font-bold ${
                              isCorrect ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {isCorrect ? '✓ 已答对' : '✗ 待订正'}
                          </span>
                        )}
                      </div>

                      <div className="text-sm font-semibold text-slate-900">{q.prompt}</div>
                      {q.options ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => {
                                setPracticeAnswers((p) => ({ ...p, [q.id]: opt }));
                                setPracticeSubmitted((p) => ({ ...p, [q.id]: true }));
                                onRecordQuestionResult(q, opt, isQuestionCorrect(q, opt));
                              }}
                              className={`text-left px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                                chosen === opt
                                  ? isQuestionCorrect(q, opt)
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                                    : 'bg-rose-50 border-rose-400 text-rose-900'
                                  : submitted && isQuestionCorrect(q, opt)
                                    ? 'bg-emerald-50/50 border-emerald-300 text-emerald-900'
                                    : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {submitted && (
                        <div
                          className={`p-2.5 rounded-lg text-xs ${
                            isCorrect
                              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                              : 'bg-rose-50 text-rose-900 border border-rose-200'
                          }`}
                        >
                          <div className="font-bold">
                            {isCorrect ? '回答正确！' : `回答有误，正确答案：${ansDisplay}`}
                          </div>
                          <div className="mt-1 text-slate-700 leading-relaxed">{q.explanationZh}</div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
