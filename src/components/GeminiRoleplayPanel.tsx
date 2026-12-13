import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Bot,
  CheckCircle2,
  FileJson,
  FileText,
  History,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Square,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { SpeakingScenario } from '../types/learning';
import { speakEnglishText, stopEnglishSpeech } from '../utils/audioSpeech';
import {
  base64Pcm16ToFloat32,
  buildRoleplayScenarioFromSpeaking,
  computeRoleplaySessionSummary,
  computeVadTurnAction,
  evaluateTargetExpressionCoverage,
  float32PcmToBase64,
  getIssueCategoryLabelZh,
  OPEN_ROLEPLAY_SCENARIOS,
  parseSseEventBlock,
  ROLEPLAY_VOICE_OPTIONS,
  type RoleplayHistoryTurn,
  type RoleplayMessage,
  type RoleplayScenarioPreset,
  type RoleplayTurnEvaluation,
  type RoleplayVoiceName,
  type VadTurnState,
} from '../utils/speakingRoleplay';
import {
  buildRoleplayExportFilename,
  buildRoleplaySessionRecord,
  buildScenarioPresetFromHistoryRecord,
  clearRoleplayHistorySync,
  deleteRoleplayHistoryRecord,
  formatRoleplaySessionAsJson,
  formatRoleplaySessionAsMarkdown,
  loadRoleplayHistorySync,
  upsertRoleplaySessionRecord,
  type RoleplaySessionRecord,
} from '../utils/speakingRoleplayHistory';
import { RoleplayVoiceWaveform, type RoleplayWaveformMode } from './RoleplayVoiceWaveform';
import { RoleplayHistoryDrawer } from './RoleplayHistoryDrawer';

interface BrowserSpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export interface GeminiRoleplayPanelProps {
  linkedScenario?: SpeakingScenario;
  linkedSyncKey?: number;
  studentId?: string;
  ttsRate: number;
  onTurnEvaluated?: (result: {
    scenarioTitle: string;
    score: number;
    spokenText: string;
    feedbackZh: string;
  }) => void;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatClockNow(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('音频编码失败'));
      }
    };
    reader.onerror = () => reject(new Error('读取录音失败'));
    reader.readAsDataURL(blob);
  });
}

export const GeminiRoleplayPanel: React.FC<GeminiRoleplayPanelProps> = ({
  linkedScenario,
  linkedSyncKey = 0,
  studentId,
  ttsRate,
  onTurnEvaluated,
}) => {
  const linkedPreset = useMemo(
    () => (linkedScenario ? buildRoleplayScenarioFromSpeaking(linkedScenario) : null),
    [linkedScenario],
  );

  const availableScenarios = useMemo(() => {
    const list: RoleplayScenarioPreset[] = [...OPEN_ROLEPLAY_SCENARIOS];
    if (linkedPreset) {
      return [linkedPreset, ...list];
    }
    return list;
  }, [linkedPreset]);

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    () => linkedPreset?.id ?? OPEN_ROLEPLAY_SCENARIOS[0].id,
  );
  const [customScenario, setCustomScenario] = useState<RoleplayScenarioPreset | null>(null);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customAiRole, setCustomAiRole] = useState('Foreign Exchange Student Leo');
  const [customGoal, setCustomGoal] = useState('');

  const activeScenario = useMemo<RoleplayScenarioPreset>(() => {
    if (customScenario && selectedScenarioId === customScenario.id) {
      return customScenario;
    }
    return (
      availableScenarios.find((s) => s.id === selectedScenarioId) ??
      availableScenarios[0] ??
      OPEN_ROLEPLAY_SCENARIOS[0]
    );
  }, [availableScenarios, customScenario, selectedScenarioId]);

  const [voiceName, setVoiceName] = useState<RoleplayVoiceName>('Zephyr');
  const [autoSpeakAi, setAutoSpeakAi] = useState(true);
  const [showZhTranslations, setShowZhTranslations] = useState(true);

  const [messages, setMessages] = useState<RoleplayMessage[]>(() => [
    {
      id: `ai-open-${Date.now()}`,
      role: 'ai',
      textEn: activeScenario.openingLineEn,
      textZh: activeScenario.openingLineZh,
      timestamp: formatClockNow(),
    },
  ]);
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [evalStageMessage, setEvalStageMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Voice capture (turn-based MediaRecorder + Web Speech interim preview)
  const [isRecordingTurn, setIsRecordingTurn] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [speakingAudioId, setSpeakingAudioId] = useState<string | null>(null);
  const [turnInputAnalyser, setTurnInputAnalyser] = useState<AnalyserNode | null>(null);
  const [ttsOutputAnalyser, setTtsOutputAnalyser] = useState<AnalyserNode | null>(null);
  const [liveInputAnalyser, setLiveInputAnalyser] = useState<AnalyserNode | null>(null);
  const [liveOutputAnalyser, setLiveOutputAnalyser] = useState<AnalyserNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const turnInputCtxRef = useRef<AudioContext | null>(null);
  const ttsCtxRef = useRef<AudioContext | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<BrowserSpeechRecognitionLike | null>(null);
  const liveTranscriptPreviewRef = useRef('');
  const activeHtmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAudioCacheRef = useRef<Map<string, string>>(new Map());
  const streamAbortRef = useRef<AbortController | null>(null);
  const chatScrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Roleplay session history & export state
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `rp-sess-${Date.now()}`);
  const sessionCreatedAtRef = useRef<number>(Date.now());
  const [historyRecords, setHistoryRecords] = useState<RoleplaySessionRecord[]>(() =>
    loadRoleplayHistorySync(studentId),
  );
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [saveFeedbackText, setSaveFeedbackText] = useState<string | null>(null);

  // Hands-free Voice Call state (supports both Gemini Live WS and Continuous VAD Auto-Turn)
  const [voiceCallMode, setVoiceCallMode] = useState<
    'idle' | 'connecting' | 'live_ws' | 'vad_continuous'
  >('idle');
  const liveStatus: 'idle' | 'connecting' | 'active' =
    voiceCallMode === 'idle'
      ? 'idle'
      : voiceCallMode === 'connecting'
        ? 'connecting'
        : 'active';
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [vadPhase, setVadPhase] = useState<
    'listening' | 'speech_active' | 'processing' | 'ai_speaking'
  >('listening');
  const [callModeNotice, setCallModeNotice] = useState<string | null>(null);
  const [isImmersiveFocus, setIsImmersiveFocus] = useState(false);
  const [liveMicLevel, setLiveMicLevel] = useState(0);
  const [liveInputInterim, setLiveInputInterim] = useState('');
  const [liveOutputInterim, setLiveOutputInterim] = useState('');
  const liveWsRef = useRef<WebSocket | null>(null);
  const liveMicStreamRef = useRef<MediaStream | null>(null);
  const liveInputCtxRef = useRef<AudioContext | null>(null);
  const liveOutputCtxRef = useRef<AudioContext | null>(null);
  const liveProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const liveNextPlayTimeRef = useRef(0);
  const liveUserTranscriptBufRef = useRef('');
  const liveAiTranscriptBufRef = useRef('');
  const liveReadyRef = useRef(false);
  const liveErrorReportedRef = useRef(false);
  const isMicMutedRef = useRef(false);
  const vadActiveRef = useRef(false);
  const vadBusyRef = useRef(false);
  const vadTimerRef = useRef<number | null>(null);
  const vadAnalyserRef = useRef<AnalyserNode | null>(null);
  const vadTimeBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const vadRecorderRef = useRef<MediaRecorder | null>(null);
  const vadRecChunksRef = useRef<Blob[]>([]);
  const vadSpeechRecRef = useRef<BrowserSpeechRecognitionLike | null>(null);
  const vadInterimRef = useRef('');
  const vadStateRef = useRef<VadTurnState>({
    speechStartedAt: null,
    lastSpeechAt: null,
    hasSpeech: false,
  });
  const playbackEndWaiterRef = useRef<(() => void) | null>(null);
  const messagesRef = useRef<RoleplayMessage[]>(messages);
  const prevSyncKeyRef = useRef(linkedSyncKey);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    if (!isImmersiveFocus) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsImmersiveFocus(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isImmersiveFocus]);

  useEffect(() => {
    setHistoryRecords(loadRoleplayHistorySync(studentId));
  }, [studentId]);

  useEffect(() => {
    if (linkedSyncKey !== prevSyncKeyRef.current && linkedPreset) {
      prevSyncKeyRef.current = linkedSyncKey;
      setSelectedScenarioId(linkedPreset.id);
      resetConversationForScenario(linkedPreset);
    }
  }, [linkedSyncKey, linkedPreset]);

  // Auto-save active conversation to student-scoped local history once the student has spoken at least once
  useEffect(() => {
    const hasStudentTurn = messages.some((m) => m.role === 'user' && Boolean(m.textEn.trim()));
    const stillStreaming = messages.some((m) => m.streaming);
    if (!hasStudentTurn || stillStreaming) return;
    const record = buildRoleplaySessionRecord({
      sessionId: activeSessionId,
      scenario: activeScenario,
      voiceName,
      messages,
      createdAt: sessionCreatedAtRef.current,
    });
    if (!record) return;
    const updated = upsertRoleplaySessionRecord(record, studentId);
    setHistoryRecords(updated);
  }, [messages, activeSessionId, activeScenario, voiceName, studentId]);

  // Reset conversation smoothly when switching scenarios
  const resetConversationForScenario = (scenario: RoleplayScenarioPreset) => {
    streamAbortRef.current?.abort();
    stopLiveSession();
    stopTurnPlayback();
    setActiveSessionId(`rp-sess-${Date.now()}`);
    sessionCreatedAtRef.current = Date.now();
    setMessages([
      {
        id: `ai-open-${Date.now()}`,
        role: 'ai',
        textEn: scenario.openingLineEn,
        textZh: scenario.openingLineZh,
        timestamp: formatClockNow(),
      },
    ]);
    setSelectedTurnId(null);
    setInputText('');
    setErrorMsg(null);
    setEvalStageMessage(null);
    setIsStreaming(false);
    setSaveFeedbackText(null);
  };

  useEffect(() => {
    if (messages.length <= 1 && !isStreaming && !liveInputInterim && !liveOutputInterim) {
      return;
    }
    const container = chatScrollContainerRef.current;
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  }, [messages.length, isStreaming, liveInputInterim, liveOutputInterim]);

  useEffect(() => {
    if (!isRecordingTurn) return;
    const id = window.setInterval(() => {
      setRecordingSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecordingTurn]);

  const stopTurnInputAudioGraph = () => {
    setTurnInputAnalyser(null);
    if (turnInputCtxRef.current) {
      void turnInputCtxRef.current.close().catch(() => {});
      turnInputCtxRef.current = null;
    }
  };

  const stopTurnPlayback = () => {
    stopEnglishSpeech();
    if (activeHtmlAudioRef.current) {
      try {
        activeHtmlAudioRef.current.pause();
        activeHtmlAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      activeHtmlAudioRef.current = null;
    }
    setTtsOutputAnalyser(null);
    if (ttsCtxRef.current) {
      void ttsCtxRef.current.close().catch(() => {});
      ttsCtxRef.current = null;
    }
    setSpeakingAudioId(null);
    if (playbackEndWaiterRef.current) {
      const resolveWait = playbackEndWaiterRef.current;
      playbackEndWaiterRef.current = null;
      resolveWait();
    }
  };

  const stopVadCaptureUtterance = () => {
    if (vadSpeechRecRef.current) {
      try {
        vadSpeechRecRef.current.stop();
      } catch {
        // ignore
      }
      vadSpeechRecRef.current = null;
    }
    if (vadRecorderRef.current && vadRecorderRef.current.state !== 'inactive') {
      try {
        vadRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    vadRecorderRef.current = null;
  };

  const stopLiveSession = () => {
    vadActiveRef.current = false;
    vadBusyRef.current = false;
    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    stopVadCaptureUtterance();
    vadAnalyserRef.current = null;
    vadTimeBufRef.current = null;
    vadInterimRef.current = '';
    vadStateRef.current = { speechStartedAt: null, lastSpeechAt: null, hasSpeech: false };

    if (liveProcessorRef.current) {
      try {
        liveProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      liveProcessorRef.current = null;
    }
    if (liveMicStreamRef.current) {
      liveMicStreamRef.current.getTracks().forEach((t) => t.stop());
      liveMicStreamRef.current = null;
    }
    setLiveInputAnalyser(null);
    setLiveOutputAnalyser(null);
    if (liveInputCtxRef.current) {
      void liveInputCtxRef.current.close().catch(() => {});
      liveInputCtxRef.current = null;
    }
    if (liveOutputCtxRef.current) {
      void liveOutputCtxRef.current.close().catch(() => {});
      liveOutputCtxRef.current = null;
    }
    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // ignore
      }
      liveWsRef.current = null;
    }
    liveNextPlayTimeRef.current = 0;
    liveUserTranscriptBufRef.current = '';
    liveAiTranscriptBufRef.current = '';
    liveReadyRef.current = false;
    setLiveInputInterim('');
    setLiveOutputInterim('');
    setLiveMicLevel(0);
    setIsMicMuted(false);
    isMicMutedRef.current = false;
    setVadPhase('listening');
    setCallModeNotice(null);
    setVoiceCallMode('idle');
  };

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      stopLiveSession();
      stopTurnPlayback();
      stopTurnInputAudioGraph();
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const playDataUrlAudioWithAnalyser = (dataUrl: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const audio = new Audio(dataUrl);
      activeHtmlAudioRef.current = audio;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        stopTurnPlayback();
        resolve();
      };
      audio.onended = finish;
      audio.onerror = finish;
      playbackEndWaiterRef.current = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          ttsCtxRef.current = ctx;
          const src = ctx.createMediaElementSource(audio);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.78;
          src.connect(analyser);
          analyser.connect(ctx.destination);
          setTtsOutputAnalyser(analyser);
        }
      } catch {
        setTtsOutputAnalyser(null);
      }

      audio.play().catch((err) => {
        if (!settled) {
          settled = true;
          stopTurnPlayback();
          reject(err);
        }
      });
    });
  };

  const playGeminiVoiceOrFallback = async (text: string, audioKey: string): Promise<void> => {
    const clean = text.trim();
    if (!clean) return;
    stopTurnPlayback();
    setSpeakingAudioId(audioKey);

    const cacheKey = `${voiceName}::${clean}`;
    const cachedUrl = ttsAudioCacheRef.current.get(cacheKey);
    if (cachedUrl) {
      try {
        await playDataUrlAudioWithAnalyser(cachedUrl);
        return;
      } catch {
        // Fallback to Web Speech below
      }
    } else {
      try {
        const selectedVoice = ROLEPLAY_VOICE_OPTIONS.find((v) => v.id === voiceName);
        const resp = await fetch('/api/speaking/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: clean,
            voiceName,
            style: selectedVoice?.styleHint,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          audioBase64?: string;
          mimeType?: string;
        };
        if (resp.ok && data.audioBase64) {
          const dataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
          ttsAudioCacheRef.current.set(cacheKey, dataUrl);
          await playDataUrlAudioWithAnalyser(dataUrl);
          return;
        }
      } catch {
        // Fallback cleanly to Web Speech synthesis when offline or TTS endpoint is unavailable
      }
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        setSpeakingAudioId(null);
        playbackEndWaiterRef.current = null;
        resolve();
      };
      playbackEndWaiterRef.current = done;
      const res = speakEnglishText(clean, ttsRate, undefined, {
        onEnd: done,
        onError: done,
      });
      if (!res.ok) {
        done();
      } else {
        window.setTimeout(done, Math.min(18000, Math.max(3000, clean.length * 95)));
      }
    });
  };

  // Streamed SSE client for full turn OR evaluate_only (for Gemini Live spoken turns)
  const runStreamingRoleplayRequest = async (params: {
    userText?: string;
    audioBase64?: string;
    audioMimeType?: string;
    transcriptSource?: 'gemini_live' | 'gemini_transcribe' | 'web_speech' | 'typed';
    mode: 'full' | 'evaluate_only';
    existingUserMsgId?: string;
  }) => {
    const scenarioSnapshot = activeScenario;
    const historyTurns: RoleplayHistoryTurn[] = messagesRef.current
      .filter((m) => !m.streaming && Boolean(m.textEn.trim()))
      .slice(-10)
      .map((m) => ({ role: m.role, textEn: m.textEn }));

    const userMsgId = params.existingUserMsgId ?? `user-${Date.now()}`;
    const aiMsgId = `ai-${Date.now() + 1}`;

    if (params.mode === 'full') {
      const initialUserText = params.userText?.trim() || '正在识别语音内容...';
      const userMsg: RoleplayMessage = {
        id: userMsgId,
        role: 'user',
        textEn: initialUserText,
        transcriptSource: params.transcriptSource ?? 'typed',
        evaluating: true,
        timestamp: formatClockNow(),
      };
      const aiPlaceholder: RoleplayMessage = {
        id: aiMsgId,
        role: 'ai',
        textEn: '',
        streaming: true,
        timestamp: formatClockNow(),
      };
      setMessages((prev) => [...prev, userMsg, aiPlaceholder]);
      setSelectedTurnId(userMsgId);
    } else if (params.existingUserMsgId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === params.existingUserMsgId ? { ...m, evaluating: true } : m)),
      );
      setSelectedTurnId(params.existingUserMsgId);
    }

    setErrorMsg(null);
    if (params.mode === 'full') {
      setIsStreaming(true);
    }
    setEvalStageMessage('正在流式连接 Gemini 纠错与对话引擎...');

    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      const resp = await fetch('/api/speaking/roleplay/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          scenarioTitle: scenarioSnapshot.title,
          scenarioTitleEn: scenarioSnapshot.titleEn,
          aiRoleName: scenarioSnapshot.aiRoleName,
          aiRoleDesc: scenarioSnapshot.aiRoleDesc,
          userRoleName: scenarioSnapshot.userRoleName,
          targetExpressions: scenarioSnapshot.targetExpressions,
          history: historyTurns,
          userText: params.userText,
          audioBase64: params.audioBase64,
          audioMimeType: params.audioMimeType,
          mode: params.mode,
        }),
      });

      if (!resp.ok || !resp.body) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `流式评测请求失败 (HTTP ${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let finalUserText = params.userText?.trim() ?? '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          const parsed = parseSseEventBlock(block);
          if (!parsed) continue;
          const payload = (parsed.data ?? {}) as Record<string, unknown>;

          if (parsed.event === 'transcript') {
            const recognized = String(payload.text ?? '').trim();
            if (recognized) {
              finalUserText = recognized;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === userMsgId
                    ? { ...m, textEn: recognized, transcriptSource: 'gemini_transcribe' }
                    : m,
                ),
              );
            }
          } else if (parsed.event === 'eval_stage') {
            if (typeof payload.message === 'string') {
              setEvalStageMessage(payload.message);
            }
          } else if (parsed.event === 'reply_delta' && params.mode === 'full') {
            const delta = String(payload.delta ?? '');
            if (delta) {
              setMessages((prev) =>
                prev.map((m) => (m.id === aiMsgId ? { ...m, textEn: `${m.textEn}${delta}` } : m)),
              );
            }
          } else if (parsed.event === 'reply_done' && params.mode === 'full') {
            const textEn = String(payload.textEn ?? '').trim();
            const textZh = String(payload.textZh ?? '').trim();
            setMessages((prev) =>
              prev.map((m) =>
                m.id === aiMsgId
                  ? {
                      ...m,
                      textEn: textEn || m.textEn,
                      textZh: textZh || m.textZh,
                      streaming: false,
                    }
                  : m,
              ),
            );
            if (autoSpeakAi && textEn && voiceCallMode !== 'live_ws') {
              await playGeminiVoiceOrFallback(textEn, aiMsgId);
            }
          } else if (parsed.event === 'eval_done') {
            const evaluation = payload as unknown as RoleplayTurnEvaluation;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === userMsgId ? { ...m, evaluating: false, evaluation } : m,
              ),
            );
            setEvalStageMessage(null);
            onTurnEvaluated?.({
              scenarioTitle: scenarioSnapshot.title,
              score: evaluation.overallScore,
              spokenText: finalUserText,
              feedbackZh: evaluation.praiseZh,
            });
          } else if (parsed.event === 'error') {
            throw new Error(String(payload.message ?? 'Gemini 流式评测异常'));
          }
        }
      }
    } catch (err: unknown) {
      if ((err as Error)?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : '流式角色扮演请求失败，请检查网络连接或 API 密钥配置。';
      setErrorMsg(msg);
      setMessages((prev) =>
        prev
          .map((m) => (m.id === userMsgId ? { ...m, evaluating: false } : m))
          .filter((m) => !(m.id === aiMsgId && !m.textEn.trim())),
      );
    } finally {
      if (params.mode === 'full') {
        setIsStreaming(false);
      }
      setEvalStageMessage(null);
    }
  };

  const handleSendTextTurn = async (textOverride?: string) => {
    const clean = (textOverride ?? inputText).trim();
    if (!clean || isStreaming) return;
    if (!textOverride) setInputText('');

    if (liveStatus === 'active' && liveWsRef.current?.readyState === WebSocket.OPEN) {
      const userMsgId = `user-live-txt-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          role: 'user',
          textEn: clean,
          transcriptSource: 'typed',
          evaluating: true,
          timestamp: formatClockNow(),
        },
      ]);
      liveWsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
      void runStreamingRoleplayRequest({
        userText: clean,
        transcriptSource: 'typed',
        mode: 'evaluate_only',
        existingUserMsgId: userMsgId,
      });
      return;
    }

    await runStreamingRoleplayRequest({
      userText: clean,
      transcriptSource: 'typed',
      mode: 'full',
    });
  };

  const handleToggleMicRecordTurn = async () => {
    if (isRecordingTurn) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecordingTurn(false);
      return;
    }

    if (isStreaming) return;
    setErrorMsg(null);
    liveTranscriptPreviewRef.current = '';

    // Start Web Speech interim preview if supported alongside MediaRecorder
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognitionLike;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognitionLike;
    };
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (RecCtor) {
      try {
        const rec = new RecCtor();
        rec.lang = 'en-US';
        rec.interimResults = true;
        rec.continuous = true;
        rec.maxAlternatives = 1;
        rec.onresult = (ev) => {
          const parts: string[] = [];
          for (let i = 0; i < ev.results.length; i++) {
            parts.push(ev.results[i][0].transcript);
          }
          const latest = parts.join(' ').trim();
          liveTranscriptPreviewRef.current = latest;
          if (latest) setInputText(latest);
        };
        rec.onerror = () => {
          // Ignore SpeechRecognition errors when MediaRecorder handles Gemini audio transcription
        };
        recognitionRef.current = rec;
        rec.start();
      } catch {
        recognitionRef.current = null;
      }
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMsg('当前环境未检测到可用麦克风录音设备，你可以直接在下方输入英文句子参与角色扮演与实时纠错。');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          turnInputCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.78;
          src.connect(analyser);
          setTurnInputAnalyser(analyser);
        }
      } catch {
        setTurnInputAnalyser(null);
      }

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'];
      const chosenType = preferredTypes.find((t) =>
        typeof MediaRecorder.isTypeSupported === 'function' ? MediaRecorder.isTypeSupported(t) : false,
      );
      const recorder = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        stopTurnInputAudioGraph();
        const mime = (chosenType || recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(audioChunksRef.current, { type: mime });
        const webSpeechText = liveTranscriptPreviewRef.current.trim();
        setInputText('');

        if (blob.size > 0) {
          try {
            const b64 = await blobToBase64DataUrl(blob);
            await runStreamingRoleplayRequest({
              audioBase64: b64,
              audioMimeType: mime,
              userText: webSpeechText || undefined,
              transcriptSource: webSpeechText ? 'web_speech' : 'gemini_transcribe',
              mode: 'full',
            });
            return;
          } catch {
            // Fall through to text if available
          }
        }
        if (webSpeechText) {
          await runStreamingRoleplayRequest({
            userText: webSpeechText,
            transcriptSource: 'web_speech',
            mode: 'full',
          });
        }
      };

      setRecordingSec(0);
      recorder.start();
      setIsRecordingTurn(true);
    } catch {
      stopTurnInputAudioGraph();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setErrorMsg('无法访问麦克风，请允许麦克风权限或直接在下方输入英文句子体验实时流式纠错。');
    }
  };

  const beginVadUtteranceArm = () => {
    if (!vadActiveRef.current || !liveMicStreamRef.current) return;
    stopVadCaptureUtterance();
    vadInterimRef.current = '';
    setLiveInputInterim('');
    vadStateRef.current = { speechStartedAt: null, lastSpeechAt: null, hasSpeech: false };

    const stream = liveMicStreamRef.current;
    if (typeof MediaRecorder !== 'undefined') {
      try {
        const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'];
        const chosenType = preferredTypes.find((t) =>
          typeof MediaRecorder.isTypeSupported === 'function'
            ? MediaRecorder.isTypeSupported(t)
            : false,
        );
        const rec = chosenType
          ? new MediaRecorder(stream, { mimeType: chosenType })
          : new MediaRecorder(stream);
        vadRecChunksRef.current = [];
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            vadRecChunksRef.current.push(ev.data);
          }
        };
        rec.start(250);
        vadRecorderRef.current = rec;
      } catch {
        vadRecorderRef.current = null;
      }
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognitionLike;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognitionLike;
    };
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (RecCtor) {
      try {
        const sr = new RecCtor();
        sr.lang = 'en-US';
        sr.interimResults = true;
        sr.continuous = true;
        sr.maxAlternatives = 1;
        sr.onresult = (ev) => {
          const parts: string[] = [];
          for (let i = 0; i < ev.results.length; i++) {
            parts.push(ev.results[i][0].transcript);
          }
          const latest = parts.join(' ').trim();
          vadInterimRef.current = latest;
          setLiveInputInterim(latest);
        };
        sr.onerror = () => {
          // MediaRecorder + Gemini Transcribe handles speech capture if browser speech fails
        };
        vadSpeechRecRef.current = sr;
        sr.start();
      } catch {
        vadSpeechRecRef.current = null;
      }
    }

    setVadPhase('listening');
  };

  const commitVadUtteranceNow = async () => {
    if (!vadActiveRef.current || vadBusyRef.current) return;
    vadBusyRef.current = true;
    setVadPhase('processing');
    vadStateRef.current = { speechStartedAt: null, lastSpeechAt: null, hasSpeech: false };

    const rec = vadRecorderRef.current;
    const sr = vadSpeechRecRef.current;
    vadRecorderRef.current = null;
    vadSpeechRecRef.current = null;

    if (sr) {
      try {
        sr.stop();
      } catch {
        // ignore
      }
    }

    let audioBlob: Blob | null = null;
    let audioMime = 'audio/webm';
    if (rec && rec.state !== 'inactive') {
      audioMime = (rec.mimeType || 'audio/webm').split(';')[0];
      audioBlob = await new Promise<Blob>((resolve) => {
        rec.onstop = () => {
          resolve(new Blob(vadRecChunksRef.current, { type: audioMime }));
        };
        try {
          rec.stop();
        } catch {
          resolve(new Blob([], { type: audioMime }));
        }
      });
    }

    const transcriptText = vadInterimRef.current.trim();
    vadInterimRef.current = '';
    setLiveInputInterim('');

    try {
      if (audioBlob && audioBlob.size > 0) {
        const b64 = await blobToBase64DataUrl(audioBlob);
        if (autoSpeakAi) setVadPhase('ai_speaking');
        await runStreamingRoleplayRequest({
          audioBase64: b64,
          audioMimeType: audioMime,
          userText: transcriptText || undefined,
          transcriptSource: transcriptText ? 'web_speech' : 'gemini_transcribe',
          mode: 'full',
        });
      } else if (transcriptText) {
        if (autoSpeakAi) setVadPhase('ai_speaking');
        await runStreamingRoleplayRequest({
          userText: transcriptText,
          transcriptSource: 'web_speech',
          mode: 'full',
        });
      }
    } finally {
      vadBusyRef.current = false;
      if (vadActiveRef.current) {
        beginVadUtteranceArm();
      }
    }
  };

  const startContinuousVadCall = async (noticeMsg?: string, existingStream?: MediaStream) => {
    try {
      const stream =
        existingStream ?? (await navigator.mediaDevices.getUserMedia({ audio: true }));
      liveMicStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const inputCtx = new AudioCtx();
      liveInputCtxRef.current = inputCtx;
      const source = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      vadAnalyserRef.current = analyser;
      vadTimeBufRef.current = new Uint8Array(analyser.fftSize);
      setLiveInputAnalyser(analyser);

      vadActiveRef.current = true;
      vadBusyRef.current = false;
      setVoiceCallMode('vad_continuous');
      setCallModeNotice(
        noticeMsg ??
          '智能连续语音连麦已接通：请直接用英语说话，停顿约 1.3 秒自动提交并实时纠错评分。',
      );
      setErrorMsg(null);
      beginVadUtteranceArm();

      vadTimerRef.current = window.setInterval(() => {
        if (!vadActiveRef.current || vadBusyRef.current || !vadAnalyserRef.current || !vadTimeBufRef.current) {
          return;
        }
        if (isMicMutedRef.current) {
          setLiveMicLevel(0);
          return;
        }
        vadAnalyserRef.current.getByteTimeDomainData(vadTimeBufRef.current);
        let sumSq = 0;
        const buf = vadTimeBufRef.current;
        for (let i = 0; i < buf.length; i++) {
          const norm = (buf[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / buf.length);
        setLiveMicLevel(Math.min(1, rms * 5.2));

        const step = computeVadTurnAction({
          state: vadStateRef.current,
          rmsLevel: rms,
          nowMs: Date.now(),
          hasInterimTranscript: Boolean(vadInterimRef.current.trim()),
        });
        vadStateRef.current = step.nextState;

        if (step.action === 'speech_active') {
          setVadPhase('speech_active');
        } else if (step.action === 'commit_utterance') {
          void commitVadUtteranceNow();
        }
      }, 120);
    } catch {
      stopLiveSession();
      setErrorMsg('未能获取麦克风权限，请在浏览器地址栏允许麦克风访问，或直接在下方输入英文对话。');
    }
  };

  // Start / Stop Hands-Free Voice Link (Gemini Live Duplex WS -> Automatic Continuous VAD Fallback)
  const handleToggleLiveVoice = async () => {
    if (liveStatus !== 'idle') {
      stopLiveSession();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('当前浏览器环境不支持麦克风实时采音，请使用上方录音按钮或文字对话模式。');
      return;
    }

    setErrorMsg(null);
    setCallModeNotice(null);
    liveReadyRef.current = false;
    liveErrorReportedRef.current = false;
    setVoiceCallMode('connecting');
    stopTurnPlayback();

    let liveWsSupported = true;
    try {
      const healthRes = await fetch('/api/speaking/live-health');
      if (healthRes.ok) {
        const health = (await healthRes.json()) as { liveWsSupported?: boolean };
        if (health.liveWsSupported === false) {
          liveWsSupported = false;
        }
      }
    } catch {
      // Keep liveWsSupported true and let WS try, then fall back cleanly on error
    }

    if (!liveWsSupported) {
      await startContinuousVadCall(
        '已自动启用「智能连续语音连麦」：无需手动按键，直接开口说话即可自动断句、流式回复与实时纠错评分。',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      liveMicStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      liveInputCtxRef.current = inputCtx;
      liveOutputCtxRef.current = outputCtx;
      liveNextPlayTimeRef.current = outputCtx.currentTime;

      const outAnalyser = outputCtx.createAnalyser();
      outAnalyser.fftSize = 256;
      outAnalyser.smoothingTimeConstant = 0.78;
      outAnalyser.connect(outputCtx.destination);
      setLiveOutputAnalyser(outAnalyser);

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/speaking-live`);
      liveWsRef.current = ws;

      const fallbackFromWsToVad = async () => {
        if (liveReadyRef.current || liveErrorReportedRef.current) return;
        liveErrorReportedRef.current = true;
        if (liveWsRef.current) {
          try {
            liveWsRef.current.close();
          } catch {
            // ignore
          }
          liveWsRef.current = null;
        }
        if (liveInputCtxRef.current) {
          void liveInputCtxRef.current.close().catch(() => {});
          liveInputCtxRef.current = null;
        }
        if (liveOutputCtxRef.current) {
          void liveOutputCtxRef.current.close().catch(() => {});
          liveOutputCtxRef.current = null;
        }
        setLiveOutputAnalyser(null);
        await startContinuousVadCall(
          'Live 直连通道暂不可用，已无缝切换为「智能连续语音连麦」（自动断句 + AI 语音回复 + 实时纠错评分）。',
          stream,
        );
      };

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'setup',
            scenarioTitle: activeScenario.title,
            scenarioTitleEn: activeScenario.titleEn,
            aiRoleName: activeScenario.aiRoleName,
            aiRoleDesc: activeScenario.aiRoleDesc,
            targetExpressions: activeScenario.targetExpressions,
            voiceName,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
          };

          if (msg.type === 'ready') {
            liveReadyRef.current = true;
            setVoiceCallMode('live_ws');
            setCallModeNotice('Gemini Live 原生双工语音已接通，可直接自由开口对话并打断 AI。');
            const source = inputCtx.createMediaStreamSource(stream);
            const inAnalyser = inputCtx.createAnalyser();
            inAnalyser.fftSize = 256;
            inAnalyser.smoothingTimeConstant = 0.78;
            source.connect(inAnalyser);
            setLiveInputAnalyser(inAnalyser);

            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            liveProcessorRef.current = processor;
            source.connect(processor);
            processor.connect(inputCtx.destination);
            processor.onaudioprocess = (ev) => {
              if (ws.readyState !== WebSocket.OPEN) return;
              if (isMicMutedRef.current) {
                setLiveMicLevel(0);
                return;
              }
              const samples = ev.inputBuffer.getChannelData(0);
              let sumSq = 0;
              for (let i = 0; i < samples.length; i++) {
                sumSq += samples[i] * samples[i];
              }
              setLiveMicLevel(Math.min(1, Math.sqrt(sumSq / samples.length) * 6));
              const base64 = float32PcmToBase64(samples);
              ws.send(JSON.stringify({ type: 'audio', data: base64 }));
            };
          } else if (msg.type === 'audio' && msg.data && liveOutputCtxRef.current) {
            const floatSamples = base64Pcm16ToFloat32(msg.data);
            const ctx = liveOutputCtxRef.current;
            const buffer = ctx.createBuffer(1, floatSamples.length, 24000);
            buffer.getChannelData(0).set(floatSamples);
            const srcNode = ctx.createBufferSource();
            srcNode.buffer = buffer;
            srcNode.connect(outAnalyser);
            const startAt = Math.max(ctx.currentTime, liveNextPlayTimeRef.current);
            srcNode.start(startAt);
            liveNextPlayTimeRef.current = startAt + buffer.duration;
          } else if (msg.type === 'input_transcript' && msg.text) {
            liveUserTranscriptBufRef.current = `${liveUserTranscriptBufRef.current}${msg.text}`;
            setLiveInputInterim(liveUserTranscriptBufRef.current.trim());
          } else if (msg.type === 'output_transcript' && msg.text) {
            liveAiTranscriptBufRef.current = `${liveAiTranscriptBufRef.current}${msg.text}`;
            setLiveOutputInterim(liveAiTranscriptBufRef.current.trim());
          } else if (msg.type === 'turn_complete') {
            const spokenTurn = liveUserTranscriptBufRef.current.trim();
            const aiTurn = liveAiTranscriptBufRef.current.trim();
            liveUserTranscriptBufRef.current = '';
            liveAiTranscriptBufRef.current = '';
            setLiveInputInterim('');
            setLiveOutputInterim('');

            const nextMsgs: RoleplayMessage[] = [];
            let newUserMsgId: string | null = null;
            if (spokenTurn) {
              newUserMsgId = `user-live-${Date.now()}`;
              nextMsgs.push({
                id: newUserMsgId,
                role: 'user',
                textEn: spokenTurn,
                transcriptSource: 'gemini_live',
                evaluating: true,
                timestamp: formatClockNow(),
              });
            }
            if (aiTurn) {
              nextMsgs.push({
                id: `ai-live-${Date.now() + 1}`,
                role: 'ai',
                textEn: aiTurn,
                timestamp: formatClockNow(),
              });
            }
            if (nextMsgs.length > 0) {
              setMessages((prev) => [...prev, ...nextMsgs]);
            }
            if (newUserMsgId && spokenTurn) {
              void runStreamingRoleplayRequest({
                userText: spokenTurn,
                transcriptSource: 'gemini_live',
                mode: 'evaluate_only',
                existingUserMsgId: newUserMsgId,
              });
            }
          } else if (msg.type === 'interrupted') {
            if (liveOutputCtxRef.current) {
              liveNextPlayTimeRef.current = liveOutputCtxRef.current.currentTime;
            }
          } else if (msg.type === 'error') {
            if (!liveReadyRef.current) {
              void fallbackFromWsToVad();
            } else {
              liveErrorReportedRef.current = true;
              setErrorMsg(msg.message || 'Gemini Live 实时语音连接异常');
              stopLiveSession();
            }
          } else if (msg.type === 'session_closed') {
            if (!liveReadyRef.current) {
              void fallbackFromWsToVad();
            } else {
              stopLiveSession();
            }
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onerror = () => {
        if (!liveReadyRef.current) {
          void fallbackFromWsToVad();
        } else {
          stopLiveSession();
        }
      };

      ws.onclose = () => {
        if (!liveReadyRef.current) {
          void fallbackFromWsToVad();
        } else {
          stopLiveSession();
        }
      };
    } catch {
      setErrorMsg('未能获取麦克风权限，请在浏览器地址栏允许麦克风访问，或直接通过下方文字/录音继续。');
      stopLiveSession();
    }
  };

  const handleCreateCustomScenario = (e: React.FormEvent) => {
    e.preventDefault();
    const title = customTitle.trim();
    if (!title) return;
    const created: RoleplayScenarioPreset = {
      id: `custom-${Date.now()}`,
      title,
      titleEn: title,
      aiRoleName: customAiRole.trim() || 'Speaking Partner',
      aiRoleDesc:
        customGoal.trim() || `Engage in a natural junior high English conversation about "${title}".`,
      userRoleName: 'Student',
      goalZh: customGoal.trim() || `围绕「${title}」开展开放式英语角色扮演对话。`,
      openingLineEn: `Hi! Let's talk about ${title}. How would you like to start our conversation?`,
      openingLineZh: `你好！我们一起来聊聊「${title}」吧，你想怎么开始这段对话？`,
      targetExpressions: ['In my opinion...', 'Could you tell me...?', 'What about you?'],
      starterPromptsEn: [
        `Hi! I'd like to talk about ${title}.`,
        'Could you share your idea with me first?',
      ],
      sourceLabel: '自定义情景',
    };
    setCustomScenario(created);
    setSelectedScenarioId(created.id);
    setShowCustomForm(false);
    resetConversationForScenario(created);
  };

  const handleSaveCurrentSession = () => {
    const record = buildRoleplaySessionRecord({
      sessionId: activeSessionId,
      scenario: activeScenario,
      voiceName,
      messages,
      createdAt: sessionCreatedAtRef.current,
    });
    if (!record) {
      setErrorMsg('请先完成至少一轮口语表达后再保存复盘记录。');
      return;
    }
    const updated = upsertRoleplaySessionRecord(record, studentId);
    setHistoryRecords(updated);
    setSaveFeedbackText('已保存至历史记录');
    window.setTimeout(() => setSaveFeedbackText(null), 2400);
  };

  const handleExportSession = (record: RoleplaySessionRecord, ext: 'md' | 'json') => {
    const filename = buildRoleplayExportFilename(record, ext);
    if (ext === 'md') {
      triggerFileDownload(
        filename,
        formatRoleplaySessionAsMarkdown(record),
        'text/markdown;charset=utf-8',
      );
    } else {
      triggerFileDownload(
        filename,
        formatRoleplaySessionAsJson(record),
        'application/json;charset=utf-8',
      );
    }
  };

  const handleExportCurrentSession = (ext: 'md' | 'json') => {
    const record = buildRoleplaySessionRecord({
      sessionId: activeSessionId,
      scenario: activeScenario,
      voiceName,
      messages,
      createdAt: sessionCreatedAtRef.current,
    });
    if (!record) {
      setErrorMsg('请先完成至少一轮英语对话再导出复盘文件。');
      return;
    }
    const updated = upsertRoleplaySessionRecord(record, studentId);
    setHistoryRecords(updated);
    handleExportSession(record, ext);
  };

  const handleLoadHistorySession = (record: RoleplaySessionRecord) => {
    streamAbortRef.current?.abort();
    stopLiveSession();
    stopTurnPlayback();

    const matchedPreset = availableScenarios.find((s) => s.id === record.scenarioId);
    if (!matchedPreset) {
      setCustomScenario(buildScenarioPresetFromHistoryRecord(record));
    }
    setSelectedScenarioId(record.scenarioId);
    setVoiceName(record.voiceName);
    setActiveSessionId(record.id);
    sessionCreatedAtRef.current = record.createdAt;
    setMessages(record.messages);
    const lastUser = [...record.messages].reverse().find((m) => m.role === 'user');
    setSelectedTurnId(lastUser?.id ?? null);
    setErrorMsg(null);
    setEvalStageMessage(null);
    setIsStreaming(false);
    setSaveFeedbackText('已载入历史对话，可继续对话或点击任意回合查看纠错');
    window.setTimeout(() => setSaveFeedbackText(null), 3200);
  };

  // Determine which student turn is currently inspected in the right-side Real-Time Error Correction Dashboard
  const inspectedUserMessage = useMemo(() => {
    const userMsgs = messages.filter((m) => m.role === 'user');
    if (userMsgs.length === 0) return null;
    if (selectedTurnId) {
      const found = userMsgs.find((m) => m.id === selectedTurnId);
      if (found) return found;
    }
    return userMsgs[userMsgs.length - 1];
  }, [messages, selectedTurnId]);

  const activeEval = inspectedUserMessage?.evaluation;
  const quickStarters = activeEval?.nextHintEn
    ? [activeEval.nextHintEn]
    : activeScenario.starterPromptsEn;

  const userTurnCount = useMemo(
    () => messages.filter((m) => m.role === 'user' && Boolean(m.textEn.trim())).length,
    [messages],
  );

  const expressionCoverage = useMemo(
    () => evaluateTargetExpressionCoverage(messages, activeScenario.targetExpressions),
    [messages, activeScenario.targetExpressions],
  );

  const sessionSummary = useMemo(
    () => computeRoleplaySessionSummary(messages),
    [messages],
  );

  const waveformMode: RoleplayWaveformMode =
    liveStatus === 'connecting'
      ? 'live-connecting'
      : liveStatus === 'active'
        ? voiceCallMode === 'vad_continuous' && speakingAudioId !== null
          ? 'ai-speaking'
          : voiceCallMode === 'vad_continuous' && vadPhase === 'processing'
            ? 'streaming'
            : 'live-active'
        : isRecordingTurn
          ? 'recording'
          : speakingAudioId !== null
            ? 'ai-speaking'
            : isStreaming
              ? 'streaming'
              : 'idle';

  return (
    <div
      data-testid="gemini-roleplay-panel"
      data-immersive={isImmersiveFocus ? 'true' : 'false'}
      className={
        isImmersiveFocus
          ? 'fixed inset-0 z-50 bg-slate-50 overflow-y-auto p-4 sm:p-6 space-y-5'
          : 'space-y-5'
      }
    >
      {/* Top Scenario & Voice Control Deck */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>沉浸式 AI 英语情景对话 · 自由连麦 & 实时纠错评分</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{activeScenario.sourceLabel}</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
              {activeScenario.title}
              <span className="text-sm font-normal text-slate-500 ml-2">
                {activeScenario.titleEn}
              </span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              对话角色：AI 扮演 <strong className="text-slate-900">{activeScenario.aiRoleName}</strong> · 你扮演{' '}
              <strong className="text-slate-900">{activeScenario.userRoleName}</strong> · 训练目标：{activeScenario.goalZh}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto min-w-0">
            <label className="flex items-center gap-1.5 text-xs text-slate-600 max-w-full min-w-0">
              <span className="whitespace-nowrap">AI 音色</span>
              <select
                aria-label="选择 Gemini 语音音色"
                data-testid="roleplay-voice-select"
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value as RoleplayVoiceName)}
                className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white text-slate-800 max-w-full min-w-0"
              >
                {ROLEPLAY_VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              data-testid="roleplay-live-toggle-btn"
              onClick={() => void handleToggleLiveVoice()}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                liveStatus === 'active'
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : liveStatus === 'connecting'
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {liveStatus === 'active' ? (
                <>
                  <PhoneOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>结束自由连麦</span>
                </>
              ) : liveStatus === 'connecting' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>正在接通麦克风连麦...</span>
                </>
              ) : (
                <>
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>开启自由连麦通话</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="roleplay-immersive-toggle"
              onClick={() => setIsImmersiveFocus((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors ${
                isImmersiveFocus
                  ? 'border-blue-600 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isImmersiveFocus ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>退出沉浸模式</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>沉浸对话模式</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="roleplay-history-toggle-btn"
              onClick={() => setHistoryDrawerOpen(true)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              <span className="font-mono tabular-nums">历史复盘 ({historyRecords.length})</span>
            </button>

            <button
              type="button"
              data-testid="roleplay-reset-btn"
              onClick={() => resetConversationForScenario(activeScenario)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>重新开局</span>
            </button>
          </div>
        </div>

        {/* Scenario Switcher Strip */}
        <div className="flex flex-wrap items-center gap-2">
          {availableScenarios.map((sc) => {
            const active = sc.id === activeScenario.id;
            return (
              <button
                key={sc.id}
                type="button"
                data-testid={`roleplay-scenario-${sc.id}`}
                onClick={() => {
                  setSelectedScenarioId(sc.id);
                  resetConversationForScenario(sc);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {sc.title}
              </button>
            );
          })}
          {customScenario && (
            <button
              type="button"
              onClick={() => {
                setSelectedScenarioId(customScenario.id);
                resetConversationForScenario(customScenario);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                activeScenario.id === customScenario.id
                  ? 'border-blue-600 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {customScenario.title}
            </button>
          )}
          <button
            type="button"
            data-testid="roleplay-custom-scenario-toggle"
            onClick={() => setShowCustomForm((v) => !v)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-dashed border-slate-300 text-slate-600 hover:text-blue-700 hover:border-blue-400 inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>自定义对话场景</span>
          </button>
        </div>

        {/* Inline Custom Scenario Creator */}
        {showCustomForm && (
          <form
            onSubmit={handleCreateCustomScenario}
            data-testid="roleplay-custom-form"
            className="rounded-lg border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <label className="text-xs text-slate-700 space-y-1">
              <span>自定义话题名称</span>
              <input
                type="text"
                required
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="例如：向外国笔友介绍端午节"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-900"
              />
            </label>
            <label className="text-xs text-slate-700 space-y-1">
              <span>AI 扮演角色</span>
              <input
                type="text"
                value={customAiRole}
                onChange={(e) => setCustomAiRole(e.target.value)}
                placeholder="例如：Pen Pal Emily"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-900"
              />
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customGoal}
                onChange={(e) => setCustomGoal(e.target.value)}
                placeholder="情景目标（可选）"
                className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-900"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
              >
                创建情景
              </button>
            </div>
          </form>
        )}

        {/* Target Expressions Mission Tracker */}
        {expressionCoverage.totalCount > 0 && (
          <div
            data-testid="roleplay-target-progress"
            className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2 text-slate-600">
              <span className="font-medium text-slate-800 whitespace-nowrap">
                情景必练句型 ({expressionCoverage.usedCount}/{expressionCoverage.totalCount})
              </span>
              {expressionCoverage.items.map((item) => (
                <button
                  key={item.expression}
                  type="button"
                  onClick={() => setInputText((prev) => (prev ? `${prev} ${item.expression.replace('...', '')}` : item.expression.replace('...', '')))}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-left transition-colors ${
                    item.matched
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400'
                  }`}
                >
                  {item.matched && <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />}
                  <span>{item.expression}</span>
                </button>
              ))}
            </div>
            <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap">
              达成率 {expressionCoverage.completionPct}%
            </span>
          </div>
        )}

        {/* Active Free Voice Call Status Bar */}
        {liveStatus === 'active' && (
          <div
            data-testid="roleplay-live-banner"
            className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900"
          >
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse shrink-0" aria-hidden="true" />
              <span className="font-medium">
                {callModeNotice ||
                  (voiceCallMode === 'vad_continuous'
                    ? vadPhase === 'speech_active'
                      ? '检测到人声，停顿后将自动识别并纠错评分...'
                      : vadPhase === 'processing'
                        ? '正在流式生成角色回复与纠错诊断...'
                        : vadPhase === 'ai_speaking'
                          ? 'AI 语音回复中，播完后自动恢复聆听...'
                          : `智能连续语音连麦聆听中（${voiceName}）— 请直接开口说英语`
                    : `Gemini Live 实时双工语音已接通（${voiceName}）— 请直接用英语自然开口对话`)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="roleplay-mic-mute-btn"
                onClick={() => setIsMicMuted((m) => !m)}
                className={`px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                  isMicMuted
                    ? 'border-amber-300 bg-amber-100 text-amber-900'
                    : 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100/50'
                }`}
              >
                {isMicMuted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>已静音</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>静音</span>
                  </>
                )}
              </button>
              {voiceCallMode === 'vad_continuous' && vadPhase === 'speech_active' && (
                <button
                  type="button"
                  data-testid="roleplay-vad-commit-btn"
                  onClick={() => void commitVadUtteranceNow()}
                  className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
                >
                  立即发送本句
                </button>
              )}
              <div className="flex items-center gap-2">
                <span className="text-emerald-700 whitespace-nowrap">麦克风音量</span>
                <div className="w-20 h-2 bg-emerald-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-75"
                    style={{ width: `${Math.round(liveMicLevel * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Split Workspace: Left Dialogue Stage + Right Streaming Error Correction */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Zone (7 cols): Voice & Multi-Turn Roleplay Dialogue */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-800">
              <span>自由对话互动流 · 共 {userTurnCount} 轮口语表达</span>
              {saveFeedbackText && (
                <span
                  data-testid="roleplay-save-feedback"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700"
                >
                  <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{saveFeedbackText}</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
              <button
                type="button"
                data-testid="roleplay-save-btn"
                disabled={userTurnCount === 0}
                onClick={handleSaveCurrentSession}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-700 disabled:opacity-40 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Save className="w-3 h-3" aria-hidden="true" />
                <span>保存复盘</span>
              </button>
              <button
                type="button"
                data-testid="roleplay-export-md-btn"
                disabled={userTurnCount === 0}
                onClick={() => handleExportCurrentSession('md')}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-700 disabled:opacity-40 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
              >
                <FileText className="w-3 h-3" aria-hidden="true" />
                <span>导出 .md</span>
              </button>
              <button
                type="button"
                data-testid="roleplay-export-json-btn"
                disabled={userTurnCount === 0}
                onClick={() => handleExportCurrentSession('json')}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-700 disabled:opacity-40 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
              >
                <FileJson className="w-3 h-3" aria-hidden="true" />
                <span>JSON</span>
              </button>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSpeakAi}
                  onChange={(e) => setAutoSpeakAi(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>自动语音回复</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showZhTranslations}
                  onChange={(e) => setShowZhTranslations(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>参考译文</span>
              </label>
            </div>
          </div>

          {/* Message List */}
          <div
            ref={chatScrollContainerRef}
            data-testid="roleplay-chat-stream"
            aria-live="polite"
            className="p-4 sm:p-5 space-y-4 min-h-[210px] max-h-[460px] overflow-y-auto"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isInspected = isUser && inspectedUserMessage?.id === msg.id;
              return (
                <div
                  key={msg.id}
                  data-testid={`roleplay-msg-${msg.role}`}
                  className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isUser ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {isUser ? (
                      <User className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Bot className="w-4 h-4" aria-hidden="true" />
                    )}
                  </div>

                  <div
                    onClick={() => {
                      if (isUser) setSelectedTurnId(msg.id);
                    }}
                    className={`max-w-[85%] rounded-xl px-4 py-3 space-y-1.5 text-sm transition-colors ${
                      isUser
                        ? `cursor-pointer border ${
                            isInspected
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-blue-50 text-slate-900 border-blue-200 hover:border-blue-400'
                          }`
                        : 'bg-slate-50 border border-slate-200 text-slate-900'
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between gap-3 text-[11px] ${
                        isInspected ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      <span>
                        {isUser ? activeScenario.userRoleName : activeScenario.aiRoleName} ·{' '}
                        {msg.timestamp}
                      </span>
                      {isUser && msg.evaluating && (
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>纠错评测中</span>
                        </span>
                      )}
                      {isUser && msg.evaluation && (
                        <span className="font-mono font-semibold tabular-nums">
                          {msg.evaluation.overallScore} 分
                        </span>
                      )}
                    </div>

                    <p className="leading-relaxed whitespace-pre-wrap">
                      {msg.textEn}
                      {msg.streaming && (
                        <span
                          className="inline-block w-1.5 h-4 ml-1 align-middle bg-blue-600 animate-pulse"
                          aria-hidden="true"
                        />
                      )}
                    </p>

                    {!isUser && showZhTranslations && msg.textZh && (
                      <p className="text-xs text-slate-600 pt-1 border-t border-slate-200/70">
                        {msg.textZh}
                      </p>
                    )}

                    {!isUser && msg.textEn && !msg.streaming && (
                      <div className="pt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (speakingAudioId === msg.id) {
                              stopTurnPlayback();
                            } else {
                              void playGeminiVoiceOrFallback(msg.textEn, msg.id);
                            }
                          }}
                          className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1 font-medium"
                        >
                          {speakingAudioId === msg.id ? (
                            <>
                              <Square className="w-3 h-3" aria-hidden="true" />
                              <span>停止朗读</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3" aria-hidden="true" />
                              <span>Gemini 语音朗读</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Live Voice Interim Transcripts */}
            {liveInputInterim && (
              <div className="flex items-start gap-3 flex-row-reverse">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <Mic className="w-4 h-4 animate-pulse" />
                </div>
                <div className="max-w-[82%] rounded-xl px-4 py-2.5 bg-blue-50/70 border border-dashed border-blue-300 text-sm text-slate-700">
                  <div className="text-[11px] text-blue-700 mb-0.5">实时语音识别中...</div>
                  <div>{liveInputInterim}</div>
                </div>
              </div>
            )}

            {liveOutputInterim && (
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="max-w-[82%] rounded-xl px-4 py-2.5 bg-slate-50 border border-dashed border-slate-300 text-sm text-slate-700">
                  <div className="text-[11px] text-slate-500 mb-0.5">AI 实时语音回复中...</div>
                  <div>{liveOutputInterim}</div>
                </div>
              </div>
            )}

          </div>

          {/* Dynamic Speech Waveform Visualizer + Starter Hints + Voice/Text Input Composer */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/50 space-y-3">
            <RoleplayVoiceWaveform
              mode={waveformMode}
              inputAnalyser={liveStatus === 'active' ? liveInputAnalyser : turnInputAnalyser}
              outputAnalyser={liveStatus === 'active' ? liveOutputAnalyser : ttsOutputAnalyser}
              fallbackLevel={liveStatus === 'active' ? liveMicLevel : 0}
              recordingSec={recordingSec}
            />

            {quickStarters.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 mr-1">开口建议：</span>
                {quickStarters.map((hint, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => setInputText(hint)}
                    className="px-2.5 py-1 text-xs text-slate-700 bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-700 rounded-md transition-colors text-left"
                  >
                    {hint}
                  </button>
                ))}
              </div>
            )}

            {errorMsg && (
              <div
                data-testid="roleplay-error-banner"
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap sm:flex-nowrap items-end gap-2">
              <button
                type="button"
                data-testid="roleplay-mic-record-btn"
                disabled={isStreaming || liveStatus === 'active'}
                onClick={() => void handleToggleMicRecordTurn()}
                className={`px-3.5 py-2.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  isRecordingTurn
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-40'
                }`}
              >
                {isRecordingTurn ? (
                  <>
                    <MicOff className="w-4 h-4" aria-hidden="true" />
                    <span className="font-mono tabular-nums">停止并发送 ({recordingSec}s)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>语音说话</span>
                  </>
                )}
              </button>

              <textarea
                rows={2}
                data-testid="roleplay-input"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendTextTurn();
                  }
                }}
                placeholder="用英语说话或直接输入回复（Enter 发送，AI 将流式回复并实时纠错）..."
                className="flex-1 min-w-[200px] border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white text-slate-900 focus:outline-none focus:border-blue-500 resize-none"
              />

              <button
                type="button"
                data-testid="roleplay-send-btn"
                disabled={isStreaming || !inputText.trim()}
                onClick={() => void handleSendTextTurn()}
                className="px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {isStreaming ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>流式评测中</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>发送对话</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Zone (5 cols): Real-Time Streaming Error Correction & Evaluation Dashboard */}
        <div
          data-testid="roleplay-correction-panel"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-6"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">实时纠错流式评测</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                逐轮诊断语法、时态、用词搭配并给出地道升级句型
              </p>
            </div>
            {inspectedUserMessage?.evaluating && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>流式诊断中</span>
              </span>
            )}
          </div>

          {sessionSummary.evaluatedCount > 0 && (
            <div
              data-testid="roleplay-session-scoreboard"
              className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center"
            >
              <div>
                <div className="text-[11px] text-slate-500">本场均分</div>
                <div className="font-display text-lg font-bold font-mono tabular-nums text-blue-700">
                  {sessionSummary.avgOverallScore}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">已评轮次</div>
                <div className="font-display text-lg font-bold font-mono tabular-nums text-slate-900">
                  {sessionSummary.evaluatedCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">累计纠错</div>
                <div className="font-display text-lg font-bold font-mono tabular-nums text-amber-700">
                  {sessionSummary.totalIssuesCount}
                </div>
              </div>
            </div>
          )}

          {!inspectedUserMessage ? (
            <div className="py-10 text-center space-y-2 text-xs text-slate-500">
              <Sparkles className="w-6 h-6 text-slate-300 mx-auto" aria-hidden="true" />
              <div className="font-medium text-slate-700">等待你的第一句英语开口</div>
              <p className="leading-relaxed max-w-xs mx-auto">
                点击左侧「语音说话」、开启「自由连麦通话」或输入一句英语发送后，这里会实时流式展示你的评分与逐项纠错建议。
              </p>
            </div>
          ) : inspectedUserMessage.evaluating && !activeEval ? (
            <div className="py-8 space-y-3" data-testid="roleplay-eval-streaming-state">
              <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{evalStageMessage || '正在逐词核对语法与地道表达...'}</span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <div className="text-slate-500 mb-1">当前评测原句</div>
                <div className="font-medium text-slate-900">{inspectedUserMessage.textEn}</div>
              </div>
            </div>
          ) : activeEval ? (
            <div className="space-y-4" data-testid="roleplay-eval-result">
              {/* Overall Score + 4 Dimensions */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500">本轮口语交际综合得分</div>
                    <div
                      data-testid="roleplay-eval-score"
                      className={`font-display text-3xl font-bold font-mono tabular-nums mt-0.5 ${
                        activeEval.overallScore >= 85
                          ? 'text-emerald-700'
                          : activeEval.overallScore >= 70
                            ? 'text-blue-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {activeEval.overallScore}
                      <span className="text-sm font-normal text-slate-500 ml-1">/ 100</span>
                    </div>
                  </div>
                  {activeEval.providerLabel && (
                    <span className="text-[11px] text-slate-500">{activeEval.providerLabel}</span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  {(
                    [
                      { key: 'grammar', label: '语法准确度', val: activeEval.dimensions.grammar },
                      { key: 'vocabulary', label: '用词地道度', val: activeEval.dimensions.vocabulary },
                      { key: 'fluency', label: '交际流畅度', val: activeEval.dimensions.fluency },
                      { key: 'relevance', label: '情景切题度', val: activeEval.dimensions.relevance },
                    ] as const
                  ).map((dim) => (
                    <div key={dim.key} className="space-y-1">
                      <div className="flex items-center justify-between text-slate-700">
                        <span>{dim.label}</span>
                        <span className="font-mono tabular-nums font-semibold">{dim.val}</span>
                      </div>
                      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full transition-all duration-300"
                          style={{ width: `${dim.val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Praise */}
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{activeEval.praiseZh}</span>
              </div>

              {/* Issues List */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">
                  实时语法与表达纠错（{activeEval.issues.length} 项）
                </div>
                {activeEval.issues.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                    本轮表达语法准确、句式自然，未检测到明显语法或搭配错误。
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeEval.issues.map((issue, idx) => (
                      <div
                        key={idx}
                        data-testid={`roleplay-issue-${idx}`}
                        className="rounded-lg border border-slate-200 p-3 space-y-1 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-amber-800">
                            {getIssueCategoryLabelZh(issue.category)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline gap-1.5 text-xs">
                          {issue.original && (
                            <span className="line-through text-red-700 bg-red-50 px-1.5 py-0.5 rounded">
                              {issue.original}
                            </span>
                          )}
                          <span className="text-slate-400">→</span>
                          <span className="font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded">
                            {issue.corrected}
                          </span>
                        </div>
                        <p className="text-slate-600 leading-relaxed">{issue.explanationZh}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Corrected & Native Upgrade Sentences */}
              <div className="space-y-2.5 pt-1 border-t border-slate-100 text-xs">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">纠错参考表达</span>
                    <button
                      type="button"
                      onClick={() =>
                        void playGeminiVoiceOrFallback(activeEval.correctedSentence, 'eval-corr')
                      }
                      className="text-blue-700 hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>听示范</span>
                    </button>
                  </div>
                  <p className="text-slate-900 text-sm font-medium leading-relaxed">
                    {activeEval.correctedSentence}
                  </p>
                </div>

                <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-blue-900">中考高分升级句式</span>
                    <button
                      type="button"
                      onClick={() =>
                        void playGeminiVoiceOrFallback(activeEval.nativeUpgradeEn, 'eval-up')
                      }
                      className="text-blue-700 hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>听地道发音</span>
                    </button>
                  </div>
                  <p className="text-blue-950 text-sm font-medium leading-relaxed">
                    {activeEval.nativeUpgradeEn}
                  </p>
                </div>
              </div>

              {/* Next Turn Coaching Hint */}
              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">下一轮开口锦囊</span>
                  <button
                    type="button"
                    onClick={() => setInputText(activeEval.nextHintEn)}
                    className="text-blue-700 hover:underline font-medium"
                  >
                    填入输入框
                  </button>
                </div>
                <div className="text-slate-900 font-medium">{activeEval.nextHintEn}</div>
                <div className="text-slate-500">{activeEval.nextHintZh}</div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 py-4">
              本轮对话暂未生成评测结果，请发送新消息后查看实时流式诊断。
            </div>
          )}
        </div>
      </div>

      <RoleplayHistoryDrawer
        open={historyDrawerOpen}
        records={historyRecords}
        activeSessionId={activeSessionId}
        onClose={() => setHistoryDrawerOpen(false)}
        onLoadSession={handleLoadHistorySession}
        onExportMarkdown={(rec) => handleExportSession(rec, 'md')}
        onExportJson={(rec) => handleExportSession(rec, 'json')}
        onDeleteSession={(recordId) => {
          setHistoryRecords(deleteRoleplayHistoryRecord(recordId, studentId));
        }}
        onClearAll={() => {
          setHistoryRecords(clearRoleplayHistorySync(studentId));
        }}
      />
    </div>
  );
};
