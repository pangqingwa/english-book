import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  AudioWaveform,
  CheckCircle2,
  Mic,
  Play,
  RotateCcw,
  Square,
  Trash2,
  TrendingUp,
  Volume2,
} from 'lucide-react';
import { speakEnglishText } from '../utils/audioSpeech';
import {
  compareWaveformsAndProsody,
  estimatePitchHzFromTimeDomain,
  generateReferenceProsody,
  generateSimulatedUserSamples,
  normalizePitchHz,
  type WaveformComparisonResult,
} from '../utils/speechAnalysis';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface AudioRecorderCanvasProps {
  sentenceEn: string;
  sentenceZh: string;
  ttsRate: number;
  onPracticeDone?: () => void;
}

type TrackViewMode = 'both' | 'pitch' | 'waveform';

export const AudioRecorderCanvas: React.FC<AudioRecorderCanvasProps> = ({
  sentenceEn,
  sentenceZh,
  ttsRate,
  onPracticeDone,
}) => {
  const themeMode = useDocumentThemeMode();
  const chartPalette = getChartThemePalette(themeMode);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pitchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const playheadRafRef = useRef<number | null>(null);
  const playbackAudioRef = useRef<HTMLAudioElement | null>(null);

  const chunksRef = useRef<Blob[]>([]);
  const rmsSamplesRef = useRef<number[]>([]);
  const pitchHzSamplesRef = useRef<Array<number | null>>([]);
  const liveOscFrameRef = useRef<number[]>([]);
  const playheadPctRef = useRef<number | null>(null);

  const [trackView, setTrackView] = useState<TrackViewMode>('both');
  const [stageWidth, setStageWidth] = useState(720);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [liveRms, setLiveRms] = useState(0);
  const [livePitchHz, setLivePitchHz] = useState<number | null>(null);
  const [comparison, setComparison] = useState<WaveformComparisonResult | null>(null);
  const [demoProfile, setDemoProfile] = useState<'deviation' | 'matched' | null>(null);
  const [selectedMarkerIdx, setSelectedMarkerIdx] = useState<number | null>(null);
  const [isPlayingGuide, setIsPlayingGuide] = useState(false);

  const referenceProsody = useMemo(() => generateReferenceProsody(sentenceEn, 64), [sentenceEn]);

  // Keep canvas pixel resolution synced to container width & DPR so text/curves never squish on mobile
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const next = Math.max(280, Math.round(el.getBoundingClientRect().width));
      setStageWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
    };
    updateWidth();
    const obs = new ResizeObserver(updateWidth);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const syncCanvasDpr = (canvas: HTMLCanvasElement, cssHeight: number) => {
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const cssWidth = Math.max(280, canvas.clientWidth || stageWidth);
    const targetW = Math.round(cssWidth * dpr);
    const targetH = Math.round(cssHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    return { ctx, width: cssWidth, height: cssHeight };
  };

  const stopPlayheadAnimation = () => {
    if (playheadRafRef.current) {
      cancelAnimationFrame(playheadRafRef.current);
      playheadRafRef.current = null;
    }
    if (playbackAudioRef.current) {
      playbackAudioRef.current.pause();
      playbackAudioRef.current = null;
    }
    playheadPctRef.current = null;
    setIsPlayingGuide(false);
  };

  // Renders Track 1 (Audio Waveform & Amplitude Stress Envelope)
  const renderWaveformCanvas = () => {
    const canvas = waveformCanvasRef.current;
    if (!canvas) return;
    const cssHeight = trackView === 'waveform' ? 160 : 108;
    const { ctx, width, height } = syncCanvasDpr(canvas, cssHeight);
    if (!ctx) return;

    const padLeft = width < 460 ? 38 : 48;
    const padRight = 10;
    const plotW = Math.max(120, width - padLeft - padRight);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = chartPalette.canvasBg;
    ctx.fillRect(0, 0, width, height);

    // Subtle Y-axis separator & horizontal gridlines
    ctx.strokeStyle = chartPalette.axisStroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, 6);
    ctx.lineTo(padLeft, height - 6);
    ctx.stroke();

    ctx.strokeStyle = chartPalette.gridStroke;
    [0.25, 0.5, 0.75].forEach((ratio) => {
      ctx.beginPath();
      ctx.setLineDash(ratio === 0.5 ? [] : [3, 4]);
      ctx.moveTo(padLeft, height * ratio);
      ctx.lineTo(width - padRight, height * ratio);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    ctx.font = '500 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = chartPalette.tickFill;
    ctx.fillText('强音', padLeft - 6, 16);
    ctx.fillText('基准', padLeft - 6, height / 2 + 3);
    ctx.fillText('弱音', padLeft - 6, height - 8);

    const refEnv = comparison?.referenceEnvelope ?? referenceProsody.envelope;
    const bins = refEnv.length;
    const stepX = plotW / Math.max(1, bins - 1);

    // Reference stress amplitude envelope (soft blue fill + outline)
    ctx.fillStyle = chartPalette.isNight ? 'rgba(96, 165, 250, 0.18)' : 'rgba(37, 99, 235, 0.13)';
    ctx.beginPath();
    ctx.moveTo(padLeft, height / 2);
    refEnv.forEach((amp, i) => {
      ctx.lineTo(padLeft + i * stepX, height / 2 - amp * (height * 0.38));
    });
    for (let i = bins - 1; i >= 0; i--) {
      ctx.lineTo(padLeft + i * stepX, height / 2 + refEnv[i] * (height * 0.38));
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = chartPalette.isNight ? 'rgba(96, 165, 250, 0.55)' : 'rgba(37, 99, 235, 0.45)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    refEnv.forEach((amp, i) => {
      const x = padLeft + i * stepX;
      const y = height / 2 - amp * (height * 0.38);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    if (isRecording) {
      // Live RMS history trail (warm orange mirrored envelope as student speaks)
      const hist = rmsSamplesRef.current;
      const maxWindow = 180;
      const slice = hist.slice(-maxWindow);
      if (slice.length > 1) {
        const barStep = plotW / maxWindow;
        ctx.fillStyle = 'rgba(249, 115, 22, 0.28)';
        ctx.beginPath();
        ctx.moveTo(padLeft, height / 2);
        slice.forEach((rms, i) => {
          const norm = Math.min(0.95, rms * 3.6);
          ctx.lineTo(padLeft + i * barStep, height / 2 - norm * (height * 0.4));
        });
        for (let i = slice.length - 1; i >= 0; i--) {
          const norm = Math.min(0.95, slice[i] * 3.6);
          ctx.lineTo(padLeft + i * barStep, height / 2 + norm * (height * 0.4));
        }
        ctx.closePath();
        ctx.fill();
      }

      // Live real-time time-domain oscilloscope wave overlaid crisply
      const osc = liveOscFrameRef.current;
      if (osc.length > 1) {
        ctx.strokeStyle = '#EA580C';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const oscStep = plotW / (osc.length - 1);
        for (let i = 0; i < osc.length; i++) {
          const x = padLeft + i * oscStep;
          const y = height / 2 + osc[i] * (height * 0.45);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (comparison) {
      // Post-recording / demo comparison user amplitude envelope (orange overlay)
      ctx.fillStyle = 'rgba(249, 115, 22, 0.24)';
      ctx.beginPath();
      ctx.moveTo(padLeft, height / 2);
      comparison.userEnvelope.forEach((amp, i) => {
        ctx.lineTo(padLeft + i * stepX, height / 2 - amp * (height * 0.38));
      });
      for (let i = bins - 1; i >= 0; i--) {
        ctx.lineTo(padLeft + i * stepX, height / 2 + comparison.userEnvelope[i] * (height * 0.38));
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#EA580C';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      comparison.userEnvelope.forEach((amp, i) => {
        const x = padLeft + i * stepX;
        const y = height / 2 - amp * (height * 0.38);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Animated playhead sweep cursor
    if (playheadPctRef.current !== null) {
      const px = padLeft + (playheadPctRef.current / 100) * plotW;
      ctx.strokeStyle = chartPalette.isNight ? '#34D399' : '#059669';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
    }
  };

  // Renders Track 2 (Real-Time Pitch / Intonation Contour Comparison, F0)
  const renderPitchCanvas = () => {
    const canvas = pitchCanvasRef.current;
    if (!canvas) return;
    const cssHeight = trackView === 'pitch' ? 192 : 136;
    const { ctx, width, height } = syncCanvasDpr(canvas, cssHeight);
    if (!ctx) return;

    const padLeft = width < 460 ? 38 : 48;
    const padRight = 10;
    const plotW = Math.max(120, width - padLeft - padRight);
    const padTop = 20;
    const padBottom = 18;
    const usableH = height - padTop - padBottom;
    const pitchToY = (normP: number) => height - padBottom - Math.max(0.05, Math.min(0.96, normP)) * usableH;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = chartPalette.canvasBg;
    ctx.fillRect(0, 0, width, height);

    // Y-axis spine
    ctx.strokeStyle = chartPalette.axisStroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, 8);
    ctx.lineTo(padLeft, height - 8);
    ctx.stroke();

    // Horizontal pitch zone gridlines (High stress / Mid link / Low tail) placed cleanly in left gutter
    ctx.strokeStyle = chartPalette.gridStroke;
    ctx.lineWidth = 1;
    ctx.font = '500 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    const zones = [
      { p: 0.78, label: '高调' },
      { p: 0.5, label: '中调' },
      { p: 0.22, label: '低调' },
    ];
    zones.forEach((z) => {
      const y = pitchToY(z.p);
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();
      ctx.fillStyle = chartPalette.tickFill;
      ctx.fillText(z.label, padLeft - 6, y + 3);
    });
    ctx.setLineDash([]);

    const refPitch = comparison?.referencePitch ?? referenceProsody.pitch;
    const bins = refPitch.length;
    const stepX = plotW / Math.max(1, bins - 1);

    // Subtle shaded discrepancy ribbon between reference & user pitch when compared
    if (!isRecording && comparison) {
      ctx.fillStyle = chartPalette.isNight ? 'rgba(248, 113, 113, 0.14)' : 'rgba(220, 38, 38, 0.09)';
      ctx.beginPath();
      refPitch.forEach((p, i) => {
        const x = padLeft + i * stepX;
        const y = pitchToY(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      for (let i = bins - 1; i >= 0; i--) {
        ctx.lineTo(padLeft + i * stepX, pitchToY(comparison.userPitch[i]));
      }
      ctx.closePath();
      ctx.fill();
    }

    // Standard Reference Pitch Contour (Blue dashed line)
    ctx.strokeStyle = chartPalette.isNight ? '#60A5FA' : '#2563EB';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    refPitch.forEach((p, i) => {
      const x = padLeft + i * stepX;
      const y = pitchToY(p);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Reference stressed word peak dots
    referenceProsody.stressedWordIndices.forEach((sw) => {
      const x = padLeft + sw.bin * stepX;
      const y = pitchToY(refPitch[sw.bin]);
      ctx.fillStyle = chartPalette.isNight ? '#93C5FD' : '#1D4ED8';
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });

    if (isRecording) {
      // Plot live F0 pitch contour accumulated so far
      const hzSlice = pitchHzSamplesRef.current.slice(-180);
      const validHz = hzSlice.filter((v): v is number => v !== null);
      if (validHz.length > 0) {
        const sorted = [...validHz].sort((a, b) => a - b);
        const baseline = sorted[Math.floor(sorted.length / 2)];
        const maxWindow = 180;
        const xStep = plotW / maxWindow;

        ctx.strokeStyle = '#EA580C';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        let started = false;
        let lastX = padLeft;
        let lastY = height / 2;

        hzSlice.forEach((hz, idx) => {
          if (hz === null) {
            started = false;
            return;
          }
          const x = padLeft + idx * xStep;
          const y = pitchToY(normalizePitchHz(hz, baseline));
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
          lastX = x;
          lastY = y;
        });
        ctx.stroke();

        // Active live F0 cursor dot
        ctx.fillStyle = '#EA580C';
        ctx.beginPath();
        ctx.arc(lastX, lastY, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (comparison) {
      // User Pitch Contour (Solid Orange Curve)
      ctx.strokeStyle = '#EA580C';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      comparison.userPitch.forEach((p, i) => {
        const x = padLeft + i * stepX;
        const y = pitchToY(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Stress & Intonation Deviation Pins
      ctx.font = '600 10px "Segoe UI", sans-serif';
      comparison.markers.forEach((marker, idx) => {
        const x = Math.min(width - padRight - 18, Math.max(padLeft + 18, padLeft + (marker.positionPct / 100) * plotW));
        const binIdx = Math.min(bins - 1, Math.max(0, Math.round((marker.positionPct / 100) * (bins - 1))));
        const markerY = pitchToY(comparison.userPitch[binIdx]);
        const pinColor = marker.hasDeviation ? '#DC2626' : '#059669';
        const isSelected = selectedMarkerIdx === idx;

        ctx.strokeStyle = marker.hasDeviation ? 'rgba(220,38,38,0.45)' : 'rgba(5,150,105,0.4)';
        ctx.lineWidth = isSelected ? 1.8 : 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(x, 16);
        ctx.lineTo(x, height - 16);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = pinColor;
        ctx.beginPath();
        ctx.arc(x, markerY, isSelected ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fill();

        if (marker.kind === 'intonation') {
          ctx.textAlign = 'right';
          ctx.fillText(marker.word, width - padRight, height - 5);
        } else {
          ctx.textAlign = 'center';
          ctx.fillText(marker.word, x, 12);
        }
      });
    } else {
      // Idle reference guide tail arrow indicator
      ctx.font = '600 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = chartPalette.isNight ? '#93C5FD' : '#1D4ED8';
      ctx.fillText(
        referenceProsody.isRisingQuestion ? '标准句尾升调 ↗' : '标准句尾降调 ↘',
        width - padRight,
        height - 5,
      );
    }

    // Playhead sweep cursor
    if (playheadPctRef.current !== null) {
      const px = padLeft + (playheadPctRef.current / 100) * plotW;
      ctx.strokeStyle = chartPalette.isNight ? '#34D399' : '#059669';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
    }
  };

  const redrawBothCanvases = () => {
    renderWaveformCanvas();
    renderPitchCanvas();
  };

  useEffect(() => {
    stopPlayheadAnimation();
    setComparison(null);
    setDemoProfile(null);
    setSelectedMarkerIdx(null);
    setLiveRms(0);
    setLivePitchHz(null);
  }, [sentenceEn]);

  useEffect(() => {
    redrawBothCanvases();
  }, [sentenceEn, comparison, themeMode, trackView, selectedMarkerIdx, isRecording, stageWidth]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      stopPlayheadAnimation();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const animateTimedSweep = (durationMs: number) => {
    stopPlayheadAnimation();
    setIsPlayingGuide(true);
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / Math.max(800, durationMs)) * 100);
      playheadPctRef.current = pct;
      redrawBothCanvases();
      if (pct < 100) {
        playheadRafRef.current = requestAnimationFrame(tick);
      } else {
        playheadPctRef.current = null;
        playheadRafRef.current = null;
        setIsPlayingGuide(false);
        redrawBothCanvases();
      }
    };
    playheadRafRef.current = requestAnimationFrame(tick);
  };

  const handlePlayStandardWithGuide = (rate: number) => {
    speakEnglishText(sentenceEn, rate);
    const wordCount = Math.max(2, sentenceEn.trim().split(/\s+/).length);
    const estMs = Math.round(((wordCount * 420) / Math.max(0.5, rate)) + 450);
    animateTimedSweep(estMs);
  };

  const handlePlayRecordingWithPlayhead = (url: string) => {
    stopPlayheadAnimation();
    const audio = new Audio(url);
    playbackAudioRef.current = audio;
    setIsPlayingGuide(true);

    const step = () => {
      if (!playbackAudioRef.current || playbackAudioRef.current.paused || playbackAudioRef.current.ended) {
        playheadPctRef.current = null;
        setIsPlayingGuide(false);
        redrawBothCanvases();
        return;
      }
      const dur = playbackAudioRef.current.duration;
      const cur = playbackAudioRef.current.currentTime;
      if (Number.isFinite(dur) && dur > 0) {
        playheadPctRef.current = Math.min(100, (cur / dur) * 100);
        redrawBothCanvases();
      }
      playheadRafRef.current = requestAnimationFrame(step);
    };

    audio.onended = () => {
      playheadPctRef.current = null;
      setIsPlayingGuide(false);
      redrawBothCanvases();
    };

    audio.play().then(() => {
      playheadRafRef.current = requestAnimationFrame(step);
    }).catch(() => {
      setIsPlayingGuide(false);
    });
  };

  const runDemoOverlayPreview = (profile: 'deviation' | 'matched') => {
    stopPlayheadAnimation();
    const sim = generateSimulatedUserSamples(sentenceEn, profile, 64);
    const res = compareWaveformsAndProsody(sentenceEn, sim.rmsSamples, sim.pitchHzSamples);
    setDemoProfile(profile);
    setSelectedMarkerIdx(null);
    setComparison(res);
  };

  const startRecording = async () => {
    stopPlayheadAnimation();
    setStatusError(null);
    setComparison(null);
    setDemoProfile(null);
    setSelectedMarkerIdx(null);
    rmsSamplesRef.current = [];
    pitchHzSamplesRef.current = [];
    liveOscFrameRef.current = [];
    setLiveRms(0);
    setLivePitchHz(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setStatusError(
        '当前浏览器或运行环境不支持麦克风录音（需 HTTPS 或 localhost 安全上下文）。你可以点击下方“偏差对比演示”或“标准贴合演示”直观查看波形与音调曲线对比效果。',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        stream.getTracks().forEach((t) => t.stop());
        if (rafRef.current) cancelAnimationFrame(rafRef.current);

        // Run dual waveform + real F0 pitch contour comparison
        const res = compareWaveformsAndProsody(
          sentenceEn,
          rmsSamplesRef.current,
          pitchHzSamplesRef.current,
        );
        setComparison(res);
        setDemoProfile(null);
        setLiveRms(0);
        setLivePitchHz(null);

        if (onPracticeDone) onPracticeDone();
      };

      // Setup Web Audio API real-time waveform + F0 pitch autocorrelation pipeline
      const AudioContextCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        const audioCtx = new AudioContextCtor();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 2048;
        source.connect(analyser);

        const floatBuffer = new Float32Array(analyser.fftSize);
        let frameTick = 0;

        const renderFrame = () => {
          analyser.getFloatTimeDomainData(floatBuffer);

          let sumSq = 0;
          for (let i = 0; i < floatBuffer.length; i++) {
            sumSq += floatBuffer[i] * floatBuffer[i];
          }
          const rms = Math.sqrt(sumSq / floatBuffer.length);
          rmsSamplesRef.current.push(rms);

          const detectedHz = estimatePitchHzFromTimeDomain(floatBuffer, audioCtx.sampleRate);
          pitchHzSamplesRef.current.push(detectedHz);

          // Downsample 2048 float samples into 128 points for crisp oscilloscope rendering
          const oscPoints: number[] = [];
          const stride = Math.max(1, Math.floor(floatBuffer.length / 128));
          for (let i = 0; i < floatBuffer.length; i += stride) {
            oscPoints.push(Math.max(-1, Math.min(1, floatBuffer[i] * 2.2)));
          }
          liveOscFrameRef.current = oscPoints;

          frameTick += 1;
          if (frameTick % 4 === 0) {
            setLiveRms(rms);
            if (detectedHz !== null) setLivePitchHz(detectedHz);
          }

          renderWaveformCanvas();
          renderPitchCanvas();
          rafRef.current = requestAnimationFrame(renderFrame);
        };
        rafRef.current = requestAnimationFrame(renderFrame);
      }

      setDurationSec(0);
      recorder.start();
      setIsRecording(true);
    } catch {
      setStatusError(
        '未能获取麦克风权限或设备未连接麦克风。你可在地址栏允许权限，或点击下方“偏差对比演示”查看重音与音调对比曲线。',
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const deleteRecording = () => {
    stopPlayheadAnimation();
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedUrl(null);
    setDurationSec(0);
    setComparison(null);
    setDemoProfile(null);
    setSelectedMarkerIdx(null);
  };

  const activeWordSegments = comparison?.wordSegments ?? referenceProsody.wordSegments;

  return (
    <div
      data-testid="audio-prosody-studio"
      className="border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-blue-700 dark:text-blue-400">
              实时音频波形与音调曲线对比仪
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {referenceProsody.isRisingQuestion
                ? '目标语调：一般疑问句句尾升调 ↗'
                : '目标语调：陈述/特殊疑问句句尾降调 ↘'}
            </span>
          </div>
          <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 leading-snug">
            {sentenceEn}
          </div>
          {sentenceZh && (
            <div className="text-sm text-slate-600 dark:text-slate-300">{sentenceZh}</div>
          )}
        </div>

        {/* Track Focus Switcher */}
        <div
          className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0"
          role="group"
          aria-label="声学视图切换"
        >
          {(
            [
              { id: 'both', label: '双轨同屏' },
              { id: 'pitch', label: '仅音调曲线' },
              { id: 'waveform', label: '仅音频波形' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              data-testid={`track-view-${mode.id}`}
              onClick={() => setTrackView(mode.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                trackView === mode.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reference Playback + Live Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handlePlayStandardWithGuide(ttsRate)}
            className="px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-4 h-4" />
            <span>{isPlayingGuide ? '正在跟随游标示范...' : '常速示范 (带曲线游标)'}</span>
          </button>
          <button
            type="button"
            onClick={() => handlePlayStandardWithGuide(0.7)}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-4 h-4" />
            <span>慢速跟读 (0.7x)</span>
          </button>
        </div>

        {/* Live Acoustic Readout or Static Legend */}
        {isRecording ? (
          <div
            data-testid="live-acoustic-telemetry"
            className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5"
          >
            <span className="font-semibold text-red-600 dark:text-red-400">
              实时采音 {durationSec}s
            </span>
            <span aria-hidden="true">·</span>
            <span>
              基频 F0:{' '}
              <strong className="text-orange-600 dark:text-orange-400">
                {livePitchHz !== null ? `${livePitchHz.toFixed(0)} Hz` : '-- Hz'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span>音量</span>
              <span className="w-16 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden inline-block">
                <span
                  className="block h-full bg-orange-500 transition-[width] duration-75"
                  style={{ width: `${Math.min(100, Math.round(liveRms * 340))}%` }}
                />
              </span>
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 bg-blue-600 inline-block" /> 标准参考音调/包络
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 bg-orange-600 inline-block" /> 我的实测波形/音调
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" /> 吻合
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-600 inline-block" /> 重音/语调偏差
            </span>
          </div>
        )}
      </div>

      {/* Synchronized Dual-Track Acoustic Stage */}
      <div
        ref={containerRef}
        className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-950 divide-y divide-slate-200 dark:divide-slate-800"
      >
        {(trackView === 'both' || trackView === 'waveform') && (
          <div className="relative">
            <div className="px-2.5 pt-1.5 pb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200/70 dark:border-slate-800">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                <AudioWaveform className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>实时音频波形与重音能量包络 (Waveform & Stress)</span>
              </span>
              {comparison ? (
                <span className="font-mono tabular-nums">
                  节奏吻合度 {comparison.rhythmMatchPct}%
                </span>
              ) : (
                <span>蓝色阴影 = 标准重音能量 · 橙色波形 = 实测响度</span>
              )}
            </div>
            <canvas
              ref={waveformCanvasRef}
              data-testid="recording-waveform-canvas"
              aria-label="实时音频波形与重音能量包络图"
              className={`w-full block ${trackView === 'waveform' ? 'h-40' : 'h-[108px]'}`}
            />
          </div>
        )}

        {(trackView === 'both' || trackView === 'pitch') && (
          <div className="relative">
            <div className="px-2.5 pt-1.5 pb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200/70 dark:border-slate-800">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>音调起伏对比曲线 (F0 Pitch Contour)</span>
              </span>
              {comparison?.avgPitchHz ? (
                <span className="font-mono tabular-nums">
                  实测均频 {comparison.avgPitchHz} Hz · 音域跨度 {comparison.pitchRangeHz ?? 0} Hz
                </span>
              ) : (
                <span>蓝色虚线 = 标准语调 · 橙色实线 = 实测音高走向</span>
              )}
            </div>
            <canvas
              ref={pitchCanvasRef}
              data-testid="recording-pitch-canvas"
              aria-label="实时音调对比曲线图"
              className={`w-full block ${trackView === 'pitch' ? 'h-48' : 'h-[136px]'}`}
            />
          </div>
        )}

        {/* Word-Aligned Stress & Intonation Rail */}
        {activeWordSegments.length > 0 && (
          <div
            data-testid="prosody-word-rail"
            className="px-2.5 py-2 bg-white dark:bg-slate-900/90"
          >
            {activeWordSegments.length <= 12 ? (
              <>
                {/* Desktop proportional timeline aligned to the plot area */}
                <div className="hidden sm:flex w-full items-stretch gap-1 pl-[44px] pr-[6px]">
                  {activeWordSegments.map((seg) => {
                    const widthPct = Math.max(6, seg.endPct - seg.startPct);
                    const relatedMarkerIdx = comparison?.markers.findIndex(
                      (m) =>
                        m.kind === 'stress' &&
                        m.word.toLowerCase() === seg.word.replace(/[?.,!]/g, '').toLowerCase(),
                    ) ?? -1;
                    const relatedMarker =
                      relatedMarkerIdx >= 0 && comparison ? comparison.markers[relatedMarkerIdx] : null;

                    return (
                      <button
                        key={`${seg.word}-${seg.index}`}
                        type="button"
                        onClick={() => {
                          if (relatedMarkerIdx >= 0) setSelectedMarkerIdx(relatedMarkerIdx);
                          speakEnglishText(seg.word, Math.min(0.95, ttsRate));
                        }}
                        style={{ width: `${widthPct}%` }}
                        className={`min-w-0 px-1 py-1 rounded text-center border transition-colors ${
                          relatedMarker?.hasDeviation
                            ? 'border-red-300 dark:border-red-700 bg-red-50/70 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                            : seg.isContentStress
                              ? 'border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/35 text-slate-900 dark:text-slate-100'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300'
                        }`}
                        title={`点击朗读 "${seg.word}"`}
                      >
                        <div className="text-[11px] font-medium truncate">{seg.word}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {seg.expectedPitchRole === 'rising_tail'
                            ? '↗ 升调'
                            : seg.expectedPitchRole === 'falling_tail'
                              ? '↘ 降调'
                              : seg.isContentStress
                                ? '重读'
                                : '轻读'}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Mobile readable wrapping word chips (never truncates words) */}
                <div className="flex sm:hidden flex-wrap items-center gap-1.5">
                  {activeWordSegments.map((seg) => {
                    const relatedMarkerIdx = comparison?.markers.findIndex(
                      (m) =>
                        m.kind === 'stress' &&
                        m.word.toLowerCase() === seg.word.replace(/[?.,!]/g, '').toLowerCase(),
                    ) ?? -1;
                    const relatedMarker =
                      relatedMarkerIdx >= 0 && comparison ? comparison.markers[relatedMarkerIdx] : null;
                    return (
                      <button
                        key={`m-${seg.word}-${seg.index}`}
                        type="button"
                        onClick={() => {
                          if (relatedMarkerIdx >= 0) setSelectedMarkerIdx(relatedMarkerIdx);
                          speakEnglishText(seg.word, Math.min(0.95, ttsRate));
                        }}
                        className={`px-2 py-1 rounded text-center border transition-colors ${
                          relatedMarker?.hasDeviation
                            ? 'border-red-300 dark:border-red-700 bg-red-50/70 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                            : seg.isContentStress
                              ? 'border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/35 text-slate-900 dark:text-slate-100'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span className="text-xs font-medium">{seg.word}</span>
                        <span className="ml-1 text-[10px] text-slate-500 dark:text-slate-400">
                          {seg.expectedPitchRole === 'rising_tail'
                            ? '↗升'
                            : seg.expectedPitchRole === 'falling_tail'
                              ? '↘降'
                              : seg.isContentStress
                                ? '重'
                                : '轻'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeWordSegments.slice(0, 20).map((seg) => (
                  <button
                    key={`${seg.word}-${seg.index}`}
                    type="button"
                    onClick={() => speakEnglishText(seg.word, ttsRate)}
                    className={`px-2 py-0.5 rounded text-[11px] border ${
                      seg.isContentStress
                        ? 'border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100 font-medium'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {seg.word}
                    {seg.expectedPitchRole === 'rising_tail'
                      ? ' ↗'
                      : seg.expectedPitchRole === 'falling_tail'
                        ? ' ↘'
                        : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {statusError && (
        <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
          {statusError}
        </div>
      )}

      {/* Prosody Comparison Diagnostic Panel */}
      {comparison && (
        <div
          data-testid="waveform-prosody-panel"
          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>
                波形叠加与重音/语调曲线诊断
                {demoProfile === 'deviation'
                  ? '（平调与尾音偏差示范）'
                  : demoProfile === 'matched'
                    ? '（标准贴合示范）'
                    : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
              <span className="text-blue-700 dark:text-blue-300 font-semibold">
                节奏吻合 {comparison.rhythmMatchPct}%
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">/</span>
              <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                重音准确 {comparison.stressAccuracyPct}%
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">/</span>
              <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                语调吻合 {comparison.intonationAccuracyPct}%
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {comparison.intonationNoteZh}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {comparison.markers.map((marker, idx) => {
              const isSelected = selectedMarkerIdx === idx;
              return (
                <button
                  key={`${marker.word}-${idx}`}
                  type="button"
                  onClick={() => setSelectedMarkerIdx(isSelected ? null : idx)}
                  className={`p-2.5 rounded-lg border text-left text-xs flex items-start gap-2 transition-colors ${
                    marker.hasDeviation
                      ? 'bg-red-50/70 dark:bg-red-950/35 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
                      : 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  } ${isSelected ? 'ring-2 ring-blue-500' : ''}`}
                >
                  {marker.hasDeviation ? (
                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold">{marker.label}</div>
                    <div className="text-[11px] opacity-90 mt-0.5">{marker.tipZh}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Recording & Comparison Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!isRecording ? (
            <button
              type="button"
              data-testid="waveform-start-record-btn"
              onClick={startRecording}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Mic className="w-4 h-4" />
              <span>{recordedUrl ? '重新录音对比' : '开始实时录音对比'}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="waveform-stop-record-btn"
              onClick={stopRecording}
              className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              <span>停止录音并生成曲线 ({durationSec}s)</span>
            </button>
          )}

          {!isRecording && (
            <>
              <button
                type="button"
                data-testid="waveform-demo-compare-btn"
                onClick={() => runDemoOverlayPreview('deviation')}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  demoProfile === 'deviation'
                    ? 'bg-amber-600 text-white'
                    : 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800'
                }`}
              >
                <AudioWaveform className="w-3.5 h-3.5" />
                <span>偏差对比演示</span>
              </button>
              <button
                type="button"
                data-testid="waveform-demo-matched-btn"
                onClick={() => runDemoOverlayPreview('matched')}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  demoProfile === 'matched'
                    ? 'bg-emerald-600 text-white'
                    : 'text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>标准贴合演示</span>
              </button>
            </>
          )}

          {recordedUrl && (
            <>
              <button
                type="button"
                onClick={() => handlePlayRecordingWithPlayhead(recordedUrl)}
                className="px-3.5 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>回放我的录音</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handlePlayStandardWithGuide(ttsRate);
                  window.setTimeout(() => {
                    handlePlayRecordingWithPlayhead(recordedUrl);
                  }, 1800);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>标准音与自录对比</span>
              </button>
              <button
                type="button"
                onClick={deleteRecording}
                aria-label="删除录音"
                className="p-2 text-slate-500 hover:text-red-600 rounded-lg"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          支持实时麦克风基频 (F0) 追踪与重音/语调曲线对照 · 点击词轨可单听发音
        </span>
      </div>
    </div>
  );
};
