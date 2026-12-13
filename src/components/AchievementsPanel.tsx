import React from 'react';
import {
  Award,
  BookOpen,
  Brain,
  Flame,
  Lock,
  Mic,
  Sparkles,
  Sunrise,
  Target,
  Trophy,
} from 'lucide-react';
import type { AchievementBadge, AchievementIconKey } from '../utils/achievements';

function renderBadgeIcon(iconKey: AchievementIconKey, className: string) {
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

/**
 * Compact unlocked badge showcase strip displayed at the top of DashboardView.
 */
export const DashboardBadgeStrip: React.FC<{ badges: AchievementBadge[] }> = ({ badges }) => {
  const unlocked = badges.filter((b) => b.unlocked);
  const nextUp = badges
    .filter((b) => !b.unlocked)
    .sort((a, b) => b.progressPct - a.progressPct)[0];

  return (
    <div
      data-testid="dashboard-top-badges"
      className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Award className="w-4 h-4 text-amber-500" />
          <span>我的荣誉勋章 ({unlocked.length}/{badges.length})</span>
        </div>

        {unlocked.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {unlocked.map((badge) => (
              <span
                key={badge.id}
                title={badge.description}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${tierBadgeStyle(
                  badge.tier,
                  true,
                )}`}
              >
                {renderBadgeIcon(badge.iconKey, 'w-3.5 h-3.5')}
                <span>{badge.title}</span>
              </span>
            ))}
          </div>
        ) : (
          <span className="text-xs text-slate-500">
            完成连续 7 天热力图打卡、音标跟读或语法挑战即可点亮首枚虚拟勋章
          </span>
        )}
      </div>

      {nextUp && (
        <div className="text-xs text-slate-600 flex items-center gap-2">
          <span className="text-slate-400">距下一枚：</span>
          <span className="font-medium text-slate-800">{nextUp.title}</span>
          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
            {nextUp.progressCurrent}/{nextUp.progressTarget}
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Full 8-badge Achievement System panel for DashboardView.
 */
export const AchievementsShowcaseCard: React.FC<{ badges: AchievementBadge[] }> = ({ badges }) => {
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  return (
    <div
      data-testid="achievements-showcase-card"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            <span>成就勋章系统</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            基于真实学习热力图打卡、音标/口语训练、语法与词汇掌握进度自动颁发虚拟勋章
          </p>
        </div>
        <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
          已解锁 {unlockedCount} / {badges.length}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {badges.map((badge) => (
          <div
            key={badge.id}
            className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
              badge.unlocked
                ? tierBadgeStyle(badge.tier, true)
                : 'bg-slate-50/70 border-slate-200 text-slate-600'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  badge.unlocked
                    ? 'bg-white/80 shadow-xs'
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
                className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                  badge.unlocked
                    ? 'bg-white/80 text-slate-800'
                    : 'bg-slate-200/80 text-slate-500'
                }`}
              >
                {badge.unlocked ? '已获得' : `${badge.progressPct}%`}
              </span>
            </div>

            <div>
              <div className="text-sm font-bold text-slate-900">{badge.title}</div>
              <div className="text-[11px] opacity-85 mt-0.5">{badge.subtitle}</div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                {badge.description}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                <span>进度</span>
                <span>
                  {badge.progressCurrent} / {badge.progressTarget}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/70 overflow-hidden border border-black/5">
                <div
                  className={`h-full rounded-full ${
                    badge.unlocked ? 'bg-amber-500' : 'bg-blue-500'
                  }`}
                  style={{ width: `${badge.progressPct}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
