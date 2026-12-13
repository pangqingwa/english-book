import React, { useEffect, useRef, useState } from 'react';
import { Activity, Mic, Radio, Volume2 } from 'lucide-react';

export type RoleplayWaveformMode =
  | 'idle'
  | 'recording'
  | 'streaming'
  | 'ai-speaking'
  | 'live-connecting'
  | 'live-active';

export interface RoleplayVoiceWaveformProps {
  mode: RoleplayWaveformMode;
  inputAnalyser?: AnalyserNode | null;
  outputAnalyser?: AnalyserNode | null;
  fallbackLevel?: number;
  recordingSec?: number;
  statusText?: string;
}

function formatSecClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getThemePalette(): {
  isDark: boolean;
  baselineColor: string;
  barIdleColor: string;
  studentPrimary: string;
  studentSecondary: string;
  aiPrimary: string;
  aiSecondary: string;
  streamPrimary: string;
  streamSecondary: string;
} {
  const theme =
    typeof document !== 'undefined'
      ? document.documentElement.getAttribute('data-theme')
      : 'light';
  const isDark = theme === 'dark' || theme === 'eyecare';
  return {
    isDark,
    baselineColor: isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(148, 163, 184, 0.35)',
    barIdleColor: isDark ? 'rgba(148, 163, 184, 0.32)' : 'rgba(100, 116, 139, 0.28)',
    studentPrimary: isDark ? '#60a5fa' : '#2563eb',
    studentSecondary: isDark ? 'rgba(96, 165, 250, 0.32)' : 'rgba(37, 99, 235, 0.22)',
    aiPrimary: isDark ? '#34d399' : '#059669',
    aiSecondary: isDark ? 'rgba(52, 211, 153, 0.32)' : 'rgba(5, 150, 105, 0.22)',
    streamPrimary: isDark ? '#818cf8' : '#4f46e5',
    streamSecondary: isDark ? 'rgba(129, 140, 248, 0.32)' : 'rgba(79, 70, 229, 0.22)',
  };
}

export const RoleplayVoiceWaveform: React.FC<RoleplayVoiceWaveformProps> = ({
  mode,
  inputAnalyser,
  outputAnalyser,
  fallbackLevel = 0,
  recordingSec = 0,
  statusText,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [energyPct, setEnergyPct] = useState(0);
  const [activeSpeaker, setActiveSpeaker] = useState<'student' | 'ai' | 'idle'>('idle');
  const fallbackLevelRef = useRef(fallbackLevel);

  useEffect(() => {
    fallbackLevelRef.current = fallbackLevel;
  }, [fallbackLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = Math.max(240, container.clientWidth || 480);
    const height = 56;

    const syncCanvasSize = () => {
      const rectWidth = container.clientWidth || 480;
      width = Math.max(240, rectWidth);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    syncCanvasSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => syncCanvasSize());
      resizeObserver.observe(container);
    }

    const inputFreq = inputAnalyser ? new Uint8Array(inputAnalyser.frequencyBinCount) : null;
    const inputTime = inputAnalyser ? new Uint8Array(inputAnalyser.fftSize) : null;
    const outputFreq = outputAnalyser ? new Uint8Array(outputAnalyser.frequencyBinCount) : null;
    const outputTime = outputAnalyser ? new Uint8Array(outputAnalyser.fftSize) : null;

    let rafId = 0;
    let lastEnergyEmit = 0;
    const barCount = 40;

    const drawFrame = (nowMs: number) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const palette = getThemePalette();
      ctx.clearRect(0, 0, width, height);

      const midY = height / 2;
      const t = nowMs * 0.0042;

      // Measure real audio energy if Analysers are attached
      let inRms = 0;
      let outRms = 0;

      if (inputAnalyser && inputTime && inputFreq) {
        inputAnalyser.getByteTimeDomainData(inputTime);
        inputAnalyser.getByteFrequencyData(inputFreq);
        let sumSq = 0;
        for (let i = 0; i < inputTime.length; i++) {
          const norm = (inputTime[i] - 128) / 128;
          sumSq += norm * norm;
        }
        inRms = Math.min(1, Math.sqrt(sumSq / inputTime.length) * 3.4);
      }

      if (outputAnalyser && outputTime && outputFreq) {
        outputAnalyser.getByteTimeDomainData(outputTime);
        outputAnalyser.getByteFrequencyData(outputFreq);
        let sumSq = 0;
        for (let i = 0; i < outputTime.length; i++) {
          const norm = (outputTime[i] - 128) / 128;
          sumSq += norm * norm;
        }
        outRms = Math.min(1, Math.sqrt(sumSq / outputTime.length) * 3.4);
      }

      // Decide active channel color and sample source
      const useAiChannel =
        mode === 'ai-speaking' ||
        (mode === 'live-active' && outRms > 0.04 && outRms >= inRms);
      const useStreamChannel = mode === 'streaming' || mode === 'live-connecting';
      const useStudentChannel =
        mode === 'recording' || (mode === 'live-active' && !useAiChannel);

      let primaryColor = palette.barIdleColor;
      let secondaryColor = palette.baselineColor;
      if (useAiChannel) {
        primaryColor = palette.aiPrimary;
        secondaryColor = palette.aiSecondary;
      } else if (useStreamChannel) {
        primaryColor = palette.streamPrimary;
        secondaryColor = palette.streamSecondary;
      } else if (useStudentChannel) {
        primaryColor = palette.studentPrimary;
        secondaryColor = palette.studentSecondary;
      }

      const activeEnergy =
        useAiChannel && outputAnalyser
          ? outRms
          : useStudentChannel && inputAnalyser
            ? Math.max(inRms, fallbackLevelRef.current)
            : mode === 'ai-speaking'
              ? 0.56 + 0.24 * Math.sin(t * 1.4)
              : mode === 'streaming'
                ? 0.42 + 0.2 * Math.sin(t * 1.8)
                : mode === 'live-connecting'
                  ? 0.28 + 0.12 * Math.sin(t * 1.2)
                  : mode === 'recording'
                    ? Math.max(0.24, fallbackLevelRef.current)
                    : 0.06;

      if (nowMs - lastEnergyEmit > 120) {
        lastEnergyEmit = nowMs;
        setEnergyPct(mode === 'idle' ? 0 : Math.min(100, Math.round(activeEnergy * 100)));
        setActiveSpeaker(
          useAiChannel ? 'ai' : useStudentChannel ? 'student' : 'idle',
        );
      }

      // Subtle center baseline
      ctx.strokeStyle = palette.baselineColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      // Symmetric acoustic frequency bars
      const slotW = width / barCount;
      const barW = Math.max(2, Math.min(5, slotW * 0.52));
      const freqData = useAiChannel && outputFreq ? outputFreq : useStudentChannel && inputFreq ? inputFreq : null;

      ctx.fillStyle = mode === 'idle' ? palette.barIdleColor : secondaryColor;
      for (let i = 0; i < barCount; i++) {
        const normPos = i / (barCount - 1);
        const envelope = Math.sin(normPos * Math.PI); // taper edges smoothly

        let amp = 0.08;
        if (mode === 'idle') {
          amp = 0.06 + 0.05 * Math.sin(t * 0.65 + i * 0.35) * envelope;
        } else if (freqData && (inRms > 0.03 || outRms > 0.03)) {
          const binIdx = Math.min(
            freqData.length - 1,
            Math.floor((i / barCount) * (freqData.length * 0.65)),
          );
          const freqNorm = freqData[binIdx] / 255;
          amp = Math.max(0.12, freqNorm * 0.92 * (0.45 + 0.55 * envelope));
        } else if (mode === 'recording' || mode === 'live-active') {
          const boost = Math.max(0.2, activeEnergy);
          amp =
            (0.16 +
              boost * 0.72 * Math.abs(Math.sin(t * 2.1 + i * 0.52) * Math.cos(t * 1.15 - i * 0.28))) *
            (0.4 + 0.6 * envelope);
        } else {
          // streaming / ai-speaking / live-connecting harmonic speech cadence
          amp =
            (0.18 +
              0.68 *
                Math.abs(
                  Math.sin(t * 2.3 + i * 0.44) * 0.65 + Math.cos(t * 1.4 - i * 0.31) * 0.35,
                )) *
            (0.35 + 0.65 * envelope);
        }

        const barH = Math.max(4, Math.min(height - 8, amp * (height - 8)));
        const x = i * slotW + (slotW - barW) / 2;
        const y = midY - barH / 2;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barW, barH, barW / 2);
        } else {
          ctx.rect(x, y, barW, barH);
        }
        ctx.fill();
      }

      // Crisp real-time time-domain waveform ribbon overlaid across bars
      const timeData = useAiChannel && outputTime ? outputTime : useStudentChannel && inputTime ? inputTime : null;
      ctx.strokeStyle = mode === 'idle' ? palette.barIdleColor : primaryColor;
      ctx.lineWidth = mode === 'idle' ? 1.25 : 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();

      const steps = 80;
      for (let s = 0; s <= steps; s++) {
        const px = (s / steps) * width;
        const env = Math.sin((s / steps) * Math.PI);
        let yOffset = 0;

        if (mode === 'idle') {
          yOffset = Math.sin(t * 0.8 + s * 0.14) * 2.4 * env;
        } else if (timeData && (inRms > 0.03 || outRms > 0.03)) {
          const sampleIdx = Math.min(
            timeData.length - 1,
            Math.floor((s / steps) * timeData.length),
          );
          const v = (timeData[sampleIdx] - 128) / 128;
          yOffset = v * (height * 0.46) * (0.4 + 0.6 * env);
        } else {
          const waveAmp = mode === 'live-connecting' ? 8 : 18 * Math.max(0.45, activeEnergy);
          yOffset =
            (Math.sin(t * 2.7 + s * 0.24) * 0.65 + Math.sin(t * 4.1 - s * 0.13) * 0.35) *
            waveAmp *
            env;
        }

        const py = midY + yOffset;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    if (prefersReducedMotion) {
      drawFrame(0);
    } else {
      rafId = window.requestAnimationFrame(drawFrame);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, [mode, inputAnalyser, outputAnalyser]);

  const resolvedLabel =
    statusText ??
    (mode === 'recording'
      ? '正在录制你的口语语音，系统实时采集声波中'
      : mode === 'live-active'
        ? activeSpeaker === 'ai'
          ? 'Gemini Live 角色正在原声回复'
          : 'Gemini Live 实时语音收音中，可直接开口对话'
        : mode === 'live-connecting'
          ? '正在建立 Gemini Live 双工语音声道'
          : mode === 'ai-speaking'
            ? 'Gemini 原声语音示范播放中'
            : mode === 'streaming'
              ? 'Gemini 正在流式生成角色回复并实时纠错'
              : '实时语音交互波形监测就绪（点击「语音说话」或开启 Live 通话）');

  const isBusy = mode !== 'idle';

  return (
    <div
      data-testid="roleplay-waveform-box"
      className={`rounded-xl border px-3.5 py-2.5 space-y-1.5 transition-colors ${
        mode === 'recording' || mode === 'live-active'
          ? 'border-blue-300 bg-blue-50/40'
          : mode === 'ai-speaking'
            ? 'border-emerald-300 bg-emerald-50/40'
            : mode === 'streaming' || mode === 'live-connecting'
              ? 'border-indigo-300 bg-indigo-50/40'
              : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-700 font-medium">
          {mode === 'recording' ? (
            <Mic className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
          ) : mode === 'live-active' || mode === 'live-connecting' ? (
            <Radio className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
          ) : mode === 'ai-speaking' ? (
            <Volume2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
          ) : (
            <Activity className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
          )}
          <span>{resolvedLabel}</span>
        </div>

        <div className="flex items-center gap-2.5 text-[11px] text-slate-500 font-mono tabular-nums">
          {mode === 'recording' && (
            <span className="text-red-700 font-semibold">{formatSecClock(recordingSec)}</span>
          )}
          <span>{isBusy ? `声能 ${energyPct}%` : '波形待机'}</span>
        </div>
      </div>

      <div ref={containerRef} className="w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid="roleplay-voice-waveform"
          data-wave-mode={mode}
          aria-label={resolvedLabel}
          className="block w-full h-[56px]"
        />
      </div>
    </div>
  );
};
