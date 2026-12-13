import type { ListeningExercise, QuizQuestion } from '../types/learning';

export type ListeningMockPresetId = 'quick' | 'standard' | 'sprint';
export type ListeningMockScope = 'zhongkao_all' | 'zhongkao_recent' | 'all_with_questions';

export interface ListeningMockPresetMeta {
  id: ListeningMockPresetId;
  label: string;
  badge: string;
  description: string;
  exerciseCount: number;
  timeLimitMin: number;
  defaultRepeats: 1 | 2;
}

export const LISTENING_MOCK_PRESETS: ListeningMockPresetMeta[] = [
  {
    id: 'quick',
    label: '快速热身听测',
    badge: '8 分钟 · 3 段真题',
    description: '碎片时间高效模考：随机组合 3 段听力材料（约 9–11 题），自动连播 2 遍并计时判分',
    exerciseCount: 3,
    timeLimitMin: 8,
    defaultRepeats: 2,
  },
  {
    id: 'standard',
    label: '标准中考听力模考',
    badge: '15 分钟 · 5 段全题型',
    description: '贴合地市中考听力结构：平衡抽取句子听辨、对话理解与短文理解共 5 段（约 16–18 题）',
    exerciseCount: 5,
    timeLimitMin: 15,
    defaultRepeats: 2,
  },
  {
    id: 'sprint',
    label: '全真考场冲刺卷',
    badge: '20 分钟 · 8 段高强度',
    description: '考前耐力全真模拟：8 段各地真题连播（约 25–28 题），全程盲听锁原文并自动归档错题',
    exerciseCount: 8,
    timeLimitMin: 20,
    defaultRepeats: 2,
  },
];

export interface ListeningMockQuestionSlot {
  globalNumber: number;
  partIndex: number;
  listeningId: string;
  listeningType: ListeningExercise['type'];
  question: QuizQuestion;
}

export interface ListeningMockPart {
  partIndex: number;
  listening: ListeningExercise;
  questions: QuizQuestion[];
  startNumber: number;
  endNumber: number;
}

export interface ListeningMockPaper {
  id: string;
  paperCode: string;
  title: string;
  presetId: ListeningMockPresetId;
  scope: ListeningMockScope;
  createdAt: number;
  timeLimitMin: number;
  defaultRepeats: 1 | 2;
  parts: ListeningMockPart[];
  slots: ListeningMockQuestionSlot[];
  totalQuestions: number;
  totalPoints: number;
}

export interface ListeningMockConfig {
  presetId: ListeningMockPresetId;
  scope: ListeningMockScope;
  seed?: number;
}

export interface ListeningMockTypeSummary {
  type: ListeningExercise['type'];
  correctCount: number;
  totalCount: number;
  accuracyPct: number;
}

export interface ListeningMockGradedItem {
  slot: ListeningMockQuestionSlot;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  isUnanswered: boolean;
}

export interface ListeningMockGradeReport {
  paperId: string;
  paperCode: string;
  title: string;
  submittedAt: number;
  elapsedSec: number;
  timeLimitSec: number;
  timedOut: boolean;
  correctCount: number;
  totalCount: number;
  unansweredCount: number;
  earnedPoints: number;
  totalPoints: number;
  accuracyPct: number;
  gradeLabel: string;
  typeSummaries: ListeningMockTypeSummary[];
  items: ListeningMockGradedItem[];
}

export interface ListeningMockDraft {
  version: 1;
  savedAt: number;
  paper: ListeningMockPaper;
  answers: Record<string, string>;
  flaggedIds: Record<string, boolean>;
  currentPartIndex: number;
  remainingSec: number;
  elapsedSec: number;
  repeatCount: 1 | 2;
  speechRate: number;
  autoAdvancePart: boolean;
}

export const LISTENING_MOCK_DRAFT_STORAGE_KEY = 'english_master_listening_mock_draft_v1';

const PART_TYPE_ORDER: ListeningExercise['type'][] = ['句子听辨', '对话理解', '短文理解'];

function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const arr = [...items];
  let s = Math.abs(Math.floor(seed)) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildListeningMockPaper(
  listenings: readonly ListeningExercise[],
  questions: readonly QuizQuestion[],
  config: ListeningMockConfig,
): ListeningMockPaper {
  const preset =
    LISTENING_MOCK_PRESETS.find((p) => p.id === config.presetId) ?? LISTENING_MOCK_PRESETS[1];
  const questionMap = new Map<string, QuizQuestion>();
  for (const q of questions) {
    questionMap.set(q.id, q);
  }

  const eligible = listenings.filter((l) => {
    const resolvedQs = l.questionIds.map((id) => questionMap.get(id)).filter(Boolean);
    if (resolvedQs.length === 0) return false;
    if (config.scope === 'zhongkao_recent') {
      return l.source === '中考真题' && (l.examYear ?? 0) >= 2025;
    }
    if (config.scope === 'zhongkao_all') {
      return l.source === '中考真题';
    }
    return true;
  });

  const fallbackPool =
    eligible.length > 0
      ? eligible
      : listenings.filter((l) => l.questionIds.some((id) => questionMap.has(id)));

  const seed = config.seed ?? Date.now();
  const targetCount = Math.min(preset.exerciseCount, fallbackPool.length);

  // Pick a balanced mix across 句子听辨 / 对话理解 / 短文理解
  const buckets: Record<ListeningExercise['type'], ListeningExercise[]> = {
    句子听辨: seededShuffle(
      fallbackPool.filter((l) => l.type === '句子听辨'),
      seed + 11,
    ),
    对话理解: seededShuffle(
      fallbackPool.filter((l) => l.type === '对话理解'),
      seed + 23,
    ),
    短文理解: seededShuffle(
      fallbackPool.filter((l) => l.type === '短文理解'),
      seed + 37,
    ),
  };

  const pickedIds = new Set<string>();
  const picked: ListeningExercise[] = [];

  // Take 1 from 句子听辨 first if available, then alternate 对话理解 & 短文理解
  if (buckets['句子听辨'].length > 0 && picked.length < targetCount) {
    const first = buckets['句子听辨'].shift()!;
    picked.push(first);
    pickedIds.add(first.id);
  }

  const alternatingTypes: ListeningExercise['type'][] = ['对话理解', '短文理解', '句子听辨'];
  let cursor = 0;
  while (picked.length < targetCount) {
    let addedInPass = false;
    for (let step = 0; step < alternatingTypes.length && picked.length < targetCount; step++) {
      const t = alternatingTypes[(cursor + step) % alternatingTypes.length];
      const candidate = buckets[t].find((item) => !pickedIds.has(item.id));
      if (candidate) {
        picked.push(candidate);
        pickedIds.add(candidate.id);
        addedInPass = true;
      }
    }
    cursor += 1;
    if (!addedInPass) break;
  }

  // Sort picked parts in realistic Zhongkao exam order: 句子听辨 -> 对话理解 -> 短文理解
  picked.sort((a, b) => PART_TYPE_ORDER.indexOf(a.type) - PART_TYPE_ORDER.indexOf(b.type));

  const parts: ListeningMockPart[] = [];
  const slots: ListeningMockQuestionSlot[] = [];
  let globalNumber = 1;
  let totalPoints = 0;

  picked.forEach((listening, partIndex) => {
    const partQuestions = listening.questionIds
      .map((qid) => questionMap.get(qid))
      .filter((q): q is QuizQuestion => Boolean(q));
    if (partQuestions.length === 0) return;

    const startNumber = globalNumber;
    for (const q of partQuestions) {
      slots.push({
        globalNumber,
        partIndex: parts.length,
        listeningId: listening.id,
        listeningType: listening.type,
        question: q,
      });
      totalPoints += q.points || 2;
      globalNumber += 1;
    }
    const endNumber = globalNumber - 1;

    parts.push({
      partIndex: parts.length,
      listening,
      questions: partQuestions,
      startNumber,
      endNumber,
    });
  });

  const codeSuffix = String(Math.abs(Math.floor(seed)) % 10000).padStart(4, '0');
  return {
    id: `listen-mock-${seed}`,
    paperCode: `ZK-L-${codeSuffix}`,
    title: `中考全真听力模拟卷 · ${preset.label}`,
    presetId: preset.id,
    scope: config.scope,
    createdAt: Date.now(),
    timeLimitMin: preset.timeLimitMin,
    defaultRepeats: preset.defaultRepeats,
    parts,
    slots,
    totalQuestions: slots.length,
    totalPoints,
  };
}

export function formatMockClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getListeningTimerUrgency(
  remainingSec: number,
  totalLimitSec: number,
): 'normal' | 'warning' | 'critical' {
  if (remainingSec <= 60 || (totalLimitSec > 0 && remainingSec / totalLimitSec <= 0.1)) {
    return 'critical';
  }
  if (remainingSec <= 180 || (totalLimitSec > 0 && remainingSec / totalLimitSec <= 0.25)) {
    return 'warning';
  }
  return 'normal';
}

export function estimateListeningPartDurationMs(
  listening: ListeningExercise,
  speechRate = 0.95,
): number {
  const fullText = listening.scriptLines.map((l) => l.text).join(' ');
  const wordCount = fullText.trim().split(/\s+/).filter(Boolean).length;
  const safeRate = Math.max(0.6, Math.min(1.4, speechRate || 0.95));
  // Average English listening clarity pace ~2.3 words/sec at 1.0x
  const rawMs = Math.round(((Math.max(4, wordCount) / 2.3) / safeRate) * 1000) + 900;
  return Math.max(2500, Math.min(45000, rawMs));
}

export function gradeListeningMockExam(
  paper: ListeningMockPaper,
  answers: Record<string, string>,
  elapsedSec: number,
  timedOut: boolean,
): ListeningMockGradeReport {
  const typeBuckets = new Map<ListeningExercise['type'], { correct: number; total: number }>();
  for (const t of PART_TYPE_ORDER) {
    typeBuckets.set(t, { correct: 0, total: 0 });
  }

  let correctCount = 0;
  let unansweredCount = 0;
  let earnedPoints = 0;

  const items: ListeningMockGradedItem[] = paper.slots.map((slot) => {
    const userAnswer = (answers[slot.question.id] ?? '').trim();
    const expectedRaw = Array.isArray(slot.question.correctAnswer)
      ? slot.question.correctAnswer[0]
      : slot.question.correctAnswer;
    const correctAnswer = (expectedRaw ?? '').trim();
    const isUnanswered = userAnswer.length === 0;
    const isCorrect = !isUnanswered && userAnswer === correctAnswer;

    if (isUnanswered) unansweredCount += 1;
    if (isCorrect) {
      correctCount += 1;
      earnedPoints += slot.question.points || 2;
    }

    const bucket = typeBuckets.get(slot.listeningType) ?? { correct: 0, total: 0 };
    bucket.total += 1;
    if (isCorrect) bucket.correct += 1;
    typeBuckets.set(slot.listeningType, bucket);

    return {
      slot,
      userAnswer,
      correctAnswer,
      isCorrect,
      isUnanswered,
    };
  });

  const totalCount = paper.slots.length;
  const accuracyPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
  const gradeLabel =
    accuracyPct >= 90
      ? '考场卓越 (A+)'
      : accuracyPct >= 80
        ? '优秀达标 (A)'
        : accuracyPct >= 65
          ? '稳步过关 (B)'
          : '仍需精听强化 (C)';

  const typeSummaries: ListeningMockTypeSummary[] = PART_TYPE_ORDER.map((type) => {
    const bucket = typeBuckets.get(type) ?? { correct: 0, total: 0 };
    return {
      type,
      correctCount: bucket.correct,
      totalCount: bucket.total,
      accuracyPct: bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : 0,
    };
  }).filter((s) => s.totalCount > 0);

  return {
    paperId: paper.id,
    paperCode: paper.paperCode,
    title: paper.title,
    submittedAt: Date.now(),
    elapsedSec: Math.max(0, Math.floor(elapsedSec)),
    timeLimitSec: paper.timeLimitMin * 60,
    timedOut,
    correctCount,
    totalCount,
    unansweredCount,
    earnedPoints,
    totalPoints: paper.totalPoints,
    accuracyPct,
    gradeLabel,
    typeSummaries,
    items,
  };
}

export function serializeListeningMockDraft(draft: ListeningMockDraft): string {
  return JSON.stringify(draft);
}

export function parseListeningMockDraft(raw: string | null): ListeningMockDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ListeningMockDraft>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      !parsed.paper ||
      !Array.isArray(parsed.paper.parts) ||
      parsed.paper.parts.length === 0 ||
      !Array.isArray(parsed.paper.slots)
    ) {
      return null;
    }
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      paper: parsed.paper,
      answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
      flaggedIds: parsed.flaggedIds && typeof parsed.flaggedIds === 'object' ? parsed.flaggedIds : {},
      currentPartIndex:
        typeof parsed.currentPartIndex === 'number'
          ? Math.max(0, Math.min(parsed.paper.parts.length - 1, parsed.currentPartIndex))
          : 0,
      remainingSec:
        typeof parsed.remainingSec === 'number'
          ? Math.max(0, parsed.remainingSec)
          : parsed.paper.timeLimitMin * 60,
      elapsedSec: typeof parsed.elapsedSec === 'number' ? Math.max(0, parsed.elapsedSec) : 0,
      repeatCount: parsed.repeatCount === 1 ? 1 : 2,
      speechRate: typeof parsed.speechRate === 'number' ? parsed.speechRate : 0.95,
      autoAdvancePart: parsed.autoAdvancePart !== false,
    };
  } catch {
    return null;
  }
}

export function saveListeningMockDraftToStorage(draft: ListeningMockDraft): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(LISTENING_MOCK_DRAFT_STORAGE_KEY, serializeListeningMockDraft(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadListeningMockDraftFromStorage(): ListeningMockDraft | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    return parseListeningMockDraft(window.localStorage.getItem(LISTENING_MOCK_DRAFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearListeningMockDraftFromStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LISTENING_MOCK_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
