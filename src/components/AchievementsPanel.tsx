import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Brain,
  Check,
  Flame,
  Lock,
  Mic,
  Sparkles,
  Sunrise,
  Target,
  Trophy,
} from 'lucide-react';
import type { NavSectionId } from '../types/learning';
import type { AchievementBadge, AchievementIconKey } from '../utils/achievements';
import type { DailyStudyPoint } from '../utils/storage';
import { computeStreakMilestoneSummary } from '../utils/streakMotivation';

export function renderBadgeIcon(iconKey: AchievementIconKey, className: string) {
  switch (iconKey) {
    case 'flame':
      return <Flame className={className} />;
    case 'sunrise':
      return <Sunrise className={className} />;
    case 'mic':
      return <Mic className={className} />;
    case 'brain':
      return <Brain className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    case 'target':
      return <Target className={className} />;
  }
}

function tierBadgeStyle(tier: AchievementBadge['tier'], unlocked: boolean): string {
  if (!unlocked) return 'bg-slate-100 text-slate-400 border-slate-200';
  if (tier === 'gold') return 'bg-amber-50 text-amber-800 border-amber-300';
  if (tier === 'silver') return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  return 'bg-emerald-50 text-emerald-800 border-emerald-200';
}

function tierLabelZh(tier: AchievementBadge['tier']): string {
  if (tier === 'gold') return '金牌勋章';
  if (tier === 'silver') return '银牌勋章';
  return '铜牌勋章';
}

function getBadgeTargetSection(badgeId: string): NavSectionId {
  switch (badgeId) {
    case 'liaison-master':
      return 'pronunciation';
    case 'grammar-expert':
      return 'grammar';
    case 'reading-pioneer':
      return 'reading';
    case 'speaking-pro':
      return 'speaking';
    case 'daily-goal-champ':
      return 'quiz';
    case 'early-bird':
    case 'vocab-hunter':
    case 'streak-7':
    default:
      return 'vocabulary';
  }
}

interface DashboardBadgeStripProps {
  badges: AchievementBadge[];
  streakDays?: number;
  studiedToday?: boolean;
  last7Days?: DailyStudyPoint[];
  animationsEnabled?: boolean;
  onNavigate?: (section: NavSectionId) => void;
}

/**
 * Top Streak Motivation & Animated Medal Strip displayed in DashboardView.
 */
export const DashboardBadgeStrip: React.FC<DashboardBadgeStripProps> = ({
  badges,
  streakDays = 0,
  studiedToday = false,
  last7Days = [],
  animationsEnabled = true,
  onNavigate,
}) => {
  const unlocked = useMemo(() => badges.filter((b) => b.unlocked), [badges]);
  const nextUp = useMemo(
    () => badges.filter((b) => !b.unlocked).sort((a, b) => b.progressPct - a.progressPct)[0],
    [badges],
  );
  const milestone = useMemo(
    () => computeStreakMilestoneSummary(streakDays, studiedToday),
    [streakDays, studiedToday],
  );

  return (
    <section
      data-testid="dashboard-top-badges"
      aria-label="连续打卡与荣誉勋章激励栏"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4 shadow-2xs"
    >
      {/* Top Row: Animated Streak + 7-Day Check-In + Quick Milestone CTA */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          {/* Animated Flame Medallion */}
          <div className="relative shrink-0">
            {streakDays > 0 && animationsEnabled && (
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-xl bg-amber-400/25 streak-ring-ping"
              />
            )}
            <div
              className={`relative w-12 h-12 rounded-xl border flex items-center justify-center ${
                streakDays > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-600'
                  : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
            >
              <Flame
                className={`w-6 h-6 ${
                  streakDays > 0
                    ? `fill-amber-500 text-amber-500 ${animationsEnabled ? 'streak-flame-pulse' : ''}`
                    : ''
                }`}
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-slate-900 font-display tabular-nums">
                连续打卡{' '}
                <span data-testid="dashboard-top-streak-days" className="font-mono text-amber-600">
                  {streakDays}
                </span>{' '}
                天
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                {milestone.tierTitle}
              </span>
              {studiedToday ? (
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>今日已打卡</span>
                </span>
              ) : (
                <span className="text-[11px] font-medium text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                  今日待打卡
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-snug">{milestone.encouragementMessage}</p>
          </div>
        </div>

        {/* 7-Day Check-In Timeline + Milestone Progress */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4">
          {last7Days.length > 0 && (
            <div className="flex items-center gap-1.5" aria-label="近 7 天打卡记录">
              {last7Days.map((day) => {
                const checked = day.minutes > 0;
                return (
                  <div
                    key={day.dateKey}
                    title={`${day.dateKey}：${day.minutes} 分钟`}
                    className="flex flex-col items-center gap-1"
                  >
                    <div
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center text-[10px] font-mono transition-transform ${
                        checked
                          ? `bg-amber-500 border-amber-600 text-white ${
                              animationsEnabled ? 'badge-icon-pop' : ''
                            }`
                          : day.isToday
                            ? 'bg-amber-50 border-amber-300 text-amber-700 ring-2 ring-amber-200/70'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      {checked ? (
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                      ) : day.isToday ? (
                        '今'
                      ) : (
                        '·'
                      )}
                    </div>
                    <span className="text-[10px] text-slate-500">{day.shortLabel}</span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="min-w-[155px] space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
              <span>下个连胜目标</span>
              <span className="font-mono font-semibold text-slate-900">
                {streakDays}/{milestone.nextMilestoneDays} 天
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full transition-all duration-300"
                style={{ width: `${milestone.milestoneProgressPct}%` }}
              />
            </div>
          </div>

          {onNavigate && !studiedToday && (
            <button
              type="button"
              onClick={() => onNavigate('vocabulary')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-700 text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              <span>立即打卡</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Row: Unlocked Animated Badges + Next-Up Teaser */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Award className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              我的荣誉勋章 ({unlocked.length}/{badges.length})
            </span>
          </div>

          {unlocked.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {unlocked.map((badge) => (
                <span
                  key={badge.id}
                  title={badge.description}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-transform hover:-translate-y-0.5 ${
                    animationsEnabled ? 'badge-medal-shimmer' : ''
                  } ${tierBadgeStyle(badge.tier, true)}`}
                >
                  {renderBadgeIcon(badge.iconKey, 'w-3.5 h-3.5')}
                  <span>{badge.title}</span>
                </span>
              ))}
            </div>
          ) : (
            <span className="text-xs text-slate-500">
              完成连续打卡、音标跟读、词汇复习或语法挑战即可点亮首枚动态荣誉勋章
            </span>
          )}
        </div>

        {nextUp && (
          <div className="text-xs text-slate-600 flex items-center gap-2 tabular-nums">
            <span className="text-slate-400">距下一枚：</span>
            <span className="font-medium text-slate-800">{nextUp.title}</span>
            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-semibold">
              {nextUp.progressCurrent}/{nextUp.progressTarget}
            </span>
          </div>
        )}
      </div>
    </section>
  );
};

/**
 * Full 8-badge Interactive Animated Achievement System panel for DashboardView.
 */
export const AchievementsShowcaseCard: React.FC<{
  badges: AchievementBadge[];
  animationsEnabled?: boolean;
  onNavigate?: (section: NavSectionId) => void;
}> = ({ badges, animationsEnabled = true, onNavigate }) => {
  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const [selectedBadgeId, setSelectedBadgeId] = useState<string | null>(
    () => badges.find((b) => b.unlocked)?.id ?? badges[0]?.id ?? null,
  );

  const selectedBadge =
    badges.find((b) => b.id === selectedBadgeId) ?? badges[0] ?? null;

  return (
    <section
      data-testid="achievements-showcase-card"
      aria-label="成就勋章展示墙"
      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
            <span>成就勋章荣誉墙</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            点击任意勋章查看解锁条件与当前进度；已解锁勋章将呈现流光徽章动画
          </p>
        </div>
        <span className="text-xs font-semibold font-mono tabular-nums px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
          已解锁 {unlockedCount} / {badges.length}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {badges.map((badge) => {
          const isSelected = selectedBadge?.id === badge.id;
          return (
            <button
              key={badge.id}
              type="button"
              data-testid={`achievement-badge-${badge.id}`}
              onClick={() => setSelectedBadgeId(badge.id)}
              aria-pressed={isSelected}
              className={`text-left p-3.5 rounded-xl border transition-all duration-200 flex flex-col justify-between gap-2.5 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                badge.unlocked
                  ? `${animationsEnabled ? 'badge-medal-shimmer' : ''} ${tierBadgeStyle(
                      badge.tier,
                      true,
                    )} shadow-2xs`
                  : 'bg-slate-50/70 border-slate-200 text-slate-600 hover:border-slate-300'
              } ${isSelected ? 'ring-2 ring-blue-500/40' : ''}`}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform ${
                    badge.unlocked
                      ? `bg-white/90 shadow-xs ${animationsEnabled ? 'badge-icon-pop' : ''}`
                      : 'bg-slate-200/70 text-slate-400'
                  }`}
                >
                  {badge.unlocked ? (
                    renderBadgeIcon(badge.iconKey, 'w-5 h-5')
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                </div>
                <span
                  className={`text-[10px] font-semibold font-mono tabular-nums px-2 py-0.5 rounded ${
                    badge.unlocked
                      ? 'bg-white/85 text-slate-800'
                      : 'bg-slate-200/80 text-slate-500'
                  }`}
                >
                  {badge.unlocked ? '已点亮' : `${badge.progressPct}%`}
                </span>
              </div>

              <div className="w-full">
                <div className="text-sm font-bold text-slate-900">{badge.title}</div>
                <div className="text-[11px] opacity-85 mt-0.5">{badge.subtitle}</div>
              </div>

              <div className="w-full">
                <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1 tabular-nums">
                  <span>{tierLabelZh(badge.tier)}</span>
                  <span className="font-mono">
                    {badge.progressCurrent} / {badge.progressTarget}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/80 overflow-hidden border border-black/5">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      badge.unlocked ? 'bg-amber-500' : 'bg-blue-500'
                    }`}
                    style={{ width: `${badge.progressPct}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Badge Detail Bar */}
      {selectedBadge && (
        <div
          data-testid="achievement-selected-detail"
          className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${tierBadgeStyle(
                selectedBadge.tier,
                selectedBadge.unlocked,
              )}`}
            >
              {renderBadgeIcon(selectedBadge.iconKey, 'w-4 h-4')}
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 flex items-center gap-2">
                <span>{selectedBadge.title}</span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  ({selectedBadge.progressCurrent}/{selectedBadge.progressTarget})
                </span>
              </div>
              <p className="text-slate-600 mt-0.5">{selectedBadge.description}</p>
            </div>
          </div>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(getBadgeTargetSection(selectedBadge.id))}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1 shrink-0 transition-colors"
            >
              <span>{selectedBadge.unlocked ? '巩固该模块' : '去挑战解锁'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  );
};
