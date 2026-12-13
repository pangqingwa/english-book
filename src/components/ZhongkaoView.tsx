import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Brain,
  ClipboardCheck,
  Clock,
  Database,
  FileText,
  Gamepad2,
  Headphones,
  Loader2,
  PenTool,
  Shuffle,
  SlidersHorizontal,
  Trophy,
} from 'lucide-react';
import type {
  BookId,
  CurriculumImportPayload,
  CurriculumUnit,
  GrammarPoint,
  NavSectionId,
  QuizAttemptRecord,
  QuizQuestion,
  TextbookVolume,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning';
import type { GradedQuizResult } from '../utils/quizEngine';
import { loadZhongkao150Bundle, type LoadedZhongkao150Bundle } from '../utils/zhongkao150Loader';
import {
  composeZhongkaoMockExam,
  formatCountdownSeconds,
  loadMockExamHistory,
  MOCK_EXAM_PRESETS,
  saveMockExamHistory,
  toMockExamHistoryRecord,
  type MockExamConfig,
  type MockExamDifficultyMode,
  type MockExamHistoryRecord,
  type MockExamPresetId,
  type ZhongkaoMockExamPaper,
  type ZhongkaoMockGradeReport,
} from '../utils/zhongkaoMockExam';
import type { QuizLaunchPreset } from './UnifiedQuizView';
import { ZhongkaoMockExamSession } from './ZhongkaoMockExamSession';
import { ZhongkaoWordEliminationGame } from './ZhongkaoWordEliminationGame';
import { ZhongkaoFoundationTestPanel } from './ZhongkaoFoundationTestPanel';
import { TextbookDataInterfacePanel } from './TextbookDataInterfacePanel';

type ZhongkaoCoreTab = 'mock_exam' | 'word_elimination' | 'foundation_test' | 'textbook_interface';

interface ZhongkaoViewProps {
  questions: QuizQuestion[];
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  books: TextbookVolume[];
  units: CurriculumUnit[];
  grammar: GrammarPoint[];
  importedPayloads: CurriculumImportPayload[];
  currentBookId: BookId;
  ttsRate: number;
  onNavigateModule: (section: NavSectionId) => void;
  onLaunchPresetQuiz: (preset: QuizLaunchPreset) => void;
  onCompleteMockExam?: (graded: GradedQuizResult, attempt: QuizAttemptRecord) => void;
  onRecordVocabReview: (wordId: string, isCorrect: boolean) => void;
  onImportTextbookPayload: (payload: CurriculumImportPayload) => void;
}

export const ZhongkaoView: React.FC<ZhongkaoViewProps> = ({
  questions,
  vocabulary,
  vocabProgress,
  books,
  units,
  grammar,
  importedPayloads,
  currentBookId,
  ttsRate,
  onNavigateModule,
  onLaunchPresetQuiz,
  onCompleteMockExam,
  onRecordVocabReview,
  onImportTextbookPayload,
}) => {
  const [activeTab, setActiveTab] = useState<ZhongkaoCoreTab>('mock_exam');
  const [presetId, setPresetId] = useState<MockExamPresetId>('standard');
  const [grammarCount, setGrammarCount] = useState(10);
  const [clozeCount, setClozeCount] = useState(1);
  const [readingCount, setReadingCount] = useState(2);
  const [timeLimitMin, setTimeLimitMin] = useState(35);
  const [difficultyMode, setDifficultyMode] = useState<MockExamDifficultyMode>('all');

  const [bundle150, setBundle150] = useState<LoadedZhongkao150Bundle | null>(null);
  const [bundleLoading, setBundleLoading] = useState(true);
  const [bundleError, setBundleError] = useState<string | null>(null);

  const [activePaper, setActivePaper] = useState<ZhongkaoMockExamPaper | null>(null);
  const [mockHistory, setMockHistory] = useState<MockExamHistoryRecord[]>(() =>
    loadMockExamHistory(),
  );

  const loadBank150 = () => {
    setBundleLoading(true);
    setBundleError(null);
    loadZhongkao150Bundle()
      .then((res) => {
        setBundle150(res);
      })
      .catch((err) => {
        setBundleError(err instanceof Error ? err.message : '题库加载失败，请重试');
      })
      .finally(() => {
        setBundleLoading(false);
      });
  };

  useEffect(() => {
    loadBank150();
  }, []);

  const bankStats = useMemo(() => {
    const grammarPool = questions.filter(
      (q) => q.module === 'grammar' || q.module === 'zhongkao',
    );
    const clozePool = (bundle150?.dataset.passages ?? []).filter((p) => p.type === 'cloze');
    const readingPool = (bundle150?.dataset.passages ?? []).filter((p) => p.type === 'reading');
    return {
      grammarAvailable: grammarPool.length,
      clozeAvailable: clozePool.length,
      readingAvailable: readingPool.length,
    };
  }, [questions, bundle150]);

  const handleSelectPreset = (id: Exclude<MockExamPresetId, 'custom'>) => {
    const meta = MOCK_EXAM_PRESETS.find((p) => p.id === id);
    if (!meta) return;
    setPresetId(id);
    setGrammarCount(meta.grammarCount);
    setClozeCount(meta.clozeCount);
    setReadingCount(meta.readingCount);
    setTimeLimitMin(meta.timeLimitMin);
  };

  const currentConfig: MockExamConfig = useMemo(() => {
    const presetMeta = MOCK_EXAM_PRESETS.find((p) => p.id === presetId);
    return {
      presetId,
      title: presetMeta ? presetMeta.label : '自定义全真模拟卷',
      grammarCount: Math.max(0, Math.min(grammarCount, Math.max(1, bankStats.grammarAvailable))),
      clozeCount: Math.max(0, Math.min(clozeCount, Math.max(1, bankStats.clozeAvailable))),
      readingCount: Math.max(0, Math.min(readingCount, Math.max(1, bankStats.readingAvailable))),
      timeLimitMin: Math.max(3, Math.min(120, timeLimitMin)),
      difficultyMode,
    };
  }, [presetId, grammarCount, clozeCount, readingCount, timeLimitMin, difficultyMode, bankStats]);

  const generateAndStartMockExam = () => {
    if (!bundle150) return;
    const paper = composeZhongkaoMockExam({
      questions,
      passages150: bundle150.dataset.passages,
      answerKeys150: bundle150.answerKeys,
      config: currentConfig,
    });
    setActivePaper(paper);
  };

  const handleCompleteSession = (report: ZhongkaoMockGradeReport) => {
    const record = toMockExamHistoryRecord(report);
    const nextHistory = [record, ...mockHistory].slice(0, 20);
    setMockHistory(nextHistory);
    saveMockExamHistory(nextHistory);
    onCompleteMockExam?.(report.gradedQuizResult, report.quizAttempt);
  };

  const handleQuickModuleDrill = () => {
    const pool = questions.filter((q) => q.module === 'zhongkao' || q.module === 'grammar');
    const pickedIds = pool.slice(0, Math.min(10, pool.length)).map((q) => q.id);
    onLaunchPresetQuiz({
      mode: 'mock',
      title: `语法与中考专项速测 (${pickedIds.length}题 · 15分钟)`,
      questionIds: pickedIds,
      timeLimitMin: 15,
    });
  };

  // Active Mock Exam Mode View
  if (activePaper) {
    return (
      <ZhongkaoMockExamSession
        paper={activePaper}
        onComplete={handleCompleteSession}
        onRerollPaper={generateAndStartMockExam}
        onExit={() => setActivePaper(null)}
        onGoToMistakes={() => {
          setActivePaper(null);
          onNavigateModule('mistakes');
        }}
      />
    );
  }

  const tracks = [
    {
      title: '词汇专项突破',
      icon: BookMarked,
      points: ['高频词汇与词形变化', '易混词与固定搭配辨析', '间隔复习巩固记忆'],
      actionLabel: '去单词中心',
      onClick: () => onNavigateModule('vocabulary'),
    },
    {
      title: '语法专题总复习',
      icon: Brain,
      points: ['六大核心时态对比', '被动语态与非谓语动词', '宾语从句、定语从句与状语从句'],
      actionLabel: '去语法中心',
      onClick: () => onNavigateModule('grammar'),
    },
    {
      title: '听力专项训练',
      icon: Headphones,
      points: ['数字、时间与地点抓取', '对话主旨与人物态度判断', '关键词预测训练'],
      actionLabel: '去听力中心',
      onClick: () => onNavigateModule('listening'),
    },
    {
      title: '阅读与语篇专题',
      icon: FileText,
      points: ['细节理解与推理判断', '长难句结构切分分析', '科普与记叙文精读'],
      actionLabel: '去阅读中心',
      onClick: () => onNavigateModule('reading'),
    },
    {
      title: '书面表达专项',
      icon: PenTool,
      points: ['环保/校园/成长高频话题', '连接词与开头结尾模版', '拼写与主谓一致自检'],
      actionLabel: '去写作中心',
      onClick: () => onNavigateModule('writing'),
    },
  ];

  const totalConfigValid =
    currentConfig.grammarCount + currentConfig.clozeCount + currentConfig.readingCount > 0;

  return (
    <div className="space-y-6" data-testid="zhongkao-view">
      {/* Header + Core Review Tabs */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="space-y-1.5">
          <div className="text-xs text-slate-500">
            七至九年级核心复习闭环 · 单词消除 · 基础诊断 · 全真模拟考 · 预留教材数据接口
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-900">中考英语核心复习中心</h2>
          <p className="text-sm text-slate-600 max-w-3xl">
            整合「单词消除挑战」「基础测试模块」「全真模拟考试」三大核心复习引擎，并开放标准化教材数据接口，支持按册增量导入扩充内容。
          </p>
        </div>

        <div
          role="tablist"
          aria-label="中考核心复习模块切换"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
        >
          {[
            { id: 'mock_exam' as const, label: '全真模拟考试', icon: Shuffle },
            { id: 'word_elimination' as const, label: '单词消除挑战', icon: Gamepad2 },
            { id: 'foundation_test' as const, label: '基础测试模块', icon: ClipboardCheck },
            { id: 'textbook_interface' as const, label: '教材数据接口', icon: Database },
          ].map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={`zhongkao-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors ${
                  selected
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {activeTab === 'word_elimination' && (
        <ZhongkaoWordEliminationGame
          vocabulary={vocabulary}
          vocabProgress={vocabProgress}
          currentBookId={currentBookId}
          ttsRate={ttsRate}
          onRecordVocabReview={onRecordVocabReview}
        />
      )}

      {activeTab === 'foundation_test' && (
        <ZhongkaoFoundationTestPanel
          questions={questions}
          vocabulary={vocabulary}
          currentBookId={currentBookId}
          onCompleteFoundationTest={(graded, attempt) => onCompleteMockExam?.(graded, attempt)}
          onGoToMistakes={() => onNavigateModule('mistakes')}
        />
      )}

      {activeTab === 'textbook_interface' && (
        <TextbookDataInterfacePanel
          books={books}
          units={units}
          vocabulary={vocabulary}
          grammar={grammar}
          importedPayloads={importedPayloads}
          onImportTextbookPayload={onImportTextbookPayload}
        />
      )}

      {/* Primary Feature: Full-True Mock Exam Mode */}
      {activeTab === 'mock_exam' && (
        <>
      <section
        data-testid="zhongkao-mock-exam-panel"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                <Shuffle className="w-3.5 h-3.5" />
                <span>模拟考试模式</span>
              </span>
              <span className="text-xs text-slate-500">随机组卷 · 倒计时监考 · 分卷详析</span>
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              全真模拟考场（阅读理解 + 完形填空 + 语法专项）
            </h3>
            <p className="text-xs text-slate-600">
              每次开考自动从语法题库与《2027 中考 150 篇》完形/阅读库中随机抽题组卷，交卷后自动按三大题型统计正确率并同步错题本。
            </p>
          </div>

          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 shrink-0 font-mono tabular-nums">
            {bundleLoading ? (
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>正在索引题库...</span>
              </span>
            ) : bundleError ? (
              <button
                type="button"
                onClick={loadBank150}
                className="text-red-700 hover:underline font-sans"
              >
                题库索引失败，点击重试
              </button>
            ) : (
              <span>
                题库就绪：语法 {bankStats.grammarAvailable} 题 · 完形 {bankStats.clozeAvailable} 篇 · 阅读{' '}
                {bankStats.readingAvailable} 篇
              </span>
            )}
          </div>
        </div>

        {/* Preset Selector Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {MOCK_EXAM_PRESETS.map((preset) => {
            const selected = presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`mock-preset-${preset.id}`}
                onClick={() => handleSelectPreset(preset.id)}
                className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2 ${
                  selected
                    ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-500/40'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm text-slate-900">
                      {preset.label}
                    </span>
                  </div>
                  <div className="text-[11px] font-medium text-blue-700">{preset.badge}</div>
                  <p className="text-xs text-slate-600 leading-relaxed pt-0.5">
                    {preset.description}
                  </p>
                </div>
              </button>
            );
          })}

          <button
            type="button"
            data-testid="mock-preset-custom"
            onClick={() => setPresetId('custom')}
            className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2 ${
              presetId === 'custom'
                ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-500/40'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-display font-bold text-sm text-slate-900">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                <span>自定义组卷</span>
              </div>
              <div className="text-[11px] font-medium text-slate-500">自由配比题量与时长</div>
              <p className="text-xs text-slate-600 leading-relaxed pt-0.5">
                自由调整语法题数、完形篇数、阅读篇数、难度倾向与考场倒计时。
              </p>
            </div>
          </button>
        </div>

        {/* Fine-grained Config Row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50/80 border border-slate-200/80 rounded-xl p-4">
          <label className="block text-xs text-slate-600 space-y-1">
            <span>语法题量 (题)</span>
            <input
              type="number"
              min={0}
              max={Math.max(1, bankStats.grammarAvailable)}
              value={grammarCount}
              onChange={(e) => {
                setPresetId('custom');
                setGrammarCount(Math.max(0, Number(e.target.value) || 0));
              }}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white text-slate-900"
            />
          </label>

          <label className="block text-xs text-slate-600 space-y-1">
            <span>完形填空 (篇)</span>
            <input
              type="number"
              min={0}
              max={Math.max(1, Math.min(5, bankStats.clozeAvailable))}
              value={clozeCount}
              onChange={(e) => {
                setPresetId('custom');
                setClozeCount(Math.max(0, Number(e.target.value) || 0));
              }}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white text-slate-900"
            />
          </label>

          <label className="block text-xs text-slate-600 space-y-1">
            <span>阅读理解 (篇)</span>
            <input
              type="number"
              min={0}
              max={Math.max(1, Math.min(6, bankStats.readingAvailable))}
              value={readingCount}
              onChange={(e) => {
                setPresetId('custom');
                setReadingCount(Math.max(0, Number(e.target.value) || 0));
              }}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white text-slate-900"
            />
          </label>

          <label className="block text-xs text-slate-600 space-y-1">
            <span>考试限时 (分钟)</span>
            <input
              type="number"
              min={3}
              max={120}
              value={timeLimitMin}
              onChange={(e) => {
                setPresetId('custom');
                setTimeLimitMin(Math.max(3, Number(e.target.value) || 15));
              }}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white text-slate-900"
            />
          </label>

          <label className="block text-xs text-slate-600 space-y-1 col-span-2 sm:col-span-1">
            <span>难度倾向</span>
            <select
              value={difficultyMode}
              onChange={(e) => setDifficultyMode(e.target.value as MockExamDifficultyMode)}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm bg-white text-slate-900"
            >
              <option value="all">均衡综合难度</option>
              <option value="foundation">基础夯实优先</option>
              <option value="sprint">中考冲刺拔高</option>
            </select>
          </label>
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 flex items-center gap-2 tabular-nums">
            <Clock className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              本卷配置：语法 <strong>{currentConfig.grammarCount}</strong> 题 + 完形{' '}
              <strong>{currentConfig.clozeCount}</strong> 篇 + 阅读{' '}
              <strong>{currentConfig.readingCount}</strong> 篇 · 倒计时{' '}
              <strong>{currentConfig.timeLimitMin} 分钟</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleQuickModuleDrill}
              className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              仅练语法/中考小测
            </button>
            <button
              type="button"
              data-testid="zhongkao-start-mock-exam-btn"
              disabled={bundleLoading || !bundle150 || !totalConfigValid}
              onClick={generateAndStartMockExam}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              {bundleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ClipboardCheck className="w-4 h-4" />
              )}
              <span>进入模拟考试模式</span>
            </button>
          </div>
        </div>
      </section>

      {/* Recent Mock Exam Records */}
      {mockHistory.length > 0 && (
        <section
          data-testid="zhongkao-mock-history"
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
              <Trophy className="w-4 h-4 text-amber-600" />
              <span>最近全真模拟考试成绩记录</span>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              共 {mockHistory.length} 场记录
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {mockHistory.slice(0, 6).map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-500">{rec.paperCode}</span>
                  <span className="text-slate-500 tabular-nums">
                    {new Date(rec.timestamp).toLocaleDateString('zh-CN')}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {rec.title}
                  </span>
                  <span className="font-mono font-bold text-base text-blue-700 tabular-nums shrink-0">
                    {rec.accuracyPct}%
                  </span>
                </div>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span>
                    得分 {rec.totalScore}/{rec.maxScore}
                  </span>
                  <span>用时 {formatCountdownSeconds(rec.elapsedSec)}</span>
                  <span>
                    语法 {rec.sectionSummary.grammar.correct}/{rec.sectionSummary.grammar.total} · 完形{' '}
                    {rec.sectionSummary.cloze.correct}/{rec.sectionSummary.cloze.total} · 阅读{' '}
                    {rec.sectionSummary.reading.correct}/{rec.sectionSummary.reading.total}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
        </>
      )}

      {/* 5 Review Tracks */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {tracks.map((tr) => {
          const Icon = tr.icon;
          return (
            <div
              key={tr.title}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-slate-900 font-display font-semibold text-base">
                  <Icon className="w-4 h-4 text-blue-600" />
                  <span>{tr.title}</span>
                </div>
                <ul className="text-xs text-slate-600 space-y-1 list-disc pl-4">
                  {tr.points.map((pt) => (
                    <li key={pt}>{pt}</li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={tr.onClick}
                className="w-full py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
              >
                {tr.actionLabel}
              </button>
            </div>
          );
        })}
      </section>
    </div>
  );
};
