import React, { useMemo } from 'react';
import {
  generateComboParticles,
  getComboTierMeta,
  type ComboParticleColor,
  type ComboParticleShape,
} from '../utils/interactiveFeedback';

interface ComboParticleBurstProps {
  burstKey: number;
  streak: number;
  enabled: boolean;
  className?: string;
}

const COLOR_CLASS_MAP: Record<ComboParticleColor, { fill: string; ring: string }> = {
  emerald: {
    fill: 'bg-emerald-500',
    ring: 'border-emerald-500',
  },
  blue: {
    fill: 'bg-blue-500',
    ring: 'border-blue-500',
  },
  amber: {
    fill: 'bg-amber-500',
    ring: 'border-amber-500',
  },
  indigo: {
    fill: 'bg-indigo-500',
    ring: 'border-indigo-500',
  },
  rose: {
    fill: 'bg-rose-500',
    ring: 'border-rose-500',
  },
};

function getShapeClasses(shape: ComboParticleShape, color: ComboParticleColor, isLargeTier: boolean): string {
  const palette = COLOR_CLASS_MAP[color];
  if (shape === 'ring') {
    return `${isLargeTier ? 'w-4 h-4' : 'w-3 h-3'} rounded-full border-2 bg-transparent ${palette.ring}`;
  }
  if (shape === 'diamond') {
    return `${isLargeTier ? 'w-3 h-3' : 'w-2.5 h-2.5'} rotate-45 rounded-[2px] ${palette.fill}`;
  }
  if (shape === 'spark') {
    return `${isLargeTier ? 'w-4 h-1.5' : 'w-3 h-1'} rounded-full ${palette.fill}`;
  }
  return `${isLargeTier ? 'w-2.5 h-2.5' : 'w-2 h-2'} rounded-full ${palette.fill}`;
}

export const ComboParticleBurst: React.FC<ComboParticleBurstProps> = ({
  burstKey,
  streak,
  enabled,
  className = '',
}) => {
  const particles = useMemo(() => {
    if (!enabled || burstKey <= 0 || streak < 1) return [];
    return generateComboParticles(streak, burstKey);
  }, [enabled, burstKey, streak]);

  if (!enabled || burstKey <= 0 || streak < 1 || particles.length === 0) {
    return null;
  }

  const meta = getComboTierMeta(streak);
  const calloutToneClass =
    meta.tier === 'legend'
      ? 'bg-indigo-600 text-white border-indigo-400'
      : meta.tier === 'streak'
        ? 'bg-emerald-600 text-white border-emerald-400'
        : meta.tier === 'hot'
          ? 'bg-amber-500 text-white border-amber-300'
          : 'bg-blue-600 text-white border-blue-400';

  const isLargeTier = streak >= 5;

  return (
    <div
      key={burstKey}
      data-testid="combo-particle-burst"
      data-burst-key={burstKey}
      data-streak={streak}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden z-20 ${className}`}
    >
      {particles.map((p, idx) => (
        <span
          key={`${burstKey}-${idx}`}
          data-testid="combo-particle-item"
          className={`combo-particle-piece combo-slot-${p.slot} ${getShapeClasses(p.shape, p.color, isLargeTier)}`}
        />
      ))}

      {streak >= 2 && (
        <div
          data-testid="combo-burst-callout"
          className={`combo-callout-float px-3 py-1 rounded-full border text-xs font-bold tracking-tight shadow-sm whitespace-nowrap ${calloutToneClass}`}
        >
          {meta.badgeText}
        </div>
      )}
    </div>
  );
};
