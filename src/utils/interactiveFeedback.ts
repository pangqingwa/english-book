export type ComboMilestoneTier = 'none' | 'warm' | 'hot' | 'streak' | 'legend';

export interface ComboStreakState {
  streak: number;
  bestStreak: number;
  tier: ComboMilestoneTier;
  badgeText: string;
  isMilestone: boolean;
}

export type InteractiveSoundKind = 'correct' | 'wrong' | 'combo_milestone' | 'flip';

export interface PlaySoundOptions {
  enabled?: boolean;
  streak?: number;
}

export function getComboTierMeta(streak: number): {
  tier: ComboMilestoneTier;
  badgeText: string;
  isMilestone: boolean;
} {
  if (!Number.isFinite(streak) || streak < 2) {
    return { tier: 'none', badgeText: '', isMilestone: false };
  }
  if (streak === 2) {
    return { tier: 'warm', badgeText: '2 连击', isMilestone: false };
  }
  if (streak < 5) {
    return {
      tier: 'hot',
      badgeText: streak === 3 ? '3 连击 · 手感火热' : `${streak} 连击`,
      isMilestone: streak === 3,
    };
  }
  if (streak < 10) {
    return {
      tier: 'streak',
      badgeText: streak === 5 ? '5 连击 · 学霸节奏' : `${streak} 连击`,
      isMilestone: streak === 5,
    };
  }
  return {
    tier: 'legend',
    badgeText: `${streak} 连击 · 全对大师`,
    isMilestone: streak === 10 || streak % 5 === 0,
  };
}

export function updateComboStreak(
  prevStreak: number,
  prevBestStreak: number,
  isCorrect: boolean,
): ComboStreakState {
  const safePrev = Math.max(0, Math.floor(prevStreak || 0));
  const safeBest = Math.max(0, Math.floor(prevBestStreak || 0));

  if (!isCorrect) {
    return {
      streak: 0,
      bestStreak: safeBest,
      tier: 'none',
      badgeText: '',
      isMilestone: false,
    };
  }

  const nextStreak = safePrev + 1;
  const nextBest = Math.max(safeBest, nextStreak);
  const meta = getComboTierMeta(nextStreak);

  return {
    streak: nextStreak,
    bestStreak: nextBest,
    ...meta,
  };
}

export function computeMaxCorrectStreak(results: boolean[]): number {
  let current = 0;
  let max = 0;
  for (const ok of results) {
    if (ok) {
      current += 1;
      if (current > max) max = current;
    } else {
      current = 0;
    }
  }
  return max;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function scheduleTone(
  ctx: AudioContext,
  freqHz: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType,
  peakGain: number,
  endFreqHz?: number,
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqHz, now);
  if (endFreqHz !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreqHz), now + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + Math.min(0.015, durationSec * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Plays synthesized tactile learning feedback tones via Web Audio API.
 * Gracefully no-ops when disabled or running in headless/SSR environments without AudioContext.
 */
export function playInteractiveSound(
  kind: InteractiveSoundKind,
  options: PlaySoundOptions = {},
): boolean {
  const enabled = options.enabled ?? true;
  if (!enabled) return false;

  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    const streak = Math.max(0, options.streak ?? 0);
    // Gentle pitch rise for consecutive streaks (capped at +4 semitones)
    const semitoneBoost = Math.min(4, Math.max(0, streak - 1));
    const pitchScale = Math.pow(2, semitoneBoost / 12);

    if (kind === 'correct') {
      scheduleTone(ctx, 523.25 * pitchScale, 0, 0.1, 'sine', 0.08);
      scheduleTone(ctx, 659.25 * pitchScale, 0.07, 0.16, 'triangle', 0.09);
      return true;
    }

    if (kind === 'combo_milestone') {
      scheduleTone(ctx, 523.25, 0, 0.09, 'triangle', 0.08);
      scheduleTone(ctx, 659.25, 0.06, 0.09, 'triangle', 0.085);
      scheduleTone(ctx, 783.99, 0.12, 0.11, 'triangle', 0.09);
      scheduleTone(ctx, 1046.5, 0.19, 0.22, 'sine', 0.1);
      return true;
    }

    if (kind === 'wrong') {
      scheduleTone(ctx, 240, 0, 0.12, 'sine', 0.055, 185);
      scheduleTone(ctx, 185, 0.09, 0.16, 'sine', 0.05, 155);
      return true;
    }

    if (kind === 'flip') {
      scheduleTone(ctx, 480, 0, 0.045, 'sine', 0.032, 660);
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

export type ComboParticleShape = 'spark' | 'diamond' | 'ring' | 'dot';

export type ComboParticleColor = 'emerald' | 'blue' | 'amber' | 'indigo' | 'rose';

export interface ComboParticleSpec {
  slot: number;
  angleDeg: number;
  distancePx: number;
  tx: number;
  ty: number;
  sizePx: number;
  rotationDeg: number;
  delayMs: number;
  durationMs: number;
  shape: ComboParticleShape;
  color: ComboParticleColor;
}

const SHAPE_CYCLE: ComboParticleShape[] = ['spark', 'diamond', 'dot', 'ring'];

function getPaletteForStreak(streak: number): ComboParticleColor[] {
  if (streak >= 10) return ['indigo', 'amber', 'emerald', 'blue', 'rose'];
  if (streak >= 5) return ['emerald', 'blue', 'amber', 'indigo'];
  if (streak >= 3) return ['amber', 'emerald', 'blue', 'rose'];
  if (streak >= 2) return ['blue', 'emerald', 'amber'];
  return ['emerald', 'blue'];
}

export function generateComboParticles(streak: number, seed = 1): ComboParticleSpec[] {
  if (!Number.isFinite(streak) || streak < 1) {
    return [];
  }

  const safeStreak = Math.floor(streak);
  const count =
    safeStreak >= 10
      ? 24
      : safeStreak >= 5
        ? 20
        : safeStreak >= 3
          ? 16
          : safeStreak >= 2
            ? 12
            : 8;

  const palette = getPaletteForStreak(safeStreak);
  const safeSeed = Math.abs(Math.floor(seed)) || 1;
  const particles: ComboParticleSpec[] = [];

  for (let i = 0; i < count; i++) {
    const hash = ((i + 1) * 73 + safeSeed * 137 + safeStreak * 29) % 360;
    const baseAngle = (360 / count) * i;
    const jitterDeg = (hash % 19) - 9;
    const angleDeg = (baseAngle + jitterDeg + 360) % 360;
    const rad = (angleDeg * Math.PI) / 180;

    const ringFactor = i % 2 === 0 ? 1 : 0.64;
    const distancePx = Math.round((78 + (hash % 48) + Math.min(24, safeStreak * 3)) * ringFactor);
    const tx = Math.round(Math.cos(rad) * distancePx);
    const ty = Math.round(Math.sin(rad) * distancePx);

    particles.push({
      slot: i % 24,
      angleDeg,
      distancePx,
      tx,
      ty,
      sizePx: 6 + (hash % 5),
      rotationDeg: ((i * 47 + safeSeed * 23) % 240) - 120,
      delayMs: (i % 4) * 24,
      durationMs: 540 + ((hash % 5) * 65),
      shape: SHAPE_CYCLE[(i + safeSeed) % SHAPE_CYCLE.length],
      color: palette[(i + safeSeed) % palette.length],
    });
  }

  return particles;
}

export function playAnswerFeedbackSound(
  isCorrect: boolean,
  nextStreak: number,
  enabled = true,
): boolean {
  if (!enabled) return false;
  if (!isCorrect) {
    return playInteractiveSound('wrong', { enabled });
  }

  const meta = getComboTierMeta(nextStreak);
  if (meta.isMilestone) {
    return playInteractiveSound('combo_milestone', { enabled, streak: nextStreak });
  }

  if (nextStreak >= 2) {
    const ctx = getAudioContext();
    if (ctx) {
      try {
        const semitoneBoost = Math.min(5, Math.max(0, nextStreak - 2));
        const pitchScale = Math.pow(2, semitoneBoost / 12);
        scheduleTone(ctx, 523.25 * pitchScale, 0, 0.08, 'triangle', 0.075);
        scheduleTone(ctx, 659.25 * pitchScale, 0.055, 0.09, 'triangle', 0.085);
        scheduleTone(ctx, 783.99 * pitchScale, 0.11, 0.17, 'sine', 0.095);
        return true;
      } catch {
        // Fallback to standard correct sound
      }
    }
  }

  return playInteractiveSound('correct', { enabled, streak: nextStreak });
}
