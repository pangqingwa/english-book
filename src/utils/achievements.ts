import type {
  PronunciationScoreRecord,
  QuizAttemptRecord,
  StudySessionLog,
  UnitProgressState,
  VocabProgressRecord,
} from '../types/learning';
import { computeStreakDays } from './storage';

export type AchievementIconKey =
  | 'flame'
  | 'sunrise'
  | 'mic'
  | 'brain'
  | 'book'
  | 'sparkles'
  | 'trophy'
  | 'target';

export interface AchievementBadge {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  iconKey: AchievementIconKey;
  unlocked: boolean;
  progressCurrent: number;
  progressTarget: number;
  progressPct: number;
  tier: 'bronze' | 'silver' | 'gold';
}

export interface AchievementInput {
  studyLogs: StudySessionLog[];
  completedGrammarIds: string[];
  practicedPhonemeIds: string[];
  pronunciationScores: PronunciationScoreRecord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  unitProgress: Record<string, UnitProgressState>;
  completedReadingIds: string[];
  quizAttempts: QuizAttemptRecord[];
  dailyGoalMinutes: number;
  now?: number;
}

/**
 * Evaluates virtual achievement badges deterministically from real learning history
 * (streak, early-bird timestamps, grammar mastery, liaison/phonetics scores, vocab, reading, speaking).
 */
export function evaluateAchievements(input: AchievementInput): AchievementBadge[] {
  const {
    studyLogs,
    completedGrammarIds,
    practicedPhonemeIds,
    pronunciationScores,
    vocabProgress,
    unitProgress,
    completedReadingIds,
    quizAttempts,
    dailyGoalMinutes,
    now = Date.now(),
  } = input;

  const streakDays = computeStreakDays(studyLogs, now);

  // Early bird: any study log recorded between 05:00 and 09:00 local time
  const earlyBirdCount = studyLogs.filter((log) => {
    const hour = new Date(log.timestamp).getHours();
    return hour >= 5 && hour < 9;
  }).length;

  // Liaison / Pronunciation master: >= 5 practiced phonemes OR >= 3 pronunciation scores >= 85
  const highPronScores = pronunciationScores.filter((p) => p.score >= 85).length;
  const pronProgress = Math.max(practicedPhonemeIds.length, highPronScores * 2);

  // Grammar expert: >= 4 grammar points completed OR a grammar quiz with >= 85% accuracy
  const highGrammarQuiz = quizAttempts.some(
    (q) =>
      q.moduleBreakdown.grammar &&
      q.moduleBreakdown.grammar.total > 0 &&
      q.moduleBreakdown.grammar.correct / q.moduleBreakdown.grammar.total >= 0.85,
  );
  const grammarCurrent = highGrammarQuiz
    ? Math.max(4, completedGrammarIds.length)
    : completedGrammarIds.length;

  // Vocabulary hunter: >= 10 reviewed/mastered words
  const reviewedVocabCount = Object.values(vocabProgress).filter((v) => v.reviewCount > 0).length;

  // Speaking pro: >= 3 speaking logs or sentence/paragraph pronunciation attempts
  const speakingCount =
    studyLogs.filter((l) => l.module === 'speaking').length +
    pronunciationScores.filter((p) => p.targetType === 'sentence' || p.targetType === 'paragraph').length;

  // Daily goal champion: max daily minutes >= dailyGoalMinutes
  const minutesByDay = new Map<string, number>();
  for (const log of studyLogs) {
    minutesByDay.set(log.dateKey, (minutesByDay.get(log.dateKey) ?? 0) + log.minutes);
  }
  const maxDayMinutes = Math.max(0, ...Array.from(minutesByDay.values()));
  const targetGoal = Math.max(15, dailyGoalMinutes || 30);

  // Unit explorer: >= 2 completed units
  const completedUnits = Object.values(unitProgress).filter((u) => u.status === 'completed').length;

  const makeBadge = (
    id: string,
    title: string,
    subtitle: string,
    description: string,
    iconKey: AchievementIconKey,
    current: number,
    target: number,
    tier: AchievementBadge['tier'],
  ): AchievementBadge => ({
    id,
    title,
    subtitle,
    description,
    iconKey,
    unlocked: current >= target,
    progressCurrent: Math.min(current, target),
    progressTarget: target,
    progressPct: Math.min(100, Math.round((Math.min(current, target) / target) * 100)),
    tier,
  });

  return [
    makeBadge(
      'streak-7',
      '7日连胜王者',
      '热力图连续 7 天打卡',
      '在学习热力图上达成连续 7 天学习打卡记录',
      'flame',
      streakDays,
      7,
      'gold',
    ),
    makeBadge(
      'early-bird',
      '早鸟学习者',
      '晨读习惯养成',
      '在清晨 05:00–09:00 时段完成至少 1 次英语学习训练',
      'sunrise',
      earlyBirdCount,
      1,
      'bronze',
    ),
    makeBadge(
      'liaison-master',
      '连读大师',
      '语音语调精进',
      '完成 5 个音标练习或达成 3 次 85 分以上语音识别评分',
      'mic',
      pronProgress,
      5,
      'gold',
    ),
    makeBadge(
      'grammar-expert',
      '语法专家',
      '核心句型通晓',
      '完成 4 项核心语法学习或在语法测验中取得 85%+ 正确率',
      'brain',
      grammarCurrent,
      4,
      'silver',
    ),
    makeBadge(
      'vocab-hunter',
      '词汇猎手',
      '词库持久积累',
      '完成至少 10 个核心单词的间隔重复或填空挑战',
      'sparkles',
      reviewedVocabCount,
      10,
      'bronze',
    ),
    makeBadge(
      'reading-pioneer',
      '阅读先锋',
      '科普精读突破',
      '完成 3 篇阅读理解精读与随堂检测',
      'book',
      completedReadingIds.length,
      3,
      'silver',
    ),
    makeBadge(
      'speaking-pro',
      '口语达人',
      '情景对话流畅',
      '完成 3 次口语角色扮演跟读或语音对比评估',
      'trophy',
      speakingCount,
      3,
      'silver',
    ),
    makeBadge(
      'daily-goal-champ',
      '目标达成官',
      `单日达成 ${targetGoal} 分钟`,
      `任意一天累计学习达到每日设定目标（${targetGoal} 分钟）`,
      'target',
      Math.round(maxDayMinutes),
      targetGoal,
      'bronze',
    ),
  ];
}
