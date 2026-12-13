/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useMemo, useState } from 'react';
import type {
  AiStudyPlanResponse,
  BookId,
  CurriculumImportPayload,
  NavSectionId,
  PronunciationScoreRecord,
  QuizAttemptRecord,
  QuizQuestion,
  ReadingArticle,
  UnitProgressState,
  UserSettings,
  VocabularyWord,
} from './types/learning';
import { getBaseBundle, mergeImportedPayloads } from './utils/curriculumData';
import { attachQuestionContexts } from './utils/quizMaterialResolver';
import {
  computeStreakDays,
  createEmptyLearningState,
  DEFAULT_SETTINGS,
  getDateKey,
  getTodayStudyMinutes,
  loadLearningState,
  loadUserSettings,
  saveLearningState,
  saveUserSettings,
  type PersistedLearningState,
} from './utils/storage';
import { evaluateAchievements } from './utils/achievements';
import { createInitialVocabProgress, updateVocabProgress } from './utils/spacedRepetition';
import { mergeMistakeRecords, type GradedQuizResult } from './utils/quizEngine';
import {
  builtInQuizUnitTestAdapter,
  defaultKnowledgeMasteryEngine,
  type PerformanceSignal,
} from './engine/knowledgeMastery';
import { setPreferredSpeechAccent, setPreferredSpeechVoiceURI } from './utils/audioSpeech';
import {
  applyDocumentTheme,
  normalizeThemeMode,
  readStoredPreferredNightVariant,
  toggleNightThemeMode,
} from './utils/theme';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { CurriculumView } from './components/CurriculumView';
import { VocabularyView, type VocabLaunchPreset } from './components/VocabularyView';
import type { VocabReviewJumpOptions } from './components/DueVocabReminderWidget';
import { GrammarView } from './components/GrammarView';
import { PronunciationView } from './components/PronunciationView';
import { ListeningView } from './components/ListeningView';
import { SpeakingView } from './components/SpeakingView';
import { ReadingView } from './components/ReadingView';
import { WritingView } from './components/WritingView';
import { UnifiedQuizView, type QuizLaunchPreset } from './components/UnifiedQuizView';
import { MistakesView } from './components/MistakesView';
import { ReportView } from './components/ReportView';
import { ZhongkaoView } from './components/ZhongkaoView';
import { AiTutorChatView } from './components/AiTutorChatView';
import { SystemArchitectureHubView } from './components/SystemArchitectureHubView';
import { SettingsView } from './components/SettingsView';
import { AuthAccountModal } from './components/AuthAccountModal';
import {
  BrowserLocalStorageDriver,
  StudentUserService,
  type StudentGradeLevel,
  type StudentSession,
  type StudentUserProfile,
} from './core';
import { buildHashFromRoute, parseRouteFromHash } from './utils/appRouter';

export default function App() {
  const authService = useMemo(() => new StudentUserService(new BrowserLocalStorageDriver()), []);
  const initialRoute = useMemo(
    () => parseRouteFromHash(typeof window !== 'undefined' ? window.location.hash : ''),
    [],
  );
  const [studentSession, setStudentSession] = useState<StudentSession | null>(null);
  const [registeredStudents, setRegisteredStudents] = useState<StudentUserProfile[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(() => loadUserSettings());
  const [learningState, setLearningState] = useState<PersistedLearningState>(() =>
    createEmptyLearningState(),
  );
  const [hydrated, setHydrated] = useState(false);

  const [activeSection, setActiveSection] = useState<NavSectionId>(initialRoute.section);
  const [selectedBookId, setSelectedBookId] = useState<BookId>(
    initialRoute.bookId ?? settings.currentBookId,
  );
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(initialRoute.unitId ?? null);
  const [selectedGrammarId, setSelectedGrammarId] = useState<string | null>(null);
  const [grammarJumpNonce, setGrammarJumpNonce] = useState(0);
  const [quizPreset, setQuizPreset] = useState<QuizLaunchPreset | null>(null);
  const [vocabLaunchPreset, setVocabLaunchPreset] = useState<VocabLaunchPreset | null>(null);

  const activeStudentId = studentSession?.student.studentId;

  useEffect(() => {
    let mounted = true;
    Promise.all([authService.getCurrentSession(), authService.listRegisteredStudents()]).then(
      async ([session, students]) => {
        if (!mounted) return;
        const sid = session?.student.studentId;
        const loadedSettings = loadUserSettings(sid);
        const syncedSettings: UserSettings = session
          ? {
              ...loadedSettings,
              studentName: session.student.displayName || loadedSettings.studentName,
              currentBookId: (session.student.currentBookId as BookId) || loadedSettings.currentBookId,
              dailyGoalMinutes: session.student.dailyGoalMinutes || loadedSettings.dailyGoalMinutes,
            }
          : loadedSettings;
        const loadedState = await loadLearningState(sid);
        if (!mounted) return;
        setStudentSession(session);
        setRegisteredStudents(students);
        setSettings(syncedSettings);
        if (!initialRoute.bookId) {
          setSelectedBookId(syncedSettings.currentBookId);
        }
        setLearningState(loadedState);
        setHydrated(true);
      },
    );
    return () => {
      mounted = false;
    };
  }, [authService, initialRoute.bookId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.location.hash || window.location.hash === '#/' || window.location.hash === '#') {
      const canonical = buildHashFromRoute(activeSection, {
        bookId: activeSection === 'curriculum' ? selectedBookId : undefined,
        unitId: activeSection === 'curriculum' ? selectedUnitId : undefined,
      });
      window.history.replaceState(null, '', canonical);
    }
    const handleHashChange = () => {
      const parsed = parseRouteFromHash(window.location.hash);
      setActiveSection(parsed.section);
      if (parsed.bookId) setSelectedBookId(parsed.bookId);
      if (parsed.unitId !== undefined) setSelectedUnitId(parsed.unitId ?? null);
      if (parsed.section !== 'quiz') setQuizPreset(null);
      if (parsed.section !== 'vocabulary') setVocabLaunchPreset(null);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveLearningState(learningState, activeStudentId);
  }, [learningState, hydrated, activeStudentId]);

  useEffect(() => {
    setPreferredSpeechVoiceURI(settings.ttsVoiceURI ?? '');
    setPreferredSpeechAccent(settings.ttsAccent ?? 'en-GB');
  }, [settings.ttsVoiceURI, settings.ttsAccent]);

  const activeThemeMode = normalizeThemeMode(settings.themeMode);

  useEffect(() => {
    applyDocumentTheme(activeThemeMode);
  }, [activeThemeMode]);

  const bundle = useMemo(() => {
    const base = getBaseBundle();
    const merged = mergeImportedPayloads(base, learningState.importedPayloads);
    const customReadings = learningState.customReadings ?? [];
    const customQuestions = learningState.customQuestions ?? [];
    if (customReadings.length === 0 && customQuestions.length === 0) return merged;

    const readingMap = new Map(merged.readings.map((r) => [r.id, r]));
    for (const r of customReadings) {
      readingMap.set(r.id, r);
    }
    const questionMap = new Map(merged.questions.map((q) => [q.id, q]));
    for (const q of customQuestions) {
      questionMap.set(q.id, q);
    }
    const mergedReadings = [
      ...customReadings,
      ...merged.readings.filter((r) => !customReadings.some((cr) => cr.id === r.id)),
    ];
    const enrichedQuestions = attachQuestionContexts(Array.from(questionMap.values()), {
      readings: mergedReadings,
      listenings: merged.listenings,
      phonemes: merged.phonemes,
      speechFlow: merged.speechFlow,
      books: merged.books,
      units: merged.units,
      grammar: merged.grammar,
    });
    return {
      ...merged,
      readings: mergedReadings,
      questions: enrichedQuestions,
    };
  }, [learningState.importedPayloads, learningState.customReadings, learningState.customQuestions]);

  const appendStudyLog = (
    prev: PersistedLearningState,
    module: NavSectionId,
    title: string,
    minutes: number,
  ): PersistedLearningState['studyLogs'] => {
    const entry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dateKey: getDateKey(),
      module,
      title,
      minutes,
      timestamp: Date.now(),
    };
    return [entry, ...prev.studyLogs].slice(0, 120);
  };

  const handleUpdateSettings = (next: UserSettings) => {
    setSettings(next);
    setSelectedBookId(next.currentBookId);
    saveUserSettings(next, activeStudentId);
    if (activeStudentId) {
      authService
        .updateProfile(activeStudentId, {
          displayName: next.studentName,
          currentBookId: next.currentBookId,
          dailyGoalMinutes: next.dailyGoalMinutes,
        })
        .then(() => authService.listRegisteredStudents())
        .then(setRegisteredStudents)
        .catch(() => {
          // Ignore sync mismatch if guest record wasn't persisted yet
        });
    }
  };

  const applyAuthenticatedSession = async (session: StudentSession | null) => {
    const sid = session?.student.studentId;
    const loadedSettings = loadUserSettings(sid);
    const nextSettings: UserSettings = session
      ? {
          ...loadedSettings,
          studentName: session.student.displayName,
          currentBookId: (session.student.currentBookId as BookId) || loadedSettings.currentBookId,
          dailyGoalMinutes: session.student.dailyGoalMinutes || loadedSettings.dailyGoalMinutes,
        }
      : loadedSettings;
    saveUserSettings(nextSettings, sid);
    const loadedState = await loadLearningState(sid);
    const students = await authService.listRegisteredStudents();
    setStudentSession(session);
    setRegisteredStudents(students);
    setSettings(nextSettings);
    setSelectedBookId(nextSettings.currentBookId);
    setSelectedUnitId(null);
    setQuizPreset(null);
    setVocabLaunchPreset(null);
    setLearningState(loadedState);
  };

  const handleLoginStudent = async (username: string, password: string) => {
    const session = await authService.login({ username, password });
    await applyAuthenticatedSession(session);
  };

  const handleRegisterStudent = async (input: {
    username: string;
    displayName: string;
    password: string;
    gradeLevel: StudentGradeLevel;
    currentBookId: BookId;
    dailyGoalMinutes: number;
  }) => {
    const session = await authService.registerStudent(input);
    await applyAuthenticatedSession(session);
  };

  const handleQuickGuestLogin = async () => {
    const session = await authService.quickGuestLogin('体验同学');
    await applyAuthenticatedSession(session);
  };

  const handleLogoutStudent = async () => {
    await authService.logout();
    await applyAuthenticatedSession(null);
  };

  const handleChangeCurrentBook = (bookId: BookId) => {
    const next = { ...settings, currentBookId: bookId };
    handleUpdateSettings(next);
  };

  const handleToggleNightTheme = () => {
    const preferredNight = readStoredPreferredNightVariant();
    const nextMode = toggleNightThemeMode(activeThemeMode, preferredNight);
    handleUpdateSettings({ ...settings, themeMode: nextMode });
  };

  const syncBrowserHash = (
    section: NavSectionId,
    params?: { bookId?: BookId; unitId?: string | null },
  ) => {
    if (typeof window === 'undefined') return;
    const nextHash = buildHashFromRoute(section, params);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  };

  const handleNavigate = (
    section: NavSectionId,
    routeParams?: { bookId?: BookId; unitId?: string | null },
  ) => {
    setActiveSection(section);
    if (section !== 'quiz') setQuizPreset(null);
    if (section !== 'vocabulary') setVocabLaunchPreset(null);
    syncBrowserHash(section, routeParams);
    setLearningState((prev) => ({ ...prev, lastVisitedSection: section }));
  };

  const handleOpenVocabReview = (options?: VocabReviewJumpOptions) => {
    setVocabLaunchPreset({
      statusFilter: options?.statusFilter ?? 'due',
      sortMode: options?.sortMode ?? 'due_first',
      mode: options?.mode ?? 'browse',
      wordId: options?.wordId,
      nonce: Date.now(),
    });
    setActiveSection('vocabulary');
    syncBrowserHash('vocabulary');
    setLearningState((prev) => ({ ...prev, lastVisitedSection: 'vocabulary' }));
  };

  const handleOpenBook = (bookId: BookId) => {
    setSelectedBookId(bookId);
    setSelectedUnitId(null);
    handleNavigate('curriculum', { bookId });
  };

  const handleOpenUnit = (unitId: string) => {
    const unit = bundle.units.find((u) => u.id === unitId);
    const targetBookId = unit?.bookId ?? selectedBookId;
    if (unit) setSelectedBookId(unit.bookId);
    setSelectedUnitId(unitId);
    handleNavigate('curriculum', { bookId: targetBookId, unitId });
  };

  const handleOpenGrammar = (grammarId: string) => {
    setSelectedGrammarId(grammarId);
    setGrammarJumpNonce((n) => n + 1);
    handleNavigate('grammar');
  };

  const handleQuickJumpToVocabWord = (word: VocabularyWord) => {
    handleOpenVocabReview({
      mode: 'browse',
      statusFilter: 'all',
      sortMode: 'default',
      wordId: word.id,
    });
  };

  const handleUpdateUnitProgress = (unitId: string, patch: Partial<UnitProgressState>) => {
    const unit = bundle.units.find((u) => u.id === unitId);
    setLearningState((prev) => {
      const existing = prev.unitProgress[unitId] ?? {
        unitId,
        status: 'not_started',
        completedTasks: [],
        projectNote: '',
        updatedAt: Date.now(),
      };
      const nextUnit: UnitProgressState = {
        ...existing,
        ...patch,
        updatedAt: Date.now(),
      };
      return {
        ...prev,
        unitProgress: { ...prev.unitProgress, [unitId]: nextUnit },
        lastVisitedUnitId: unitId,
        studyLogs: appendStudyLog(
          prev,
          'curriculum',
          `教材同步：${unit ? `${unit.unitNumber} ${unit.title}` : unitId}`,
          3,
        ),
      };
    });
  };

  const handleRecordVocabReview = (wordId: string, isCorrect: boolean) => {
    const wordObj = bundle.vocabulary.find((v) => v.id === wordId);
    setLearningState((prev) => {
      const updated = updateVocabProgress(prev.vocabProgress[wordId], wordId, isCorrect);
      return {
        ...prev,
        vocabProgress: { ...prev.vocabProgress, [wordId]: updated },
        studyLogs: appendStudyLog(
          prev,
          'vocabulary',
          `单词记忆：${wordObj?.word ?? wordId}`,
          1,
        ),
      };
    });
  };

  const handleToggleVocabFavorite = (wordId: string) => {
    setLearningState((prev) => {
      const base = prev.vocabProgress[wordId] ?? createInitialVocabProgress(wordId);
      return {
        ...prev,
        vocabProgress: {
          ...prev.vocabProgress,
          [wordId]: { ...base, isFavorite: !base.isFavorite },
        },
      };
    });
  };

  const handleToggleVocabHard = (wordId: string) => {
    setLearningState((prev) => {
      const base = prev.vocabProgress[wordId] ?? createInitialVocabProgress(wordId);
      return {
        ...prev,
        vocabProgress: {
          ...prev.vocabProgress,
          [wordId]: { ...base, isHardWord: !base.isHardWord },
        },
      };
    });
  };

  const handleMarkGrammarCompleted = (grammarId: string) => {
    const g = bundle.grammar.find((item) => item.id === grammarId);
    setLearningState((prev) => {
      const exists = prev.completedGrammarIds.includes(grammarId);
      const nextIds = exists
        ? prev.completedGrammarIds.filter((id) => id !== grammarId)
        : [...prev.completedGrammarIds, grammarId];
      return {
        ...prev,
        completedGrammarIds: nextIds,
        studyLogs: exists
          ? prev.studyLogs
          : appendStudyLog(prev, 'grammar', `语法学习：${g?.title ?? grammarId}`, 5),
      };
    });
  };

  const handleMarkPhonemePracticed = (phonemeId: string) => {
    const ph = bundle.phonemes.find((item) => item.id === phonemeId);
    setLearningState((prev) => {
      const exists = prev.practicedPhonemeIds.includes(phonemeId);
      if (exists) return prev;
      return {
        ...prev,
        practicedPhonemeIds: [...prev.practicedPhonemeIds, phonemeId],
        studyLogs: appendStudyLog(
          prev,
          'pronunciation',
          `音标发音练习：${ph?.symbol ?? phonemeId}`,
          2,
        ),
      };
    });
  };

  const handleRecordPronunciationScore = (
    record: Omit<PronunciationScoreRecord, 'id' | 'timestamp' | 'dateKey'>,
  ) => {
    const entry: PronunciationScoreRecord = {
      ...record,
      id: `pron-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      dateKey: getDateKey(),
    };
    setLearningState((prev) => ({
      ...prev,
      pronunciationScores: [...(prev.pronunciationScores ?? []), entry].slice(-80),
      studyLogs: appendStudyLog(
        prev,
        record.targetType === 'phoneme' ? 'pronunciation' : 'speaking',
        `发音评测：${record.targetLabel} (${record.score}分)`,
        2,
      ),
    }));
  };

  const handleAddWordToVocab = (word: VocabularyWord) => {
    setLearningState((prev) => {
      const existing = prev.vocabProgress[word.id];
      const nextRecord = existing
        ? { ...existing, isHardWord: true, nextReviewAt: Date.now() }
        : {
            ...createInitialVocabProgress(word.id),
            isHardWord: true,
            isFavorite: true,
            nextReviewAt: Date.now(),
          };
      return {
        ...prev,
        vocabProgress: {
          ...prev.vocabProgress,
          [word.id]: nextRecord,
        },
        studyLogs: appendStudyLog(prev, 'vocabulary', `阅读/听力收录生词：${word.word}`, 1),
      };
    });
  };

  const handleSaveStudyPlan = (plan: AiStudyPlanResponse) => {
    setLearningState((prev) => ({
      ...prev,
      savedStudyPlan: plan,
    }));
  };

  const handleRecordKnowledgeSignal = (signal: PerformanceSignal) => {
    setLearningState((prev) => ({
      ...prev,
      knowledgeMastery: defaultKnowledgeMasteryEngine.evaluateBatch(
        prev.knowledgeMastery ?? {},
        [signal],
      ),
    }));
  };

  const handleRecordSingleQuestion = (
    question: QuizQuestion,
    userAnswer: string,
    isCorrect: boolean,
  ) => {
    const now = Date.now();
    const signal: PerformanceSignal = {
      knowledgeId: question.knowledgeId,
      isCorrect,
      scoreRatio: isCorrect ? 1 : 0,
      difficulty: question.difficulty,
      source: 'single_question',
      timestamp: now,
    };
    setLearningState((prev) => ({
      ...prev,
      knowledgeMastery: defaultKnowledgeMasteryEngine.evaluateBatch(
        prev.knowledgeMastery ?? {},
        [signal],
      ),
      mistakes: isCorrect
        ? prev.mistakes
        : mergeMistakeRecords(prev.mistakes, [
            {
              question,
              userAnswer,
              isCorrect,
              earnedPoints: 0,
            },
          ]),
    }));
  };

  const handleCompleteQuiz = (graded: GradedQuizResult, attempt: QuizAttemptRecord) => {
    const signals = builtInQuizUnitTestAdapter.toPerformanceSignals(graded.items, attempt.timestamp);
    setLearningState((prev) => ({
      ...prev,
      knowledgeMastery: defaultKnowledgeMasteryEngine.evaluateBatch(
        prev.knowledgeMastery ?? {},
        signals,
      ),
      quizAttempts: [attempt, ...prev.quizAttempts].slice(0, 100),
      mistakes: mergeMistakeRecords(prev.mistakes, graded.items),
      studyLogs: appendStudyLog(
        prev,
        'quiz',
        `测验完成：${attempt.title} (${graded.accuracyPct}%)`,
        Math.max(1, Math.round(attempt.durationSec / 60)),
      ),
    }));
  };

  const handleLaunchPresetQuiz = (preset: QuizLaunchPreset) => {
    setQuizPreset({ ...preset });
    setActiveSection('quiz');
    syncBrowserHash('quiz');
  };

  const handleImportTextbookPayload = (payload: CurriculumImportPayload) => {
    setLearningState((prev) => ({
      ...prev,
      importedPayloads: [...prev.importedPayloads, payload],
    }));
  };

  const handleAddGeneratedReadings = (
    newReadings: ReadingArticle[],
    newQuestions: QuizQuestion[],
  ) => {
    setLearningState((prev) => ({
      ...prev,
      customReadings: [
        ...newReadings,
        ...(prev.customReadings ?? []).filter(
          (existing) => !newReadings.some((nr) => nr.id === existing.id),
        ),
      ],
      customQuestions: [
        ...(prev.customQuestions ?? []).filter(
          (existing) => !newQuestions.some((nq) => nq.id === existing.id),
        ),
        ...newQuestions,
      ],
      studyLogs: appendStudyLog(
        prev,
        'reading',
        `AI 生成 ${newReadings.length} 篇蓝思科普短文（含 ${newQuestions.length} 题）`,
        2,
      ),
    }));
  };

  const handleRestoreBackup = (
    restoredSettings: UserSettings,
    restoredState: PersistedLearningState,
  ) => {
    setSettings(restoredSettings);
    saveUserSettings(restoredSettings, activeStudentId);
    setSelectedBookId(restoredSettings.currentBookId);
    setLearningState(restoredState);
  };

  const handleResetAllData = () => {
    const empty = createEmptyLearningState();
    setLearningState(empty);
    saveLearningState(empty, activeStudentId);
    setSettings(DEFAULT_SETTINGS);
    saveUserSettings(DEFAULT_SETTINGS, activeStudentId);
    setSelectedBookId(DEFAULT_SETTINGS.currentBookId);
    setSelectedUnitId(null);
  };

  const headerStreakDays = useMemo(
    () => computeStreakDays(learningState.studyLogs),
    [learningState.studyLogs],
  );
  const headerStudiedToday = useMemo(
    () => getTodayStudyMinutes(learningState.studyLogs) > 0,
    [learningState.studyLogs],
  );
  const headerAchievementBadges = useMemo(
    () =>
      evaluateAchievements({
        studyLogs: learningState.studyLogs,
        completedGrammarIds: learningState.completedGrammarIds,
        practicedPhonemeIds: learningState.practicedPhonemeIds,
        pronunciationScores: learningState.pronunciationScores ?? [],
        vocabProgress: learningState.vocabProgress,
        unitProgress: learningState.unitProgress,
        completedReadingIds: learningState.completedReadingIds,
        quizAttempts: learningState.quizAttempts,
        dailyGoalMinutes: settings.dailyGoalMinutes,
      }),
    [
      learningState.studyLogs,
      learningState.completedGrammarIds,
      learningState.practicedPhonemeIds,
      learningState.pronunciationScores,
      learningState.vocabProgress,
      learningState.unitProgress,
      learningState.completedReadingIds,
      learningState.quizAttempts,
      settings.dailyGoalMinutes,
    ],
  );

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        正在加载初中英语智能学习系统本地数据...
      </div>
    );
  }

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={handleNavigate}
      currentBookId={settings.currentBookId}
      books={bundle.books}
      onChangeBook={handleChangeCurrentBook}
      themeMode={activeThemeMode}
      onToggleTheme={handleToggleNightTheme}
      activeStudent={studentSession?.student ?? null}
      onOpenAuthModal={() => setAuthModalOpen(true)}
      vocabulary={bundle.vocabulary}
      grammar={bundle.grammar}
      onSelectVocabWord={handleQuickJumpToVocabWord}
      onSelectGrammarPoint={(point) => handleOpenGrammar(point.id)}
      streakDays={headerStreakDays}
      studiedToday={headerStudiedToday}
      achievementBadges={headerAchievementBadges}
      animationsEnabled={settings.comboAnimationsEnabled ?? true}
      onStartDailyQuiz={() =>
        handleLaunchPresetQuiz({
          mode: 'random',
          title: '今日综合巩固练习',
          moduleFilter: 'all',
        })
      }
    >
      {activeSection === 'dashboard' && (
        <DashboardView
          settings={settings}
          books={bundle.books}
          units={bundle.units}
          vocabulary={bundle.vocabulary}
          grammar={bundle.grammar}
          phonemes={bundle.phonemes}
          listenings={bundle.listenings}
          readings={bundle.readings}
          writingPrompts={bundle.writingPrompts}
          unitProgress={learningState.unitProgress}
          vocabProgress={learningState.vocabProgress}
          completedGrammarIds={learningState.completedGrammarIds}
          practicedPhonemeIds={learningState.practicedPhonemeIds}
          completedListeningIds={learningState.completedListeningIds}
          completedReadingIds={learningState.completedReadingIds}
          savedWritings={learningState.savedWritings}
          mistakes={learningState.mistakes}
          quizAttempts={learningState.quizAttempts}
          studyLogs={learningState.studyLogs}
          pronunciationScores={learningState.pronunciationScores ?? []}
          knowledgeMastery={learningState.knowledgeMastery ?? {}}
          savedStudyPlan={learningState.savedStudyPlan}
          onSaveStudyPlan={handleSaveStudyPlan}
          onNavigate={handleNavigate}
          onOpenBook={handleOpenBook}
          onOpenUnit={handleOpenUnit}
          onOpenGrammar={handleOpenGrammar}
          onOpenVocabReview={handleOpenVocabReview}
          onRecordVocabReview={handleRecordVocabReview}
          onUpdateSettings={handleUpdateSettings}
        />
      )}

      {activeSection === 'curriculum' && (
        <CurriculumView
          books={bundle.books}
          units={bundle.units}
          vocabulary={bundle.vocabulary}
          grammar={bundle.grammar}
          questions={bundle.questions}
          selectedBookId={selectedBookId}
          selectedUnitId={selectedUnitId}
          unitProgress={learningState.unitProgress}
          vocabProgress={learningState.vocabProgress}
          ttsRate={settings.ttsRate}
          soundEffectsEnabled={settings.soundEffectsEnabled ?? true}
          onSelectBook={(id) => {
            setSelectedBookId(id);
            setSelectedUnitId(null);
            syncBrowserHash('curriculum', { bookId: id });
          }}
          onSelectUnit={(unitId) => {
            setSelectedUnitId(unitId);
            syncBrowserHash('curriculum', { bookId: selectedBookId, unitId });
          }}
          onUpdateUnitProgress={handleUpdateUnitProgress}
          onRecordVocabReview={handleRecordVocabReview}
          onStartUnitQuiz={(unitId) => {
            const u = bundle.units.find((item) => item.id === unitId);
            handleLaunchPresetQuiz({
              mode: 'unit',
              title: `${u?.unitNumber ?? ''} ${u?.title ?? ''} 单元检测`,
              unitId,
            });
          }}
          onNavigateModule={handleNavigate}
        />
      )}

      {activeSection === 'vocabulary' && (
        <VocabularyView
          books={bundle.books}
          units={bundle.units}
          vocabulary={bundle.vocabulary}
          vocabProgress={learningState.vocabProgress}
          showPhoneticUs={settings.showPhoneticUs}
          ttsRate={settings.ttsRate}
          soundEffectsEnabled={settings.soundEffectsEnabled ?? true}
          comboAnimationsEnabled={settings.comboAnimationsEnabled ?? true}
          launchPreset={vocabLaunchPreset}
          onRecordVocabReview={handleRecordVocabReview}
          onToggleFavorite={handleToggleVocabFavorite}
          onToggleHardWord={handleToggleVocabHard}
        />
      )}

      {activeSection === 'grammar' && (
        <GrammarView
          grammar={bundle.grammar}
          questions={bundle.questions}
          completedGrammarIds={learningState.completedGrammarIds}
          ttsRate={settings.ttsRate}
          initialGrammarId={selectedGrammarId}
          initialGrammarNonce={grammarJumpNonce}
          onMarkGrammarCompleted={handleMarkGrammarCompleted}
          onRecordQuestionResult={handleRecordSingleQuestion}
        />
      )}

      {activeSection === 'pronunciation' && (
        <PronunciationView
          alphabets={bundle.alphabets}
          phonemes={bundle.phonemes}
          phonics={bundle.phonics}
          speechFlow={bundle.speechFlow}
          units={bundle.units}
          practicedPhonemeIds={learningState.practicedPhonemeIds}
          showPhoneticUs={settings.showPhoneticUs}
          ttsRate={settings.ttsRate}
          onMarkPhonemePracticed={handleMarkPhonemePracticed}
          onRecordPronunciationScore={handleRecordPronunciationScore}
          onStartPronunciationQuiz={() =>
            handleLaunchPresetQuiz({
              mode: 'topic',
              title: '语音与音标专项测试',
              moduleFilter: 'pronunciation',
            })
          }
        />
      )}

      {activeSection === 'listening' && (
        <ListeningView
          books={bundle.books}
          listenings={bundle.listenings}
          questions={bundle.questions}
          vocabulary={bundle.vocabulary}
          vocabProgress={learningState.vocabProgress}
          completedListeningIds={learningState.completedListeningIds}
          ttsRate={settings.ttsRate}
          soundEffectsEnabled={settings.soundEffectsEnabled}
          comboAnimationsEnabled={settings.comboAnimationsEnabled}
          onMarkListeningCompleted={(id) =>
            setLearningState((prev) => ({
              ...prev,
              completedListeningIds: prev.completedListeningIds.includes(id)
                ? prev.completedListeningIds
                : [...prev.completedListeningIds, id],
              studyLogs: appendStudyLog(prev, 'listening', `听力训练：${id}`, 4),
            }))
          }
          onRecordQuestionResult={handleRecordSingleQuestion}
          onAddWordToVocab={handleAddWordToVocab}
        />
      )}

      {activeSection === 'speaking' && (
        <SpeakingView
          books={bundle.books}
          speakings={bundle.speakings}
          studentId={activeStudentId}
          ttsRate={settings.ttsRate}
          onRecordPronunciationScore={handleRecordPronunciationScore}
          onLogSpeakingPractice={(title) =>
            setLearningState((prev) => ({
              ...prev,
              studyLogs: appendStudyLog(prev, 'speaking', title, 3),
            }))
          }
        />
      )}

      {activeSection === 'reading' && (
        <ReadingView
          books={bundle.books}
          readings={bundle.readings}
          questions={bundle.questions}
          vocabulary={bundle.vocabulary}
          vocabProgress={learningState.vocabProgress}
          completedReadingIds={learningState.completedReadingIds}
          ttsRate={settings.ttsRate}
          onMarkReadingCompleted={(id) =>
            setLearningState((prev) => ({
              ...prev,
              completedReadingIds: prev.completedReadingIds.includes(id)
                ? prev.completedReadingIds
                : [...prev.completedReadingIds, id],
              studyLogs: appendStudyLog(prev, 'reading', `阅读精讲：${id}`, 5),
            }))
          }
          onRecordQuestionResult={handleRecordSingleQuestion}
          onAddGeneratedReadings={handleAddGeneratedReadings}
          onAddWordToVocab={handleAddWordToVocab}
        />
      )}

      {activeSection === 'writing' && (
        <WritingView
          writingPrompts={bundle.writingPrompts}
          savedWritings={learningState.savedWritings}
          onSaveWriting={(promptId, text) =>
            setLearningState((prev) => ({
              ...prev,
              savedWritings: {
                ...prev.savedWritings,
                [promptId]: { text, updatedAt: Date.now() },
              },
              studyLogs: appendStudyLog(prev, 'writing', `英语写作练习：${promptId}`, 6),
            }))
          }
        />
      )}

      {activeSection === 'quiz' && (
        <UnifiedQuizView
          questions={bundle.questions}
          readings={bundle.readings}
          listenings={bundle.listenings}
          phonemes={bundle.phonemes}
          speechFlow={bundle.speechFlow}
          ttsRate={settings.ttsRate}
          soundEffectsEnabled={settings.soundEffectsEnabled ?? true}
          comboAnimationsEnabled={settings.comboAnimationsEnabled ?? true}
          mistakes={learningState.mistakes}
          initialPreset={quizPreset}
          onCompleteQuiz={handleCompleteQuiz}
          onGoToMistakes={() => handleNavigate('mistakes')}
          onLogStudy={(title, minutes) =>
            setLearningState((prev) => ({
              ...prev,
              studyLogs: appendStudyLog(prev, 'zhongkao', title, minutes),
            }))
          }
        />
      )}

      {activeSection === 'mistakes' && (
        <MistakesView
          mistakes={learningState.mistakes}
          questions={bundle.questions}
          quizAttempts={learningState.quizAttempts}
          onMarkMastered={(mistakeId, mastered) =>
            setLearningState((prev) => ({
              ...prev,
              mistakes: prev.mistakes.map((m) =>
                m.id === mistakeId ? { ...m, mastered } : m,
              ),
            }))
          }
          onToggleFavorite={(mistakeId) =>
            setLearningState((prev) => ({
              ...prev,
              mistakes: prev.mistakes.map((m) =>
                m.id === mistakeId ? { ...m, isFavorite: !m.isFavorite } : m,
              ),
            }))
          }
          onDeleteMistake={(mistakeId) =>
            setLearningState((prev) => ({
              ...prev,
              mistakes: prev.mistakes.filter((m) => m.id !== mistakeId),
            }))
          }
          onStartMistakeQuiz={() =>
            handleLaunchPresetQuiz({
              mode: 'mistakes',
              title: '错题本专项重练',
            })
          }
          onNavigateModule={handleNavigate}
        />
      )}

      {activeSection === 'report' && (
        <ReportView
          studentId={activeStudentId}
          studentName={settings.studentName}
          dailyGoalMinutes={settings.dailyGoalMinutes}
          bundle={bundle}
          books={bundle.books}
          units={bundle.units}
          vocabulary={bundle.vocabulary}
          grammar={bundle.grammar}
          questions={bundle.questions}
          unitProgress={learningState.unitProgress}
          vocabProgress={learningState.vocabProgress}
          completedGrammarIds={learningState.completedGrammarIds}
          practicedPhonemeIds={learningState.practicedPhonemeIds}
          totalPhonemesCount={bundle.phonemes.length}
          completedListeningIds={learningState.completedListeningIds}
          totalListeningsCount={bundle.listenings.length}
          completedReadingIds={learningState.completedReadingIds}
          totalReadingsCount={bundle.readings.length}
          savedWritings={learningState.savedWritings}
          totalWritingPromptsCount={bundle.writingPrompts.length}
          mistakes={learningState.mistakes}
          quizAttempts={learningState.quizAttempts}
          studyLogs={learningState.studyLogs}
          pronunciationScores={learningState.pronunciationScores ?? []}
          knowledgeMastery={learningState.knowledgeMastery ?? {}}
          onRecordKnowledgeSignal={handleRecordKnowledgeSignal}
          onLaunchAdaptiveQuiz={handleLaunchPresetQuiz}
          onNavigateModule={handleNavigate}
          onOpenUnit={handleOpenUnit}
        />
      )}

      {activeSection === 'zhongkao' && (
        <ZhongkaoView
          questions={bundle.questions}
          vocabulary={bundle.vocabulary}
          vocabProgress={learningState.vocabProgress}
          books={bundle.books}
          units={bundle.units}
          grammar={bundle.grammar}
          importedPayloads={learningState.importedPayloads}
          currentBookId={settings.currentBookId}
          ttsRate={settings.ttsRate}
          onNavigateModule={handleNavigate}
          onLaunchPresetQuiz={handleLaunchPresetQuiz}
          onCompleteMockExam={handleCompleteQuiz}
          onRecordVocabReview={handleRecordVocabReview}
          onImportTextbookPayload={handleImportTextbookPayload}
        />
      )}

      {activeSection === 'ai_tutor' && (
        <AiTutorChatView
          currentBookTitle={
            bundle.books.find((b) => b.id === settings.currentBookId)?.title ?? '七年级上册'
          }
          ttsRate={settings.ttsRate}
        />
      )}

      {activeSection === 'architecture' && <SystemArchitectureHubView />}

      {activeSection === 'settings' && (
        <SettingsView
          settings={settings}
          books={bundle.books}
          learningState={learningState}
          onUpdateSettings={handleUpdateSettings}
          onRestoreBackup={handleRestoreBackup}
          onImportTextbookPayload={handleImportTextbookPayload}
          onResetAllData={handleResetAllData}
        />
      )}

      <AuthAccountModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        activeSession={studentSession}
        registeredStudents={registeredStudents}
        books={bundle.books}
        onLogin={handleLoginStudent}
        onRegister={handleRegisterStudent}
        onQuickGuestLogin={handleQuickGuestLogin}
        onSwitchStudentLogin={() => {}}
        onLogout={handleLogoutStudent}
      />
    </AppShell>
  );
}
