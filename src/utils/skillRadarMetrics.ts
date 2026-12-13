import type {
  MistakeRecord,
  NavSectionId,
  PronunciationScoreRecord,
  QuizAttemptRecord,
  StudySessionLog,
  VocabProgressRecord,
} from '../types/learning';
import {
  computeMemoryRetention,
  type KnowledgeMasteryRecord,
} from '../engine/knowledgeMastery';

export type SkillDimensionId =
  | 'listening'
  | 'speaking'
  | 'reading'
  | 'writing'
  | 'vocabulary'
  | 'grammar';

export interface SkillDimensionMetric {
  id: SkillDimensionId;
  label: string;
  fullLabel: string;
  score: number;
  targetScore: number;
  hasActivity: boolean;
  statusLabel: '待开启' | '需重点突破' | '稳步巩固' | '优势强项';
  evidenceSummary: string;
  targetSection: NavSectionId;
}

export interface SixDimensionMasterySummary {
  dimensions: SkillDimensionMetric[];
  overallScore: number;
  activeDimensionsCount: number;
  strongestDimension: SkillDimensionMetric | null;
  focusDimension: SkillDimensionMetric | null;
  hasAnyActivity: boolean;
}

export interface SixDimensionMasteryInput {
  completedListeningIds?: string[];
  totalListenings?: number;
  practicedPhonemeIds?: string[];
  totalPhonemes?: number;
  pronunciationScores?: PronunciationScoreRecord[];
  roleplaySessionsCount?: number;
  completedReadingIds?: string[];
  totalReadings?: number;
  savedWritings?: Record<string, { text: string; updatedAt: number }>;
  totalWritingPrompts?: number;
  vocabProgress?: Record<string, VocabProgressRecord>;
  totalVocabCount?: number;
  completedGrammarIds?: string[];
  totalGrammarCount?: number;
  mistakes?: MistakeRecord[];
  quizAttempts?: QuizAttemptRecord[];
  studyLogs?: StudySessionLog[];
  knowledgeMastery?: Record<string, KnowledgeMasteryRecord>;
  knowledgeCatalog?: Array<{ id: string; domain: string }>;
  now?: number;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function getStatusLabel(score: number, hasActivity: boolean): SkillDimensionMetric['statusLabel'] {
  if (!hasActivity) return '待开启';
  if (score >= 80) return '优势强项';
  if (score >= 55) return '稳步巩固';
  return '需重点突破';
}

function getModuleQuizStats(
  quizAttempts: QuizAttemptRecord[],
  modules: string[],
): { accuracyPct: number; totalQuestions: number } | null {
  let correct = 0;
  let total = 0;
  for (const att of quizAttempts) {
    for (const mod of modules) {
      const bucket = att.moduleBreakdown?.[mod];
      if (bucket && bucket.total > 0) {
        correct += bucket.correct;
        total += bucket.total;
      }
    }
  }
  if (total === 0) return null;
  return { accuracyPct: (correct / total) * 100, totalQuestions: total };
}

function inferKnowledgeDomain(
  knowledgeId: string,
  domainById: Map<string, string>,
): string | null {
  const fromCatalog = domainById.get(knowledgeId);
  if (fromCatalog) return fromCatalog;
  if (knowledgeId.startsWith('vocab')) return 'vocabulary';
  if (knowledgeId.startsWith('grammar') || knowledgeId.startsWith('gram')) return 'grammar';
  if (knowledgeId.startsWith('listen')) return 'listening';
  if (knowledgeId.startsWith('speak') || knowledgeId.startsWith('phon')) return 'speaking';
  if (knowledgeId.startsWith('read')) return 'reading';
  if (knowledgeId.startsWith('writ')) return 'writing';
  return null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function getDomainKnowledgeScore(
  knowledgeMastery: Record<string, KnowledgeMasteryRecord>,
  domainById: Map<string, string>,
  domains: string[],
  now: number,
): { avgScore: number; count: number } | null {
  const matched = Object.values(knowledgeMastery).filter((r) => {
    if (!r || r.attemptCount <= 0) return false;
    const domain = inferKnowledgeDomain(r.knowledgeId, domainById);
    return domain !== null && domains.includes(domain);
  });
  if (matched.length === 0) return null;
  const total = matched.reduce((sum, rec) => {
    const lastTs = rec.lastPracticedAt || rec.updatedAt || now;
    const elapsedDays = Math.max(0, (now - lastTs) / MS_PER_DAY);
    const retention = computeMemoryRetention(elapsedDays, rec.stabilityDays);
    return sum + rec.masteryScore * (0.45 + 0.55 * retention);
  }, 0);
  return { avgScore: total / matched.length, count: matched.length };
}

function countUnmasteredMistakes(mistakes: MistakeRecord[], module: string): number {
  return mistakes.filter((m) => !m.mastered && m.module === module).length;
}

function countLogsByModules(studyLogs: StudySessionLog[], modules: NavSectionId[]): number {
  return studyLogs.filter((l) => modules.includes(l.module)).length;
}

function blendQualityAndBreadth(
  qualitySignals: number[],
  breadthScore: number,
  mistakePenalty: number,
): number {
  if (qualitySignals.length > 0) {
    const avgQuality =
      qualitySignals.reduce((sum, s) => sum + s, 0) / qualitySignals.length;
    return clampScore(avgQuality * 0.72 + breadthScore * 0.28 - mistakePenalty);
  }
  return clampScore(breadthScore * 0.85 - mistakePenalty);
}

/**
 * Computes normalized 0–100 mastery across all 6 middle-school English dimensions:
 * Listening (听力), Speaking (口语), Reading (阅读), Writing (写作), Vocabulary (词汇), Grammar (语法).
 * Zero baseline when a dimension has no real activity yet.
 */
export function computeSixDimensionMastery(
  input: SixDimensionMasteryInput,
): SixDimensionMasterySummary {
  const {
    completedListeningIds = [],
    totalListenings = 0,
    practicedPhonemeIds = [],
    totalPhonemes = 0,
    pronunciationScores = [],
    roleplaySessionsCount = 0,
    completedReadingIds = [],
    totalReadings = 0,
    savedWritings = {},
    totalWritingPrompts = 0,
    vocabProgress = {},
    totalVocabCount = 0,
    completedGrammarIds = [],
    totalGrammarCount = 0,
    mistakes = [],
    quizAttempts = [],
    studyLogs = [],
    knowledgeMastery = {},
    knowledgeCatalog = [],
    now = Date.now(),
  } = input;

  const domainById = new Map<string, string>();
  for (const item of knowledgeCatalog) {
    domainById.set(item.id, item.domain);
  }

  // 1. Listening (听力)
  const listeningLogs = countLogsByModules(studyLogs, ['listening']);
  const listeningQuiz = getModuleQuizStats(quizAttempts, ['listening']);
  const listeningKm = getDomainKnowledgeScore(knowledgeMastery, domainById, ['listening'], now);
  const listeningMistakes = countUnmasteredMistakes(mistakes, 'listening');
  const listeningCompletionPct =
    totalListenings > 0
      ? Math.min(100, (completedListeningIds.length / Math.min(totalListenings, 12)) * 100)
      : Math.min(100, completedListeningIds.length * 20);
  const listeningBreadth = Math.min(100, Math.max(listeningCompletionPct, listeningLogs * 18));
  const listeningHasActivity =
    completedListeningIds.length > 0 ||
    listeningLogs > 0 ||
    listeningQuiz !== null ||
    listeningKm !== null ||
    listeningMistakes > 0;
  const listeningQualities: number[] = [];
  if (listeningQuiz) listeningQualities.push(listeningQuiz.accuracyPct);
  if (listeningKm) listeningQualities.push(listeningKm.avgScore);
  const listeningScore = listeningHasActivity
    ? blendQualityAndBreadth(listeningQualities, listeningBreadth, Math.min(20, listeningMistakes * 5))
    : 0;
  const listeningEvidence = !listeningHasActivity
    ? '暂无听力训练记录'
    : [
        completedListeningIds.length > 0 ? `完成 ${completedListeningIds.length} 篇` : null,
        listeningQuiz ? `测验 ${Math.round(listeningQuiz.accuracyPct)}%` : null,
        listeningLogs > 0 && completedListeningIds.length === 0 ? `训练 ${listeningLogs} 次` : null,
      ]
        .filter(Boolean)
        .join(' · ') || `待订正 ${listeningMistakes} 题`;

  // 2. Speaking (口语)
  const speakingLogs = countLogsByModules(studyLogs, ['speaking', 'pronunciation']);
  const speakingKm = getDomainKnowledgeScore(
    knowledgeMastery,
    domainById,
    ['speaking', 'pronunciation'],
    now,
  );
  const pronAvg =
    pronunciationScores.length > 0
      ? pronunciationScores.reduce((s, r) => s + r.score, 0) / pronunciationScores.length
      : null;
  const phonemeCoveragePct =
    totalPhonemes > 0
      ? Math.min(100, (practicedPhonemeIds.length / Math.min(totalPhonemes, 24)) * 100)
      : Math.min(100, practicedPhonemeIds.length * 10);
  const speakingBreadth = Math.min(
    100,
    Math.max(phonemeCoveragePct, (speakingLogs + roleplaySessionsCount) * 16),
  );
  const speakingHasActivity =
    pronAvg !== null ||
    practicedPhonemeIds.length > 0 ||
    speakingLogs > 0 ||
    roleplaySessionsCount > 0 ||
    speakingKm !== null;
  const speakingQualities: number[] = [];
  if (pronAvg !== null) speakingQualities.push(pronAvg);
  if (speakingKm) speakingQualities.push(speakingKm.avgScore);
  const speakingScore = speakingHasActivity
    ? blendQualityAndBreadth(speakingQualities, speakingBreadth, 0)
    : 0;
  const speakingEvidence = !speakingHasActivity
    ? '暂无口语或发音记录'
    : [
        pronAvg !== null ? `均分 ${Math.round(pronAvg)}` : null,
        practicedPhonemeIds.length > 0 ? `音标 ${practicedPhonemeIds.length} 个` : null,
        roleplaySessionsCount > 0 ? `对话 ${roleplaySessionsCount} 轮` : null,
      ]
        .filter(Boolean)
        .join(' · ') || `练习 ${speakingLogs} 次`;

  // 3. Reading (阅读)
  const readingLogs = countLogsByModules(studyLogs, ['reading']);
  const readingQuiz = getModuleQuizStats(quizAttempts, ['reading']);
  const readingKm = getDomainKnowledgeScore(knowledgeMastery, domainById, ['reading'], now);
  const readingMistakes = countUnmasteredMistakes(mistakes, 'reading');
  const readingCompletionPct =
    totalReadings > 0
      ? Math.min(100, (completedReadingIds.length / Math.min(totalReadings, 15)) * 100)
      : Math.min(100, completedReadingIds.length * 18);
  const readingBreadth = Math.min(100, Math.max(readingCompletionPct, readingLogs * 18));
  const readingHasActivity =
    completedReadingIds.length > 0 ||
    readingLogs > 0 ||
    readingQuiz !== null ||
    readingKm !== null ||
    readingMistakes > 0;
  const readingQualities: number[] = [];
  if (readingQuiz) readingQualities.push(readingQuiz.accuracyPct);
  if (readingKm) readingQualities.push(readingKm.avgScore);
  const readingScore = readingHasActivity
    ? blendQualityAndBreadth(readingQualities, readingBreadth, Math.min(20, readingMistakes * 5))
    : 0;
  const readingEvidence = !readingHasActivity
    ? '暂无阅读理解记录'
    : [
        completedReadingIds.length > 0 ? `精读 ${completedReadingIds.length} 篇` : null,
        readingQuiz ? `测验 ${Math.round(readingQuiz.accuracyPct)}%` : null,
        readingLogs > 0 && completedReadingIds.length === 0 ? `训练 ${readingLogs} 次` : null,
      ]
        .filter(Boolean)
        .join(' · ') || `待订正 ${readingMistakes} 题`;

  // 4. Writing (写作)
  const writingEntries = Object.values(savedWritings);
  const writingLogs = countLogsByModules(studyLogs, ['writing']);
  const writingKm = getDomainKnowledgeScore(knowledgeMastery, domainById, ['writing'], now);
  const avgWritingWords =
    writingEntries.length > 0
      ? writingEntries.reduce((sum, entry) => {
          const words = entry.text.trim().split(/\s+/).filter(Boolean).length;
          return sum + words;
        }, 0) / writingEntries.length
      : 0;
  const writingWordQuality =
    writingEntries.length > 0 ? Math.min(100, (avgWritingWords / 55) * 100) : null;
  const writingCompletionPct =
    totalWritingPrompts > 0
      ? Math.min(100, (writingEntries.length / Math.min(totalWritingPrompts, 8)) * 100)
      : Math.min(100, writingEntries.length * 25);
  const writingBreadth = Math.min(100, Math.max(writingCompletionPct, writingLogs * 20));
  const writingHasActivity =
    writingEntries.length > 0 || writingLogs > 0 || writingKm !== null;
  const writingQualities: number[] = [];
  if (writingWordQuality !== null) writingQualities.push(writingWordQuality);
  if (writingKm) writingQualities.push(writingKm.avgScore);
  const writingScore = writingHasActivity
    ? blendQualityAndBreadth(writingQualities, writingBreadth, 0)
    : 0;
  const writingEvidence = !writingHasActivity
    ? '暂无写作练笔记录'
    : [
        writingEntries.length > 0 ? `完成 ${writingEntries.length} 篇` : null,
        writingEntries.length > 0 ? `均词数 ${Math.round(avgWritingWords)}` : null,
      ]
        .filter(Boolean)
        .join(' · ') || `训练 ${writingLogs} 次`;

  // 5. Vocabulary (词汇)
  const vocabRecords = Object.values(vocabProgress);
  const vocabLogs = countLogsByModules(studyLogs, ['vocabulary']);
  const vocabQuiz = getModuleQuizStats(quizAttempts, ['vocabulary']);
  const vocabKm = getDomainKnowledgeScore(knowledgeMastery, domainById, ['vocabulary'], now);
  const vocabMistakes = countUnmasteredMistakes(mistakes, 'vocabulary');
  let vocabMastered = 0;
  let vocabLearning = 0;
  let vocabCorrect = 0;
  let vocabWrong = 0;
  for (const r of vocabRecords) {
    if (r.masteryLevel >= 4) vocabMastered += 1;
    else if (r.reviewCount > 0 || r.masteryLevel >= 1) vocabLearning += 1;
    vocabCorrect += r.correctCount;
    vocabWrong += r.wrongCount;
  }
  const vocabTargetCap = Math.max(15, Math.min(totalVocabCount || 60, 80));
  const vocabBreadth = Math.min(
    100,
    Math.max(
      ((vocabMastered + vocabLearning * 0.5) / vocabTargetCap) * 100,
      vocabLogs * 15,
    ),
  );
  const vocabRecordAccuracy =
    vocabCorrect + vocabWrong > 0
      ? (vocabCorrect / (vocabCorrect + vocabWrong)) * 100
      : null;
  const vocabHasActivity =
    vocabRecords.length > 0 ||
    vocabLogs > 0 ||
    vocabQuiz !== null ||
    vocabKm !== null ||
    vocabMistakes > 0;
  const vocabQualities: number[] = [];
  if (vocabRecordAccuracy !== null) vocabQualities.push(vocabRecordAccuracy);
  if (vocabQuiz) vocabQualities.push(vocabQuiz.accuracyPct);
  if (vocabKm) vocabQualities.push(vocabKm.avgScore);
  const vocabScore = vocabHasActivity
    ? blendQualityAndBreadth(vocabQualities, vocabBreadth, Math.min(20, vocabMistakes * 4))
    : 0;
  const vocabEvidence = !vocabHasActivity
    ? '暂无词汇记忆记录'
    : [
        vocabMastered > 0 ? `已掌握 ${vocabMastered} 词` : `已学 ${vocabRecords.length} 词`,
        vocabRecordAccuracy !== null ? `正确率 ${Math.round(vocabRecordAccuracy)}%` : null,
      ]
        .filter(Boolean)
        .join(' · ');

  // 6. Grammar (语法)
  const grammarLogs = countLogsByModules(studyLogs, ['grammar']);
  const grammarQuiz = getModuleQuizStats(quizAttempts, ['grammar']);
  const grammarKm = getDomainKnowledgeScore(knowledgeMastery, domainById, ['grammar'], now);
  const grammarMistakes = countUnmasteredMistakes(mistakes, 'grammar');
  const grammarCompletionPct =
    totalGrammarCount > 0
      ? Math.min(100, (completedGrammarIds.length / Math.min(totalGrammarCount, 18)) * 100)
      : Math.min(100, completedGrammarIds.length * 16);
  const grammarBreadth = Math.min(100, Math.max(grammarCompletionPct, grammarLogs * 18));
  const grammarHasActivity =
    completedGrammarIds.length > 0 ||
    grammarLogs > 0 ||
    grammarQuiz !== null ||
    grammarKm !== null ||
    grammarMistakes > 0;
  const grammarQualities: number[] = [];
  if (grammarQuiz) grammarQualities.push(grammarQuiz.accuracyPct);
  if (grammarKm) grammarKm.avgScore > 0 && grammarQualities.push(grammarKm.avgScore);
  const grammarScore = grammarHasActivity
    ? blendQualityAndBreadth(grammarQualities, grammarBreadth, Math.min(20, grammarMistakes * 5))
    : 0;
  const grammarEvidence = !grammarHasActivity
    ? '暂无语法学习记录'
    : [
        completedGrammarIds.length > 0 ? `完成 ${completedGrammarIds.length} 项` : null,
        grammarQuiz ? `测验 ${Math.round(grammarQuiz.accuracyPct)}%` : null,
        grammarLogs > 0 && completedGrammarIds.length === 0 ? `训练 ${grammarLogs} 次` : null,
      ]
        .filter(Boolean)
        .join(' · ') || `待订正 ${grammarMistakes} 题`;

  const dimensions: SkillDimensionMetric[] = [
    {
      id: 'listening',
      label: '听力',
      fullLabel: '听力理解',
      score: listeningScore,
      targetScore: 80,
      hasActivity: listeningHasActivity,
      statusLabel: getStatusLabel(listeningScore, listeningHasActivity),
      evidenceSummary: listeningEvidence,
      targetSection: 'listening',
    },
    {
      id: 'speaking',
      label: '口语',
      fullLabel: '口语表达',
      score: speakingScore,
      targetScore: 80,
      hasActivity: speakingHasActivity,
      statusLabel: getStatusLabel(speakingScore, speakingHasActivity),
      evidenceSummary: speakingEvidence,
      targetSection: 'speaking',
    },
    {
      id: 'reading',
      label: '阅读',
      fullLabel: '阅读理解',
      score: readingScore,
      targetScore: 80,
      hasActivity: readingHasActivity,
      statusLabel: getStatusLabel(readingScore, readingHasActivity),
      evidenceSummary: readingEvidence,
      targetSection: 'reading',
    },
    {
      id: 'writing',
      label: '写作',
      fullLabel: '英语写作',
      score: writingScore,
      targetScore: 80,
      hasActivity: writingHasActivity,
      statusLabel: getStatusLabel(writingScore, writingHasActivity),
      evidenceSummary: writingEvidence,
      targetSection: 'writing',
    },
    {
      id: 'vocabulary',
      label: '词汇',
      fullLabel: '词汇掌握',
      score: vocabScore,
      targetScore: 80,
      hasActivity: vocabHasActivity,
      statusLabel: getStatusLabel(vocabScore, vocabHasActivity),
      evidenceSummary: vocabEvidence,
      targetSection: 'vocabulary',
    },
    {
      id: 'grammar',
      label: '语法',
      fullLabel: '语法知识',
      score: grammarScore,
      targetScore: 80,
      hasActivity: grammarHasActivity,
      statusLabel: getStatusLabel(grammarScore, grammarHasActivity),
      evidenceSummary: grammarEvidence,
      targetSection: 'grammar',
    },
  ];

  const activeDims = dimensions.filter((d) => d.hasActivity);
  const overallScore = Math.round(
    dimensions.reduce((sum, d) => sum + d.score, 0) / dimensions.length,
  );
  const strongestDimension =
    activeDims.length > 0
      ? [...activeDims].sort((a, b) => b.score - a.score)[0]
      : null;
  const focusDimension =
    activeDims.length > 0
      ? [...dimensions].sort((a, b) => a.score - b.score)[0]
      : dimensions[0];

  return {
    dimensions,
    overallScore,
    activeDimensionsCount: activeDims.length,
    strongestDimension,
    focusDimension,
    hasAnyActivity: activeDims.length > 0,
  };
}
