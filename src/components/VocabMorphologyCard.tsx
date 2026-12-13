import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Gamepad2,
  Lightbulb,
  Puzzle,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { VocabularyWord } from '../types/learning';
import {
  analyzeVocabularyMorphology,
  resolveMorphemeSpeechTarget,
  type MnemonicVisualMotif,
  type MorphemeRole,
  type MorphemeSegment,
} from '../utils/vocabMorphology';
import { speakMorphemeSegment } from '../utils/audioSpeech';

interface VocabMorphologyCardProps {
  word: VocabularyWord;
  variant?: 'detail' | 'compact';
  ttsRate?: number;
  animationsEnabled?: boolean;
  onPracticeMorphology?: () => void;
  onPlayMiniGame?: () => void;
}

const MORPHOLOGY_PARTICLE_SPECS = [
  { slot: 9, tone: 'bg-indigo-500', shape: 'w-2 h-2 rounded-full' },
  { slot: 10, tone: 'border-blue-500', shape: 'w-3 h-3 rounded-full border-2 bg-transparent' },
  { slot: 11, tone: 'bg-emerald-500', shape: 'w-2.5 h-2.5 rotate-45 rounded-[2px]' },
  { slot: 13, tone: 'bg-amber-500', shape: 'w-3 h-1 rounded-full' },
  { slot: 14, tone: 'border-indigo-500', shape: 'w-3 h-3 rounded-full border-2 bg-transparent' },
  { slot: 15, tone: 'bg-blue-500', shape: 'w-2 h-2 rounded-full' },
  { slot: 1, tone: 'bg-emerald-500', shape: 'w-3 h-1 rounded-full' },
  { slot: 3, tone: 'bg-indigo-500', shape: 'w-2.5 h-2.5 rotate-45 rounded-[2px]' },
  { slot: 5, tone: 'bg-amber-500', shape: 'w-2 h-2 rounded-full' },
  { slot: 7, tone: 'border-emerald-500', shape: 'w-3 h-3 rounded-full border-2 bg-transparent' },
] as const;

const ExpandParticleBurst: React.FC<{ burstKey: number; enabled: boolean }> = ({
  burstKey,
  enabled,
}) => {
  if (!enabled || burstKey <= 0) return null;
  return (
    <div
      key={burstKey}
      data-testid="morphology-expand-particles"
      data-burst-key={burstKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden z-20"
    >
      {MORPHOLOGY_PARTICLE_SPECS.map((spec, idx) => (
        <span
          key={`${burstKey}-${idx}`}
          data-testid="morphology-expand-particle-item"
          className={`morphology-particle-piece combo-slot-${spec.slot} ${spec.shape} ${spec.tone}`}
        />
      ))}
    </div>
  );
};

const ROLE_CHIP_STYLES: Record<
  MorphemeRole,
  { base: string; active: string; tag: string; letterActive: string; speakIdle: string; speakActive: string }
> = {
  prefix: {
    base: 'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100 hover:border-indigo-300',
    active: 'bg-indigo-600 border-indigo-600 text-white shadow-sm ring-2 ring-indigo-300/60',
    tag: 'text-indigo-600',
    letterActive: 'bg-indigo-100 text-indigo-800 border-indigo-400',
    speakIdle: 'text-indigo-600 hover:bg-indigo-200/70 border-indigo-200/80',
    speakActive: 'text-white/95 hover:bg-indigo-500 border-indigo-400/70',
  },
  root: {
    base: 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100 hover:border-blue-300',
    active: 'bg-blue-600 border-blue-600 text-white shadow-sm ring-2 ring-blue-300/60',
    tag: 'text-blue-600',
    letterActive: 'bg-blue-100 text-blue-800 border-blue-400',
    speakIdle: 'text-blue-600 hover:bg-blue-200/70 border-blue-200/80',
    speakActive: 'text-white/95 hover:bg-blue-500 border-blue-400/70',
  },
  suffix: {
    base: 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-300',
    active: 'bg-emerald-600 border-emerald-600 text-white shadow-sm ring-2 ring-emerald-300/60',
    tag: 'text-emerald-600',
    letterActive: 'bg-emerald-100 text-emerald-800 border-emerald-400',
    speakIdle: 'text-emerald-700 hover:bg-emerald-200/70 border-emerald-200/80',
    speakActive: 'text-white/95 hover:bg-emerald-500 border-emerald-400/70',
  },
  stem: {
    base: 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100 hover:border-slate-300',
    active: 'bg-slate-800 border-slate-800 text-white shadow-sm ring-2 ring-slate-300/60',
    tag: 'text-slate-600',
    letterActive: 'bg-slate-200 text-slate-900 border-slate-400',
    speakIdle: 'text-slate-600 hover:bg-slate-200/70 border-slate-200',
    speakActive: 'text-white/95 hover:bg-slate-700 border-slate-600',
  },
};

function stripAffixMarkers(part: string): string {
  return part.replace(/^-+|-+$/g, '').replace(/[()]/g, '');
}

const MnemonicMotifSvg: React.FC<{
  motif: MnemonicVisualMotif;
  headword: string;
  activeIndex: number;
  segmentCount: number;
  activeRole: MorphemeRole;
  activePart: string;
  compact?: boolean;
  cardHovered?: boolean;
}> = ({
  motif,
  headword,
  activeIndex,
  segmentCount,
  activeRole,
  activePart,
  compact = false,
  cardHovered = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const blueMarkerId = `morph-arrow-blue-${uid}`;
  const amberMarkerId = `morph-arrow-amber-${uid}`;
  const shortLabel = headword.length > 10 ? `${headword.slice(0, 9)}…` : headword;
  const sizeClass = compact ? 'w-28 h-18' : 'w-44 h-28';

  const isFirstFocused = activeIndex === 0;
  const isLastFocused = segmentCount > 1 && activeIndex === segmentCount - 1;
  const isCoreFocused = activeRole === 'root' || (!isFirstFocused && !isLastFocused);

  return (
    <svg
      viewBox="0 0 176 108"
      role="img"
      aria-label={`${headword} 联想记忆图解，当前高亮 ${activePart}`}
      data-testid={compact ? 'flashcard-morphology-svg' : 'morphology-visual-diagram'}
      data-active-part={activePart}
      className={`${sizeClass} shrink-0 rounded-lg border bg-white text-slate-600 transition-all duration-200 ${
        cardHovered
          ? 'border-indigo-300 shadow-sm scale-[1.02]'
          : 'border-slate-200'
      }`}
    >
      <defs>
        <marker
          id={blueMarkerId}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#2563eb" />
        </marker>
        <marker
          id={amberMarkerId}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#d97706" />
        </marker>
      </defs>

      {motif === 'negation_flip' && (
        <g>
          <g style={{ opacity: isFirstFocused ? 1 : 0.52, transition: 'opacity 200ms ease' }}>
            <rect
              x="16"
              y="26"
              width="48"
              height="34"
              rx="8"
              fill="#fef3c7"
              stroke="#d97706"
              strokeWidth={isFirstFocused ? 2.4 : 1.4}
            />
            <text x="40" y="47" textAnchor="middle" fontSize="12" fontWeight="700" fill="#b45309">
              反 / 否定
            </text>
          </g>
          <path
            d="M 68 36 C 82 22, 94 22, 108 36"
            fill="none"
            stroke="#d97706"
            strokeWidth="2.1"
            markerEnd={`url(#${amberMarkerId})`}
          />
          <path
            d="M 108 52 C 94 66, 82 66, 68 52"
            fill="none"
            stroke="#d97706"
            strokeWidth="1.6"
            strokeDasharray="3 2"
          />
          <g style={{ opacity: isFirstFocused ? 0.55 : 1, transition: 'opacity 200ms ease' }}>
            <rect
              x="112"
              y="26"
              width="48"
              height="34"
              rx="8"
              fill="#eff6ff"
              stroke="#2563eb"
              strokeWidth={!isFirstFocused ? 2.4 : 1.4}
            />
            <text x="136" y="47" textAnchor="middle" fontSize="12" fontWeight="700" fill="#1d4ed8">
              原词 / +
            </text>
          </g>
          <text x="88" y="92" textAnchor="middle" fontSize="10" fill="currentColor">
            高亮 {activePart} · {shortLabel}
          </text>
        </g>
      )}

      {motif === 'repeat_cycle' && (
        <g>
          <circle
            cx="88"
            cy="46"
            r="26"
            fill="none"
            stroke="#bfdbfe"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
          <path
            d="M 68 27 A 26 26 0 0 1 112 40"
            fill="none"
            stroke="#2563eb"
            strokeWidth={isFirstFocused ? 3 : 2}
            style={{ opacity: isFirstFocused ? 1 : 0.5, transition: 'opacity 200ms ease' }}
            markerEnd={`url(#${blueMarkerId})`}
          />
          <path
            d="M 108 64 A 26 26 0 0 1 64 51"
            fill="none"
            stroke="#059669"
            strokeWidth={isLastFocused ? 3 : 2}
            style={{ opacity: isLastFocused ? 1 : 0.65, transition: 'opacity 200ms ease' }}
            markerEnd={`url(#${blueMarkerId})`}
          />
          <circle
            cx="88"
            cy="46"
            r="12"
            fill="#eff6ff"
            stroke="#2563eb"
            strokeWidth={isCoreFocused ? 2.4 : 1.4}
          />
          <text x="88" y="50" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1d4ed8">
            {activePart.slice(0, 4)}
          </text>
          <text x="88" y="92" textAnchor="middle" fontSize="10" fill="currentColor">
            循环强化 · {activePart}
          </text>
        </g>
      )}

      {motif === 'inward_focus' && (
        <g>
          <circle
            cx="88"
            cy="45"
            r="30"
            fill="#eef2ff"
            stroke="#6366f1"
            strokeWidth={isFirstFocused ? 2.5 : 1.3}
            strokeDasharray="4 2"
            style={{ opacity: isFirstFocused ? 1 : 0.55, transition: 'opacity 200ms ease' }}
          />
          <circle
            cx="88"
            cy="45"
            r="17"
            fill="#dbeafe"
            stroke="#2563eb"
            strokeWidth={isCoreFocused ? 2.6 : 1.5}
            style={{ opacity: isCoreFocused ? 1 : 0.65, transition: 'opacity 200ms ease' }}
          />
          <line
            x1="22"
            y1="45"
            x2="64"
            y2="45"
            stroke="#2563eb"
            strokeWidth={isFirstFocused || isLastFocused ? 2.4 : 1.8}
            markerEnd={`url(#${blueMarkerId})`}
          />
          <line
            x1="154"
            y1="45"
            x2="112"
            y2="45"
            stroke="#059669"
            strokeWidth={isLastFocused ? 2.6 : 1.8}
            markerEnd={`url(#${blueMarkerId})`}
          />
          <text x="88" y="49" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#1e40af">
            {stripAffixMarkers(activePart).slice(0, 6)}
          </text>
          <text x="88" y="92" textAnchor="middle" fontSize="10" fill="currentColor">
            聚焦 {activePart} · {shortLabel}
          </text>
        </g>
      )}

      {motif === 'outward_spread' && (
        <g>
          <circle
            cx="42"
            cy="56"
            r="14"
            fill="#eef2ff"
            stroke="#4f46e5"
            strokeWidth={isFirstFocused ? 2.6 : 1.5}
            style={{ opacity: isFirstFocused ? 1 : 0.55, transition: 'opacity 200ms ease' }}
          />
          <text x="42" y="60" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#4338ca">
            起点
          </text>
          <path
            d="M 57 50 Q 94 46 132 24"
            fill="none"
            stroke="#2563eb"
            strokeWidth={isCoreFocused ? 2.8 : 2}
            markerEnd={`url(#${blueMarkerId})`}
          />
          <path
            d="M 58 56 L 136 56"
            fill="none"
            stroke="#10b981"
            strokeWidth={isLastFocused ? 2.5 : 1.7}
            strokeDasharray="3 2"
            markerEnd={`url(#${blueMarkerId})`}
          />
          <circle
            cx="142"
            cy="22"
            r="9"
            fill="#ecfdf5"
            stroke="#10b981"
            strokeWidth={isLastFocused ? 2.5 : 1.5}
          />
          <text x="88" y="92" textAnchor="middle" fontSize="10" fill="currentColor">
            延展推进 · {activePart}
          </text>
        </g>
      )}

      {motif === 'connect_bridge' && (
        <g>
          <g style={{ opacity: isFirstFocused ? 1 : 0.52, transition: 'opacity 200ms ease' }}>
            <circle
              cx="38"
              cy="48"
              r="16"
              fill="#eef2ff"
              stroke="#4f46e5"
              strokeWidth={isFirstFocused ? 2.6 : 1.5}
            />
            <text x="38" y="52" textAnchor="middle" fontSize="10" fontWeight="700" fill="#4338ca">
              前段
            </text>
          </g>
          <path
            d="M 55 39 Q 88 12 121 39"
            fill="none"
            stroke="#2563eb"
            strokeWidth={isCoreFocused ? 2.8 : 2}
            markerEnd={`url(#${blueMarkerId})`}
          />
          <path
            d="M 121 57 Q 88 74 55 57"
            fill="none"
            stroke="#6366f1"
            strokeWidth="1.7"
            strokeDasharray="3 2"
          />
          <g style={{ opacity: isLastFocused || isCoreFocused ? 1 : 0.55, transition: 'opacity 200ms ease' }}>
            <circle
              cx="138"
              cy="48"
              r="16"
              fill="#ecfdf5"
              stroke="#059669"
              strokeWidth={isLastFocused ? 2.6 : 1.5}
            />
            <text x="138" y="52" textAnchor="middle" fontSize="10" fontWeight="700" fill="#047857">
              词核
            </text>
          </g>
          <text x="88" y="92" textAnchor="middle" fontSize="10" fill="currentColor">
            双向连接 · {activePart}
          </text>
        </g>
      )}

      {motif === 'combine_parts' && (
        <g>
          <g style={{ opacity: isFirstFocused ? 1 : 0.5, transition: 'opacity 200ms ease' }}>
            <rect
              x="18"
              y="26"
              width="48"
              height="30"
              rx="6"
              fill="#eef2ff"
              stroke="#4f46e5"
              strokeWidth={isFirstFocused ? 2.6 : 1.5}
            />
            <text x="42" y="45" textAnchor="middle" fontSize="10" fontWeight="700" fill="#4338ca">
              词素 1
            </text>
          </g>
          <text x="74" y="45" textAnchor="middle" fontSize="12" fontWeight="700" fill="#64748b">
            +
          </text>
          <g style={{ opacity: !isFirstFocused ? 1 : 0.5, transition: 'opacity 200ms ease' }}>
            <rect
              x="82"
              y="26"
              width="48"
              height="30"
              rx="6"
              fill="#ecfdf5"
              stroke="#059669"
              strokeWidth={!isFirstFocused ? 2.6 : 1.5}
            />
            <text x="106" y="45" textAnchor="middle" fontSize="10" fontWeight="700" fill="#047857">
              词素 2
            </text>
          </g>
          <path d="M 134 41 L 156 41" stroke="#2563eb" strokeWidth="2.2" markerEnd={`url(#${blueMarkerId})`} />
          <text x="88" y="92" textAnchor="middle" fontSize="10" fill="currentColor">
            拼合焦点 · {activePart}
          </text>
        </g>
      )}

      {motif === 'build_action' && (
        <g>
          <rect
            x="28"
            y="52"
            width="30"
            height="18"
            rx="4"
            fill="#eef2ff"
            stroke="#4f46e5"
            strokeWidth={isFirstFocused ? 2.4 : 1.3}
            style={{ opacity: isFirstFocused ? 1 : 0.5, transition: 'opacity 200ms ease' }}
          />
          <rect
            x="70"
            y="38"
            width="34"
            height="32"
            rx="4"
            fill="#eff6ff"
            stroke="#2563eb"
            strokeWidth={isCoreFocused ? 2.5 : 1.4}
            style={{ opacity: isCoreFocused ? 1 : 0.5, transition: 'opacity 200ms ease' }}
          />
          <rect
            x="116"
            y="22"
            width="32"
            height="48"
            rx="4"
            fill="#ecfdf5"
            stroke="#059669"
            strokeWidth={isLastFocused ? 2.5 : 1.4}
            style={{ opacity: isLastFocused ? 1 : 0.5, transition: 'opacity 200ms ease' }}
          />
          <path
            d="M 42 42 Q 84 12 124 19"
            fill="none"
            stroke="#2563eb"
            strokeWidth="1.9"
            strokeDasharray="3 2"
            markerEnd={`url(#${blueMarkerId})`}
          />
          <text x="88" y="92" textAnchor="middle" fontSize="10" fill="currentColor">
            层级派生 · {activePart}
          </text>
        </g>
      )}

      {motif === 'sound_wave' && (
        <g>
          <rect
            x="28"
            y="36"
            width="13"
            height="24"
            rx="4"
            fill="#2563eb"
            style={{ opacity: activeIndex === 0 ? 1 : 0.42, transition: 'opacity 200ms ease' }}
          />
          <rect
            x="47"
            y="23"
            width="13"
            height="37"
            rx="4"
            fill="#4f46e5"
            style={{
              opacity: activeIndex === 1 || segmentCount === 1 ? 1 : 0.42,
              transition: 'opacity 200ms ease',
            }}
          />
          <rect
            x="66"
            y="29"
            width="13"
            height="31"
            rx="4"
            fill="#059669"
            style={{ opacity: isLastFocused ? 1 : 0.42, transition: 'opacity 200ms ease' }}
          />
          <path d="M 96 31 Q 110 47 96 63" fill="none" stroke="#2563eb" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M 111 23 Q 128 47 111 71" fill="none" stroke="#6366f1" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M 126 16 Q 146 47 126 78" fill="none" stroke="#10b981" strokeWidth="1.8" strokeLinecap="round" opacity="0.72" />
          <text x="88" y="94" textAnchor="middle" fontSize="10" fill="currentColor">
            音韵节点 · {activePart}
          </text>
        </g>
      )}
    </svg>
  );
};

export const VocabMorphologyCard: React.FC<VocabMorphologyCardProps> = ({
  word,
  variant = 'detail',
  ttsRate = 0.95,
  animationsEnabled = true,
  onPracticeMorphology,
  onPlayMiniGame,
}) => {
  const analysis = useMemo(() => analyzeVocabularyMorphology(word), [word]);
  const [selectedSegIdx, setSelectedSegIdx] = useState(0);
  const [hoveredSegIdx, setHoveredSegIdx] = useState<number | null>(null);
  const [speakingSegIdx, setSpeakingSegIdx] = useState<number | null>(null);
  const [compactExpanded, setCompactExpanded] = useState(true);
  const [detailExpanded, setDetailExpanded] = useState(true);
  const [isCardHovered, setIsCardHovered] = useState(false);
  const [expandBurstKey, setExpandBurstKey] = useState(0);

  const speakTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSelectedSegIdx(0);
    setHoveredSegIdx(null);
    setSpeakingSegIdx(null);
    setExpandBurstKey(0);
  }, [word.id]);

  useEffect(() => {
    return () => {
      if (speakTimerRef.current !== null) {
        window.clearTimeout(speakTimerRef.current);
      }
    };
  }, []);

  const previewIdx = hoveredSegIdx ?? selectedSegIdx;
  const activeSeg = analysis.segments[previewIdx] ?? analysis.segments[0];
  const activeSpeechMeta = activeSeg
    ? resolveMorphemeSpeechTarget(activeSeg.part, activeSeg.role)
    : null;

  const triggerBurst = () => {
    if (animationsEnabled) {
      setExpandBurstKey((prev) => prev + 1);
    }
  };

  const handleToggleDetail = () => {
    setDetailExpanded((prev) => {
      const next = !prev;
      if (next) triggerBurst();
      return next;
    });
  };

  const handleToggleCompact = () => {
    setCompactExpanded((prev) => {
      const next = !prev;
      if (next) triggerBurst();
      return next;
    });
  };

  const handleSelectSegment = (idx: number) => {
    setSelectedSegIdx(idx);
    triggerBurst();
  };

  const handleSpeakSegment = (seg: MorphemeSegment, idx: number) => {
    setSelectedSegIdx(idx);
    setSpeakingSegIdx(idx);
    if (speakTimerRef.current !== null) {
      window.clearTimeout(speakTimerRef.current);
    }
    speakTimerRef.current = window.setTimeout(() => {
      setSpeakingSegIdx(null);
    }, 850);

    speakMorphemeSegment(seg.part, seg.role, ttsRate, {
      onEnd: () => setSpeakingSegIdx(null),
      onError: () => setSpeakingSegIdx(null),
    });
  };

  const handleSegmentKeyDown = (event: React.KeyboardEvent, idx: number) => {
    if (analysis.segments.length <= 1) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSelectedSegIdx((idx + 1) % analysis.segments.length);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSelectedSegIdx((idx - 1 + analysis.segments.length) % analysis.segments.length);
    }
  };

  if (variant === 'compact') {
    return (
      <div
        key={word.id}
        data-testid="flashcard-morphology-panel"
        data-hovered={isCardHovered ? 'true' : 'false'}
        onMouseEnter={() => setIsCardHovered(true)}
        onMouseLeave={() => setIsCardHovered(false)}
        className={`relative overflow-hidden morphology-enter morphology-card-surface bg-slate-50 border rounded-xl p-3 text-left space-y-2.5 ${
          isCardHovered
            ? 'border-indigo-300 shadow-md ring-1 ring-indigo-300/50'
            : 'border-slate-200'
        }`}
      >
        <div
          aria-hidden="true"
          className="morphology-hover-sheen bg-gradient-to-r from-indigo-500 via-blue-500 to-emerald-500"
        />
        <ExpandParticleBurst burstKey={expandBurstKey} enabled={animationsEnabled} />

        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 min-w-0">
            <Puzzle
              className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                isCardHovered ? 'text-indigo-600 scale-110' : 'text-indigo-600'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">词根词缀与记忆图解</span>
            <span className="text-[11px] font-normal text-slate-400 shrink-0">
              · {analysis.strategyLabel}
            </span>
          </div>
          <button
            type="button"
            aria-expanded={compactExpanded}
            data-testid="flashcard-morphology-toggle"
            onClick={handleToggleCompact}
            className="text-[11px] font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-0.5 shrink-0 transition-colors"
          >
            <span>{compactExpanded ? '收起图解' : '展开图解'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                compactExpanded ? 'rotate-180' : 'rotate-0'
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Interactive prefix / root / suffix blocks with dedicated per-morpheme audio buttons */}
        <div className="relative z-10 flex flex-wrap items-center gap-1.5">
          {analysis.segments.map((seg, idx) => {
            const style = ROLE_CHIP_STYLES[seg.role];
            const isSelected = idx === previewIdx;
            const isSpeaking = speakingSegIdx === idx;
            return (
              <React.Fragment key={`${seg.part}-${idx}`}>
                {idx > 0 && (
                  <span className="text-xs font-bold text-slate-400" aria-hidden="true">
                    +
                  </span>
                )}
                <div
                  className={`inline-flex items-stretch rounded-lg border overflow-hidden transition-all duration-150 ${
                    isSelected ? `${style.active} scale-[1.03]` : style.base
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`flashcard-morphology-seg-${idx}`}
                    onClick={() => handleSelectSegment(idx)}
                    onMouseEnter={() => setHoveredSegIdx(idx)}
                    onMouseLeave={() => setHoveredSegIdx(null)}
                    onKeyDown={(e) => handleSegmentKeyDown(e, idx)}
                    aria-pressed={idx === selectedSegIdx}
                    className="px-2 py-1 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <span className="font-mono font-semibold">{seg.part}</span>
                    <span className={`text-[10px] ${isSelected ? 'opacity-90' : 'opacity-75'}`}>
                      {seg.roleLabel}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid={`flashcard-morphology-speak-seg-${idx}`}
                    aria-label={`朗读${seg.roleLabel} ${seg.part}`}
                    title={`点击听 ${seg.part} 发音`}
                    onClick={() => handleSpeakSegment(seg, idx)}
                    className={`px-1.5 border-l flex items-center justify-center transition-colors ${
                      isSelected ? style.speakActive : style.speakIdle
                    }`}
                  >
                    <Volume2
                      className={`w-3 h-3 ${isSpeaking ? 'animate-pulse scale-110' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </React.Fragment>
            );
          })}
        </div>

        {activeSeg && (
          <div
            key={`${word.id}-compact-seg-${previewIdx}`}
            data-testid="flashcard-morphology-inspector"
            className={`relative z-10 morphology-highlight-pop text-[11px] text-slate-600 bg-white border rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 transition-colors ${
              isCardHovered ? 'border-indigo-200' : 'border-slate-200'
            }`}
          >
            <span className="min-w-0">
              <strong className="font-mono text-slate-900 mr-1">{activeSeg.part}</strong>
              {activeSpeechMeta?.ipaHint && (
                <span className="font-mono text-[10px] text-slate-400 mr-1">
                  {activeSpeechMeta.ipaHint}
                </span>
              )}
              <span>（{activeSeg.roleLabel}）：{activeSeg.meaningZh}</span>
            </span>
            <button
              type="button"
              data-testid="flashcard-morphology-inspector-speak"
              onClick={() => handleSpeakSegment(activeSeg, previewIdx)}
              aria-label={`朗读当前词素 ${activeSeg.part}`}
              className="text-[10px] text-blue-700 hover:text-blue-800 font-medium inline-flex items-center gap-0.5 shrink-0 px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 border border-blue-200/80 transition-colors"
            >
              <Volume2 className="w-3 h-3" aria-hidden="true" />
              <span>听发音</span>
            </button>
          </div>
        )}

        {/* Smooth CSS grid accordion disclosure */}
        <div
          className="relative z-10 morphology-disclosure"
          data-testid="flashcard-morphology-disclosure"
          data-open={compactExpanded ? 'true' : 'false'}
          aria-hidden={!compactExpanded}
        >
          <div className="morphology-disclosure-inner">
            <div className="morphology-disclosure-body pt-2 border-t border-slate-200/80 flex items-start gap-2.5">
              <MnemonicMotifSvg
                motif={analysis.visualMotif}
                headword={analysis.headword}
                activeIndex={previewIdx}
                segmentCount={analysis.segments.length}
                activeRole={activeSeg?.role ?? 'root'}
                activePart={activeSeg?.part ?? analysis.headword}
                compact
                cardHovered={isCardHovered}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-[11px] font-mono text-blue-700 leading-snug">
                  {analysis.mnemonicEquation}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{analysis.mnemonicHook}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      key={word.id}
      data-testid="vocab-morphology-card"
      data-hovered={isCardHovered ? 'true' : 'false'}
      onMouseEnter={() => setIsCardHovered(true)}
      onMouseLeave={() => setIsCardHovered(false)}
      aria-label="词根词缀拆解与联想记忆图解"
      className={`relative overflow-hidden morphology-enter morphology-card-surface bg-slate-50 border rounded-xl p-4 sm:p-5 space-y-4 ${
        isCardHovered
          ? 'border-indigo-300 shadow-md ring-1 ring-indigo-300/50'
          : 'border-slate-200'
      }`}
    >
      <div
        aria-hidden="true"
        className="morphology-hover-sheen bg-gradient-to-r from-indigo-500 via-blue-500 to-emerald-500"
      />
      <ExpandParticleBurst burstKey={expandBurstKey} enabled={animationsEnabled} />

      {/* Header with smooth expand/collapse button */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Puzzle
            className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
              isCardHovered ? 'text-indigo-600 scale-110' : 'text-indigo-600'
            }`}
            aria-hidden="true"
          />
          <span>词根词缀拆解与联想记忆图解</span>
          <span className="text-xs font-normal text-slate-500">· {analysis.strategyLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <span
            className={`text-[11px] hidden sm:inline transition-colors duration-200 ${
              isCardHovered ? 'text-indigo-600 font-medium' : 'text-slate-400'
            }`}
          >
            {isCardHovered ? '已激活悬浮联动高亮' : '悬停或点击词块联动高亮 · 可单听发音'}
          </span>

          {onPlayMiniGame && (
            <button
              type="button"
              data-testid="morphology-start-game-btn"
              onClick={onPlayMiniGame}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors"
            >
              <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>限时拼词挑战</span>
            </button>
          )}

          {onPracticeMorphology && (
            <button
              type="button"
              data-testid="morphology-start-quiz-btn"
              onClick={onPracticeMorphology}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors"
            >
              <span>词根专项测验</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            aria-expanded={detailExpanded}
            data-testid="detail-morphology-toggle"
            onClick={handleToggleDetail}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-blue-50 transition-colors"
          >
            <span>{detailExpanded ? '收起图解' : '展开图解'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                detailExpanded ? 'rotate-180' : 'rotate-0'
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Interactive Joined Word Letter-Span Highlight Strip */}
      <div
        data-testid="morphology-word-highlight-strip"
        className={`relative z-10 bg-white border rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 transition-colors ${
          isCardHovered ? 'border-indigo-200 shadow-xs' : 'border-slate-200'
        }`}
      >
        <div className="flex items-center flex-wrap gap-1 font-mono text-base sm:text-lg font-bold tracking-wide">
          {analysis.segments.map((seg, idx) => {
            const isHighlighted = idx === previewIdx;
            const style = ROLE_CHIP_STYLES[seg.role];
            return (
              <React.Fragment key={`letter-${seg.part}-${idx}`}>
                {idx > 0 && (
                  <span className="text-xs text-slate-300 font-normal mx-0.5" aria-hidden="true">
                    ·
                  </span>
                )}
                <span
                  data-testid={`morphology-word-span-${idx}`}
                  data-highlighted={isHighlighted ? 'true' : 'false'}
                  className={`px-1.5 py-0.5 rounded border transition-all duration-200 ${
                    isHighlighted
                      ? `${style.letterActive} -translate-y-0.5 scale-[1.04] shadow-xs`
                      : 'border-transparent text-slate-500 opacity-70'
                  }`}
                >
                  {stripAffixMarkers(seg.part)}
                </span>
              </React.Fragment>
            );
          })}
        </div>

        {activeSeg && (
          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700">
            <Sparkles
              className={`w-3 h-3 shrink-0 transition-transform duration-200 ${
                isCardHovered ? 'scale-110' : ''
              }`}
              aria-hidden="true"
            />
            <span>
              高亮：{activeSeg.part}（{activeSeg.roleLabel}）
            </span>
          </div>
        )}
      </div>

      {/* Morpheme Blocks Flow with Dedicated Individual Audio Buttons */}
      <div className="relative z-10 flex flex-wrap items-center gap-2">
        {analysis.segments.map((seg, idx) => {
          const style = ROLE_CHIP_STYLES[seg.role];
          const isHighlighted = idx === previewIdx;
          const isSpeaking = speakingSegIdx === idx;
          const speechMeta = resolveMorphemeSpeechTarget(seg.part, seg.role);
          return (
            <React.Fragment key={`${seg.part}-${idx}`}>
              {idx > 0 && (
                <span className="text-sm font-bold text-slate-400 select-none" aria-hidden="true">
                  +
                </span>
              )}
              <div
                className={`inline-flex items-stretch rounded-lg border overflow-hidden transition-all duration-150 ${
                  isHighlighted ? `${style.active} -translate-y-0.5` : style.base
                }`}
              >
                <button
                  type="button"
                  data-testid={`morphology-segment-${idx}`}
                  aria-pressed={idx === selectedSegIdx}
                  onClick={() => handleSelectSegment(idx)}
                  onMouseEnter={() => setHoveredSegIdx(idx)}
                  onMouseLeave={() => setHoveredSegIdx(null)}
                  onKeyDown={(e) => handleSegmentKeyDown(e, idx)}
                  className="px-3 py-2 text-left"
                >
                  <div className="text-[10px] font-medium opacity-80 flex items-center gap-1.5">
                    <span>{seg.roleLabel}</span>
                    {speechMeta.ipaHint && (
                      <span className="font-mono opacity-80">{speechMeta.ipaHint}</span>
                    )}
                  </div>
                  <div className="font-mono text-sm font-bold leading-tight mt-0.5">{seg.part}</div>
                </button>
                <button
                  type="button"
                  data-testid={`morphology-speak-seg-${idx}`}
                  aria-label={`朗读${seg.roleLabel} ${seg.part}`}
                  title={`听 ${seg.part} 发音`}
                  onClick={() => handleSpeakSegment(seg, idx)}
                  className={`px-2.5 border-l flex items-center justify-center transition-colors ${
                    isHighlighted ? style.speakActive : style.speakIdle
                  }`}
                >
                  <Volume2
                    className={`w-3.5 h-3.5 ${isSpeaking ? 'animate-pulse scale-110' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </React.Fragment>
          );
        })}

        <span className="text-sm font-bold text-slate-400 select-none" aria-hidden="true">
          →
        </span>

        <div className="px-3 py-2 rounded-lg border border-slate-200 bg-white">
          <div className="text-[10px] font-medium text-slate-400">词义合成</div>
          <div className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5">
            {word.meaningZh.split(/[；;]/)[0]}
          </div>
        </div>
      </div>

      {/* Active Morpheme Inspector with highlight pop transition + dedicated speak button */}
      {activeSeg && (
        <div
          key={`${word.id}-detail-seg-${previewIdx}`}
          data-testid="morphology-segment-inspector"
          className={`relative z-10 morphology-highlight-pop bg-white border rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
            isCardHovered ? 'border-indigo-300' : 'border-blue-200/80'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 text-slate-700">
            <span>
              <span className={`font-semibold mr-1.5 ${ROLE_CHIP_STYLES[activeSeg.role].tag}`}>
                [{activeSeg.roleLabel}]
              </span>
              <strong className="font-mono text-slate-900 mr-1.5">{activeSeg.part}</strong>
              {activeSpeechMeta?.ipaHint && (
                <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                  {activeSpeechMeta.ipaHint}
                </span>
              )}
              <span>含义：{activeSeg.meaningZh}</span>
            </span>
            <button
              type="button"
              data-testid="morphology-inspector-speak-btn"
              onClick={() => handleSpeakSegment(activeSeg, previewIdx)}
              aria-label={`播放 ${activeSeg.part} 独立读音`}
              className="px-2 py-0.5 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium inline-flex items-center gap-1 transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>听该词素读音</span>
            </button>
          </div>
          {activeSeg.peerExamples.length > 0 && (
            <div className="text-slate-500">
              <span>同类派生关联：</span>
              <span className="font-mono text-slate-700">
                {activeSeg.peerExamples.join(' · ')}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Smooth Accordion Visual Diagram + Mnemonic Story Split */}
      <div
        className="relative z-10 morphology-disclosure"
        data-testid="detail-morphology-disclosure"
        data-open={detailExpanded ? 'true' : 'false'}
        aria-hidden={!detailExpanded}
      >
        <div className="morphology-disclosure-inner">
          <div className="morphology-disclosure-body flex flex-col sm:flex-row items-start gap-4 pt-1">
            <MnemonicMotifSvg
              motif={analysis.visualMotif}
              headword={analysis.headword}
              activeIndex={previewIdx}
              segmentCount={analysis.segments.length}
              activeRole={activeSeg?.role ?? 'root'}
              activePart={activeSeg?.part ?? analysis.headword}
              cardHovered={isCardHovered}
            />

            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                <span>{analysis.visualSceneTitle}</span>
              </div>

              <div
                data-testid="morphology-equation"
                className="text-xs font-mono text-blue-700 bg-white border border-slate-200 rounded-lg px-3 py-1.5"
              >
                {analysis.mnemonicEquation}
              </div>

              <p
                data-testid="morphology-mnemonic-hook"
                className="text-xs sm:text-sm text-slate-700 leading-relaxed"
              >
                {analysis.mnemonicHook}
              </p>

              {analysis.soundCue && (
                <div className="text-[11px] text-slate-500">读音辅助：{analysis.soundCue}</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
