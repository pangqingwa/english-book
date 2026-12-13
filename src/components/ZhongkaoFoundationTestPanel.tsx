import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  BookId,
  QuizAttemptRecord,
  QuizQuestion,
  VocabularyWord,
} from '../types/learning';
import { gradeQuizAttempt, type GradedQuizResult } from '../utils/quizEngine';
import {
  buildFoundationTestQuestions,
  summarizeFoundationDiagnostics,
  type FoundationDimension,
} from '../utils/zhongkaoFoundationTest';

interface ZhongkaoFoundationTestPanelProps {
  questions: QuizQuestion[];
  vocabulary: VocabularyWord[];
  currentBookId: BookId;
  onCompleteFoundationTest: (graded: GradedQuizResult, attempt: QuizAttemptRecord) => void;
  onGoToMistakes: () => void;
}

const DIMENSION_OPTIONS: { id: FoundationDimension; label: string; desc: string }[] = [
  { id: 'mixed', label: '综合基础全测', desc: '语法单选 + 词汇辨析 + 拼写填空混合诊断' },
  { id: 'vocabulary', label: '词汇基础辨析', desc: '聚焦中考高频词义与词性识别' },
  { id: 'grammar', label: '核心语法基础', desc: '聚焦时态、语态、从句与固定句型' },
  { id: 'spelling', label: '词形与拼写填空', desc: '根据释义与提示拼写完整英文单词' },
];

export const ZhongkaoFoundationTestPanel: React.FC<ZhongkaoFoundationTestPanelProps> = ({
  questions,
  vocabulary,
  currentBookId,
  onCompleteFoundationTest,
  onGoToMistakes,
}) => {
  const [dimension, setDimension] = useState<FoundationDimension>('mixed');
  const [questionCount, setQuestionCount] = useState<5 | 10 | 15>(5);
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [startedAt, setStartedAt] = useState<number>(0);
  const [gradedResult, setGradedResult] = useState<GradedQuizResult | null>(null);

  const isRunning = activeQuestions.length > 0 && !gradedResult;

  const startTest = () => {
    const picked = buildFoundationTestQuestions({
      questions,
      vocabulary,
      dimension,
      count: questionCount,
      currentBookId,
      seed: `${dimension}-${questionCount}-${Date.now()}`,
    });
    setActiveQuestions(picked);
    setAnswers({});
    setStartedAt(Date.now());
    setGradedResult(null);
  };

  const handleAnswerChange = (questionId: string, val: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: val }));
  };

  const handleSubmitTest = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeQuestions.length === 0) return;

    const graded = gradeQuizAttempt(activeQuestions, answers);
    const durationSec = Math.max(5, Math.round((Date.now() - startedAt) / 1000));
    const dimLabel = DIMENSION_OPTIONS.find((d) => d.id === dimension)?.label ?? '基础测试';

    const attempt: QuizAttemptRecord = {
      id: `zk-fd-${Date.now()}`,
      mode: `zhongkao_foundation_${dimension}`,
      title: `中考基础测试 · ${dimLabel} (${activeQuestions.length}题)`,
      score: graded.score,
      totalPoints: graded.totalPoints,
      correctCount: graded.correctCount,
      totalCount: graded.totalCount,
      durationSec,
      timestamp: Date.now(),
      moduleBreakdown: graded.moduleBreakdown,
    };

    setGradedResult(graded);
    onCompleteFoundationTest(graded, attempt);
  };

  const diagnostic = useMemo(
    () => (gradedResult ? summarizeFoundationDiagnostics(gradedResult) : null),
    [gradedResult],
  );

  const answeredCount = activeQuestions.filter((q) => Boolean(answers[q.id]?.trim())).length;

  return (
    <section
      data-testid="zhongkao-foundation-test"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500">
            即时自动判分 · 错题同步错题本与知识掌握度引擎
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            中考基础测试模块
          </h3>
          <p className="text-xs text-slate-600">
            快速检测词汇辨析、核心语法单选与词形拼写基础，自动输出分项准确率与巩固建议。
          </p>
        </div>

        {(isRunning || gradedResult) && (
          <button
            type="button"
            onClick={() => {
              setActiveQuestions([]);
              setGradedResult(null);
              setAnswers({});
            }}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>重新配置测试</span>
          </button>
        )}
      </div>

      {/* Config Panel */}
      {!isRunning && !gradedResult && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {DIMENSION_OPTIONS.map((opt) => {
              const selected = dimension === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`foundation-dim-${opt.id}`}
                  onClick={() => setDimension(opt.id)}
                  className={`p-4 rounded-xl border text-left transition-colors space-y-1.5 ${
                    selected
                      ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-500/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="font-display text-sm font-bold text-slate-900">
                    {opt.label}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium text-slate-700">抽题数量：</span>
              <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                {([5, 10, 15] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    data-testid={`foundation-count-${cnt}`}
                    onClick={() => setQuestionCount(cnt)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md font-mono tabular-nums transition-colors ${
                      questionCount === cnt
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cnt} 题
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="foundation-start-btn"
              onClick={startTest}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-2"
            >
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              <span>开始基础测试</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Test Form */}
      {isRunning && (
        <form onSubmit={handleSubmitTest} className="space-y-4" data-testid="foundation-active-form">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 font-mono tabular-nums">
            <span>
              已作答 {answeredCount}/{activeQuestions.length} 题
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              <span>完成全部题目后点击底部交卷</span>
            </span>
          </div>

          <div className="space-y-4">
            {activeQuestions.map((q, idx) => {
              const userVal = answers[q.id] ?? '';
              return (
                <div
                  key={q.id}
                  data-testid={`foundation-q-${idx + 1}`}
                  className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      第 {idx + 1} 题 · {q.knowledgeLabel}
                    </span>
                    <span className="font-mono tabular-nums">{q.points} 分</span>
                  </div>

                  <div className="text-sm font-medium text-slate-900 leading-relaxed">
                    {q.prompt}
                  </div>

                  {q.options && q.options.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => {
                        const checked = userVal === opt;
                        const optLetter = String.fromCharCode(65 + optIdx);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => handleAnswerChange(q.id, opt)}
                            className={`text-left rounded-lg border px-3.5 py-2.5 text-xs transition-colors flex items-center gap-2 ${
                              checked
                                ? 'border-blue-600 bg-blue-50 text-blue-900 font-medium'
                                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100 text-slate-800'
                            }`}
                          >
                            <span className="font-mono font-bold text-slate-500">{optLetter}.</span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <label className="block">
                      <span className="sr-only">第 {idx + 1} 题作答输入</span>
                      <input
                        type="text"
                        value={userVal}
                        onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                        placeholder="请输入英文答案或拼写..."
                        className="w-full max-w-md border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white focus-visible:outline-2 focus-visible:outline-blue-600"
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              data-testid="foundation-submit-btn"
              className="px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              提交答卷并自动批改
            </button>
          </div>
        </form>
      )}

      {/* Result Report */}
      {gradedResult && diagnostic && (
        <div className="space-y-5" data-testid="foundation-result-panel">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-blue-700">
                诊断评级：{diagnostic.masteryTierLabel}
              </div>
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                  {diagnostic.accuracyPct}%
                </span>
                <span className="text-xs text-slate-600 tabular-nums">
                  答对 {diagnostic.correctCount} / {diagnostic.totalQuestions} 题
                </span>
              </div>
              <p className="text-xs text-slate-600">{diagnostic.adviceZh}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {gradedResult.correctCount < gradedResult.totalCount && (
                <button
                  type="button"
                  onClick={onGoToMistakes}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                >
                  查看错题本
                </button>
              )}
              <button
                type="button"
                onClick={startTest}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                重新抽题再测
              </button>
            </div>
          </div>

          {/* Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {diagnostic.breakdown.map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-200 p-3.5 bg-white flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-medium text-slate-800">{item.label}</span>
                <span className="font-mono font-bold tabular-nums text-slate-900">
                  {item.correct}/{item.total} ({item.accuracyPct}%)
                </span>
              </div>
            ))}
          </div>

          {/* Per-Question Explanations */}
          <div className="space-y-3">
            {gradedResult.items.map((item, idx) => (
              <div
                key={item.question.id}
                className={`rounded-xl border p-4 space-y-2 ${
                  item.isCorrect
                    ? 'border-emerald-200 bg-emerald-50/30'
                    : 'border-red-200 bg-red-50/30'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="text-sm font-medium text-slate-900">
                    {idx + 1}. {item.question.prompt}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                      item.isCorrect ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {item.isCorrect ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>正确</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4" aria-hidden="true" />
                        <span>待订正</span>
                      </>
                    )}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  你的答案：<strong className="text-slate-900">{item.userAnswer || '未作答'}</strong>
                  <span className="mx-2 text-slate-300">|</span>
                  参考答案：
                  <strong className="text-emerald-700">
                    {Array.isArray(item.question.correctAnswer)
                      ? item.question.correctAnswer.join(' / ')
                      : item.question.correctAnswer}
                  </strong>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  解析：{item.question.explanationZh}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
