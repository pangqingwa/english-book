import type {
  AiStudyPlanResponse,
  CurriculumImportPayload,
  MistakeRecord,
  NavSectionId,
  PronunciationScoreRecord,
  QuizAttemptRecord,
  QuizQuestion,
  ReadingArticle,
  StudySessionLog,
  UnitProgressState,
  UserSettings,
  VocabProgressRecord,
} from '../types/learning';
import type { KnowledgeMasteryRecord } from '../engine/knowledgeMastery';

export const STORAGE_SCHEMA_VERSION = 1;
const SETTINGS_LS_KEY = 'emb_user_settings_v1';
const STATE_LS_FALLBACK_KEY = 'emb_learning_state_v1';
const IDB_NAME = 'english_master_builder_db';
const IDB_VERSION = 1;
const IDB_STORE = 'learning_records';
const IDB_STATE_KEY = 'app_state_v1';

export interface PersistedLearningState {
  schemaVersion: number;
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
  importedPayloads: CurriculumImportPayload[];
  customReadings: ReadingArticle[];
  customQuestions: QuizQuestion[];
  pronunciationScores: PronunciationScoreRecord[];
  knowledgeMastery?: Record<string, KnowledgeMasteryRecord>;
  savedStudyPlan?: AiStudyPlanResponse;
  lastVisitedSection: NavSectionId;
  lastVisitedUnitId?: string;
}

export const DEFAULT_SETTINGS: UserSettings = {
  currentBookId: '7a',
  dailyGoalMinutes: 30,
  ttsRate: 0.95,
  ttsAccent: 'en-GB',
  ttsVoiceURI: '',
  showPhoneticUs: true,
  studentName: '同学',
  themeMode: 'light',
  soundEffectsEnabled: true,
  comboAnimationsEnabled: true,
};

export function createEmptyLearningState(): PersistedLearningState {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    unitProgress: {},
    vocabProgress: {},
    completedGrammarIds: [],
    practicedPhonemeIds: [],
    completedListeningIds: [],
    completedReadingIds: [],
    savedWritings: {},
    mistakes: [],
    quizAttempts: [],
    studyLogs: [],
    importedPayloads: [],
    customReadings: [],
    customQuestions: [],
    pronunciationScores: [],
    knowledgeMastery: {},
    lastVisitedSection: 'dashboard',
  };
}

function isDefaultStudentScope(studentId?: string): boolean {
  return !studentId || studentId === 'stu_guest_default';
}

function scopedStorageKey(baseKey: string, studentId?: string): string {
  if (isDefaultStudentScope(studentId)) return baseKey;
  const safeId = String(studentId).replace(/[^A-Za-z0-9_-]/g, '_');
  return `${baseKey}__${safeId}`;
}

export function loadUserSettings(studentId?: string): UserSettings {
  try {
    const raw = localStorage.getItem(scopedStorageKey(SETTINGS_LS_KEY, studentId));
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<UserSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveUserSettings(settings: UserSettings, studentId?: string): void {
  try {
    localStorage.setItem(scopedStorageKey(SETTINGS_LS_KEY, studentId), JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open error'));
  });
}

export async function loadLearningState(studentId?: string): Promise<PersistedLearningState> {
  const idbKey = scopedStorageKey(IDB_STATE_KEY, studentId);
  const lsKey = scopedStorageKey(STATE_LS_FALLBACK_KEY, studentId);

  try {
    const db = await openDatabase();
    const result = await new Promise<PersistedLearningState | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(idbKey);
      req.onsuccess = () => resolve(req.result as PersistedLearningState | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (result && typeof result === 'object') {
      return { ...createEmptyLearningState(), ...result };
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(lsKey);
    if (raw) {
      return { ...createEmptyLearningState(), ...(JSON.parse(raw) as Partial<PersistedLearningState>) };
    }
  } catch {
    // Ignore
  }

  return createEmptyLearningState();
}

export async function saveLearningState(
  state: PersistedLearningState,
  studentId?: string,
): Promise<boolean> {
  const idbKey = scopedStorageKey(IDB_STATE_KEY, studentId);
  const lsKey = scopedStorageKey(STATE_LS_FALLBACK_KEY, studentId);
  let savedToIdb = false;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(state, idbKey);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
    savedToIdb = true;
  } catch {
    savedToIdb = false;
  }

  try {
    localStorage.setItem(lsKey, JSON.stringify(state));
  } catch {
    // Ignore
  }

  return savedToIdb;
}

function shiftCalendarDate(baseDate: Date, deltaDays: number): Date {
  return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + deltaDays);
}

export function getDateKey(timestamp = Date.now()): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeStreakDays(studyLogs: StudySessionLog[], today = Date.now()): number {
  if (studyLogs.length === 0) return 0;
  const activeDates = new Set(
    studyLogs
      .filter((l) => l.minutes > 0 || Boolean(l.dateKey))
      .map((l) => l.dateKey || getDateKey(l.timestamp)),
  );
  const baseDate = new Date(today);
  const todayKey = getDateKey(baseDate.getTime());

  let offset = 0;
  if (!activeDates.has(todayKey)) {
    const yesterdayKey = getDateKey(shiftCalendarDate(baseDate, -1).getTime());
    if (!activeDates.has(yesterdayKey)) return 0;
    offset = -1;
  }

  let streak = 0;
  while (activeDates.has(getDateKey(shiftCalendarDate(baseDate, offset).getTime()))) {
    streak += 1;
    offset -= 1;
  }
  return streak;
}

export interface DailyStudyPoint {
  dateKey: string;
  label: string;
  shortLabel: string;
  minutes: number;
  sessions: number;
  isToday: boolean;
}

export function buildLast7DaysStudyData(
  studyLogs: StudySessionLog[],
  today = Date.now(),
): DailyStudyPoint[] {
  const baseDate = new Date(today);
  const totalsByDate = new Map<string, { minutes: number; sessions: number }>();

  for (const log of studyLogs) {
    const key = log.dateKey || getDateKey(log.timestamp);
    const prev = totalsByDate.get(key) ?? { minutes: 0, sessions: 0 };
    totalsByDate.set(key, {
      minutes: prev.minutes + Math.max(0, Number(log.minutes) || 0),
      sessions: prev.sessions + 1,
    });
  }

  const weekdayLabels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const points: DailyStudyPoint[] = [];

  for (let delta = -6; delta <= 0; delta++) {
    const d = shiftCalendarDate(baseDate, delta);
    const key = getDateKey(d.getTime());
    const entry = totalsByDate.get(key);
    points.push({
      dateKey: key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      shortLabel: delta === 0 ? '今日' : weekdayLabels[d.getDay()],
      minutes: Math.round(entry?.minutes ?? 0),
      sessions: entry?.sessions ?? 0,
      isToday: delta === 0,
    });
  }

  return points;
}

export interface StudyHeatmapDay {
  dateKey: string;
  label: string;
  shortDate: string;
  weekdayLabel: string;
  minutes: number;
  sessions: number;
  intensityLevel: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
}

export interface StudyHeatmapSummary {
  days: StudyHeatmapDay[];
  activeDays: number;
  totalMinutes: number;
  maxDailyMinutes: number;
}

export function buildLast30DaysStudyData(
  studyLogs: StudySessionLog[],
  today = Date.now(),
): StudyHeatmapSummary {
  const baseDate = new Date(today);
  const totalsByDate = new Map<string, { minutes: number; sessions: number }>();

  for (const log of studyLogs) {
    const key = log.dateKey || getDateKey(log.timestamp);
    const prev = totalsByDate.get(key) ?? { minutes: 0, sessions: 0 };
    totalsByDate.set(key, {
      minutes: prev.minutes + Math.max(0, Number(log.minutes) || 0),
      sessions: prev.sessions + 1,
    });
  }

  const weekdayLabels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const days: StudyHeatmapDay[] = [];
  let activeDays = 0;
  let totalMinutes = 0;
  let maxDailyMinutes = 0;

  for (let delta = -29; delta <= 0; delta++) {
    const d = shiftCalendarDate(baseDate, delta);
    const key = getDateKey(d.getTime());
    const entry = totalsByDate.get(key);
    const minutes = Math.round(entry?.minutes ?? 0);
    const sessions = entry?.sessions ?? 0;

    if (minutes > 0) activeDays += 1;
    totalMinutes += minutes;
    if (minutes > maxDailyMinutes) maxDailyMinutes = minutes;

    let intensityLevel: 0 | 1 | 2 | 3 | 4 = 0;
    if (minutes >= 45) intensityLevel = 4;
    else if (minutes >= 25) intensityLevel = 3;
    else if (minutes >= 10) intensityLevel = 2;
    else if (minutes > 0) intensityLevel = 1;

    days.push({
      dateKey: key,
      label: `${d.getMonth() + 1}月${d.getDate()}日`,
      shortDate: `${d.getMonth() + 1}/${d.getDate()}`,
      weekdayLabel: weekdayLabels[d.getDay()],
      minutes,
      sessions,
      intensityLevel,
      isToday: delta === 0,
    });
  }

  return {
    days,
    activeDays,
    totalMinutes,
    maxDailyMinutes,
  };
}

export function getTodayStudyMinutes(studyLogs: StudySessionLog[], today = Date.now()): number {
  const key = getDateKey(today);
  return Math.round(
    studyLogs
      .filter((l) => (l.dateKey || getDateKey(l.timestamp)) === key)
      .reduce((acc, item) => acc + item.minutes, 0),
  );
}

export interface FullBackupBundle {
  exportedAt: string;
  schemaVersion: number;
  settings: UserSettings;
  learningState: PersistedLearningState;
}

export function createFullBackupBundle(
  settings: UserSettings,
  learningState: PersistedLearningState,
): FullBackupBundle {
  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: STORAGE_SCHEMA_VERSION,
    settings,
    learningState,
  };
}

export function parseFullBackupBundle(raw: unknown): {
  valid: boolean;
  error?: string;
  bundle?: FullBackupBundle;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: '备份文件格式无效。' };
  }
  const obj = raw as Record<string, unknown>;
  if (!obj.learningState || typeof obj.learningState !== 'object') {
    return { valid: false, error: '备份文件缺少 learningState 学习数据。' };
  }
  return {
    valid: true,
    bundle: {
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
      settings: { ...DEFAULT_SETTINGS, ...((obj.settings as Partial<UserSettings>) ?? {}) },
      learningState: {
        ...createEmptyLearningState(),
        ...(obj.learningState as Partial<PersistedLearningState>),
      },
    },
  };
}
