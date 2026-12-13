import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  MessageSquare,
  Mic,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  BookId,
  PronunciationScoreRecord,
  SpeakingScenario,
  SpeechPracticeScope,
  TextbookVolume,
} from '../types/learning';
import { AudioRecorderCanvas } from './AudioRecorderCanvas';
import { AiSpeechAssessmentPanel } from './AiSpeechAssessmentPanel';
import { GeminiRoleplayPanel } from './GeminiRoleplayPanel';
import { speakEnglishText } from '../utils/audioSpeech';

interface SpeakingViewProps {
  books?: TextbookVolume[];
  speakings: SpeakingScenario[];
  studentId?: string;
  ttsRate: number;
  onLogSpeakingPractice: (title: string) => void;
  onRecordPronunciationScore?: (
    record: Omit<PronunciationScoreRecord, 'id' | 'timestamp' | 'dateKey'>,
  ) => void;
}

type SpeakingFilter = 'all' | 'textbook' | 'original' | BookId;

export const SpeakingView: React.FC<SpeakingViewProps> = ({
  books = [],
  speakings,
  studentId,
  ttsRate,
  onLogSpeakingPractice,
  onRecordPronunciationScore,
}) => {
  const [filter, setFilter] = useState<SpeakingFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(speakings[0]?.id ?? '');
  const [myRole, setMyRole] = useState<'A' | 'B'>('B');
  const [practiceLineIdx, setPracticeLineIdx] = useState(0);
  const [practiceScope, setPracticeScope] = useState<SpeechPracticeScope>('sentence');
  const [speakingMode, setSpeakingMode] = useState<'drill' | 'roleplay'>('roleplay');
  const [roleplaySyncKey, setRoleplaySyncKey] = useState(0);

  const textbookSpeakings = useMemo(
    () => speakings.filter((s) => s.source === '教材原文'),
    [speakings],
  );
  const originalSpeakings = useMemo(
    () => speakings.filter((s) => s.source !== '教材原文'),
    [speakings],
  );

  const filteredSpeakings = useMemo(() => {
    const base =
      filter === 'all'
        ? speakings
        : filter === 'textbook'
          ? textbookSpeakings
          : filter === 'original'
            ? originalSpeakings
            : speakings.filter((s) => s.bookId === filter);

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.descriptionZh.toLowerCase().includes(q) ||
        item.keyWords.some((k) => k.toLowerCase().includes(q)),
    );
  }, [speakings, textbookSpeakings, originalSpeakings, filter, searchQuery]);

  const active = filteredSpeakings.find((s) => s.id === selectedId) ?? filteredSpeakings[0];
  const targetLine = active
    ? active.dialogue[practiceLineIdx % active.dialogue.length]
    : undefined;

  const paragraphTargetText = useMemo(
    () => (active ? active.dialogue.map((l) => l.en).join(' ') : ''),
    [active],
  );

  const handleApplyFilter = (next: SpeakingFilter) => {
    setFilter(next);
    setPracticeLineIdx(0);
    const nextList =
      next === 'all'
        ? speakings
        : next === 'textbook'
          ? textbookSpeakings
          : next === 'original'
            ? originalSpeakings
            : speakings.filter((s) => s.bookId === next);
    if (nextList[0]) setSelectedId(nextList[0].id);
  };



  return (
    <div className="space-y-5">
      {/* Top Mode Switcher: Scripted Pronunciation Drill vs Gemini Open-Ended Voice Roleplay */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="口语训练模式切换"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
        >
          <button
            type="button"
            role="tab"
            aria-selected={speakingMode === 'roleplay'}
            data-testid="speaking-mode-roleplay"
            onClick={() => setSpeakingMode('roleplay')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              speakingMode === 'roleplay'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
            <span>沉浸式 AI 角色扮演 & 实时连麦纠错</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={speakingMode === 'drill'}
            data-testid="speaking-mode-drill"
            onClick={() => setSpeakingMode('drill')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              speakingMode === 'drill'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Mic className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>情景跟读与发音诊断</span>
          </button>
        </div>
        <span className="text-xs text-slate-500">
          {speakingMode === 'roleplay'
            ? '支持自由麦克风连麦（Live 双工 / 智能自动断句）、AI 原声回复与逐轮语法纠错评分'
            : '支持教材与中考情景分角色跟读、音调波形对比及 AI 逐词纠音评测'}
        </span>
      </div>

      {speakingMode === 'roleplay' ? (
        <GeminiRoleplayPanel
          linkedScenario={active}
          linkedSyncKey={roleplaySyncKey}
          studentId={studentId}
          ttsRate={ttsRate}
          onTurnEvaluated={(res) => {
            onRecordPronunciationScore?.({
              targetType: 'paragraph',
              targetLabel: `角色扮演·${res.scenarioTitle}`.slice(0, 16),
              spokenText: res.spokenText,
              score: res.score,
              feedbackZh: res.feedbackZh,
            });
            onLogSpeakingPractice(`沉浸式 AI 语音角色扮演：${res.scenarioTitle} (${res.score}分)`);
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Scenario Selector */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col max-h-[820px]">
        <div className="p-3.5 border-b border-slate-100 space-y-2.5">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="口语场景来源筛选">
            <button
              type="button"
              data-testid="speaking-filter-all"
              onClick={() => handleApplyFilter('all')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                filter === 'all'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              全部 ({speakings.length})
            </button>
            <button
              type="button"
              data-testid="speaking-filter-textbook"
              onClick={() => handleApplyFilter('textbook')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center gap-1 ${
                filter === 'textbook'
                  ? 'bg-blue-600 text-white'
                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/80'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>教材课文 ({textbookSpeakings.length})</span>
            </button>
            <button
              type="button"
              data-testid="speaking-filter-original"
              onClick={() => handleApplyFilter('original')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center gap-1 ${
                filter === 'original'
                  ? 'bg-blue-600 text-white'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>系统原创 ({originalSpeakings.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {books.length > 0 && (
              <select
                aria-label="按册别筛选口语对话"
                value={filter}
                onChange={(e) => handleApplyFilter(e.target.value as SpeakingFilter)}
                className="flex-1 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white text-slate-900"
              >
                <option value="all">全部口语情景 ({speakings.length})</option>
                <option value="textbook">全部教材课文对话 ({textbookSpeakings.length})</option>
                <option value="original">全部系统原创场景 ({originalSpeakings.length})</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索主题、单元或关键词..."
              aria-label="搜索口语训练情景"
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:border-blue-500 text-slate-900"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
          {filteredSpeakings.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              未找到匹配的口语对话，请清空搜索或切换分类。
            </div>
          ) : (
            filteredSpeakings.map((item) => {
              const isSelected = active?.id === item.id;
              const isTextbook = item.source === '教材原文';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.id);
                    setPracticeLineIdx(0);
                  }}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="truncate">{item.titleEn}</span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded text-[11px] font-medium ${
                        isTextbook
                          ? 'bg-blue-100/70 text-blue-700'
                          : 'bg-emerald-100/70 text-emerald-700'
                      }`}
                    >
                      {item.source}
                    </span>
                  </div>
                  <div className="font-semibold text-sm text-slate-900 mt-1">{item.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    共 {item.dialogue.length} 句对话 · 支持语音识别与 AI 发音点评
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Active Speaking Practice Workspace */}
      <div className="lg:col-span-8 space-y-6">
        {!active || !targetLine ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            请从左侧选择一个口语训练情景开始跟读练习。
          </div>
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-medium ${
                        active.source === '教材原文'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200/80'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                      }`}
                    >
                      {active.source}
                    </span>
                    <span>{active.titleEn}</span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-900">{active.title}</h2>
                  <p className="text-sm text-slate-600">{active.descriptionZh}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="speaking-launch-roleplay-from-scenario"
                    onClick={() => {
                      setRoleplaySyncKey((k) => k + 1);
                      setSpeakingMode('roleplay');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 rounded-lg flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>用本情景 AI 自由对话</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      speakEnglishText(active.dialogue.map((l) => l.en).join(' '), ttsRate)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg flex items-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>整段示范朗读</span>
                  </button>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-slate-500 mr-0.5">我扮演：</span>
                    {(['A', 'B'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setMyRole(r)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg ${
                          myRole === r
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        角色 {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Useful Expressions */}
              {active.usefulExpressions.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-slate-500 mb-2">
                    常用表达与核心句型（点击听标准发音）
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {active.usefulExpressions.map((exp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => speakEnglishText(exp.en, ttsRate)}
                        className="border border-slate-200 rounded-lg p-3 text-left hover:border-blue-400 flex items-center justify-between gap-2 transition-colors"
                      >
                        <div>
                          <div className="text-sm font-medium text-slate-900">{exp.en}</div>
                          <div className="text-xs text-slate-500 mt-0.5">{exp.zh}</div>
                        </div>
                        <Volume2 className="w-4 h-4 text-blue-600 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Role-play Dialogue */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-medium text-slate-500">
                    角色扮演对话（点击“跟读这句”切换下方语音识别与波形对比目标句）
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPracticeLineIdx((prev) => (prev + 1) % active.dialogue.length)
                    }
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-0.5"
                  >
                    <span>下一句跟读</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-2.5">
                  {active.dialogue.map((line, idx) => {
                    const isMine = line.role === myRole;
                    const isTarget = idx === practiceLineIdx % active.dialogue.length;
                    return (
                      <div
                        key={idx}
                        className={`border rounded-xl p-4 flex items-center justify-between gap-3 transition-colors ${
                          isTarget
                            ? 'border-blue-500 bg-blue-50/60'
                            : isMine
                              ? 'border-emerald-200 bg-emerald-50/30'
                              : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="text-xs text-slate-500">
                            {line.name} (角色 {line.role}){' '}
                            {isMine ? '· 你的台词' : '· 对方台词'}
                          </div>
                          <div className="text-base font-medium text-slate-900 leading-relaxed">
                            {line.en}
                          </div>
                          <div className="text-xs text-slate-600">{line.zh}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => speakEnglishText(line.en, ttsRate)}
                            aria-label={`播放台词 ${line.en}`}
                            className="p-2 text-slate-600 hover:text-blue-600 rounded-lg"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPracticeLineIdx(idx)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg ${
                              isTarget
                                ? 'bg-blue-600 text-white'
                                : 'text-blue-700 bg-blue-50 hover:bg-blue-100'
                            }`}
                          >
                            {isTarget ? '当前跟读' : '跟读这句'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Sentence vs Full-Paragraph Mode Switcher + AI Speech Recognition & Error Correction */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" role="group" aria-label="口语评测粒度切换">
                <button
                  type="button"
                  data-testid="speaking-scope-sentence"
                  onClick={() => setPracticeScope('sentence')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    practiceScope === 'sentence'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  单句跟读评测（第 {(practiceLineIdx % active.dialogue.length) + 1} 句）
                </button>
                <button
                  type="button"
                  data-testid="speaking-scope-paragraph"
                  onClick={() => setPracticeScope('paragraph')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    practiceScope === 'paragraph'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  整段连读评测（共 {active.dialogue.length} 句）
                </button>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500">
                  支持单句精纠与全段连读，输出百分制与逐词/逐句 AI 诊断
                </span>
                <a
                  href="#speaking-prosody-studio"
                  className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0"
                >
                  波形与音调对比
                </a>
              </div>
            </div>

            <div id="speaking-prosody-studio">
              <AudioRecorderCanvas
                sentenceEn={practiceScope === 'paragraph' ? paragraphTargetText : targetLine.en}
                sentenceZh={practiceScope === 'paragraph' ? active.descriptionZh : targetLine.zh}
                ttsRate={ttsRate}
                onPracticeDone={() => onLogSpeakingPractice(`口语情景练习：${active.title}`)}
              />
            </div>

            <AiSpeechAssessmentPanel
              targetText={practiceScope === 'paragraph' ? paragraphTargetText : targetLine.en}
              targetZh={
                practiceScope === 'paragraph'
                  ? active.dialogue.map((l) => l.zh).join(' ')
                  : targetLine.zh
              }
              targetTitle={
                practiceScope === 'paragraph'
                  ? `${active.title} · 整段连读`
                  : `${active.title} · 第 ${(practiceLineIdx % active.dialogue.length) + 1} 句`
              }
              scope={practiceScope}
              focusHintZh={
                practiceScope === 'paragraph'
                  ? `连续朗读全段 ${active.dialogue.length} 句对话，系统将自动进行分句评分与连读流畅度诊断。`
                  : `重点关注角色 ${targetLine.role} (${targetLine.name}) 的重音与自然语调。`
              }
              ttsRate={ttsRate}
              onScoreRecorded={(res) => {
                onRecordPronunciationScore?.({
                  targetType: res.scope,
                  targetLabel: active.title.slice(0, 16),
                  spokenText: res.spokenText,
                  score: res.score,
                  feedbackZh: res.feedbackZh,
                });
                onLogSpeakingPractice(
                  `口语${res.scope === 'paragraph' ? '段落' : '单句'} AI 评测：${active.title} (${res.score}分)`,
                );
              }}
            />
          </>
        )}
      </div>
        </div>
      )}
    </div>
  );
};
