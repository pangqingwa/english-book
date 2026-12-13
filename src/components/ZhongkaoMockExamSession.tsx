import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Flag,
  HelpCircle,
  Pause,
  Play,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import {
  formatCountdownSeconds,
  getTimerUrgencyLevel,
  gradeZhongkaoMockExam,
  type MockExamSectionId,
  type ZhongkaoMockExamPaper,
  type ZhongkaoMockGradeReport,
} from '../utils/zhongkaoMockExam';
import type { Zhongkao150ContentBlock, Zhongkao150Passage } from '../utils/zhongkao150Parser';
import { ContextContent } from './ContextContent';

interface ZhongkaoMockExamSessionProps {
  paper: ZhongkaoMockExamPaper;
  onComplete: (report: ZhongkaoMockGradeReport) => void;
  onRerollPaper: () => void;
  onExit: () => void;
  onGoToMistakes: () => void;
}

const GRAMMAR_TYPE_LABELS: Record<string, string> = {
  single_choice: '单选题',
  multiple_choice: '多选题',
  true_false: '判断题',
  fill_blank: '填空题',
  spelling: '单词拼写',
  word_order: '连词成句',
  error_correction: '单句改错',
  phonetic_match: '语音辨析',
};

function renderFormattedPassageText(text: string, keyPrefix: string): React.ReactNode {
  const tokens = text.split(/(<u>.*?<\/u>)/gi);
  return tokens.map((token, idx) => {
    const match = token.match(/^<u>(.*?)<\/u>$/i);
    if (match) {
      return (
        <u
          key={`${keyPrefix}-u-${idx}`}
          className="underline decoration-blue-600 decoration-2 underline-offset-4 font-semibold text-slate-950"
        >
          {match[1]}
        </u>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{token}</React.Fragment>;
  });
}

function renderStructuredTable(block: Zhongkao150ContentBlock, keyPrefix: string) {
  if (!block.headers && !block.rows) return null;
  return (
    <div key={keyPrefix} className="overflow-x-auto rounded-lg border border-slate-200 my-2">
      <table className="w-full text-xs text-left border-collapse">
        {block.headers && block.headers.length > 0 && (
          <thead className="bg-slate-50 text-slate-700">
            <tr>
              {block.headers.map((h, i) => (
                <th key={`${keyPrefix}-h-${i}`} className="px-3 py-2 border-b border-slate-200 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody className="divide-y divide-slate-100">
          {(block.rows ?? []).map((row, rIdx) => (
            <tr key={`${keyPrefix}-r-${rIdx}`} className="bg-white">
              {row.map((cell, cIdx) => (
                <td key={`${keyPrefix}-c-${rIdx}-${cIdx}`} className="px-3 py-2 text-slate-800">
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

export const ZhongkaoMockExamSession: React.FC<ZhongkaoMockExamSessionProps> = ({
  paper,
  onComplete,
  onRerollPaper,
  onExit,
  onGoToMistakes,
}) => {
  const initialSection: MockExamSectionId =
    paper.grammarQuestions.length > 0
      ? 'grammar'
      : paper.clozeEntries.length > 0
        ? 'cloze'
        : 'reading';

  const totalTimeSec = Math.max(60, paper.config.timeLimitMin * 60);

  const [activeSection, setActiveSection] = useState<MockExamSectionId>(initialSection);
  const [activeClozeIdx, setActiveClozeIdx] = useState(0);
  const [activeClozeBlankNum, setActiveClozeBlankNum] = useState<number>(
    () => paper.clozeEntries[0]?.passage.questions[0]?.number ?? 1,
  );
  const [activeReadingIdx, setActiveReadingIdx] = useState(0);

  const [grammarAnswers, setGrammarAnswers] = useState<Record<string, string | string[]>>({});
  const [passageAnswers, setPassageAnswers] = useState<Record<string, Record<number, string>>>({});
  const [flaggedKeys, setFlaggedKeys] = useState<Record<string, boolean>>({});

  const [elapsedSec, setElapsedSec] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [hideTimer, setHideTimer] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [report, setReport] = useState<ZhongkaoMockGradeReport | null>(null);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong'>('all');

  const completedRef = useRef(false);
  const grammarItemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const readingQuestionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Reset state whenever a brand new paper is passed
  useEffect(() => {
    const startSec: MockExamSectionId =
      paper.grammarQuestions.length > 0
        ? 'grammar'
        : paper.clozeEntries.length > 0
          ? 'cloze'
          : 'reading';
    setActiveSection(startSec);
    setActiveClozeIdx(0);
    setActiveClozeBlankNum(paper.clozeEntries[0]?.passage.questions[0]?.number ?? 1);
    setActiveReadingIdx(0);
    setGrammarAnswers({});
    setPassageAnswers({});
    setFlaggedKeys({});
    setElapsedSec(0);
    setIsPaused(false);
    setHideTimer(false);
    setShowSubmitConfirm(false);
    setShowExitConfirm(false);
    setReport(null);
    setReviewFilter('all');
    completedRef.current = false;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [paper.id]);

  // Countdown tick
  useEffect(() => {
    if (report || isPaused) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [report, isPaused]);

  const submitPaper = (timedOut: boolean) => {
    if (completedRef.current) return;
    completedRef.current = true;
    const result = gradeZhongkaoMockExam({
      paper,
      grammarAnswers,
      passageAnswers,
      elapsedSec: timedOut ? totalTimeSec : elapsedSec,
      timedOut,
    });
    setReport(result);
    setShowSubmitConfirm(false);
    setIsPaused(false);
    onComplete(result);
  };

  // Auto-submit when countdown hits 00:00
  useEffect(() => {
    if (!report && !isPaused && elapsedSec >= totalTimeSec) {
      submitPaper(true);
    }
  }, [elapsedSec, totalTimeSec, report, isPaused]);

  const remainingSec = Math.max(0, totalTimeSec - elapsedSec);
  const urgency = getTimerUrgencyLevel(remainingSec, totalTimeSec);

  const toggleFlag = (key: string) => {
    setFlaggedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setPassageAnswer = (passageId: string, qNumber: number, value: string) => {
    setPassageAnswers((prev) => ({
      ...prev,
      [passageId]: {
        ...(prev[passageId] ?? {}),
        [qNumber]: value,
      },
    }));
  };

  // Answer counts across all 3 sections
  const progressStats = useMemo(() => {
    const grammarAnswered = paper.grammarQuestions.filter((q) => {
      const val = grammarAnswers[q.id];
      return Array.isArray(val) ? val.length > 0 : Boolean(val && val.trim());
    }).length;

    const clozeTotal = paper.clozeEntries.reduce(
      (s, e) => s + e.passage.questions.length,
      0,
    );
    const clozeAnswered = paper.clozeEntries.reduce((s, e) => {
      const map = passageAnswers[e.passage.id] ?? {};
      return s + e.passage.questions.filter((q) => Boolean(map[q.number]?.trim())).length;
    }, 0);

    const readingTotal = paper.readingEntries.reduce(
      (s, e) => s + e.passage.questions.length,
      0,
    );
    const readingAnswered = paper.readingEntries.reduce((s, e) => {
      const map = passageAnswers[e.passage.id] ?? {};
      return s + e.passage.questions.filter((q) => Boolean(map[q.number]?.trim())).length;
    }, 0);

    const totalAnswered = grammarAnswered + clozeAnswered + readingAnswered;
    const flaggedCount = Object.values(flaggedKeys).filter(Boolean).length;

    return {
      grammarAnswered,
      grammarTotal: paper.grammarQuestions.length,
      clozeAnswered,
      clozeTotal,
      readingAnswered,
      readingTotal,
      totalAnswered,
      totalItems: paper.totalItemCount,
      flaggedCount,
    };
  }, [paper, grammarAnswers, passageAnswers, flaggedKeys]);

  const activeClozeEntry = paper.clozeEntries[activeClozeIdx];
  const activeReadingEntry = paper.readingEntries[activeReadingIdx];

  const handleSelectClozePassage = (idx: number) => {
    setActiveClozeIdx(idx);
    const firstQ = paper.clozeEntries[idx]?.passage.questions[0]?.number ?? 1;
    setActiveClozeBlankNum(firstQ);
  };

  const jumpToGrammarItem = (qId: string) => {
    setActiveSection('grammar');
    window.setTimeout(() => {
      grammarItemRefs.current[qId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 40);
  };

  const jumpToClozeBlank = (passageIdx: number, qNum: number) => {
    setActiveSection('cloze');
    setActiveClozeIdx(passageIdx);
    setActiveClozeBlankNum(qNum);
  };

  const jumpToReadingQuestion = (passageIdx: number, passageId: string, qNum: number) => {
    setActiveSection('reading');
    setActiveReadingIdx(passageIdx);
    window.setTimeout(() => {
      readingQuestionRefs.current[`${passageId}:${qNum}`]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 40);
  };

  // ==================== POST-EXAM DIAGNOSTIC REPORT ====================
  if (report) {
    const sectionCards = [
      report.sections.grammar,
      report.sections.cloze,
      report.sections.reading,
    ].filter((s) => s.totalCount > 0);

    const filteredGrammarItems =
      reviewFilter === 'wrong'
        ? report.grammarItems.filter((i) => !i.isCorrect)
        : report.grammarItems;

    return (
      <div className="space-y-6" data-testid="mock-exam-report">
        {/* Top Hero Summary */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                  试卷编号 {report.paperCode}
                </span>
                <span>{report.title}</span>
                <span>·</span>
                <span className={report.timedOut ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium'}>
                  {report.timedOut ? '倒计时结束自动交卷' : '自主按时交卷'}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-4 pt-1">
                <div className="font-display text-3xl sm:text-4xl font-bold font-mono tabular-nums text-blue-700">
                  {report.totalScore} <span className="text-base font-normal text-slate-500">/ {report.maxScore} 分</span>
                </div>
                <div className="text-sm text-slate-700 tabular-nums">
                  答对 <strong>{report.correctCount}</strong> / {report.totalCount} 题 · 总正确率{' '}
                  <strong className={report.accuracyPct >= 80 ? 'text-emerald-700' : report.accuracyPct >= 60 ? 'text-blue-700' : 'text-amber-700'}>
                    {report.accuracyPct}%
                  </strong>
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    用时 {formatCountdownSeconds(report.elapsedSec)} / 限时{' '}
                    {formatCountdownSeconds(report.timeLimitSec)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="mock-exam-reroll-btn"
                onClick={onRerollPaper}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>再来一套随机模拟卷</span>
              </button>
              {report.wrongGrammarItems.length > 0 && (
                <button
                  type="button"
                  onClick={onGoToMistakes}
                  className="px-4 py-2 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                >
                  去错题本巩固 ({report.wrongGrammarItems.length})
                </button>
              )}
              <button
                type="button"
                data-testid="mock-exam-exit-report-btn"
                onClick={onExit}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>返回中考中心</span>
              </button>
            </div>
          </div>

          {/* 3-Part Score Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
            {sectionCards.map((sec) => {
              const barColor =
                sec.accuracyPct >= 80
                  ? 'bg-emerald-500'
                  : sec.accuracyPct >= 60
                    ? 'bg-blue-600'
                    : 'bg-amber-500';
              return (
                <div
                  key={sec.section}
                  data-testid={`mock-report-section-${sec.section}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">{sec.label}</span>
                    <span className="text-xs font-mono tabular-nums text-slate-600">
                      {sec.score}/{sec.maxScore} 分
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {sec.accuracyPct}%
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      对 {sec.correctCount} / {sec.totalCount} 题
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${barColor} rounded-full transition-all`}
                      style={{ width: `${sec.accuracyPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Detailed Explanations Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-bold text-slate-900">全卷答案与逐题精讲</h3>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setReviewFilter('all')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                reviewFilter === 'all'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              全部题目 ({report.totalCount})
            </button>
            <button
              type="button"
              onClick={() => setReviewFilter('wrong')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                reviewFilter === 'wrong'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              只看错题 ({report.totalCount - report.correctCount})
            </button>
          </div>
        </div>

        {/* Grammar Review */}
        {filteredGrammarItems.length > 0 && (
          <section className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <span className="w-1.5 h-4 bg-blue-600 rounded-full" />
              <span>第一部分：语法专项解析</span>
            </h4>
            {filteredGrammarItems.map((item, idx) => (
              <div
                key={item.question.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    语法 #{idx + 1} · {item.question.knowledgeLabel} · 来源：{item.question.source}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      item.isCorrect ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {item.isCorrect ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>正确 (+{item.earnedPoints}分)</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4" />
                        <span>错误（已自动同步错题本）</span>
                      </>
                    )}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900 whitespace-pre-line">
                  {item.question.prompt}
                </div>
                <div className="text-xs bg-slate-50 rounded-lg p-3 space-y-1">
                  <div>
                    你的答案：<strong className="text-slate-900">{item.userAnswer || '（未作答）'}</strong>
                    <span className="mx-2 text-slate-300">|</span>
                    正确答案：
                    <strong className="text-emerald-700">
                      {Array.isArray(item.question.correctAnswer)
                        ? item.question.correctAnswer.join(' / ')
                        : item.question.correctAnswer}
                    </strong>
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    解析：{item.question.explanationZh}
                  </div>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Cloze & Reading Passage Reviews */}
        {[
          { label: '第二部分：完形填空解析', list: report.clozeReports },
          { label: '第三部分：阅读理解解析', list: report.readingReports },
        ].map((group) => {
          if (group.list.length === 0) return null;
          return (
            <section key={group.label} className="space-y-4">
              <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <span className="w-1.5 h-4 bg-blue-600 rounded-full" />
                <span>{group.label}</span>
              </h4>
              {group.list.map((pReport, pIdx) => {
                const visibleItems =
                  reviewFilter === 'wrong'
                    ? pReport.items.filter((it) => it.status !== 'correct')
                    : pReport.items;
                if (visibleItems.length === 0 && reviewFilter === 'wrong') return null;

                return (
                  <div
                    key={pReport.passage.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <div className="text-xs text-slate-500">
                          TEST {pReport.passage.testNumber} · {pReport.passage.slot} 篇 ·{' '}
                          {pReport.passage.topicZh}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 mt-0.5">
                          第 {pIdx + 1} 篇（{pReport.passage.genre} · {pReport.passage.wordCount} 词）
                        </div>
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-700 bg-slate-100 px-3 py-1 rounded-lg">
                        正确 {pReport.correctCount}/{pReport.totalCount}（{pReport.accuracyPct}%）
                      </div>
                    </div>

                    {pReport.summaryZh && (
                      <div className="text-xs text-slate-700 bg-blue-50/60 border border-blue-100 rounded-lg p-3 leading-relaxed">
                        <strong className="text-blue-900">语篇解读：</strong>
                        {pReport.summaryZh}
                      </div>
                    )}

                    <div className="space-y-2.5">
                      {visibleItems.map((it) => {
                        const qObj = pReport.passage.questions.find(
                          (q) => q.number === it.number,
                        );
                        const isOk = it.status === 'correct';
                        return (
                          <div
                            key={`${pReport.passage.id}-${it.number}`}
                            className="border border-slate-200/80 rounded-lg p-3.5 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">
                                第 {it.number} 题
                                {qObj?.stem ? `：${qObj.stem}` : ''}
                              </span>
                              <span
                                className={`font-medium shrink-0 ${
                                  isOk ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {isOk ? '✓ 正确' : '✗ 错误'}
                              </span>
                            </div>
                            <div className="text-slate-700">
                              你的答案：<strong>{it.userAnswer || '（未作答）'}</strong>
                              <span className="mx-2 text-slate-300">|</span>
                              参考答案：<strong className="text-emerald-700">{it.officialAnswer}</strong>
                            </div>
                            {it.explanationZh && (
                              <div className="text-slate-600 leading-relaxed">
                                详析：{it.explanationZh}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    );
  }

  // ==================== ACTIVE EXAM ROOM ====================
  const timerStyle =
    urgency === 'critical'
      ? 'text-red-700 bg-red-50 border-red-200 animate-pulse'
      : urgency === 'warning'
        ? 'text-amber-800 bg-amber-50 border-amber-200'
        : 'text-slate-900 bg-slate-50 border-slate-200';

  const renderClozePassageInteractive = (passage: Zhongkao150Passage) => {
    const ansMap = passageAnswers[passage.id] ?? {};
    return (
      <div className="space-y-3.5">
        {passage.blocks.map((block, bIdx) => {
          if (block.kind === 'table') {
            return renderStructuredTable(block, `${passage.id}-tbl-${bIdx}`);
          }
          const paragraph = block.text ?? '';
          const parts = paragraph.split(/(_{2,}\s*\d+\s*_{1,})/g);
          return (
            <p
              key={`${passage.id}-p-${bIdx}`}
              className="text-sm sm:text-[15px] leading-8 text-slate-900"
            >
              {parts.map((part, idx) => {
                const m = part.match(/^_{2,}\s*(\d+)\s*_{1,}$/);
                if (!m) return <React.Fragment key={idx}>{part}</React.Fragment>;
                const num = parseInt(m[1], 10);
                const chosenKey = ansMap[num];
                const qObj = passage.questions.find((q) => q.number === num);
                const chosenOpt = qObj?.options.find((o) => o.key === chosenKey);
                const isActive = activeClozeBlankNum === num;
                const isFlagged = Boolean(flaggedKeys[`p:${passage.id}:${num}`]);

                const btnStyle = isActive
                  ? 'border-blue-600 bg-blue-50 text-blue-900 ring-1 ring-blue-500'
                  : chosenOpt
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-slate-300 bg-white text-slate-600 hover:border-blue-400';

                return (
                  <button
                    key={`cloze-blank-${num}-${idx}`}
                    type="button"
                    onClick={() => setActiveClozeBlankNum(num)}
                    className={`inline-flex items-baseline gap-1 mx-1 px-2 py-0.5 rounded-md border text-xs sm:text-sm font-medium transition-colors align-baseline ${btnStyle}`}
                  >
                    <span className="font-mono tabular-nums text-[11px]">{num}.</span>
                    <span>{chosenOpt ? `${chosenOpt.key} ${chosenOpt.text}` : '_____'}</span>
                    {isFlagged && (
                      <span className="text-amber-600 text-[10px]" title="已标记疑难">
                        ★
                      </span>
                    )}
                  </button>
                );
              })}
            </p>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5 relative" data-testid="zhongkao-mock-exam-session">
      {/* Top Sticky Exam Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 lg:sticky lg:top-2 z-20 shadow-sm">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono bg-blue-50 text-blue-700 border border-blue-100 px-2 py-0.5 rounded font-medium">
              全真模考 · {paper.paperCode}
            </span>
            <span className="truncate">{paper.config.title}</span>
          </div>
          <div className="text-sm font-semibold text-slate-900 tabular-nums">
            已答 {progressStats.totalAnswered} / {progressStats.totalItems} 题
            {progressStats.flaggedCount > 0 && (
              <span className="ml-2 text-xs font-normal text-amber-700">
                · 标记疑难 {progressStats.flaggedCount} 题
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Countdown Timer */}
          <div
            data-testid="mock-exam-timer"
            className={`px-3 py-1.5 rounded-lg border text-sm font-mono font-bold tabular-nums flex items-center gap-2 ${timerStyle}`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {hideTimer ? '计时中（已隐藏）' : `剩余 ${formatCountdownSeconds(remainingSec)}`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setHideTimer((v) => !v)}
            aria-label={hideTimer ? '显示倒计时' : '隐藏倒计时'}
            title={hideTimer ? '显示倒计时' : '隐藏倒计时'}
            className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            {hideTimer ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>

          <button
            type="button"
            data-testid="mock-exam-pause-btn"
            onClick={() => setIsPaused((p) => !p)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 ${
              isPaused
                ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            {isPaused ? (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>继续考试</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>暂停计时</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowExitConfirm(true)}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            退出考场
          </button>

          <button
            type="button"
            data-testid="mock-exam-submit-btn"
            onClick={() => setShowSubmitConfirm(true)}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>交卷并评分</span>
          </button>
        </div>
      </div>

      {/* Exit Confirmation Bar */}
      {showExitConfirm && (
        <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-800">
            确定退出当前模拟考场吗？本场作答进度将不会保存。
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExit}
              className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              确认退出
            </button>
            <button
              type="button"
              onClick={() => setShowExitConfirm(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
            >
              继续作答
            </button>
          </div>
        </div>
      )}

      {/* Submit Confirmation Bar */}
      {showSubmitConfirm && (
        <div
          data-testid="mock-exam-submit-confirm"
          className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              当前已完成 <strong>{progressStats.totalAnswered}</strong> / {progressStats.totalItems} 题
              {progressStats.totalAnswered < progressStats.totalItems
                ? `（还有 ${progressStats.totalItems - progressStats.totalAnswered} 题未作答）`
                : '（已全部作答完毕）'}
              ，确认立即交卷？
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="mock-exam-confirm-submit-btn"
              onClick={() => submitPaper(false)}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              确认交卷
            </button>
            <button
              type="button"
              onClick={() => setShowSubmitConfirm(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
            >
              返回检查
            </button>
          </div>
        </div>
      )}

      {/* Anti-Peek Pause Shield */}
      {isPaused ? (
        <div
          data-testid="mock-exam-pause-overlay"
          className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4"
        >
          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
            <Pause className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-slate-900">模拟考试已暂停</h3>
            <p className="text-xs text-slate-600">
              为保持全真模考严肃性，暂停期间题目内容已自动遮蔽，倒计时同步冻结。
            </p>
          </div>
          <button
            type="button"
            data-testid="mock-exam-resume-btn"
            onClick={() => setIsPaused(false)}
            className="px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-2"
          >
            <Play className="w-4 h-4" />
            <span>继续计时并恢复答题</span>
          </button>
        </div>
      ) : (
        <>
          {/* Section Switcher Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                id: 'grammar' as const,
                label: '第一部分 · 语法专项',
                answered: progressStats.grammarAnswered,
                total: progressStats.grammarTotal,
                icon: HelpCircle,
              },
              {
                id: 'cloze' as const,
                label: '第二部分 · 完形填空',
                answered: progressStats.clozeAnswered,
                total: progressStats.clozeTotal,
                icon: BookOpen,
              },
              {
                id: 'reading' as const,
                label: '第三部分 · 阅读理解',
                answered: progressStats.readingAnswered,
                total: progressStats.readingTotal,
                icon: FileText,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isAct = activeSection === tab.id;
              const disabled = tab.total === 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={disabled}
                  data-testid={`mock-section-tab-${tab.id}`}
                  onClick={() => setActiveSection(tab.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 disabled:opacity-40 ${
                    isAct
                      ? 'border-blue-600 bg-blue-50/70 text-blue-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-display font-semibold text-sm">
                    <Icon className={`w-4 h-4 ${isAct ? 'text-blue-600' : 'text-slate-400'}`} />
                    <span>{tab.label}</span>
                  </div>
                  <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                    {tab.answered}/{tab.total}
                  </span>
                </button>
              );
            })}
          </div>

          {/* SECTION 1: GRAMMAR */}
          {activeSection === 'grammar' && (
            <div className="space-y-4" data-testid="mock-section-grammar">
              {paper.grammarQuestions.map((q, idx) => {
                const flagKey = `g:${q.id}`;
                const isFlagged = Boolean(flaggedKeys[flagKey]);
                const val = grammarAnswers[q.id];
                return (
                  <div
                    key={q.id}
                    ref={(el) => {
                      grammarItemRefs.current[q.id] = el;
                    }}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                          第 {idx + 1} 题
                        </span>
                        <span>{GRAMMAR_TYPE_LABELS[q.type] ?? q.type}</span>
                        <span>· 难度 {'★'.repeat(q.difficulty)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFlag(flagKey)}
                        className={`px-2.5 py-1 rounded-md border inline-flex items-center gap-1 transition-colors ${
                          isFlagged
                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <Flag className="w-3 h-3" />
                        <span>{isFlagged ? '已标疑难' : '标记疑难'}</span>
                      </button>
                    </div>

                    {(q.context?.readingPassage ||
                      q.context?.readingSentences?.length ||
                      q.context?.listeningScript) && <ContextContent question={q} />}

                    <div className="text-sm sm:text-base font-medium text-slate-900 whitespace-pre-line leading-relaxed">
                      {q.prompt}
                    </div>

                    {q.options && q.options.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {q.options.map((opt, optIdx) => {
                          const letter = String.fromCharCode(65 + optIdx);
                          const chosen = val === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setGrammarAnswers((prev) => ({ ...prev, [q.id]: opt }))
                              }
                              className={`p-3 text-left text-sm rounded-xl border transition-colors flex items-start gap-2.5 ${
                                chosen
                                  ? 'border-blue-600 bg-blue-50 text-blue-950 font-medium'
                                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className={`font-mono text-xs px-1.5 py-0.5 rounded shrink-0 ${
                                  chosen
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {letter}
                              </span>
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <input
                        type="text"
                        aria-label={`语法第 ${idx + 1} 题作答`}
                        value={(val as string) ?? ''}
                        onChange={(e) =>
                          setGrammarAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="请输入英文答案..."
                        className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900"
                      />
                    )}
                  </div>
                );
              })}

              {paper.clozeEntries.length > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setActiveSection('cloze')}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    进入第二部分：完形填空 →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: CLOZE */}
          {activeSection === 'cloze' && activeClozeEntry && (
            <div className="space-y-4" data-testid="mock-section-cloze">
              {paper.clozeEntries.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  {paper.clozeEntries.map((entry, idx) => (
                    <button
                      key={entry.passage.id}
                      type="button"
                      onClick={() => handleSelectClozePassage(idx)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                        activeClozeIdx === idx
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      完形 {idx + 1}：{entry.passage.topicZh}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Cloze Passage */}
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="text-xs text-slate-500">
                        TEST {activeClozeEntry.passage.testNumber} · {activeClozeEntry.passage.genre} ·{' '}
                        {activeClozeEntry.passage.wordCount} 词 · 难度{' '}
                        {'★'.repeat(activeClozeEntry.passage.difficultyStars)}
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                        完形填空：{activeClozeEntry.passage.topicZh}
                      </h3>
                    </div>
                  </div>
                  {renderClozePassageInteractive(activeClozeEntry.passage)}
                </div>

                {/* Active Blank Options Selector */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-24">
                  {(() => {
                    const passage = activeClozeEntry.passage;
                    const activeQ =
                      passage.questions.find((q) => q.number === activeClozeBlankNum) ??
                      passage.questions[0];
                    if (!activeQ) return null;

                    const currentBlankIdx = passage.questions.findIndex(
                      (q) => q.number === activeQ.number,
                    );
                    const chosenKey = passageAnswers[passage.id]?.[activeQ.number] ?? '';
                    const flagKey = `p:${passage.id}:${activeQ.number}`;
                    const isFlagged = Boolean(flaggedKeys[flagKey]);

                    return (
                      <>
                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                          <span className="font-display text-sm font-bold text-slate-900">
                            第 {activeQ.number} 空选项
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleFlag(flagKey)}
                            className={`px-2.5 py-1 text-xs rounded-md border inline-flex items-center gap-1 ${
                              isFlagged
                                ? 'border-amber-300 bg-amber-50 text-amber-800'
                                : 'border-slate-200 text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            <Flag className="w-3 h-3" />
                            <span>{isFlagged ? '已标疑难' : '标记'}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2">
                          {activeQ.options.map((opt) => {
                            const isChosen = chosenKey.toUpperCase() === opt.key.toUpperCase();
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() => {
                                  setPassageAnswer(passage.id, activeQ.number, opt.key);
                                  if (currentBlankIdx < passage.questions.length - 1) {
                                    setActiveClozeBlankNum(
                                      passage.questions[currentBlankIdx + 1].number,
                                    );
                                  }
                                }}
                                className={`p-3 text-left text-sm rounded-xl border transition-colors flex items-center gap-2.5 ${
                                  isChosen
                                    ? 'border-blue-600 bg-blue-50 text-blue-950 font-medium'
                                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                                }`}
                              >
                                <span
                                  className={`font-mono text-xs px-1.5 py-0.5 rounded shrink-0 ${
                                    isChosen
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {opt.key}
                                </span>
                                <span>{opt.text}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            disabled={currentBlankIdx <= 0}
                            onClick={() =>
                              currentBlankIdx > 0 &&
                              setActiveClozeBlankNum(
                                passage.questions[currentBlankIdx - 1].number,
                              )
                            }
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg"
                          >
                            上一空
                          </button>
                          <span className="text-xs text-slate-500 font-mono tabular-nums">
                            {currentBlankIdx + 1} / {passage.questions.length}
                          </span>
                          <button
                            type="button"
                            disabled={currentBlankIdx >= passage.questions.length - 1}
                            onClick={() =>
                              currentBlankIdx < passage.questions.length - 1 &&
                              setActiveClozeBlankNum(
                                passage.questions[currentBlankIdx + 1].number,
                              )
                            }
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg"
                          >
                            下一空
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {passage.questions.map((q) => {
                            const hasAns = Boolean(passageAnswers[passage.id]?.[q.number]);
                            const isCur = q.number === activeQ.number;
                            return (
                              <button
                                key={`cloze-pill-${q.number}`}
                                type="button"
                                onClick={() => setActiveClozeBlankNum(q.number)}
                                className={`w-8 h-8 rounded-lg text-xs font-mono tabular-nums border ${
                                  isCur
                                    ? 'border-blue-600 bg-blue-600 text-white'
                                    : hasAns
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                      : 'border-slate-200 bg-white text-slate-600'
                                }`}
                              >
                                {q.number}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {paper.readingEntries.length > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setActiveSection('reading')}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    进入第三部分：阅读理解 →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: READING */}
          {activeSection === 'reading' && activeReadingEntry && (
            <div className="space-y-4" data-testid="mock-section-reading">
              {paper.readingEntries.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  {paper.readingEntries.map((entry, idx) => (
                    <button
                      key={entry.passage.id}
                      type="button"
                      onClick={() => setActiveReadingIdx(idx)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                        activeReadingIdx === idx
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      阅读 {idx + 1}：{entry.passage.topicZh}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Reading Passage */}
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
                  <div className="pb-3 border-b border-slate-100">
                    <div className="text-xs text-slate-500">
                      TEST {activeReadingEntry.passage.testNumber} ·{' '}
                      {activeReadingEntry.passage.slot} 篇 · {activeReadingEntry.passage.genre} ·{' '}
                      {activeReadingEntry.passage.wordCount} 词
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                      阅读理解：{activeReadingEntry.passage.topicZh}
                    </h3>
                  </div>

                  <div className="space-y-3.5 text-sm sm:text-[15px] leading-7 text-slate-900">
                    {activeReadingEntry.passage.blocks.map((block, bIdx) => {
                      if (block.kind === 'table') {
                        return renderStructuredTable(
                          block,
                          `${activeReadingEntry.passage.id}-tbl-${bIdx}`,
                        );
                      }
                      return (
                        <p key={`${activeReadingEntry.passage.id}-p-${bIdx}`}>
                          {renderFormattedPassageText(
                            block.text ?? '',
                            `${activeReadingEntry.passage.id}-p-${bIdx}`,
                          )}
                        </p>
                      );
                    })}
                  </div>
                </div>

                {/* Reading Comprehension Questions */}
                <div className="lg:col-span-5 space-y-4">
                  {activeReadingEntry.passage.questions.map((q) => {
                    const passageId = activeReadingEntry.passage.id;
                    const chosenKey = passageAnswers[passageId]?.[q.number] ?? '';
                    const flagKey = `p:${passageId}:${q.number}`;
                    const isFlagged = Boolean(flaggedKeys[flagKey]);

                    return (
                      <div
                        key={`${passageId}-q-${q.number}`}
                        ref={(el) => {
                          readingQuestionRefs.current[`${passageId}:${q.number}`] = el;
                        }}
                        className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-900 leading-snug">
                            <span className="font-mono text-blue-700 mr-1.5">{q.number}.</span>
                            <span>{q.stem}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleFlag(flagKey)}
                            className={`px-2 py-0.5 text-[11px] rounded border shrink-0 inline-flex items-center gap-1 ${
                              isFlagged
                                ? 'border-amber-300 bg-amber-50 text-amber-800'
                                : 'border-slate-200 text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            <Flag className="w-3 h-3" />
                            <span>{isFlagged ? '疑难' : '标记'}</span>
                          </button>
                        </div>

                        <div className="space-y-2">
                          {q.options.map((opt) => {
                            const isChosen = chosenKey.toUpperCase() === opt.key.toUpperCase();
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() => setPassageAnswer(passageId, q.number, opt.key)}
                                className={`w-full p-2.5 text-left text-xs sm:text-sm rounded-lg border transition-colors flex items-start gap-2 ${
                                  isChosen
                                    ? 'border-blue-600 bg-blue-50 text-blue-950 font-medium'
                                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                                }`}
                              >
                                <span
                                  className={`font-mono text-xs px-1.5 py-0.5 rounded shrink-0 ${
                                    isChosen
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {opt.key}
                                </span>
                                <span>{opt.text}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Full-Paper Answer Card (全卷答题卡) */}
          <div
            data-testid="mock-answer-card"
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">全卷答题卡（点击题号快速跳转）</span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-100 border border-emerald-400" />
                  已答
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-white border border-slate-300" />
                  未答
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-400" />
                  疑难标记
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {paper.grammarQuestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500 w-16 shrink-0">语法：</span>
                  {paper.grammarQuestions.map((q, idx) => {
                    const ans = grammarAnswers[q.id];
                    const isAns = Array.isArray(ans) ? ans.length > 0 : Boolean(ans && ans.trim());
                    const isFlag = Boolean(flaggedKeys[`g:${q.id}`]);
                    return (
                      <button
                        key={`card-g-${q.id}`}
                        type="button"
                        onClick={() => jumpToGrammarItem(q.id)}
                        className={`w-7 h-7 rounded-md text-xs font-mono tabular-nums border ${
                          isFlag
                            ? 'border-amber-400 bg-amber-50 text-amber-800 font-semibold'
                            : isAns
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-400'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              )}

              {paper.clozeEntries.map((entry, pIdx) => (
                <div key={`card-cloze-${entry.passage.id}`} className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500 w-16 shrink-0">
                    完形{paper.clozeEntries.length > 1 ? pIdx + 1 : ''}：
                  </span>
                  {entry.passage.questions.map((q) => {
                    const isAns = Boolean(passageAnswers[entry.passage.id]?.[q.number]);
                    const isFlag = Boolean(flaggedKeys[`p:${entry.passage.id}:${q.number}`]);
                    return (
                      <button
                        key={`card-c-${entry.passage.id}-${q.number}`}
                        type="button"
                        onClick={() => jumpToClozeBlank(pIdx, q.number)}
                        className={`w-7 h-7 rounded-md text-xs font-mono tabular-nums border ${
                          isFlag
                            ? 'border-amber-400 bg-amber-50 text-amber-800 font-semibold'
                            : isAns
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-400'
                        }`}
                      >
                        {q.number}
                      </button>
                    );
                  })}
                </div>
              ))}

              {paper.readingEntries.map((entry, pIdx) => (
                <div key={`card-read-${entry.passage.id}`} className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500 w-16 shrink-0">
                    阅读{pIdx + 1}：
                  </span>
                  {entry.passage.questions.map((q) => {
                    const isAns = Boolean(passageAnswers[entry.passage.id]?.[q.number]);
                    const isFlag = Boolean(flaggedKeys[`p:${entry.passage.id}:${q.number}`]);
                    return (
                      <button
                        key={`card-r-${entry.passage.id}-${q.number}`}
                        type="button"
                        onClick={() => jumpToReadingQuestion(pIdx, entry.passage.id, q.number)}
                        className={`w-7 h-7 rounded-md text-xs font-mono tabular-nums border ${
                          isFlag
                            ? 'border-amber-400 bg-amber-50 text-amber-800 font-semibold'
                            : isAns
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-400'
                        }`}
                      >
                        {q.number}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
