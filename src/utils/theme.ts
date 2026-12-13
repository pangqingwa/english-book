import { useEffect, useState } from 'react';
import type { ThemeMode } from '../types/learning';

export type NightThemeVariant = 'dark' | 'eyecare';

export interface ThemeOptionMeta {
  id: ThemeMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const THEME_OPTIONS: ThemeOptionMeta[] = [
  {
    id: 'light',
    label: '日间清晰模式',
    shortLabel: '日间',
    description: '高透亮纸感浅灰白底色，适合白天光线充足环境阅读与刷题。',
  },
  {
    id: 'dark',
    label: '深邃暗夜模式 (Dark)',
    shortLabel: '暗夜',
    description: '低眩光深海石板色系与柔白文字，夜间复习大幅降低屏幕刺眼感。',
  },
  {
    id: 'eyecare',
    label: '护眼夜间模式 (Night Eye-Care)',
    shortLabel: '护眼夜读',
    description: '暖调墨绿碳灰低蓝光夜读配色，缓解长时间夜间背词与阅读视觉疲劳。',
  },
];

export const THEME_PREF_LS_KEY = 'emb_theme_mode_v1';
export const PREFERRED_NIGHT_LS_KEY = 'emb_preferred_night_theme_v1';

export function normalizeThemeMode(value: unknown): ThemeMode {
  if (value === 'dark' || value === 'eyecare' || value === 'light') {
    return value;
  }
  return 'light';
}

export function isNightThemeMode(mode: ThemeMode): boolean {
  return mode === 'dark' || mode === 'eyecare';
}

export function toggleNightThemeMode(
  current: ThemeMode,
  preferredNight: NightThemeVariant = 'dark',
): ThemeMode {
  if (isNightThemeMode(current)) {
    return 'light';
  }
  return preferredNight === 'eyecare' ? 'eyecare' : 'dark';
}

export function getThemeOptionMeta(mode: ThemeMode): ThemeOptionMeta {
  return THEME_OPTIONS.find((item) => item.id === mode) ?? THEME_OPTIONS[0];
}

export interface ChartThemePalette {
  isNight: boolean;
  canvasBg: string;
  cardBg: string;
  gridStroke: string;
  axisStroke: string;
  tickFill: string;
  strongTickFill: string;
  tooltipCursorFill: string;
  dotStroke: string;
  primaryLineStroke: string;
  referenceGoalStroke: string;
  referenceGoalLabelFill: string;
  barNeutralFill: string;
  heatmapFills: Record<0 | 1 | 2 | 3 | 4, string>;
  heatmapStrokes: Record<0 | 1 | 2 | 3 | 4, string>;
  svgBoxBg: string;
  svgBoxSubtleBg: string;
  svgBoxBorder: string;
  svgBlueFill: string;
  svgBlueStroke: string;
  svgBlueText: string;
  svgEmeraldFill: string;
  svgEmeraldStroke: string;
  svgEmeraldText: string;
  svgAmberFill: string;
  svgAmberStroke: string;
  svgRedFill: string;
  svgRedStroke: string;
  svgRedText: string;
}

export function getChartThemePalette(mode: ThemeMode): ChartThemePalette {
  if (mode === 'eyecare') {
    return {
      isNight: true,
      canvasBg: '#101613',
      cardBg: '#17201B',
      gridStroke: '#2B3A32',
      axisStroke: '#384B41',
      tickFill: '#A3B0A5',
      strongTickFill: '#E6E4D6',
      tooltipCursorFill: 'rgba(148, 179, 155, 0.08)',
      dotStroke: '#17201B',
      primaryLineStroke: '#6EE7B7',
      referenceGoalStroke: '#F59E0B',
      referenceGoalLabelFill: '#FCD34D',
      barNeutralFill: '#33463C',
      heatmapFills: {
        0: '#1C2721',
        1: '#1E3A2F',
        2: '#235340',
        3: '#2E7D5B',
        4: '#10B981',
      },
      heatmapStrokes: {
        0: '#2E3E35',
        1: '#285241',
        2: '#2F6F55',
        3: '#349C6F',
        4: '#34D399',
      },
      svgBoxBg: '#1D2822',
      svgBoxSubtleBg: '#17201B',
      svgBoxBorder: '#43584D',
      svgBlueFill: '#1B3140',
      svgBlueStroke: '#60A5FA',
      svgBlueText: '#93C5FD',
      svgEmeraldFill: '#17362A',
      svgEmeraldStroke: '#34D399',
      svgEmeraldText: '#6EE7B7',
      svgAmberFill: '#382E18',
      svgAmberStroke: '#FBBF24',
      svgRedFill: '#3E2022',
      svgRedStroke: '#F87171',
      svgRedText: '#FCA5A5',
    };
  }

  if (mode === 'dark') {
    return {
      isNight: true,
      canvasBg: '#090E1A',
      cardBg: '#111827',
      gridStroke: '#25334A',
      axisStroke: '#334460',
      tickFill: '#94A3B8',
      strongTickFill: '#E8EEF7',
      tooltipCursorFill: 'rgba(148, 163, 184, 0.08)',
      dotStroke: '#111827',
      primaryLineStroke: '#60A5FA',
      referenceGoalStroke: '#FBBF24',
      referenceGoalLabelFill: '#FCD34D',
      barNeutralFill: '#334155',
      heatmapFills: {
        0: '#182235',
        1: '#1E3A5F',
        2: '#1D4ED8',
        3: '#2563EB',
        4: '#60A5FA',
      },
      heatmapStrokes: {
        0: '#283650',
        1: '#274C7C',
        2: '#2563EB',
        3: '#3B82F6',
        4: '#93C5FD',
      },
      svgBoxBg: '#192338',
      svgBoxSubtleBg: '#111827',
      svgBoxBorder: '#475569',
      svgBlueFill: '#17284A',
      svgBlueStroke: '#60A5FA',
      svgBlueText: '#93C5FD',
      svgEmeraldFill: '#133128',
      svgEmeraldStroke: '#34D399',
      svgEmeraldText: '#6EE7B7',
      svgAmberFill: '#3B2C16',
      svgAmberStroke: '#FBBF24',
      svgRedFill: '#3B1C24',
      svgRedStroke: '#F87171',
      svgRedText: '#FCA5A5',
    };
  }

  return {
    isNight: false,
    canvasBg: '#F8FAFC',
    cardBg: '#FFFFFF',
    gridStroke: '#E2E8F0',
    axisStroke: '#CBD5E1',
    tickFill: '#64748B',
    strongTickFill: '#0F172A',
    tooltipCursorFill: '#F8FAFC',
    dotStroke: '#FFFFFF',
    primaryLineStroke: '#1E3A8A',
    referenceGoalStroke: '#059669',
    referenceGoalLabelFill: '#059669',
    barNeutralFill: '#CBD5E1',
    heatmapFills: {
      0: '#f1f5f9',
      1: '#dbeafe',
      2: '#93c5fd',
      3: '#3b82f6',
      4: '#1d4ed8',
    },
    heatmapStrokes: {
      0: '#e2e8f0',
      1: '#bfdbfe',
      2: '#60a5fa',
      3: '#2563eb',
      4: '#1e40af',
    },
    svgBoxBg: '#F1F5F9',
    svgBoxSubtleBg: '#FFFFFF',
    svgBoxBorder: '#64748B',
    svgBlueFill: '#EFF6FF',
    svgBlueStroke: '#2563EB',
    svgBlueText: '#1E40AF',
    svgEmeraldFill: '#ECFDF5',
    svgEmeraldStroke: '#059669',
    svgEmeraldText: '#065F46',
    svgAmberFill: '#FEF3C7',
    svgAmberStroke: '#D97706',
    svgRedFill: '#FEE2E2',
    svgRedStroke: '#DC2626',
    svgRedText: '#7F1D1D',
  };
}

export function readStoredPreferredNightVariant(): NightThemeVariant {
  if (typeof window === 'undefined') return 'dark';
  try {
    const raw = window.localStorage.getItem(PREFERRED_NIGHT_LS_KEY);
    return raw === 'eyecare' ? 'eyecare' : 'dark';
  } catch {
    return 'dark';
  }
}

export function savePreferredNightVariant(variant: NightThemeVariant): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFERRED_NIGHT_LS_KEY, variant);
  } catch {
    // Ignore storage errors
  }
}

export function applyDocumentTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const normalized = normalizeThemeMode(mode);
  const root = document.documentElement;
  const isNight = isNightThemeMode(normalized);

  root.setAttribute('data-theme', normalized);
  root.classList.toggle('dark', isNight);
  root.classList.toggle('eyecare', normalized === 'eyecare');
  root.style.colorScheme = isNight ? 'dark' : 'light';

  if (isNight) {
    savePreferredNightVariant(normalized as NightThemeVariant);
  }
  try {
    window.localStorage.setItem(THEME_PREF_LS_KEY, normalized);
  } catch {
    // Ignore storage errors
  }
}

export function readCurrentDocumentTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'eyecare' || attr === 'light') {
      return attr;
    }
  }
  if (typeof window !== 'undefined') {
    try {
      return normalizeThemeMode(window.localStorage.getItem(THEME_PREF_LS_KEY));
    } catch {
      return 'light';
    }
  }
  return 'light';
}

export function useDocumentThemeMode(): ThemeMode {
  const [mode, setMode] = useState<ThemeMode>(() => readCurrentDocumentTheme());

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    setMode(readCurrentDocumentTheme());
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setMode(readCurrentDocumentTheme());
    });
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });
    return () => observer.disconnect();
  }, []);

  return mode;
}
