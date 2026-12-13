import React from 'react';
import { Flame, Sparkles } from 'lucide-react';
import { getComboTierMeta } from '../utils/interactiveFeedback';

interface ComboFeedbackBannerProps {
  streak: number;
  bestStreak?: number;
  enabled: boolean;
  className?: string;
  compact?: boolean;
}

export const ComboFeedbackBanner: React.FC<ComboFeedbackBannerProps> = ({
  streak,
  bestStreak,
  enabled,
  className = '',
  compact = false,
}) => {
  if (!enabled || streak < 2) {
    return null;
  }

  const meta = getComboTierMeta(streak);
  const toneClass =
    meta.tier === 'legend'
      ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
      : meta.tier === 'streak'
        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
        : meta.tier === 'hot'
          ? 'bg-amber-50 border-amber-300 text-amber-800'
          : 'bg-blue-50 border-blue-200 text-blue-700';

  const Icon = meta.tier === 'legend' || meta.tier === 'streak' ? Sparkles : Flame;

  return (
    <div
      key={streak}
      data-testid="combo-streak-banner"
      data-streak={streak}
      aria-live="polite"
      className={`animate-combo-pop inline-flex items-center gap-1.5 border rounded-lg font-semibold tabular-nums shadow-xs ${
        compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs sm:text-sm'
      } ${toneClass} ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.badgeText}</span>
      {typeof bestStreak === 'number' && bestStreak > streak && (
        <span className="text-[11px] opacity-75 font-normal">· 最高 {bestStreak}</span>
      )}
    </div>
  );
};
