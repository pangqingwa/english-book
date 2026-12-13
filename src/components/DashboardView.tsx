import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  GraduationCap,
  Target,
  Volume2,
} from 'lucide-react';
import type {
  AiStudyPlanResponse,
  BookId,
  CurriculumUnit,
  GrammarPoint,
  ListeningExercise,
  MistakeRecord,
  NavSectionId,
  PhonemeItem,
  PronunciationScoreRecord,
  QuizAttemptRecord,
  ReadingArticle,
  StudySessionLog,
  TextbookVolume,
  UnitProgressState,
  UserSettings,
  VocabProgressRecord,
  VocabularyWord,
  WritingPrompt,
} from '../types/learning';
import { computeBookCompletionStats } from '../utils/curriculumData';
import { summarizeVocabularyStats } from '../utils/spacedRepetition';
import {
  buildLast7DaysStudyData,
  computeStreakDays,
  getTodayStudyMinutes,
} from '../utils/storage';
import { generateDailyRecommendations } from '../utils/recommendations';
import { evaluateAchievements } from '../utils/achievements';
import { DailyVocabChallengeCard } from './DailyVocabChallengeCard';
import { StudyHeatmapCard } from './StudyHeatmapCard';
import { AchievementsShowcaseCard, DashboardBadgeStrip } from './AchievementsPanel';
import { AiStudyPlanCard } from './AiStudyPlanCard';
import { AiReviewWizardModal } from './AiReviewWizardModal';
import {
  DueVocabReminderWidget,
  type VocabReviewJumpOptions,
} from './DueVocabReminderWidget';
import { DashboardQuickSettingsPanel } from './DashboardQuickSettingsPanel';
import { ZhongkaoCountdownBanner } from './ZhongkaoCountdownBanner';
import { StudyProgressRechartsCard } from './StudyProgressRechartsCard';
import { EbbinghausReviewReminderCard } from './EbbinghausReviewReminderCard';
import { KnowledgeTreeNavCard } from './KnowledgeTreeNavCard';
import { SmartReviewRecommendationsCard } from './SmartReviewRecommendationsCard';
import type { KnowledgeMasteryRecord } from '../engine/knowledgeMastery';

interface DashboardViewProps {
  settings: UserSettings;
  books: TextbookVolume[];
  units: CurriculumUnit[];
  vocabulary: VocabularyWord[];
  grammar: GrammarPoint[];
  phonemes: PhonemeItem[];
  listenings: ListeningExercise[];
  readings: ReadingArticle[];
  writingPrompts: WritingPrompt[];
  unitProgress: Record<string, UnitProgressState>;
  vocabProgress: Record<string, VocabProgressRecord>;
  completedGrammarIds: string[];
  practicedPhonemeIds: string[];
  completedListeningIds: string[];
  completedReadingIds: string[];
  savedWritings: Record<string, { text: string; updatedAt: number }>;
  mistakes: MistakeRecord[];
  quizAttempts: QuizAttemptRecord[];
  studyLogs: StudySessionLog[];
  pronunciationScores?: PronunciationScoreRecord[];
  knowledgeMastery?: Record<string, KnowledgeMasteryRecord>;
  savedStudyPlan?: AiStudyPlanResponse;
  onSaveStudyPlan?: (plan: AiStudyPlanResponse) => void;
  onNavigate: (section: NavSectionId) => void;
  onOpenBook: (bookId: BookId) => void;
  onOpenUnit: (unitId: string) => void;
  onOpenGrammar?: (grammarId: string) => void;
  onOpenVocabReview?: (options?: VocabReviewJumpOptions) => void;
  onRecordVocabReview: (wordId: string, isCorrect: boolean) => void;
  onUpdateSettings?: (next: UserSettings) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  settings,
  books,
  units,
  vocabulary,
  grammar,
  phonemes,
  listenings,
  readings,
  writingPrompts,
  unitProgress,
  vocabProgress,
  completedGrammarIds,
  practicedPhonemeIds,
  completedListeningIds,
  completedReadingIds,
  savedWritings,
  mistakes,
  quizAttempts,
  studyLogs,
  pronunciationScores = [],
  knowledgeMastery = {},
  savedStudyPlan,
  onSaveStudyPlan,
  onNavigate,
  onOpenBook,
  onOpenUnit,
  onOpenGrammar,
  onOpenVocabReview,
  onRecordVocabReview,
  onUpdateSettings,
}) => {
  const [reviewWizardOpen, setReviewWizardOpen] = useState(false);

  const currentBook = books.find((b) => b.id === settings.currentBookId) ?? books[0];
  const vocabStats = summarizeVocabularyStats(vocabulary, vocabProgress);
  const todayMinutes = getTodayStudyMinutes(studyLogs);
  const streakDays = computeStreakDays(studyLogs);
  const last7Days = buildLast7DaysStudyData(studyLogs);
  const studiedToday = todayMinutes > 0;
  const activeMistakes = mistakes.filter((m) => !m.mastered);

  const achievementBadges = useMemo(
    () =>
      evaluateAchievements({
        studyLogs,
        completedGrammarIds,
        practicedPhonemeIds,
        pronunciationScores,
        vocabProgress,
        unitProgress,
        completedReadingIds,
        quizAttempts,
        dailyGoalMinutes: settings.dailyGoalMinutes,
      }),
    [
      studyLogs,
      completedGrammarIds,
      practicedPhonemeIds,
      pronunciationScores,
      vocabProgress,
      unitProgress,
      completedReadingIds,
      quizAttempts,
      settings.dailyGoalMinutes,
    ],
  );

  const incompleteUnitTitles = useMemo(
    () =>
      units
        .filter((u) => u.bookId === currentBook.id && unitProgress[u.id]?.status !== 'completed')
        .slice(0, 5)
        .map((u) => `${u.unitNumber} ${u.title}`),
    [units, currentBook.id, unitProgress],
  );

  const weakWordsList = useMemo(() => {
    const hardOrWrongIds = Object.values(vocabProgress)
      .filter((p) => p.isHardWord || p.wrongCount > 0 || p.masteryLevel <= 2)
      .sort((a, b) => b.wrongCount - a.wrongCount)
      .slice(0, 10)
      .map((p) => p.wordId);
    const vocabMap = new Map(vocabulary.map((v) => [v.id, v.word]));
    const matched = hardOrWrongIds.map((id) => vocabMap.get(id)).filter((w): w is string => Boolean(w));
    if (matched.length > 0) return matched;
    return vocabulary
      .filter((v) => v.bookId === currentBook.id)
      .slice(0, 6)
      .map((v) => v.word);
  }, [vocabProgress, vocabulary, currentBook.id]);

  const weakKnowledgeList = useMemo(
    () =>
      Array.from(
        new Set(activeMistakes.slice(0, 8).map((m) => m.knowledgeLabel)),
      ),
    [activeMistakes],
  );

  const completedUnitsTotal = units.filter(
    (u) => unitProgress[u.id]?.status === 'completed',
  ).length;
  const overallCompletionPct =
    units.length > 0 ? Math.round((completedUnitsTotal / units.length) * 100) : 0;

  const writingDoneCount = Object.keys(savedWritings).length;

  const currentBookUnits = units.filter((u) => u.bookId === currentBook.id);
  const nextSuggestedUnit =
    currentBookUnits.find((u) => unitProgress[u.id]?.status !== 'completed') ?? currentBookUnits[0];

  const recommendedGoals = generateDailyRecommendations({
    currentBookId: currentBook.id,
    books,
    units,
    unitProgress,
    mistakes,
    quizAttempts,
    completedGrammarIds,
    grammar,
    vocabDueCount: vocabStats.dueReviewCount,
    completedReadingIds,
    readings,
  });

  const todayTasks = [
    {
      id: 'task-vocab',
      title:
        vocabStats.dueReviewCount > 0
          ? `复习到期单词 (${vocabStats.dueReviewCount} 词)`
          : '完成一组单词记忆训练',
      done: vocabStats.dueReviewCount === 0 && vocabStats.learningCount + vocabStats.masteredCount > 0,
      actionLabel: '去单词中心',
      onClick: () => onNavigate('vocabulary'),
    },
    {
      id: 'task-unit',
      title: nextSuggestedUnit
        ? `同步学习：${currentBook.shortTitle} ${nextSuggestedUnit.unitNumber} ${nextSuggestedUnit.title}`
        : '进入教材同步单元',
      done: nextSuggestedUnit ? unitProgress[nextSuggestedUnit.id]?.status === 'completed' : false,
      actionLabel: '打开单元',
      onClick: () => (nextSuggestedUnit ? onOpenUnit(nextSuggestedUnit.id) : onNavigate('curriculum')),
    },
    {
      id: 'task-pron',
      title: '国际音标口型对比与跟读训练',
      done: practicedPhonemeIds.length > 0,
      actionLabel: '去发音中心',
      onClick: () => onNavigate('pronunciation'),
    },
    {
      id: 'task-mistakes',
      title:
        activeMistakes.length > 0
          ? `订正错题本待复习题目 (${activeMistakes.length} 题)`
          : '完成一次综合随堂测试',
      done: activeMistakes.length === 0 && quizAttempts.length > 0,
      actionLabel: activeMistakes.length > 0 ? '订正错题' : '开始测验',
      onClick: () => onNavigate(activeMistakes.length > 0 ? 'mistakes' : 'quiz'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Custom Zhongkao Exam Countdown Banner (Top of Dashboard) */}
      <ZhongkaoCountdownBanner
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onNavigate={onNavigate}
      />

      {/* Top Animated Study Streak & Virtual Achievement Badges Strip */}
      <DashboardBadgeStrip
        badges={achievementBadges}
        streakDays={streakDays}
        studiedToday={studiedToday}
        last7Days={last7Days}
        animationsEnabled={settings.comboAnimationsEnabled ?? true}
        onNavigate={onNavigate}
      />

      {/* Welcome & Current Progress Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-2">
            <span>{currentBook.gradeLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{currentBook.title}</span>
            <span aria-hidden="true">·</span>
            <span>系统数据本地实时保存</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            你好，{settings.studentName}，开始今天的高效英语训练
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            所有学习统计、错题记录与单元进度均基于你的真实练习自动更新。建议先完成今日词库复习与音标跟读，再推进同步单元。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="open-ai-review-wizard-btn"
            onClick={() => setReviewWizardOpen(true)}
            className="px-4 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 shadow-xs"
          >
            <Compass className="w-4 h-4" />
            <span>AI 复习向导</span>
          </button>
          <button
            type="button"
            onClick={() => (nextSuggestedUnit ? onOpenUnit(nextSuggestedUnit.id) : onNavigate('curriculum'))}
            className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span>继续同步学习</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pronunciation')}
            className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <Volume2 className="w-4 h-4" />
            <span>音标发音训练</span>
          </button>
        </div>
      </section>

      {/* Core Real Metrics Grid */}
      <section aria-label="核心学习指标" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div
          data-testid="dashboard-study-streak"
          className={`border rounded-xl p-5 flex flex-col justify-between ${
            streakDays > 0
              ? 'bg-amber-50/50 border-amber-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">连续学习 (Study Streak)</span>
            <Flame
              className={`w-4 h-4 shrink-0 ${
                streakDays > 0
                  ? `text-amber-500 fill-amber-500 ${
                      settings.comboAnimationsEnabled !== false ? 'streak-flame-pulse' : ''
                    }`
                  : 'text-slate-300'
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span
              data-testid="study-streak-value"
              className="text-2xl font-bold font-mono tabular-nums text-slate-900"
            >
              {streakDays}
            </span>
            <span className="text-xs text-slate-500">天连续打卡</span>
          </div>
          <div className="mt-2.5 space-y-1.5">
            <div className="flex items-center gap-1" aria-label="近7日学习活跃记录">
              {last7Days.map((day) => (
                <span
                  key={day.dateKey}
                  title={`${day.dateKey}：${day.minutes} 分钟`}
                  className={`h-1.5 flex-1 rounded-full ${
                    day.minutes > 0
                      ? 'bg-amber-500'
                      : day.isToday
                        ? 'bg-slate-200 ring-1 ring-slate-300'
                        : 'bg-slate-200'
                  }`}
                />
              ))}
            </div>
            <div className="text-xs text-slate-600">
              {studiedToday
                ? '今日已打卡，继续保持'
                : streakDays > 0
                  ? '今日学习即可延续连胜'
                  : '完成任意训练开启连胜'}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">今日学习时长</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {todayMinutes}
            </span>
            <span className="text-xs text-slate-500">/ 目标 {settings.dailyGoalMinutes} 分钟</span>
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            今日目标完成{' '}
            {settings.dailyGoalMinutes > 0
              ? Math.min(100, Math.round((todayMinutes / settings.dailyGoalMinutes) * 100))
              : 0}
            %
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">单词记忆进度</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {vocabStats.masteredCount}
            </span>
            <span className="text-xs text-slate-500">已掌握 / {vocabStats.totalWords} 词</span>
          </div>
          <div className="mt-2 text-xs text-amber-700 tabular-nums">
            待复习：{vocabStats.dueReviewCount} 词
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">单元与语法完成率</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {overallCompletionPct}%
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {completedUnitsTotal}/{units.length} 单元
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            已完成语法：{completedGrammarIds.length}/{grammar.length} 项
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">专项训练与错题</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {activeMistakes.length}
            </span>
            <span className="text-xs text-slate-500">道待订正错题</span>
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            音标 {practicedPhonemeIds.length}/{phonemes.length} · 听说读写{' '}
            {completedListeningIds.length + completedReadingIds.length + writingDoneCount}
          </div>
        </div>
      </section>

      {/* Smart Review Recommendations Card (Top 10 Weakest Knowledge Points & Words) */}
      <SmartReviewRecommendationsCard
        grammar={grammar}
        units={units}
        vocabulary={vocabulary}
        vocabProgress={vocabProgress}
        mistakes={mistakes}
        completedGrammarIds={completedGrammarIds}
        unitProgress={unitProgress}
        knowledgeMastery={knowledgeMastery}
        currentBookId={settings.currentBookId}
        onOpenGrammar={(gid) => (onOpenGrammar ? onOpenGrammar(gid) : onNavigate('grammar'))}
        onOpenUnit={onOpenUnit}
        onOpenVocabReview={onOpenVocabReview}
        onNavigate={onNavigate}
      />

      {/* Visual Knowledge Mastery Tree Navigation Bar */}
      <KnowledgeTreeNavCard
        books={books}
        units={units}
        grammar={grammar}
        vocabulary={vocabulary}
        unitProgress={unitProgress}
        vocabProgress={vocabProgress}
        completedGrammarIds={completedGrammarIds}
        mistakes={mistakes}
        knowledgeMastery={knowledgeMastery}
        currentBookId={settings.currentBookId}
        onOpenGrammar={(gid) => (onOpenGrammar ? onOpenGrammar(gid) : onNavigate('grammar'))}
        onOpenUnit={onOpenUnit}
      />

      {/* Quick TTS Speed & Accent Settings Panel */}
      {onUpdateSettings && (
        <DashboardQuickSettingsPanel
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onNavigate={onNavigate}
        />
      )}

      {/* Ebbinghaus Forgetting Curve Daily Review Reminder */}
      <EbbinghausReviewReminderCard
        vocabulary={vocabulary}
        vocabProgress={vocabProgress}
        mistakes={mistakes}
        units={units}
        unitProgress={unitProgress}
        grammar={grammar}
        completedGrammarIds={completedGrammarIds}
        currentBookId={settings.currentBookId}
        onNavigate={onNavigate}
        onOpenUnit={onOpenUnit}
        onOpenVocabReview={onOpenVocabReview}
      />

      {/* Due Vocabulary Review Reminder Widget */}
      <DueVocabReminderWidget
        vocabulary={vocabulary}
        vocabProgress={vocabProgress}
        onJumpToReview={(options) =>
          onOpenVocabReview ? onOpenVocabReview(options) : onNavigate('vocabulary')
        }
      />

      {/* Recharts Study Duration Line, Module Completion & Habit Heatmap Analytics */}
      <StudyProgressRechartsCard
        studyLogs={studyLogs}
        dailyGoalMinutes={settings.dailyGoalMinutes}
        completedUnits={completedUnitsTotal}
        totalUnits={units.length}
        learnedOrMasteredVocab={vocabStats.masteredCount + vocabStats.learningCount}
        totalVocab={vocabStats.totalWords}
        completedGrammar={completedGrammarIds.length}
        totalGrammar={grammar.length}
        practicedPhonemes={practicedPhonemeIds.length}
        totalPhonemes={phonemes.length}
        completedListenings={completedListeningIds.length}
        totalListenings={listenings.length}
        completedReadings={completedReadingIds.length}
        totalReadings={readings.length}
        savedWritingsCount={writingDoneCount}
        totalWritingPrompts={writingPrompts.length}
        onNavigate={onNavigate}
      />

      {/* Recommended Daily Study Goals */}
      <section
        data-testid="daily-recommendations-card"
        aria-label="今日推荐学习任务"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Target className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                今日推荐学习任务
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                基于你尚未完成的同步单元任务与高频易错知识点智能生成，点击目标直达训练模块
              </p>
            </div>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            共 {recommendedGoals.length} 个精选目标
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {recommendedGoals.map((goal, idx) => {
            const accentClass =
              goal.category === 'weak_point'
                ? 'text-amber-700'
                : goal.category === 'unit_task'
                  ? 'text-blue-700'
                  : 'text-emerald-700';
            return (
              <button
                key={goal.id}
                type="button"
                data-testid={`recommended-goal-${idx}`}
                onClick={() =>
                  goal.targetUnitId
                    ? onOpenUnit(goal.targetUnitId)
                    : onNavigate(goal.targetSection)
                }
                className="text-left border border-slate-200 hover:border-blue-300 bg-slate-50/70 hover:bg-blue-50/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${accentClass}`}>{goal.badgeLabel}</span>
                    <span className="font-mono text-slate-400">0{idx + 1}</span>
                  </div>
                  <div className="text-base font-semibold text-slate-900 leading-snug">
                    {goal.title}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{goal.reason}</p>
                </div>

                <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs font-medium text-blue-700">
                  <span>{goal.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Daily Core Vocabulary Fill-in-the-Blank Challenge (Spaced Repetition) */}
      <DailyVocabChallengeCard
        vocabulary={vocabulary}
        vocabProgress={vocabProgress}
        currentBookId={currentBook.id}
        ttsRate={settings.ttsRate}
        soundEffectsEnabled={settings.soundEffectsEnabled ?? true}
        comboAnimationsEnabled={settings.comboAnimationsEnabled ?? true}
        onRecordVocabReview={onRecordVocabReview}
        onGoToVocabulary={() => onNavigate('vocabulary')}
      />

      {/* 30-Day Study Activity Heatmap */}
      <StudyHeatmapCard
        studyLogs={studyLogs}
        dailyGoalMinutes={settings.dailyGoalMinutes}
      />

      {/* AI 7-Day Personalized Study Plan */}
      <AiStudyPlanCard
        currentBookTitle={currentBook.title}
        dailyGoalMinutes={settings.dailyGoalMinutes}
        incompleteUnits={incompleteUnitTitles}
        weakWords={weakWordsList}
        weakKnowledge={weakKnowledgeList}
        savedPlan={savedStudyPlan}
        onSavePlan={(plan) => onSaveStudyPlan?.(plan)}
        onNavigate={onNavigate}
      />

      {/* Full Achievement Badges System Showcase */}
      <AchievementsShowcaseCard
        badges={achievementBadges}
        animationsEnabled={settings.comboAnimationsEnabled ?? true}
        onNavigate={onNavigate}
      />

      {/* Today's Tasks + Module Progress */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg font-semibold text-slate-900">今日学习任务</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              已完成 {todayTasks.filter((t) => t.done).length} / {todayTasks.length} 项
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {todayTasks.map((task) => (
              <div
                key={task.id}
                className="py-3.5 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {task.done ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <Clock className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                  <span
                    className={`text-sm truncate ${
                      task.done ? 'text-slate-400 line-through' : 'text-slate-800 font-medium'
                    }`}
                  >
                    {task.title}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={task.onClick}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {task.actionLabel}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg font-semibold text-slate-900">分项能力训练进度</h3>
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              详细报告
            </button>
          </div>
          <div className="space-y-4">
            {[
              { label: '发音音标', done: practicedPhonemeIds.length, total: phonemes.length, nav: 'pronunciation' as const },
              { label: '听力训练', done: completedListeningIds.length, total: listenings.length, nav: 'listening' as const },
              { label: '阅读理解', done: completedReadingIds.length, total: readings.length, nav: 'reading' as const },
              { label: '写作练习', done: writingDoneCount, total: writingPrompts.length, nav: 'writing' as const },
            ].map((item) => {
              const pct = item.total > 0 ? Math.min(100, Math.round((item.done / item.total) * 100)) : 0;
              return (
                <div key={item.label}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.nav)}
                      className="font-medium text-slate-700 hover:text-blue-600"
                    >
                      {item.label}
                    </button>
                    <span className="font-mono tabular-nums text-slate-500">
                      {item.done}/{item.total} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Six Textbook Volumes Entry */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">六册教材同步入口</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              完整收录七年级上至九年级下共 44 个正式单元与七上 3 个 Starter Unit，点击进入对应册别目录
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('zhongkao')}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <GraduationCap className="w-4 h-4 text-blue-600" />
            <span>中考专项复习</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {books.map((book) => {
            const stats = computeBookCompletionStats(book.id, units, unitProgress);
            const isCurrent = book.id === settings.currentBookId;
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => onOpenBook(book.id)}
                className={`text-left bg-white border rounded-xl p-5 transition-colors hover:border-blue-400 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isCurrent ? 'border-blue-500' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span>{book.gradeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{book.unitCountLabel}</span>
                    </div>
                    <div className="mt-1 font-display text-lg font-semibold text-slate-900">
                      {book.title}
                    </div>
                  </div>
                  <BookOpen className={`w-5 h-5 shrink-0 ${isCurrent ? 'text-blue-600' : 'text-slate-400'}`} />
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span>{isCurrent ? '当前主修册别' : '同步学习进度'}</span>
                    <span className="font-mono tabular-nums">
                      {stats.completed}/{stats.total} ({stats.percent}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: `${stats.percent}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Study Records & Recent Mistakes */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 mb-3">最近学习记录</h3>
          {studyLogs.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              暂无学习记录。完成单词记忆、单元任务或随堂测验后将自动记录在这里。
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {studyLogs.slice(0, 5).map((log) => (
                <li key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <span className="text-slate-800 truncate">{log.title}</span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {log.dateKey} · {log.minutes} 分钟
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-semibold text-slate-900">最近错题</h3>
            <button
              type="button"
              onClick={() => onNavigate('mistakes')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              查看全部错题
            </button>
          </div>
          {activeMistakes.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              当前暂无未掌握的错题。练习中答错的题目会自动收录于此以便针对性复习。
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activeMistakes.slice(0, 5).map((m) => (
                <li key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="text-slate-800 truncate">{m.prompt}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {m.knowledgeLabel} · 错 {m.wrongCount} 次
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('mistakes')}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg shrink-0"
                  >
                    去订正
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      {/* AI Review Wizard Modal */}
      <AiReviewWizardModal
        isOpen={reviewWizardOpen}
        onClose={() => setReviewWizardOpen(false)}
        mistakesSummary={activeMistakes.slice(0, 8).map((m) => `${m.knowledgeLabel}（错${m.wrongCount}次）`)}
        dueVocabCount={vocabStats.dueReviewCount}
        weakWords={weakWordsList}
        recentLogsSummary={studyLogs.slice(0, 6).map((l) => `${l.dateKey} ${l.title} (${l.minutes}m)`)}
        incompleteUnitTitle={
          nextSuggestedUnit ? `${currentBook.shortTitle} ${nextSuggestedUnit.unitNumber} ${nextSuggestedUnit.title}` : currentBook.title
        }
        onNavigate={onNavigate}
      />
    </div>
  );
};
