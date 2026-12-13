import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Database,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Target,
  XCircle,
} from 'lucide-react';
import type {
  CoreMistakeItem,
  CoreMistakeSummary,
  CoreModuleId,
  KnowledgeProgressLevel,
} from '../core/contracts/modules';
import type {
  ArchitectureSpecResponse,
  KnowledgePointWithProgress,
  PracticeSubmitResponse,
} from '../core/api/coreApiClient';
import { coreApiClient } from '../core/api/coreApiClient';
import { DEMO_TEXTBOOK_EXTENSION_PACK_8B } from '../core/api/coreSeedCatalog';
import type { StudentProgressDashboardSnapshot } from '../core/api/coreApiServer';
import type { ExerciseAnswerValue, FillBlankExercise, SingleChoiceExercise } from '../core/practice/types';
import type { RecommendedQuestionItem } from '../core/recommendation/questionRecommender';
import type { UnitCompletionStatus } from '../core/schemas/databaseSchema';
import type { ZhongkaoReviewPlanResult } from '../core/zhongkao/reviewAlgorithm';

type HubTabId = 'workspace' | 'review' | 'blueprint';

const DEFAULT_STUDENT_ID = 'student_demo_01';

const MODULE_LABELS: Record<string, string> = {
  all: '全部模块',
  vocabulary: '词汇',
  grammar: '语法',
  reading: '阅读',
  listening: '听力',
  pronunciation: '语音',
  writing: '写作',
};

const LEVEL_META: Record<KnowledgeProgressLevel, { label: string; textClass: string }> = {
  unlearned: { label: '未学习', textClass: 'text-slate-500' },
  not_mastered: { label: '待加强', textClass: 'text-red-700' },
  vague: { label: '较模糊', textClass: 'text-amber-700' },
  mastered: { label: '已掌握', textClass: 'text-emerald-700' },
};

const UNIT_STATUS_LABELS: Record<UnitCompletionStatus, string> = {
  not_started: '未开始',
  in_progress: '学习中',
  completed: '已完成',
  mastered: '已掌握',
};

const DIFFICULTY_LABELS: Record<string, string> = {
  basic: '基础',
  intermediate: '进阶',
  advanced: '提升',
  zhongkao: '中考模拟',
};

export const SystemArchitectureHubView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<HubTabId>('workspace');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Core data fetched strictly from /api/v1/*
  const [dashboard, setDashboard] = useState<StudentProgressDashboardSnapshot | null>(null);
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgePointWithProgress[]>([]);
  const [moduleCounts, setModuleCounts] = useState<Record<string, number>>({});
  const [selectedModule, setSelectedModule] = useState<'all' | CoreModuleId>('all');
  const [selectedKnowledgeId, setSelectedKnowledgeId] = useState<string | null>(null);

  // Smart recommendation & practice-feedback state
  const [recommendations, setRecommendations] = useState<RecommendedQuestionItem[]>([]);
  const [activeRecIndex, setActiveRecIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState('');
  const [fillAnswers, setFillAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmitResult, setLastSubmitResult] = useState<PracticeSubmitResponse | null>(null);
  const [questionStartTs, setQuestionStartTs] = useState<number>(() => Date.now());
  const [importingPack, setImportingPack] = useState(false);

  // Mistakes & Zhongkao review planner state
  const [mistakes, setMistakes] = useState<CoreMistakeItem[]>([]);
  const [mistakeSummary, setMistakeSummary] = useState<CoreMistakeSummary | null>(null);
  const [mistakeFilter, setMistakeFilter] = useState<'all' | 'active' | 'mastered'>('all');
  const [daysUntilExam, setDaysUntilExam] = useState(90);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(35);
  const [reviewPlan, setReviewPlan] = useState<ZhongkaoReviewPlanResult | null>(null);
  const [planLoading, setPlanLoading] = useState(false);

  // Architecture spec, schema inspector, and live API tester
  const [archSpec, setArchSpec] = useState<ArchitectureSpecResponse | null>(null);
  const [selectedSchemaTable, setSelectedSchemaTable] = useState('question_bank');
  const [probeResult, setProbeResult] = useState<{ path: string; body: string } | null>(null);
  const [probingPath, setProbingPath] = useState<string | null>(null);

  const resetQuestionInput = () => {
    setSelectedOption('');
    setFillAnswers({});
    setLastSubmitResult(null);
    setQuestionStartTs(Date.now());
  };

  const fetchRecommendations = useCallback(
    async (opts?: { moduleId?: CoreModuleId; knowledgeId?: string; excludeId?: string }) => {
      const res = await coreApiClient.recommendQuestions({
        studentId: DEFAULT_STUDENT_ID,
        moduleId: opts?.moduleId,
        knowledgeId: opts?.knowledgeId,
        excludeExerciseIds: opts?.excludeId ? [opts.excludeId] : undefined,
        limit: 5,
      });
      setRecommendations(res.recommendations);
      setActiveRecIndex(0);
      resetQuestionInput();
    },
    [],
  );

  const refreshCoreData = useCallback(
    async (opts?: { moduleFilter?: 'all' | CoreModuleId; keepRecommendations?: boolean }) => {
      const mod = opts?.moduleFilter ?? selectedModule;
      const [dashRes, kpRes, mkRes, specRes] = await Promise.all([
        coreApiClient.getStudentProgress(DEFAULT_STUDENT_ID),
        coreApiClient.listKnowledgePoints({
          studentId: DEFAULT_STUDENT_ID,
          moduleId: mod === 'all' ? undefined : mod,
        }),
        coreApiClient.listMistakes(DEFAULT_STUDENT_ID),
        coreApiClient.getArchitectureSpec(),
      ]);
      setDashboard(dashRes.dashboard);
      setKnowledgeItems(kpRes.items);
      setModuleCounts(kpRes.moduleCounts);
      setMistakes(mkRes.items);
      setMistakeSummary(mkRes.summary);
      setArchSpec(specRes);

      if (!opts?.keepRecommendations) {
        await fetchRecommendations({
          moduleId: mod === 'all' ? undefined : mod,
          knowledgeId: selectedKnowledgeId ?? undefined,
        });
      }
    },
    [selectedModule, selectedKnowledgeId, fetchRecommendations],
  );

  const loadReviewPlan = useCallback(
    async (days = daysUntilExam, mins = dailyGoalMinutes) => {
      setPlanLoading(true);
      try {
        const res = await coreApiClient.generateZhongkaoReviewPlan({
          studentId: DEFAULT_STUDENT_ID,
          daysUntilExam: days,
          dailyGoalMinutes: mins,
        });
        setReviewPlan(res.plan);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '生成中考复习计划失败');
      } finally {
        setPlanLoading(false);
      }
    },
    [daysUntilExam, dailyGoalMinutes],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        await refreshCoreData({ moduleFilter: 'all', keepRecommendations: false });
        const planRes = await coreApiClient.generateZhongkaoReviewPlan({
          studentId: DEFAULT_STUDENT_ID,
          daysUntilExam: 90,
          dailyGoalMinutes: 35,
        });
        if (alive) {
          setReviewPlan(planRes.plan);
        }
      } catch (err) {
        if (alive) {
          setErrorMsg(err instanceof Error ? err.message : '加载核心架构接口失败');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectModule = async (mod: 'all' | CoreModuleId) => {
    setSelectedModule(mod);
    setSelectedKnowledgeId(null);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const kpRes = await coreApiClient.listKnowledgePoints({
        studentId: DEFAULT_STUDENT_ID,
        moduleId: mod === 'all' ? undefined : mod,
      });
      setKnowledgeItems(kpRes.items);
      setModuleCounts(kpRes.moduleCounts);
      await fetchRecommendations({ moduleId: mod === 'all' ? undefined : mod });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '切换知识点模块失败');
    }
  };

  const handleSelectKnowledgePoint = async (kpId: string) => {
    const nextId = selectedKnowledgeId === kpId ? null : kpId;
    setSelectedKnowledgeId(nextId);
    setNoticeMsg(null);
    try {
      await fetchRecommendations({
        moduleId: !nextId && selectedModule !== 'all' ? selectedModule : undefined,
        knowledgeId: nextId ?? undefined,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '定向推题失败');
    }
  };

  const activeRec = recommendations[activeRecIndex] ?? null;

  const handleSubmitPractice = async () => {
    if (!activeRec) return;
    setErrorMsg(null);
    setNoticeMsg(null);

    let answerPayload: ExerciseAnswerValue;
    if (activeRec.exercise.kind === 'fill_blank') {
      const fb = activeRec.exercise as FillBlankExercise;
      const missing = fb.blanks.some((b) => !(fillAnswers[b.blankId] ?? '').trim());
      if (missing) {
        setErrorMsg('请先填完所有空格后再提交评估。');
        return;
      }
      answerPayload = fillAnswers;
    } else {
      if (!selectedOption.trim()) {
        setErrorMsg('请先选择一个选项后再提交评估。');
        return;
      }
      answerPayload = selectedOption;
    }

    setSubmitting(true);
    try {
      const elapsedSec = Math.max(2, Math.round((Date.now() - questionStartTs) / 1000));
      const res = await coreApiClient.submitPracticeAnswer({
        studentId: DEFAULT_STUDENT_ID,
        exerciseId: activeRec.exercise.id,
        answer: answerPayload,
        durationSeconds: elapsedSec,
      });
      setLastSubmitResult(res);
      setDashboard(res.dashboard);
      setMistakeSummary(res.mistakeSummary);

      // 同步刷新知识点列表与错题列表（不中断当前解析反馈展示）
      const [kpRes, mkRes] = await Promise.all([
        coreApiClient.listKnowledgePoints({
          studentId: DEFAULT_STUDENT_ID,
          moduleId: selectedModule === 'all' ? undefined : selectedModule,
        }),
        coreApiClient.listMistakes(DEFAULT_STUDENT_ID),
      ]);
      setKnowledgeItems(kpRes.items);
      setModuleCounts(kpRes.moduleCounts);
      setMistakes(mkRes.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '提交评估失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNextRecommended = async () => {
    const excludeId = activeRec?.exercise.id;
    try {
      const res = await coreApiClient.recommendQuestions({
        studentId: DEFAULT_STUDENT_ID,
        moduleId: selectedKnowledgeId ? undefined : selectedModule === 'all' ? undefined : selectedModule,
        knowledgeId: selectedKnowledgeId ?? undefined,
        excludeExerciseIds: excludeId ? [excludeId] : undefined,
        limit: 5,
      });
      if (res.recommendations.length > 0) {
        setRecommendations(res.recommendations);
        setActiveRecIndex(0);
        resetQuestionInput();
      } else {
        // 若该知识点只有 1 题，重新拉取不排除当前题
        await fetchRecommendations({
          moduleId: selectedKnowledgeId ? undefined : selectedModule === 'all' ? undefined : selectedModule,
          knowledgeId: selectedKnowledgeId ?? undefined,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '拉取下一题失败');
    }
  };

  const handleImportDemoPack = async () => {
    setImportingPack(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await coreApiClient.importCurriculumPack(DEMO_TEXTBOOK_EXTENSION_PACK_8B);
      setNoticeMsg(
        `已通过 REST API 动态挂载扩展包「${res.packName}」：新增 ${res.imported.addedUnits} 个单元、${res.imported.addedKnowledgePoints} 个知识点、${res.imported.exercisesCount} 道配套题，无需重启或修改核心代码。`,
      );
      setSelectedModule('all');
      setSelectedKnowledgeId('kp_past_continuous_when_while');
      await refreshCoreData({ moduleFilter: 'all', keepRecommendations: true });
      await fetchRecommendations({ knowledgeId: 'kp_past_continuous_when_while' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '动态导入教材包失败');
    } finally {
      setImportingPack(false);
    }
  };

  const handleChangeUnitStatus = async (unitId: string, status: UnitCompletionStatus) => {
    setErrorMsg(null);
    try {
      const res = await coreApiClient.updateUnitStatus(DEFAULT_STUDENT_ID, unitId, status);
      setDashboard(res.dashboard);
      setNoticeMsg(`单元 ${unitId} 状态已同步更新为「${UNIT_STATUS_LABELS[status]}」。`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新单元状态失败');
    }
  };

  const handleToggleMistakeMastered = async (item: CoreMistakeItem) => {
    setErrorMsg(null);
    try {
      const res = await coreApiClient.updateMistakeStatus(DEFAULT_STUDENT_ID, item.exerciseId, {
        mastered: !item.mastered,
      });
      setDashboard(res.dashboard);
      setMistakeSummary(res.summary);
      const mkRes = await coreApiClient.listMistakes(DEFAULT_STUDENT_ID);
      setMistakes(mkRes.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新错题状态失败');
    }
  };

  const handleRepracticeMistake = async (item: CoreMistakeItem) => {
    setActiveTab('workspace');
    setSelectedKnowledgeId(item.knowledgeId);
    try {
      const res = await coreApiClient.recommendQuestions({
        studentId: DEFAULT_STUDENT_ID,
        knowledgeId: item.knowledgeId,
        limit: 5,
      });
      const idx = res.recommendations.findIndex((r) => r.exercise.id === item.exerciseId);
      setRecommendations(res.recommendations);
      setActiveRecIndex(idx >= 0 ? idx : 0);
      resetQuestionInput();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载错题重练失败');
    }
  };

  const handleProbeEndpoint = async (testablePath: string) => {
    setProbingPath(testablePath);
    setErrorMsg(null);
    try {
      const json = await coreApiClient.probeGetEndpoint(testablePath);
      setProbeResult({
        path: testablePath,
        body: JSON.stringify(json, null, 2),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '调试接口失败');
    } finally {
      setProbingPath(null);
    }
  };

  const filteredMistakes = useMemo(() => {
    return mistakes.filter((m) => {
      if (mistakeFilter === 'active') return !m.mastered;
      if (mistakeFilter === 'mastered') return m.mastered;
      return true;
    });
  }, [mistakes, mistakeFilter]);

  const activeSchema = useMemo(() => {
    const list = archSpec?.blueprint.schemas ?? [];
    return list.find((s) => s.tableName === selectedSchemaTable) ?? list[0] ?? null;
  }, [archSpec, selectedSchemaTable]);

  const moduleFilterKeys: Array<'all' | CoreModuleId> = [
    'all',
    'vocabulary',
    'grammar',
    'reading',
    'listening',
    'pronunciation',
  ];

  const isExtensionImported = knowledgeItems.some(
    (k) => k.knowledgeId === 'kp_past_continuous_when_while',
  );

  return (
    <div className="space-y-6" data-testid="system-architecture-hub">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>前后端分离 RESTful 架构</span>
            <span aria-hidden="true">·</span>
            <span>动态教材零硬编码扩展</span>
            <span aria-hidden="true">·</span>
            <span>智能推题与三轮中考复习框架</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
            系统架构与核心业务引擎工作台
          </h2>
          <p className="text-sm text-slate-600 max-w-3xl">
            所有知识点分类、四维智能推题、练习-反馈即时评估、单元状态追踪、错题本闭环及中考复习算法均通过标准
            <span className="font-mono text-slate-800 mx-1">/api/v1/*</span>
            后端接口实时驱动，可分阶段动态导入七上至九下六册教材。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="arch-import-pack-btn"
            onClick={handleImportDemoPack}
            disabled={importingPack}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>
              {importingPack
                ? '正在导入扩展包...'
                : isExtensionImported
                  ? '重新同步八下 Unit 5 扩展包'
                  : '动态导入八下 Unit 5 扩展包'}
            </span>
          </button>
        </div>
      </div>

      {/* Primary Segmented Navigation */}
      <div
        role="tablist"
        aria-label="核心引擎功能分区"
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl"
      >
        {(
          [
            { id: 'workspace', label: '知识管理与智能推题', icon: Target },
            { id: 'review', label: '错题收集与中考复习', icon: RefreshCw },
            { id: 'blueprint', label: '系统架构、Schema 与 API 规范', icon: Layers },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`arch-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {noticeMsg && (
        <div
          data-testid="arch-notice-banner"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-3"
        >
          <span>{noticeMsg}</span>
          <button
            type="button"
            onClick={() => setNoticeMsg(null)}
            className="text-xs font-medium text-emerald-800 hover:underline whitespace-nowrap shrink-0"
          >
            关闭
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-xs font-medium text-red-700 hover:underline whitespace-nowrap shrink-0"
          >
            关闭
          </button>
        </div>
      )}

      {loading && !dashboard ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          正在连接核心架构服务并加载学习进度数据...
        </div>
      ) : (
        <>
          {/* ================================================================= */}
          {/* TAB 1: 知识管理 + 智能推题与练习-反馈闭环 + 学习进度看板            */}
          {/* ================================================================= */}
          {activeTab === 'workspace' && dashboard && (
            <div className="space-y-6">
              {/* Progress Dashboard KPI Strip */}
              <section
                aria-label="学习进度看板"
                data-testid="arch-progress-dashboard"
                className="grid grid-cols-2 lg:grid-cols-4 gap-4"
              >
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <div className="text-xs text-slate-500">知识点掌握进度</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {dashboard.summary.masteredCount} / {dashboard.summary.totalKnowledgeCount}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    已练 {dashboard.summary.practicedKnowledgeCount} 项 · 模糊{' '}
                    {dashboard.summary.vagueCount} · 待加强 {dashboard.summary.notMasteredCount}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <div className="text-xs text-slate-500">实时练习综合正确率</div>
                  <div
                    data-testid="arch-kpi-accuracy"
                    className="text-2xl font-semibold font-mono tabular-nums text-slate-900"
                  >
                    {dashboard.summary.overallAccuracyPct}%
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    在库标准题 {dashboard.summary.totalQuestionCount} 道 · 已挂载{' '}
                    {dashboard.summary.mountedVolumesCount} 册
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <div className="text-xs text-slate-500">错题本待订正数量</div>
                  <div
                    data-testid="arch-kpi-active-mistakes"
                    className="text-2xl font-semibold font-mono tabular-nums text-slate-900"
                  >
                    {dashboard.summary.activeMistakeCount}
                  </div>
                  <div className="text-xs text-slate-500">
                    答错自动归档，重练答对自动核销
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <div className="text-xs text-slate-500">中考复习就绪度</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {reviewPlan?.readinessScore ?? 0} 分
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {reviewPlan?.stage.titleZh ?? '等待生成复习策略'}
                  </div>
                </div>
              </section>

              {/* Two-Zone Sandbox: Knowledge Management (Left) + Smart Practice-Feedback Engine (Right) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Zone: Module-Classified Knowledge Point Manager */}
                <section
                  aria-label="知识点分类管理"
                  className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        知识点分类管理
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        按模块动态拉取，点击任意知识点即可定向推题
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      共 {knowledgeItems.length} 项
                    </span>
                  </div>

                  {/* Interactive Module Filter Buttons */}
                  <div className="flex flex-wrap gap-1.5">
                    {moduleFilterKeys.map((modKey) => {
                      const active = selectedModule === modKey;
                      const count =
                        modKey === 'all'
                          ? Object.values(moduleCounts).reduce((a, b) => a + b, 0)
                          : moduleCounts[modKey] ?? 0;
                      return (
                        <button
                          key={modKey}
                          type="button"
                          data-testid={`arch-mod-filter-${modKey}`}
                          onClick={() => handleSelectModule(modKey)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {MODULE_LABELS[modKey]} ({count})
                        </button>
                      );
                    })}
                  </div>

                  {/* Knowledge Points List */}
                  <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto pr-1">
                    {knowledgeItems.map((kp) => {
                      const isSelected = selectedKnowledgeId === kp.knowledgeId;
                      const lvl = LEVEL_META[kp.progressLevel];
                      return (
                        <button
                          key={kp.knowledgeId}
                          type="button"
                          data-testid={`arch-kp-item-${kp.knowledgeId}`}
                          onClick={() => handleSelectKnowledgePoint(kp.knowledgeId)}
                          className={`w-full text-left py-3 px-3 rounded-lg transition-colors space-y-1 ${
                            isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className="text-sm font-medium text-slate-900 leading-snug">
                              {kp.label}
                            </span>
                            <span
                              className={`text-xs font-medium whitespace-nowrap shrink-0 ${lvl.textClass}`}
                            >
                              {lvl.label}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                            <span>{MODULE_LABELS[kp.moduleId] ?? kp.moduleId}</span>
                            <span aria-hidden="true">·</span>
                            <span>{kp.bookId ? kp.bookId.toUpperCase() : '通用'}</span>
                            <span aria-hidden="true">·</span>
                            <span>考纲权重 {kp.examWeight}/5</span>
                            <span aria-hidden="true">·</span>
                            <span>配套 {kp.questionCount} 题</span>
                            {kp.attemptCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>正确率 {kp.accuracyPct}%</span>
                              </>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 line-clamp-2">{kp.summaryZh}</p>
                        </button>
                      );
                    })}
                    {knowledgeItems.length === 0 && (
                      <div className="py-8 text-center text-sm text-slate-500">
                        当前筛选条件下暂无知识点，可切换模块或点击右上角动态导入扩展包。
                      </div>
                    )}
                  </div>
                </section>

                {/* Right Zone: Smart Push & Instant Practice-Feedback Loop */}
                <section
                  aria-label="智能推题与练习反馈闭环"
                  className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        智能推题与“练习-反馈”实时闭环
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        基于薄弱度、遗忘衰减、错题紧急度与难度适配四维加权推题，提交后即时评估并同步进度
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="arch-next-rec-btn"
                      onClick={handleNextRecommended}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>换一道推荐题</span>
                    </button>
                  </div>

                  {activeRec ? (
                    <div className="space-y-5" data-testid="arch-active-question-card">
                      {/* Transparent Algorithm Rationale Strip */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-800">
                            推题依据：{activeRec.primaryReasonZh}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-blue-700">
                            综合推荐分 {activeRec.priorityScore} / 100
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                          <span>薄弱缺口 {activeRec.breakdown.weaknessScore}</span>
                          <span>遗忘衰减 {activeRec.breakdown.forgettingDecayScore}</span>
                          <span>错题紧迫 {activeRec.breakdown.mistakeUrgencyScore}</span>
                          <span>难度适配 {activeRec.breakdown.difficultyFitScore}</span>
                        </div>
                      </div>

                      {/* Question Meta & Optional Context */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{activeRec.exercise.knowledgeLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            难度：{DIFFICULTY_LABELS[activeRec.exercise.difficulty] ?? activeRec.exercise.difficulty}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>来源：{activeRec.exercise.source ?? '动态题库'}</span>
                        </div>

                        {activeRec.exercise.context?.contextBackground && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                              <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                              <span>{activeRec.exercise.context.scenarioTitle ?? '语篇与情境材料'}</span>
                            </div>
                            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                              {activeRec.exercise.context.contextBackground}
                            </p>
                          </div>
                        )}

                        <div className="text-base font-medium text-slate-900 leading-relaxed whitespace-pre-line">
                          {activeRec.exercise.prompt}
                        </div>
                      </div>

                      {/* Single Choice Renderer */}
                      {activeRec.exercise.kind === 'single_choice' && (
                        <div className="space-y-2.5">
                          {(activeRec.exercise as SingleChoiceExercise).options.map((opt) => {
                            const isChosen = selectedOption === opt.key;
                            const isSubmitted = Boolean(lastSubmitResult);
                            const isCorrectOpt =
                              opt.key.toUpperCase() ===
                              (activeRec.exercise as SingleChoiceExercise).correctOptionKey.toUpperCase();

                            let optStyle =
                              'border-slate-200 bg-white hover:border-blue-300 text-slate-800';
                            if (isSubmitted) {
                              if (isCorrectOpt) {
                                optStyle = 'border-emerald-400 bg-emerald-50 text-emerald-950';
                              } else if (isChosen && !isCorrectOpt) {
                                optStyle = 'border-red-300 bg-red-50 text-red-900';
                              }
                            } else if (isChosen) {
                              optStyle = 'border-blue-600 bg-blue-50 text-blue-950';
                            }

                            return (
                              <button
                                key={opt.key}
                                type="button"
                                disabled={isSubmitted}
                                data-testid={`arch-option-${opt.key}`}
                                onClick={() => setSelectedOption(opt.key)}
                                className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors flex items-center gap-3 ${optStyle}`}
                              >
                                <span className="font-mono font-semibold shrink-0">{opt.key}.</span>
                                <span className="leading-snug">{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Fill-in-the-blank Renderer */}
                      {activeRec.exercise.kind === 'fill_blank' && (
                        <div className="space-y-3">
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800 leading-relaxed">
                            {(activeRec.exercise as FillBlankExercise).sentenceTemplate}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {(activeRec.exercise as FillBlankExercise).blanks.map((blank, idx) => (
                              <label key={blank.blankId} className="block space-y-1">
                                <span className="text-xs font-medium text-slate-600">
                                  第 {idx + 1} 空 {blank.hint ? `（${blank.hint}）` : ''}
                                </span>
                                <input
                                  type="text"
                                  disabled={Boolean(lastSubmitResult)}
                                  value={fillAnswers[blank.blankId] ?? ''}
                                  onChange={(e) =>
                                    setFillAnswers((prev) => ({
                                      ...prev,
                                      [blank.blankId]: e.target.value,
                                    }))
                                  }
                                  placeholder="输入英文答案..."
                                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 bg-white"
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Action Footer */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        {!lastSubmitResult ? (
                          <button
                            type="button"
                            data-testid="arch-submit-answer-btn"
                            disabled={submitting}
                            onClick={handleSubmitPractice}
                            className="px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
                          >
                            <Play className="w-4 h-4" />
                            <span>{submitting ? '正在评估并写入进度...' : '提交答案并实时评估'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid="arch-continue-next-btn"
                            onClick={handleNextRecommended}
                            className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                          >
                            <span>推送下一道推荐题</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        )}

                        <span className="text-xs text-slate-500">
                          题目 ID：<span className="font-mono">{activeRec.exercise.id}</span>
                        </span>
                      </div>

                      {/* Instant Grading Feedback Panel */}
                      {lastSubmitResult && (
                        <div
                          data-testid="arch-feedback-panel"
                          className={`rounded-xl border p-4 space-y-2.5 ${
                            lastSubmitResult.grade.isCorrect
                              ? 'border-emerald-200 bg-emerald-50/70'
                              : 'border-red-200 bg-red-50/70'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-semibold">
                              {lastSubmitResult.grade.isCorrect ? (
                                <>
                                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                                  <span className="text-emerald-900">回答正确，知识点进度已即时更新</span>
                                </>
                              ) : (
                                <>
                                  <XCircle className="w-4 h-4 text-red-700" />
                                  <span className="text-red-900">回答有误，已自动归档至错题本</span>
                                </>
                              )}
                            </div>
                            <span className="text-xs font-mono tabular-nums text-slate-700">
                              得分 {lastSubmitResult.grade.earnedPoints}/{lastSubmitResult.grade.maxPoints}
                            </span>
                          </div>

                          <div className="text-xs text-slate-700 space-y-1">
                            <div>
                              你的作答：<span className="font-mono font-medium">{lastSubmitResult.grade.formattedUserAnswer}</span>
                              <span className="mx-2 text-slate-400">|</span>
                              标准答案：<span className="font-mono font-semibold text-emerald-800">{lastSubmitResult.grade.formattedCorrectAnswer}</span>
                            </div>
                            <p className="leading-relaxed text-slate-800 pt-1">
                              解析：{lastSubmitResult.grade.explanationZh}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200/70 text-xs text-slate-600 tabular-nums">
                            {lastSubmitResult.updatedKnowledgeStat && (
                              <span>
                                该知识点最新状态：
                                <strong className="text-slate-900 ml-1">
                                  {LEVEL_META[lastSubmitResult.updatedKnowledgeStat.progressLevel].label}（正确率{' '}
                                  {lastSubmitResult.updatedKnowledgeStat.accuracyPct}%）
                                </strong>
                              </span>
                            )}
                            {lastSubmitResult.mistakeAction === 'mastered_on_retry' && (
                              <span className="text-emerald-800 font-medium">
                                历史错题重练通过，已自动标记掌握
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-10 text-center text-sm text-slate-500">
                      当前筛选条件下暂无可推送题目，请切换模块或导入扩展题库。
                    </div>
                  )}
                </section>
              </div>

              {/* Unit Completion Status Manager */}
              <section
                aria-label="教材单元完成状态管理"
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      教材单元完成状态追踪（Unit Progress State Machine）
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      结合答题流水自动计算完成度，也支持通过 PATCH /api/v1/students/:id/units/:unitId/status 手动切换状态
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    已挂载 {dashboard.unitStatuses.length} 个单元
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2.5 pr-4 font-medium">册别 / 单元</th>
                        <th className="py-2.5 pr-4 font-medium">单元主题</th>
                        <th className="py-2.5 pr-4 font-medium">知识点掌握</th>
                        <th className="py-2.5 pr-4 font-medium">完成度</th>
                        <th className="py-2.5 font-medium">状态管理</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboard.unitStatuses.map((u) => (
                        <tr key={u.unitId} data-testid={`arch-unit-row-${u.unitId}`}>
                          <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                            {u.bookId.toUpperCase()} · {u.unitNumber}
                          </td>
                          <td className="py-3 pr-4 text-slate-700">{u.title}</td>
                          <td className="py-3 pr-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {u.masteredKnowledgeCount} / {u.knowledgeCount} 项
                          </td>
                          <td className="py-3 pr-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                            {u.completionPct}%
                          </td>
                          <td className="py-3 whitespace-nowrap">
                            <select
                              aria-label={`${u.unitNumber} 状态`}
                              data-testid={`arch-unit-status-${u.unitId}`}
                              value={u.status}
                              onChange={(e) =>
                                handleChangeUnitStatus(u.unitId, e.target.value as UnitCompletionStatus)
                              }
                              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-blue-600"
                            >
                              {(['not_started', 'in_progress', 'completed', 'mastered'] as const).map(
                                (st) => (
                                  <option key={st} value={st}>
                                    {UNIT_STATUS_LABELS[st]}
                                  </option>
                                ),
                              )}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 2: 错题收集系统 + 中考三轮复习算法框架                          */}
          {/* ================================================================= */}
          {activeTab === 'review' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Mistake Collection System */}
              <section
                aria-label="错题收集系统"
                data-testid="arch-mistakes-panel"
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">错题收集与核销系统</h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      累计 {mistakeSummary?.totalCount ?? 0} 题 · 待订正 {mistakeSummary?.activeCount ?? 0} 题 · 已掌握{' '}
                      {mistakeSummary?.masteredCount ?? 0} 题
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: '全部' },
                      { id: 'active', label: '待订正' },
                      { id: 'mastered', label: '已掌握' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMistakeFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                        mistakeFilter === f.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                  {filteredMistakes.map((item) => (
                    <div
                      key={item.mistakeId}
                      data-testid={`arch-mistake-${item.exerciseId}`}
                      className="rounded-lg border border-slate-200 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs text-slate-500">
                          {item.knowledgeLabel} · 出错 {item.wrongCount} 次
                        </div>
                        <span
                          className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                            item.mastered ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {item.mastered ? '已掌握' : '待订正'}
                        </span>
                      </div>
                      <p className="text-sm text-slate-900 leading-snug">{item.prompt}</p>
                      <div className="text-xs text-slate-600">
                        上次误选：<span className="font-mono text-red-700">{item.lastUserAnswer}</span>
                        <span className="mx-2 text-slate-300">|</span>
                        正确答案：<span className="font-mono text-emerald-700 font-semibold">{item.correctAnswer}</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.explanationZh}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleRepracticeMistake(item)}
                          className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0"
                        >
                          立即重练
                        </button>
                        <button
                          type="button"
                          data-testid={`arch-mistake-toggle-${item.exerciseId}`}
                          onClick={() => handleToggleMistakeMastered(item)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                        >
                          {item.mastered ? '退回待订正' : '标记已掌握'}
                        </button>
                      </div>
                    </div>
                  ))}
                  {filteredMistakes.length === 0 && (
                    <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                      当前列表暂无错题。在「知识管理与智能推题」中答错题目后将自动归档于此。
                    </div>
                  )}
                </div>
              </section>

              {/* Right: Zhongkao 3-Round Review Algorithm Engine */}
              <section
                aria-label="中考三轮复习算法引擎"
                data-testid="arch-zhongkao-planner"
                className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      中考三轮复习自适应算法框架
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      输入距中考天数与每日学习时长，后端按考纲权重 × 薄弱缺口 × 错题积压动态排程
                    </p>
                  </div>
                </div>

                {/* Parameter Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">距中考剩余天数</span>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      data-testid="arch-days-input"
                      value={daysUntilExam}
                      onChange={(e) => setDaysUntilExam(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">每日目标时长（分钟）</span>
                    <input
                      type="number"
                      min={15}
                      max={180}
                      value={dailyGoalMinutes}
                      onChange={(e) =>
                        setDailyGoalMinutes(Math.max(15, Number(e.target.value) || 30))
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </label>
                  <button
                    type="button"
                    data-testid="arch-generate-plan-btn"
                    disabled={planLoading}
                    onClick={() => loadReviewPlan(daysUntilExam, dailyGoalMinutes)}
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {planLoading ? '正在运算排程...' : '重新生成复习计划'}
                  </button>
                </div>

                {/* Quick Stage Presets */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">快速切换模拟阶段：</span>
                  {[
                    { days: 180, label: '距考 180 天（一轮夯基）' },
                    { days: 90, label: '距考 90 天（二轮专项）' },
                    { days: 30, label: '距考 30 天（三轮冲刺）' },
                  ].map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      data-testid={`arch-preset-${preset.days}`}
                      onClick={() => {
                        setDaysUntilExam(preset.days);
                        loadReviewPlan(preset.days, dailyGoalMinutes);
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 whitespace-nowrap shrink-0"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {reviewPlan && (
                  <div className="space-y-5">
                    {/* Active Stage Summary */}
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          data-testid="arch-plan-stage-title"
                          className="text-sm font-semibold text-slate-900"
                        >
                          {reviewPlan.stage.titleZh}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-blue-700 font-semibold">
                          备考就绪度 {reviewPlan.readinessScore} / 100
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {reviewPlan.stage.strategyZh}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 font-mono tabular-nums pt-1">
                        <span>词汇 {reviewPlan.stage.allocation.vocabularyPct}%</span>
                        <span>语法 {reviewPlan.stage.allocation.grammarPct}%</span>
                        <span>阅读完形 {reviewPlan.stage.allocation.readingClozePct}%</span>
                        <span>听说写 {reviewPlan.stage.allocation.listeningWritingPct}%</span>
                      </div>
                    </div>

                    {/* 7-Day Actionable Schedule */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold text-slate-700">
                        未来 7 天动态复习排程
                      </div>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                        {reviewPlan.sevenDaySchedule.map((task) => (
                          <div
                            key={task.dayIndex}
                            className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <span className="font-mono font-semibold text-slate-800">
                                  {task.dayLabel}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{task.focusModuleLabelZh}</span>
                                <span aria-hidden="true">·</span>
                                <span>目标难度：{DIFFICULTY_LABELS[task.difficultyTarget]}</span>
                              </div>
                              <div className="text-sm font-medium text-slate-900">
                                {task.titleZh}
                              </div>
                              <div className="text-xs text-slate-600">{task.rationaleZh}</div>
                            </div>
                            <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap shrink-0">
                              {task.estimatedMinutes} 分钟
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 3: 三层系统架构、流程图/伪代码、数据库 Schema 与 API 规范        */}
          {/* ================================================================= */}
          {activeTab === 'blueprint' && archSpec && (
            <div className="space-y-6">
              {/* 1. Three-Tier Architecture */}
              <section
                aria-label="三层系统架构设计"
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-slate-900">
                    三层解耦系统架构（前端交互层 · 后端业务层 · 数据存储层）
                  </h3>
                  <p className="text-xs text-slate-600">
                    严格分离 UI 渲染、业务规则算法与数据持久化契约，支持六册教材分阶段增量导入而无需改造核心引擎。
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {archSpec.blueprint.layers.map((layer) => (
                    <div
                      key={layer.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                    >
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-slate-900">{layer.titleZh}</div>
                        <div className="text-xs text-slate-500">{layer.subtitleZh}</div>
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed list-disc pl-4">
                        {layer.responsibilities.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                      <div className="pt-2 border-t border-slate-200/80 space-y-2">
                        {layer.modules.map((m) => (
                          <div key={m.codePath} className="space-y-0.5">
                            <div className="text-xs font-medium text-slate-900">{m.nameZh}</div>
                            <div className="text-[11px] font-mono text-blue-700">{m.codePath}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 2. Practice-Feedback Flowchart (SVG) + Core Pseudocode */}
              <section
                aria-label="练习反馈核心流程图与伪代码"
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-slate-900">
                    核心“练习-反馈”闭环流程图与业务伪代码
                  </h3>
                  <p className="text-xs text-slate-600">
                    通过插件化题型引擎（QuestionTypeRegistry）与统一提交契约，同一套闭环可从基础词汇练习无缝扩展至中考全真模拟。
                  </p>
                </div>

                {/* Clean Responsive SVG Workflow Diagram */}
                <div className="overflow-x-auto pb-2">
                  <svg
                    viewBox="0 0 1080 156"
                    className="w-full min-w-[820px] h-auto"
                    role="img"
                    aria-label="练习-反馈六步业务闭环流程图"
                  >
                    <defs>
                      <marker
                        id="arch-flow-arrow"
                        markerWidth="8"
                        markerHeight="8"
                        refX="7"
                        refY="4"
                        orient="auto"
                      >
                        <path d="M0,1 L7,4 L0,7 Z" fill="#64748b" />
                      </marker>
                    </defs>
                    {archSpec.blueprint.practiceFeedbackFlow.map((node, idx) => {
                      const x = 10 + idx * 178;
                      const isBackend = node.layer === '后端业务层';
                      const isStorage = node.layer === '算法与存储层';
                      const fill = isBackend ? '#eff6ff' : isStorage ? '#f8fafc' : '#ffffff';
                      const stroke = isBackend ? '#93c5fd' : '#cbd5e1';
                      return (
                        <g key={node.id}>
                          <rect
                            x={x}
                            y={14}
                            width={158}
                            height={128}
                            rx={10}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={1.2}
                          />
                          <text
                            x={x + 12}
                            y={36}
                            fontSize={11}
                            fill="#475569"
                            fontWeight={600}
                          >
                            0{node.step} · {node.layer}
                          </text>
                          <foreignObject x={x + 12} y={46} width={134} height={88}>
                            <div className="text-[12px] font-semibold text-slate-900 leading-snug mb-1">
                              {node.titleZh}
                            </div>
                            <div className="text-[10.5px] text-slate-600 leading-snug line-clamp-3">
                              {node.detailZh}
                            </div>
                          </foreignObject>
                          {idx < archSpec.blueprint.practiceFeedbackFlow.length - 1 && (
                            <line
                              x1={x + 158}
                              y1={78}
                              x2={x + 176}
                              y2={78}
                              stroke="#64748b"
                              strokeWidth={1.5}
                              markerEnd="url(#arch-flow-arrow)"
                            />
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Core Pseudocode Block */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    核心业务逻辑伪代码（基础词汇 → 语法专题 → 中考真题统一扩展链路）
                  </div>
                  <pre className="rounded-xl bg-slate-900 text-slate-100 p-4 text-xs font-mono leading-relaxed overflow-x-auto">
                    <code>{archSpec.blueprint.corePseudocode}</code>
                  </pre>
                </div>
              </section>

              {/* 3. High-Extensibility Database Schema Explorer */}
              <section
                aria-label="高扩展性数据库 Schema 定义"
                data-testid="arch-schema-explorer"
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                      <Database className="w-4 h-4 text-blue-600" />
                      <span>核心数据库模型（Schema）设计</span>
                    </h3>
                    <p className="text-xs text-slate-600">
                      共 {archSpec.blueprint.schemas.length} 张核心数据表，采用标准外键与多态 payload_json 设计，兼容后续导入六册教材。
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {archSpec.blueprint.schemas.map((tbl) => (
                    <button
                      key={tbl.tableName}
                      type="button"
                      data-testid={`arch-schema-tab-${tbl.tableName}`}
                      onClick={() => setSelectedSchemaTable(tbl.tableName)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors whitespace-nowrap shrink-0 ${
                        selectedSchemaTable === tbl.tableName
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {tbl.tableName}
                    </button>
                  ))}
                </div>

                {activeSchema && (
                  <div className="space-y-3 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>
                        <strong className="text-slate-900">{activeSchema.titleZh}</strong> · 归属：
                        {activeSchema.layer} · 主键：
                        <span className="font-mono text-slate-800">{activeSchema.primaryKey}</span>
                      </span>
                      <span className="font-mono text-slate-500">
                        索引：{activeSchema.indexes.join(' / ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{activeSchema.extensibilityNoteZh}</p>

                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                            <th className="py-2.5 px-3 font-medium">字段名</th>
                            <th className="py-2.5 px-3 font-medium">数据类型</th>
                            <th className="py-2.5 px-3 font-medium">约束 / 关系</th>
                            <th className="py-2.5 px-3 font-medium">业务说明</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeSchema.fields.map((f) => (
                            <tr key={f.name}>
                              <td className="py-2.5 px-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                                {f.name}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-blue-700 whitespace-nowrap">
                                {f.type}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                                {f.constraint}
                              </td>
                              <td className="py-2.5 px-3 text-slate-700">{f.descriptionZh}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>

              {/* 4. RESTful API Specification & Live Endpoint Prober */}
              <section
                aria-label="RESTful API 规范与在线试调"
                data-testid="arch-api-spec-section"
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="space-y-0.5">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Server className="w-4 h-4 text-blue-600" />
                    <span>RESTful API 接口规范（/api/v1/*）</span>
                  </h3>
                  <p className="text-xs text-slate-600">
                    以下全部接口已在后端 Express 真实挂载运行，点击任意 GET 接口的「试调接口」即可实时查看 JSON 响应。
                  </p>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-3 font-medium">方法</th>
                        <th className="py-2.5 px-3 font-medium">接口路径</th>
                        <th className="py-2.5 px-3 font-medium">所属模块</th>
                        <th className="py-2.5 px-3 font-medium">接口说明</th>
                        <th className="py-2.5 px-3 font-medium text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {archSpec.blueprint.apiEndpoints.map((ep) => (
                        <tr key={`${ep.method}-${ep.path}`}>
                          <td className="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">
                            <span
                              className={
                                ep.method === 'GET'
                                  ? 'text-emerald-700'
                                  : ep.method === 'POST'
                                    ? 'text-blue-700'
                                    : 'text-amber-700'
                              }
                            >
                              {ep.method}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                            {ep.path}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {ep.moduleZh}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            <div>{ep.summaryZh}</div>
                            {ep.requestExample && (
                              <div className="font-mono text-[11px] text-slate-500 mt-0.5 truncate max-w-md">
                                Body: {ep.requestExample}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {ep.testableGetPath ? (
                              <button
                                type="button"
                                data-testid={`arch-probe-${ep.path.replace(/[^a-z0-9]/gi, '_')}`}
                                disabled={probingPath === ep.testableGetPath}
                                onClick={() => handleProbeEndpoint(ep.testableGetPath!)}
                                className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0"
                              >
                                {probingPath === ep.testableGetPath ? '请求中...' : '试调接口'}
                              </button>
                            ) : (
                              <span className="text-slate-400">业务驱动</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {probeResult && (
                  <div
                    data-testid="arch-probe-output"
                    className="space-y-2 pt-1"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        实测响应：<span className="font-mono text-blue-700">GET {probeResult.path}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setProbeResult(null)}
                        className="text-slate-500 hover:text-slate-800"
                      >
                        收起响应
                      </button>
                    </div>
                    <pre className="rounded-xl bg-slate-900 text-slate-100 p-4 text-xs font-mono max-h-72 overflow-auto leading-relaxed">
                      <code>{probeResult.body}</code>
                    </pre>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
};
