import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  SpeechAiCorrectionReport,
  SpeechPracticeScope,
  SpeechWordCorrection,
} from '../types/learning';
import { speakEnglishText } from '../utils/audioSpeech';
import {
  buildLocalSpeechCorrectionReport,
  formatAudioRecordingClock,
} from '../utils/speakingAiAssessment';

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

interface AiSpeechAssessmentPanelProps {
  targetText: string;
  targetZh?: string;
  targetTitle: string;
  scope: SpeechPracticeScope;
  focusHintZh?: string;
  ttsRate: number;
  onScoreRecorded?: (result: {
    score: number;
    spokenText: string;
    feedbackZh: string;
    scope: SpeechPracticeScope;
  }) => void;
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
    reader.onerror = () => reject(new Error('读取录音数据失败'));
    reader.readAsDataURL(blob);
  });
}

export const AiSpeechAssessmentPanel: React.FC<AiSpeechAssessmentPanelProps> = ({
  targetText,
  targetZh,
  targetTitle,
  scope,
  focusHintZh,
  ttsRate,
  onScoreRecorded,
}) => {
  const recognitionRef = useRef<BrowserSpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [spokenText, setSpokenText] = useState('');
  const [isDictating, setIsDictating] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recordedAudioBase64, setRecordedAudioBase64] = useState<string | null>(null);
  const [recordedMimeType, setRecordedMimeType] = useState<string>('audio/webm');

  const [captureError, setCaptureError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [report, setReport] = useState<SpeechAiCorrectionReport | null>(null);
  const [selectedWordIdx, setSelectedWordIdx] = useState<number | null>(null);

  const wordCount = useMemo(
    () => targetText.trim().split(/\s+/).filter(Boolean).length,
    [targetText],
  );

  // Reset assessment state when target passage/sentence changes
  useEffect(() => {
    setSpokenText('');
    setCaptureError(null);
    setAiError(null);
    setReport(null);
    setSelectedWordIdx(null);
    setRecordedAudioBase64(null);
    setRecordingSec(0);
    setRecordedAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsDictating(false);
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
      setIsRecordingAudio(false);
    }
  }, [targetText, scope]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordedAudioUrl) {
        URL.revokeObjectURL(recordedAudioUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (!isRecordingAudio) return;
    const timer = window.setInterval(() => {
      setRecordingSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecordingAudio]);

  const flaggedCorrections = useMemo(() => {
    if (!report) return [] as Array<{ item: SpeechWordCorrection; idx: number }>;
    return report.wordCorrections
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => item.status !== 'correct');
  }, [report]);

  const activeWordDetail = useMemo(() => {
    if (!report) return null;
    if (selectedWordIdx !== null && report.wordCorrections[selectedWordIdx]) {
      return report.wordCorrections[selectedWordIdx];
    }
    return flaggedCorrections[0]?.item ?? null;
  }, [report, selectedWordIdx, flaggedCorrections]);

  const handleLocalEvaluate = () => {
    const clean = spokenText.trim();
    if (!clean) {
      setCaptureError('请先开启语音识别、录音朗读，或在下方文本框输入你的朗读识别结果后再比对打分。');
      return;
    }
    setCaptureError(null);
    setAiError(null);
    const localReport = buildLocalSpeechCorrectionReport({
      targetText,
      spokenText: clean,
      scope,
      recognitionSource: '即时词序对齐评测',
      providerLabel: '本地声学词序算法',
    });
    setReport(localReport);
    setSelectedWordIdx(null);
    onScoreRecorded?.({
      score: localReport.overallScore,
      spokenText: clean,
      feedbackZh: localReport.summaryZh,
      scope,
    });
  };

  const handleStartDictation = () => {
    setCaptureError(null);
    setAiError(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognitionLike;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setCaptureError(
        '当前浏览器不支持 Web Speech API 实时听写。你可以使用“录音并 AI 识别”，或在下方文本框输入朗读内容进行纠错与百分制打分。',
      );
      return;
    }

    try {
      const rec = new Ctor();
      recognitionRef.current = rec;
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = scope === 'paragraph';
      rec.maxAlternatives = 1;

      let latest = '';
      rec.onresult = (ev) => {
        const parts: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          parts.push(ev.results[i][0].transcript);
        }
        latest = parts.join(' ').trim();
        setSpokenText(latest);
      };
      rec.onerror = (ev) => {
        setIsDictating(false);
        setCaptureError(
          ev.error === 'not-allowed'
            ? '麦克风访问权限被拒绝，请在浏览器地址栏允许麦克风访问后重试。'
            : `语音听写暂停 (${ev.error})，请重试或直接手动编辑识别文本评测。`,
        );
      };
      rec.onend = () => {
        setIsDictating(false);
        if (latest.trim()) {
          const preview = buildLocalSpeechCorrectionReport({
            targetText,
            spokenText: latest.trim(),
            scope,
            recognitionSource: 'Web Speech 实时语音识别',
            providerLabel: '即时词序预评',
          });
          setReport(preview);
        }
      };

      setIsDictating(true);
      rec.start();
    } catch {
      setIsDictating(false);
      setCaptureError('启动浏览器语音识别失败，请检查麦克风设备权限。');
    }
  };

  const handleStopDictation = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsDictating(false);
  };

  const handleStartAudioRecording = async () => {
    setCaptureError(null);
    setAiError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setCaptureError(
        '当前运行环境不支持麦克风录音（需安全上下文或连接麦克风）。你仍可使用下方识别文本输入区体验 AI 智能纠错与百分制打分。',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'];
      const chosenType = preferredTypes.find((t) =>
        typeof MediaRecorder.isTypeSupported === 'function' ? MediaRecorder.isTypeSupported(t) : false,
      );
      const recorder = chosenType ? new MediaRecorder(stream, { mimeType: chosenType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      setRecordedMimeType((chosenType || recorder.mimeType || 'audio/webm').split(';')[0]);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const mime = (chosenType || recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(audioChunksRef.current, { type: mime });
        if (blob.size > 0) {
          setRecordedAudioUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(blob);
          });
          try {
            const b64 = await blobToBase64DataUrl(blob);
            setRecordedAudioBase64(b64);
          } catch {
            setCaptureError('录音音频编码失败，请改用文本或实时语音听写。');
          }
        }
      };

      setRecordingSec(0);
      setRecordedAudioBase64(null);
      recorder.start();
      setIsRecordingAudio(true);
    } catch {
      setCaptureError('未能获取麦克风权限或设备不可用，请在地址栏允许麦克风访问或使用识别文本进行评测。');
    }
  };

  const handleStopAudioRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
  };

  const handleRunAiAssessment = async () => {
    const cleanSpoken = spokenText.trim();
    if (!cleanSpoken && !recordedAudioBase64) {
      setAiError('请先录音朗读、开启实时听写，或在下方文本框输入识别到的朗读内容后再发起 AI 智能评测。');
      return;
    }

    setAiLoading(true);
    setAiError(null);
    setCaptureError(null);

    try {
      const resp = await fetch('/api/speaking/ai-assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetText,
          spokenText: cleanSpoken,
          audioBase64: recordedAudioBase64 ?? undefined,
          audioMimeType: recordedMimeType,
          mode: scope,
          scenarioTitle: targetTitle,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAiError(data.error || 'AI 语音识别与纠错服务暂时不可用，请稍后重试。');
        return;
      }
      const nextReport = data as SpeechAiCorrectionReport;
      setReport(nextReport);
      setSelectedWordIdx(null);
      if (nextReport.recognizedText) {
        setSpokenText(nextReport.recognizedText);
      }
      onScoreRecorded?.({
        score: nextReport.overallScore,
        spokenText: nextReport.recognizedText || cleanSpoken,
        feedbackZh: nextReport.summaryZh,
        scope,
      });
    } catch {
      setAiError('无法连接 AI 口语语音识别服务，请确认网络或服务端正常运行。');
    } finally {
      setAiLoading(false);
    }
  };

  const handleReset = () => {
    setSpokenText('');
    setReport(null);
    setAiError(null);
    setCaptureError(null);
    setSelectedWordIdx(null);
    setRecordedAudioBase64(null);
    setRecordingSec(0);
    setRecordedAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  return (
    <div
      data-testid="ai-speech-assessment-panel"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      {/* Header & Target Material */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`px-2 py-0.5 rounded font-medium ${
                scope === 'paragraph'
                  ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                  : 'bg-blue-50 text-blue-700 border border-blue-200'
              }`}
            >
              {scope === 'paragraph' ? '段落 AI 语音纠错' : '句子 AI 语音纠错'}
            </span>
            <span className="font-semibold text-slate-800">{targetTitle}</span>
            <span className="text-slate-400 font-mono">· {wordCount} 词</span>
          </div>
          <p className="text-base font-medium text-slate-900 leading-relaxed pt-1">{targetText}</p>
          {targetZh && <p className="text-xs text-slate-600">{targetZh}</p>}
          {focusHintZh && (
            <p className="text-xs text-blue-700 bg-blue-50/70 border border-blue-200/80 rounded-lg px-2.5 py-1.5 mt-1.5">
              训练要点：{focusHintZh}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => speakEnglishText(targetText, ttsRate)}
            className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg flex items-center gap-1.5"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>常速示范</span>
          </button>
          <button
            type="button"
            onClick={() => speakEnglishText(targetText, 0.72)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>慢速 0.7x</span>
          </button>
        </div>
      </div>

      {/* Speech Capture Controls */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {!isRecordingAudio ? (
              <button
                type="button"
                data-testid="ai-speech-record-btn"
                onClick={handleStartAudioRecording}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{recordedAudioBase64 ? '重新录音' : '录制音频并 AI 识别'}</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="ai-speech-stop-record-btn"
                onClick={handleStopAudioRecording}
                className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                <span>停止录音 ({formatAudioRecordingClock(recordingSec)})</span>
              </button>
            )}

            {!isDictating ? (
              <button
                type="button"
                data-testid="ai-speech-dictate-btn"
                onClick={handleStartDictation}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>实时语音听写</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopDictation}
                className="px-3 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                <span>停止听写</span>
              </button>
            )}

            {recordedAudioUrl && (
              <button
                type="button"
                onClick={() => {
                  const audio = new Audio(recordedAudioUrl);
                  audio.play().catch(() => {});
                }}
                className="px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                <span>回放录音 ({formatAudioRecordingClock(recordingSec)})</span>
              </button>
            )}
          </div>

          {(spokenText || report || recordedAudioBase64) && (
            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>清空重测</span>
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ai-speech-transcript-input" className="text-xs text-slate-600 block">
            识别到的朗读文本（支持录音后由 AI 自动转写、实时语音听写自动填入，或手动输入/修改进行纠错测试）：
          </label>
          <textarea
            id="ai-speech-transcript-input"
            data-testid="ai-speech-transcript-input"
            rows={scope === 'paragraph' ? 3 : 2}
            value={spokenText}
            onChange={(e) => setSpokenText(e.target.value)}
            placeholder={
              scope === 'paragraph'
                ? '点击上方“录制音频并 AI 识别”或“实时语音听写”朗读整段英语，也可在此直接输入/编辑识别文本...'
                : '点击上方按钮朗读目标句子，或在此输入待评测的识别文本...'
            }
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            {recordedAudioBase64
              ? `已就绪 ${formatAudioRecordingClock(recordingSec)} 音频，点击“AI 智能语音识别纠错与打分”即可自动转写并诊断`
              : '评测得分将自动计入学习报告 D3 发音准确度进步曲线'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="ai-speech-local-btn"
              onClick={handleLocalEvaluate}
              disabled={!spokenText.trim()}
              className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-lg"
            >
              即时比对打分
            </button>
            <button
              type="button"
              data-testid="ai-speech-assess-btn"
              onClick={handleRunAiAssessment}
              disabled={aiLoading || (!spokenText.trim() && !recordedAudioBase64)}
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg flex items-center gap-1.5"
            >
              {aiLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>AI 识别纠错中...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI 智能语音识别纠错与打分</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {captureError && (
        <div
          data-testid="ai-speech-capture-error"
          className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3"
        >
          {captureError}
        </div>
      )}

      {aiError && (
        <div
          data-testid="ai-speech-error"
          className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg p-3 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{aiError}</span>
        </div>
      )}

      {/* 100-Point Detailed Error-Correction Report */}
      {report && (
        <div
          data-testid="ai-speech-report"
          className="border border-indigo-200 bg-indigo-50/40 rounded-xl p-4 space-y-4"
        >
          {/* Score Summary + 4 Dimensions */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-indigo-200/70 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-indigo-900">
                  {report.mode === 'paragraph' ? '段落语音评测报告' : '句子语音评测报告'}
                </span>
                <span className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-800">
                  {report.recognitionSource} · {report.providerLabel}
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{report.summaryZh}</p>
            </div>

            <div className="flex items-center gap-3 shrink-0 bg-white border border-indigo-200 rounded-xl px-4 py-2.5">
              <div className="text-right">
                <div className="text-[11px] text-slate-500">综合百分制得分</div>
                <div className="text-xs font-semibold text-indigo-700">{report.gradeLevel}</div>
              </div>
              <div
                data-testid="ai-speech-overall-score"
                className={`text-2xl font-mono font-bold tabular-nums ${
                  report.overallScore >= 85
                    ? 'text-emerald-700'
                    : report.overallScore >= 65
                      ? 'text-amber-600'
                      : 'text-red-600'
                }`}
              >
                {report.overallScore}
                <span className="text-xs font-normal text-slate-500 ml-0.5">/ 100</span>
              </div>
            </div>
          </div>

          {/* 4-Dimension Sub-scores */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: '发音准确度', value: report.dimensions.accuracy, bar: 'bg-blue-600' },
              { label: '朗读流畅度', value: report.dimensions.fluency, bar: 'bg-emerald-600' },
              { label: '内容完整度', value: report.dimensions.integrity, bar: 'bg-indigo-600' },
              { label: '重音与语调', value: report.dimensions.intonation, bar: 'bg-amber-600' },
            ].map((dim) => (
              <div key={dim.label} className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">{dim.label}</span>
                  <span className="font-mono font-bold text-slate-900">{dim.value}分</span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full ${dim.bar}`} style={{ width: `${dim.value}%` }} />
                </div>
              </div>
            ))}
          </div>

          {/* Word-Level Alignment & Interactive Error Inspection */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900">
                逐词语音识别纠错对比（点击偏差词汇查看音标与发音矫正建议）
              </span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> 准确
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> 读音偏差
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> 漏读
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-slate-400 inline-block" /> 多读
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5" data-testid="ai-speech-word-diff">
              {report.wordCorrections.map((wc, idx) => {
                const isSelected = activeWordDetail === wc;
                const cls =
                  wc.status === 'correct'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    : wc.status === 'mispronounced'
                      ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                      : wc.status === 'omitted'
                        ? 'bg-rose-50 text-rose-800 border-rose-300 line-through hover:bg-rose-100'
                        : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200';
                return (
                  <button
                    key={`${wc.targetWord}-${wc.spokenWord}-${idx}`}
                    type="button"
                    onClick={() => setSelectedWordIdx(idx)}
                    className={`px-2 py-1 rounded-md border text-xs font-medium transition-colors ${cls} ${
                      isSelected ? 'ring-2 ring-indigo-500' : ''
                    }`}
                  >
                    {wc.status === 'extra' ? `+${wc.spokenWord}` : wc.targetWord}
                    {wc.status === 'mispronounced' && wc.spokenWord !== wc.targetWord && (
                      <span className="ml-1 text-[10px] opacity-80">({wc.spokenWord})</span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeWordDetail && (
              <div
                data-testid="ai-speech-word-detail"
                className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {activeWordDetail.targetWord !== '-'
                        ? activeWordDetail.targetWord
                        : activeWordDetail.spokenWord}
                    </span>
                    {activeWordDetail.ipa && (
                      <span className="font-mono text-indigo-700">{activeWordDetail.ipa}</span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                      {activeWordDetail.issueZh}
                    </span>
                  </div>
                  <p className="text-slate-700">{activeWordDetail.tipZh}</p>
                </div>
                {activeWordDetail.targetWord !== '-' && (
                  <button
                    type="button"
                    onClick={() => speakEnglishText(activeWordDetail.targetWord, 0.8)}
                    className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md flex items-center gap-1 shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>听标准读音</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Per-Sentence Breakdown (Paragraph & Multi-Sentence Support) */}
          {report.sentenceFeedback.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-900">
                分句诊断与逐句打分（共 {report.sentenceFeedback.length} 句）
              </div>
              <div className="space-y-2" data-testid="ai-speech-sentence-breakdown">
                {report.sentenceFeedback.map((sf, idx) => (
                  <div
                    key={`${sf.sentenceEn}-${idx}`}
                    className={`p-3 rounded-lg border flex flex-wrap items-start justify-between gap-3 text-xs ${
                      sf.status === 'good'
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : sf.status === 'fair'
                          ? 'bg-amber-50/50 border-amber-200'
                          : 'bg-rose-50/40 border-rose-300'
                    }`}
                  >
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap sm:flex-nowrap items-start gap-2">
                        <span className="font-mono text-[11px] text-slate-500 shrink-0 whitespace-nowrap pt-0.5">
                          第 {idx + 1} 句
                        </span>
                        <span className="font-medium text-slate-900">{sf.sentenceEn}</span>
                      </div>
                      <p className="text-slate-700">{sf.correctionZh}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-label={`朗读第 ${idx + 1} 句`}
                        onClick={() => speakEnglishText(sf.sentenceEn, ttsRate)}
                        className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-md"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold ${
                          sf.status === 'good'
                            ? 'bg-emerald-100 text-emerald-800'
                            : sf.status === 'fair'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {sf.score} 分
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Fluency, Intonation & Actionable Tips */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-1">
              <div className="font-semibold text-slate-800">流畅度与连读评价</div>
              <p className="text-slate-600 leading-relaxed">{report.fluencyNoteZh}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-1">
              <div className="font-semibold text-slate-800">重音与语调节奏</div>
              <p className="text-slate-600 leading-relaxed">{report.intonationNoteZh}</p>
            </div>
          </div>

          {report.actionableTips.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 text-xs space-y-1.5">
              <div className="font-semibold text-indigo-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>针对性纠音改进清单</span>
              </div>
              <ul className="list-disc pl-4 text-slate-700 space-y-1">
                {report.actionableTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
