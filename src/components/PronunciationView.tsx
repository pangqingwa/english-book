import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Mic, Square, Volume2 } from 'lucide-react';
import type {
  AlphabetItem,
  CurriculumUnit,
  PhonemeItem,
  PhonicsCombo,
  PronunciationScoreRecord,
  SpeechFlowTopic,
} from '../types/learning';
import { PhoneticsSvgLab } from './PhoneticsSvgLab';
import { AudioRecorderCanvas } from './AudioRecorderCanvas';
import { AiSpeechAssessmentPanel } from './AiSpeechAssessmentPanel';
import { speakEnglishText } from '../utils/audioSpeech';
import {
  evaluatePronunciationTranscript,
  type SpeechScoreResult,
} from '../utils/speechAnalysis';
import {
  CURATED_PARAGRAPH_PRACTICES,
  CURATED_SENTENCE_PRACTICES,
  extractSpeakingParagraphMaterials,
} from '../utils/speakingAiAssessment';

interface PronunciationViewProps {
  alphabets: AlphabetItem[];
  phonemes: PhonemeItem[];
  phonics: PhonicsCombo[];
  speechFlow: SpeechFlowTopic[];
  units: CurriculumUnit[];
  practicedPhonemeIds: string[];
  showPhoneticUs: boolean;
  ttsRate: number;
  onMarkPhonemePracticed: (id: string) => void;
  onStartPronunciationQuiz: () => void;
  onRecordPronunciationScore?: (
    record: Omit<PronunciationScoreRecord, 'id' | 'timestamp' | 'dateKey'>,
  ) => void;
}

type PronTab =
  | 'ipa'
  | 'letters'
  | 'phonics'
  | 'syllables'
  | 'flow'
  | 'textbook'
  | 'record';

const SYLLABLE_DRILLS = [
  {
    word: 'banana',
    ipa: '/bəˈnɑːnə/',
    syllables: ['ba', 'na', 'na'],
    stressIndex: 1,
    meaningZh: '香蕉',
  },
  {
    word: 'computer',
    ipa: '/kəmˈpjuːtə(r)/',
    syllables: ['com', 'pu', 'ter'],
    stressIndex: 1,
    meaningZh: '电脑',
  },
  {
    word: 'favourite',
    ipa: '/ˈfeɪvərɪt/',
    syllables: ['fa', 'vou', 'rite'],
    stressIndex: 0,
    meaningZh: '最喜欢的',
  },
  {
    word: 'delicious',
    ipa: '/dɪˈlɪʃəs/',
    syllables: ['de', 'li', 'cious'],
    stressIndex: 1,
    meaningZh: '美味的',
  },
  {
    word: 'library',
    ipa: '/ˈlaɪbrəri/',
    syllables: ['li', 'bra', 'ry'],
    stressIndex: 0,
    meaningZh: '图书馆',
  },
];

interface BrowserSpeechRec {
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

export const PronunciationView: React.FC<PronunciationViewProps> = ({
  alphabets,
  phonemes,
  phonics,
  speechFlow,
  units,
  practicedPhonemeIds,
  showPhoneticUs,
  ttsRate,
  onMarkPhonemePracticed,
  onStartPronunciationQuiz,
  onRecordPronunciationScore,
}) => {
  const [tab, setTab] = useState<PronTab>('ipa');
  const [ipaFilter, setIpaFilter] = useState<'all' | 'vowels' | 'consonants'>('all');
  const [selectedPhonemeId, setSelectedPhonemeId] = useState<string>(phonemes[0]?.id ?? '');
  const [selectedLetter, setSelectedLetter] = useState<string>('A');
  const [stressGuess, setStressGuess] = useState<Record<string, number>>({});
  const [selectedSyllableIdx, setSelectedSyllableIdx] = useState(0);
  const [selectedFlowExample, setSelectedFlowExample] = useState<{
    sentence: string;
    translationZh: string;
  }>(() => ({
    sentence: speechFlow[0]?.examples[0]?.sentence ?? 'Do you like English music?',
    translationZh: speechFlow[0]?.examples[0]?.translationZh ?? '你喜欢英文音乐吗？',
  }));
  const [recordScope, setRecordScope] = useState<'sentence' | 'paragraph'>('sentence');
  const [recordIdx, setRecordIdx] = useState(0);

  // Web Speech API Real-Time Pronunciation Assessment
  const recognitionRef = useRef<BrowserSpeechRec | null>(null);
  const [isListeningSpeech, setIsListeningSpeech] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [recognizedText, setRecognizedText] = useState('');
  const [scoreResult, setScoreResult] = useState<SpeechScoreResult | null>(null);
  const [targetWordIdx, setTargetWordIdx] = useState(0);

  const visiblePhonemes = useMemo(() => {
    if (ipaFilter === 'vowels') return phonemes.filter((p) => p.isVowel);
    if (ipaFilter === 'consonants') return phonemes.filter((p) => !p.isVowel);
    return phonemes;
  }, [phonemes, ipaFilter]);

  const activePhoneme =
    visiblePhonemes.find((p) => p.id === selectedPhonemeId) ?? visiblePhonemes[0] ?? phonemes[0];

  const activeLetter = alphabets.find((a) => a.letter === selectedLetter) ?? alphabets[0];

  const pronUnits = useMemo(
    () => units.filter((u) => u.sectionA.pronunciation && u.sectionA.pronunciation.length > 0),
    [units],
  );

  const paragraphMaterials = useMemo(
    () => [
      ...CURATED_PARAGRAPH_PRACTICES,
      ...extractSpeakingParagraphMaterials(units, []),
    ],
    [units],
  );

  const activeRecordMaterials =
    recordScope === 'sentence' ? CURATED_SENTENCE_PRACTICES : paragraphMaterials;
  const activeRecordMaterial =
    activeRecordMaterials[recordIdx % activeRecordMaterials.length] ?? CURATED_SENTENCE_PRACTICES[0];

  useEffect(() => {
    setTargetWordIdx(0);
    setRecognizedText('');
    setScoreResult(null);
    setSpeechError(null);
  }, [activePhoneme?.id, tab, recordIdx]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const currentSpeechTarget = useMemo(() => {
    if (tab === 'record' && activeRecordMaterial) {
      return {
        text: activeRecordMaterial.textEn,
        label: activeRecordMaterial.title,
        type: activeRecordMaterial.scope,
        phoneme: undefined as PhonemeItem | undefined,
      };
    }
    const sample = activePhoneme?.sampleWords[targetWordIdx] ?? activePhoneme?.sampleWords[0];
    return {
      text: sample?.word ?? 'hello',
      label: `${activePhoneme?.symbol ?? ''} (${sample?.word ?? ''})`,
      type: 'phoneme' as const,
      phoneme: activePhoneme,
    };
  }, [tab, activeRecordMaterial, activePhoneme, targetWordIdx]);

  const runPronEvaluation = (spoken: string, persistRecord: boolean) => {
    const res = evaluatePronunciationTranscript(
      currentSpeechTarget.text,
      spoken,
      currentSpeechTarget.phoneme,
    );
    setScoreResult(res);
    if (persistRecord && spoken.trim()) {
      onRecordPronunciationScore?.({
        targetType: currentSpeechTarget.type,
        targetLabel: currentSpeechTarget.label,
        spokenText: spoken.trim(),
        score: res.score,
        feedbackZh: res.feedbackZh,
      });
      if (currentSpeechTarget.phoneme && res.score >= 70) {
        onMarkPhonemePracticed(currentSpeechTarget.phoneme.id);
      }
    }
  };

  const handleStartRealtimeRecognition = () => {
    setSpeechError(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRec;
      webkitSpeechRecognition?: new () => BrowserSpeechRec;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      setSpeechError(
        '当前浏览器不支持 Web Speech API 实时语音识别（建议使用 Chrome / Edge）。你仍可在下方文本框输入模拟识别文本体验百分制发音评分与纠错建议。',
      );
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      recognitionRef.current = rec;
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      let latest = '';
      rec.onresult = (ev) => {
        const parts: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          parts.push(ev.results[i][0].transcript);
        }
        latest = parts.join(' ').trim();
        setRecognizedText(latest);
        runPronEvaluation(latest, false);
      };
      rec.onerror = (ev) => {
        setIsListeningSpeech(false);
        setSpeechError(
          ev.error === 'not-allowed'
            ? '麦克风访问被拒绝，请在浏览器地址栏允许麦克风权限后重试。'
            : `语音识别中断 (${ev.error})，请重试或使用下方手动文本评测。`,
        );
      };
      rec.onend = () => {
        setIsListeningSpeech(false);
        if (latest.trim()) {
          runPronEvaluation(latest, true);
        }
      };

      setRecognizedText('');
      setScoreResult(null);
      setIsListeningSpeech(true);
      rec.start();
    } catch {
      setIsListeningSpeech(false);
      setSpeechError('启动语音识别失败，请检查麦克风设备或浏览器权限。');
    }
  };

  const handleStopRealtimeRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsListeningSpeech(false);
  };

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              发音与语音训练中心
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              覆盖 26 个英文字母、48 个国际音标口腔舌位动画、自然拼读、音节重音、语流语调与真人录音波形对比 · 已练音素{' '}
              <span className="font-mono tabular-nums text-slate-800">
                {practicedPhonemeIds.length}/{phonemes.length}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onStartPronunciationQuiz}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>发音专项测试</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="语音训练板块">
          {[
            { id: 'ipa', label: '国际音标 (48)' },
            { id: 'letters', label: '26个字母' },
            { id: 'phonics', label: '自然拼读组合' },
            { id: 'syllables', label: '音节与重音' },
            { id: 'flow', label: '语流与语调' },
            { id: 'textbook', label: '教材语音关联' },
            { id: 'record', label: '波形音调与 AI 纠错' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              data-testid={`pron-tab-${t.id}`}
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id as PronTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: 48 IPA Phonemes */}
      {tab === 'ipa' && activePhoneme && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex items-center gap-1.5">
              {[
                { id: 'all', label: `全部 (${phonemes.length})` },
                { id: 'vowels', label: '元音 (20)' },
                { id: 'consonants', label: '辅音 (28)' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setIpaFilter(f.id as 'all' | 'vowels' | 'consonants')}
                  className={`px-3 py-1 text-xs font-medium rounded-md ${
                    ipaFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-2 max-h-[580px] overflow-y-auto pr-1">
              {visiblePhonemes.map((p) => {
                const isSelected = p.id === activePhoneme.id;
                const practiced = practicedPhonemeIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPhonemeId(p.id)}
                    className={`p-2.5 rounded-lg border text-center transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : practiced
                          ? 'border-emerald-200 bg-emerald-50/50 text-slate-900 hover:border-emerald-400'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-mono text-base font-bold">{p.symbol}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">{p.category}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs text-slate-500">
                  {activePhoneme.category} · {activePhoneme.placeOfArticulation} ·{' '}
                  {activePhoneme.mannerOfArticulation}
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="font-mono text-3xl font-bold text-slate-900">
                    {activePhoneme.symbol}
                  </span>
                  {showPhoneticUs && activePhoneme.symbolUs && (
                    <span className="font-mono text-sm text-slate-500">
                      美式 {activePhoneme.symbolUs}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onMarkPhonemePracticed(activePhoneme.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg flex items-center gap-1.5 ${
                  practicedPhonemeIds.includes(activePhoneme.id)
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {practicedPhonemeIds.includes(activePhoneme.id) ? '已练习打卡' : '完成本音标练习'}
                </span>
              </button>
            </div>

            <PhoneticsSvgLab phoneme={activePhoneme} ttsRate={ttsRate} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
                <div className="text-xs text-slate-500">发音方法</div>
                <div className="text-slate-800">{activePhoneme.methodZh}</div>
              </div>
              <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
                <div className="text-xs text-slate-500">
                  易混音辨析（对照 {activePhoneme.confusableWith.join(', ')}）
                </div>
                <div className="text-slate-800">{activePhoneme.commonMistakeZh}</div>
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 mb-2">典型例词（点击听示范读音并设为实时评分目标词）</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {activePhoneme.sampleWords.map((sw, idx) => (
                  <button
                    key={sw.word}
                    type="button"
                    onClick={() => {
                      setTargetWordIdx(idx);
                      speakEnglishText(sw.word, ttsRate);
                    }}
                    className={`border rounded-lg p-3 text-left transition-colors flex items-center justify-between gap-2 ${
                      targetWordIdx === idx
                        ? 'border-blue-500 bg-blue-50/50'
                        : 'border-slate-200 hover:border-blue-400'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{sw.word}</div>
                      <div className="text-xs font-mono text-slate-500">{sw.ipa}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{sw.meaningZh}</div>
                    </div>
                    <Volume2 className="w-4 h-4 text-blue-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            {/* Real-time Web Speech API Phoneme Assessment */}
            <div
              data-testid="pronunciation-speech-panel"
              className="border border-blue-200 bg-blue-50/35 rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <Mic className="w-4 h-4 text-blue-600" />
                    <span>实时语音识别打分（Web Speech API）</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    当前目标词：<strong className="text-slate-900 font-mono">{currentSpeechTarget.text}</strong>{' '}
                    ({activePhoneme.symbol}) · 评测结果自动同步至学习报告 D3 发音趋势图
                  </div>
                </div>

                {!isListeningSpeech ? (
                  <button
                    type="button"
                    data-testid="pron-start-recognition-btn"
                    onClick={handleStartRealtimeRecognition}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>开始跟读打分</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopRealtimeRecognition}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg flex items-center gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>停止识别</span>
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  data-testid="pron-transcript-input"
                  value={recognizedText}
                  onChange={(e) => setRecognizedText(e.target.value)}
                  placeholder={`点击“开始跟读打分”朗读 ${currentSpeechTarget.text}，或输入文本自检...`}
                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  data-testid="pron-score-submit-btn"
                  disabled={!recognizedText.trim()}
                  onClick={() => runPronEvaluation(recognizedText, true)}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  百分制评分
                </button>
              </div>

              {speechError && (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                  {speechError}
                </div>
              )}

              {scoreResult && (
                <div
                  data-testid="pron-score-result"
                  className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">{scoreResult.feedbackZh}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md font-mono font-bold text-sm shrink-0 ${
                        scoreResult.score >= 85
                          ? 'bg-emerald-100 text-emerald-800'
                          : scoreResult.score >= 65
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {scoreResult.score} / 100 分
                    </span>
                  </div>
                  <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                    {scoreResult.tips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: 26 Letters */}
      {tab === 'letters' && activeLetter && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-7 gap-2.5">
              {alphabets.map((item) => {
                const isSelected = item.letter === activeLetter.letter;
                const isVowel = Boolean(item.vowelGroup);
                return (
                  <button
                    key={item.letter}
                    type="button"
                    onClick={() => {
                      setSelectedLetter(item.letter);
                      speakEnglishText(item.letter, ttsRate);
                    }}
                    className={`p-3 rounded-xl border text-center transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : isVowel
                          ? 'border-amber-200 bg-amber-50/40 hover:border-amber-400'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-display text-lg font-bold">
                      {item.upper} {item.lower}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">{item.nameIpa}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 mt-4">
              淡琥珀色底纹为 5 个元音字母（A, E, I, O, U），其余为辅音字母。点击字母卡片即可查看详细发音与例词。
            </p>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs text-slate-500">
                  {activeLetter.vowelGroup ? '元音字母' : '辅音字母'} · 字母名称音{' '}
                  <span className="font-mono">{activeLetter.nameIpa}</span>
                </div>
                <div className="font-display text-4xl font-bold text-slate-900 mt-1">
                  {activeLetter.upper} {activeLetter.lower}
                </div>
              </div>
              <button
                type="button"
                onClick={() => speakEnglishText(activeLetter.letter, ttsRate)}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
              >
                <Volume2 className="w-4 h-4" />
                <span>朗读字母</span>
              </button>
            </div>

            <div>
              <div className="text-xs text-slate-500 mb-1.5">在单词中的常见发音</div>
              <div className="flex flex-wrap gap-2 text-sm font-mono text-slate-800">
                {activeLetter.commonSounds.map((s, idx) => (
                  <span key={idx} className="bg-slate-100 px-2.5 py-1 rounded">
                    {s}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 mb-2">典型例词</div>
              <div className="space-y-2">
                {activeLetter.sampleWords.map((sw) => (
                  <button
                    key={sw.word}
                    type="button"
                    onClick={() => speakEnglishText(sw.word, ttsRate)}
                    className="w-full border border-slate-200 rounded-lg p-3 flex items-center justify-between hover:border-blue-400"
                  >
                    <div className="text-left">
                      <span className="font-semibold text-slate-900">{sw.word}</span>
                      <span className="text-xs font-mono text-slate-500 ml-2">{sw.ipa}</span>
                      <span className="text-xs text-slate-600 ml-2">{sw.meaningZh}</span>
                    </div>
                    <Volume2 className="w-4 h-4 text-blue-600" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Phonics Combinations */}
      {tab === 'phonics' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {phonics.map((item) => (
            <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-display text-2xl font-bold text-blue-700">{item.combo}</span>
                <span className="text-xs text-slate-500">{item.type}</span>
              </div>
              <div className="space-y-2">
                {item.possibleSounds.map((ps, idx) => (
                  <div key={idx} className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900">{ps.ipa}</span>
                      <span className="text-slate-500">{ps.note}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {ps.words.map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => speakEnglishText(w.replace(/\(.*?\)/g, ''), ttsRate)}
                          className="px-2 py-0.5 bg-white border border-slate-200 rounded text-slate-800 hover:border-blue-400"
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-amber-800 bg-amber-50 rounded-lg p-2.5">{item.cautionNote}</p>
            </div>
          ))}
        </div>
      )}

      {/* Tab 4: Syllables & Word Stress */}
      {tab === 'syllables' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                音节拆分与重音位置交互训练
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                点击下方单词中你认为读得最重、音高最高的重读音节（对应音标中的重音符号 ˈ 之后），也可点击“音调对比”用实时波形检测重音位置
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SYLLABLE_DRILLS.map((drill, drillIdx) => {
                const guessed = stressGuess[drill.word];
                const isCorrect = guessed === drill.stressIndex;
                const isActiveWaveform = selectedSyllableIdx === drillIdx;
                return (
                  <div
                    key={drill.word}
                    className={`border rounded-xl p-4 space-y-3 transition-colors ${
                      isActiveWaveform ? 'border-blue-400 bg-blue-50/20' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-lg text-slate-900">{drill.word}</span>
                        <span className="text-xs font-mono text-slate-500 ml-2">{drill.ipa}</span>
                        <span className="text-xs text-slate-600 ml-2">{drill.meaningZh}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedSyllableIdx(drillIdx)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-lg ${
                            isActiveWaveform
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          音调对比
                        </button>
                        <button
                          type="button"
                          onClick={() => speakEnglishText(drill.word, ttsRate)}
                          aria-label={`朗读 ${drill.word}`}
                          className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {drill.syllables.map((syl, idx) => {
                        const picked = guessed === idx;
                        let cls = 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100';
                        if (guessed !== undefined) {
                          if (idx === drill.stressIndex) cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-bold';
                          else if (picked) cls = 'border-red-400 bg-red-50 text-red-900';
                        }
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setStressGuess((prev) => ({ ...prev, [drill.word]: idx }))}
                            className={`flex-1 py-2.5 px-3 border rounded-lg text-sm font-mono transition-colors ${cls}`}
                          >
                            {syl}
                          </button>
                        );
                      })}
                    </div>

                    {guessed !== undefined && (
                      <div className={`text-xs ${isCorrect ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {isCorrect
                          ? `判断正确！重音在第 ${drill.stressIndex + 1} 音节 (${drill.syllables[drill.stressIndex]})。`
                          : `提示：重音在第 ${drill.stressIndex + 1} 音节 (${drill.syllables[drill.stressIndex]})，再听一次读音体会强弱节奏。`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {SYLLABLE_DRILLS[selectedSyllableIdx] && (
            <AudioRecorderCanvas
              sentenceEn={SYLLABLE_DRILLS[selectedSyllableIdx].word}
              sentenceZh={`${SYLLABLE_DRILLS[selectedSyllableIdx].ipa} · ${SYLLABLE_DRILLS[selectedSyllableIdx].meaningZh}（重读音节：${SYLLABLE_DRILLS[selectedSyllableIdx].syllables[SYLLABLE_DRILLS[selectedSyllableIdx].stressIndex]}）`}
              ttsRate={ttsRate}
            />
          )}
        </div>
      )}

      {/* Tab 5: Speech Flow & Intonation SVG */}
      {tab === 'flow' && (
        <div className="space-y-6">
          <AudioRecorderCanvas
            sentenceEn={selectedFlowExample.sentence}
            sentenceZh={selectedFlowExample.translationZh}
            ttsRate={ttsRate}
          />

          <div className="space-y-4">
            {speechFlow.map((topic) => (
              <div key={topic.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900">{topic.title}</h3>
                    <div className="text-xs text-slate-500">{topic.titleEn}</div>
                  </div>
                  <span className="text-xs text-slate-500">关联：{topic.source}</span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{topic.explanationZh}</p>
                <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1">
                  {topic.rules.map((r, idx) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {topic.examples.map((ex, idx) => {
                    const isActiveFlow = selectedFlowExample.sentence === ex.sentence;
                    return (
                      <div
                        key={idx}
                        className={`border rounded-lg p-3.5 space-y-2 transition-colors ${
                          isActiveFlow
                            ? 'border-blue-500 bg-blue-50/40'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-sm text-slate-900">{ex.markedText}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedFlowExample({
                                  sentence: ex.sentence,
                                  translationZh: ex.translationZh,
                                })
                              }
                              className={`px-2 py-1 text-xs font-medium rounded ${
                                isActiveFlow
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-white border border-slate-200 text-blue-700 hover:bg-blue-50'
                              }`}
                            >
                              {isActiveFlow ? '当前曲线' : '波形跟读'}
                            </button>
                            <button
                              type="button"
                              onClick={() => speakEnglishText(ex.sentence, ttsRate)}
                              aria-label={`朗读例句 ${ex.sentence}`}
                              className="p-1.5 text-blue-600 hover:bg-blue-100 rounded"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <div className="text-xs text-slate-600">{ex.translationZh}</div>

                        {/* Intonation Pitch SVG Curve */}
                        {ex.intonationPattern && (
                          <svg viewBox="0 0 260 44" className="w-full h-11 bg-white border border-slate-200 rounded">
                            {ex.intonationPattern === 'falling' && (
                              <path d="M 16 14 Q 140 16, 236 34" fill="none" stroke="#2563EB" strokeWidth="2.5" />
                            )}
                            {ex.intonationPattern === 'rising' && (
                              <path d="M 16 32 Q 140 30, 236 10" fill="none" stroke="#059669" strokeWidth="2.5" />
                            )}
                            {ex.intonationPattern === 'fall-rise' && (
                              <path d="M 16 28 Q 75 10, 128 10 M 145 14 Q 195 20, 240 36" fill="none" stroke="#D97706" strokeWidth="2.5" />
                            )}
                          </svg>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 6: Textbook Pronunciation Mapping */}
      {tab === 'textbook' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              教材同步语音目录索引（七上 — 八上）
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              依据《初中英语目录.md》，七年级上册、七年级下册、八年级上册设有独立 Pronunciation 栏目；八年级下册与九年级上下册原目录未单设此栏目，建议配合本系统「国际音标」与「语流语调」进行综合巩固。
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">册别与单元</th>
                  <th className="py-2.5 pr-4 font-medium">单元名称</th>
                  <th className="py-2.5 font-medium">教材原定 Pronunciation 内容</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pronUnits.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {u.bookId.toUpperCase()} · {u.unitNumber}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 whitespace-nowrap">{u.title}</td>
                    <td className="py-2.5 font-mono text-xs text-slate-700">
                      {u.sectionA.pronunciation?.join(' | ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 7: Sentence & Paragraph AI Speech Recognition, Error Correction & Waveform Comparison */}
      {tab === 'record' && activeRecordMaterial && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" role="group" aria-label="句段跟读模式切换">
                <button
                  type="button"
                  data-testid="pron-scope-sentence"
                  onClick={() => {
                    setRecordScope('sentence');
                    setRecordIdx(0);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    recordScope === 'sentence'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  单句精练 ({CURATED_SENTENCE_PRACTICES.length})
                </button>
                <button
                  type="button"
                  data-testid="pron-scope-paragraph"
                  onClick={() => {
                    setRecordScope('paragraph');
                    setRecordIdx(0);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    recordScope === 'paragraph'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  段落朗读 ({paragraphMaterials.length})
                </button>
              </div>
              <span className="text-xs text-slate-500">
                支持麦克风录音转写、实时听写与逐词/逐句 AI 百分制纠错
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeRecordMaterials.map((item, idx) => {
                const isSelected = idx === recordIdx % activeRecordMaterials.length;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`pron-material-${idx}`}
                    onClick={() => setRecordIdx(idx)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      isSelected
                        ? 'bg-blue-50 text-blue-800 border-blue-400'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {item.title}
                  </button>
                );
              })}
            </div>
          </div>

          <AudioRecorderCanvas
            sentenceEn={activeRecordMaterial.textEn}
            sentenceZh={activeRecordMaterial.textZh}
            ttsRate={ttsRate}
          />

          <AiSpeechAssessmentPanel
            targetText={activeRecordMaterial.textEn}
            targetZh={activeRecordMaterial.textZh}
            targetTitle={activeRecordMaterial.title}
            scope={activeRecordMaterial.scope}
            focusHintZh={activeRecordMaterial.focusHintZh}
            ttsRate={ttsRate}
            onScoreRecorded={(res) => {
              onRecordPronunciationScore?.({
                targetType: res.scope,
                targetLabel: activeRecordMaterial.title.slice(0, 18),
                spokenText: res.spokenText,
                score: res.score,
                feedbackZh: res.feedbackZh,
              });
            }}
          />
        </div>
      )}
    </div>
  );
};
