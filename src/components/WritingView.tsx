import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Eye,
  Loader2,
  Save,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  WritingAiEvaluation,
  WritingCheckResult,
  WritingPrompt,
} from '../types/learning';
import { checkEnglishWritingRules } from '../utils/writingChecker';
import { WritingComparisonView } from './WritingComparisonView';

interface WritingViewProps {
  writingPrompts: WritingPrompt[];
  savedWritings: Record<string, { text: string; updatedAt: number }>;
  onSaveWriting: (promptId: string, text: string) => void;
}

export const WritingView: React.FC<WritingViewProps> = ({
  writingPrompts,
  savedWritings,
  onSaveWriting,
}) => {
  const [selectedId, setSelectedId] = useState<string>(writingPrompts[0]?.id ?? '');
  const [draft, setDraft] = useState<string>('');
  const [checkResult, setCheckResult] = useState<WritingCheckResult | null>(null);
  const [showSample, setShowSample] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  // AI Writing Evaluation state (multi-provider: auto / gemini / openai-compatible)
  const [providerChoice, setProviderChoice] = useState<'auto' | 'gemini' | 'openai'>('auto');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiEval, setAiEval] = useState<WritingAiEvaluation | null>(null);
  const [evaluatedDraft, setEvaluatedDraft] = useState<string>('');

  const active = writingPrompts.find((w) => w.id === selectedId) ?? writingPrompts[0];

  useEffect(() => {
    if (active) {
      setDraft(savedWritings[active.id]?.text ?? '');
      setCheckResult(null);
      setShowSample(false);
      setSaveMessage('');
      setAiEval(null);
      setEvaluatedDraft('');
      setAiError(null);
    }
  }, [active?.id]);

  if (!active) return null;

  const insertSnippet = (snippet: string) => {
    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${snippet}` : snippet));
    setSaveMessage('');
  };

  const handleRuleCheck = () => {
    setCheckResult(checkEnglishWritingRules(draft));
  };

  const handleSave = () => {
    onSaveWriting(active.id, draft);
    setSaveMessage('作文草稿已保存到本地');
  };

  const handleAiEvaluate = async () => {
    if (draft.trim().length < 15) {
      setAiError('请先撰写至少 15 个字符的英文作文（或点击上方推荐句型填入草稿）后再发起 AI 批改。');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const resp = await fetch('/api/writing/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptTitle: active.title,
          instructionZh: active.instructionZh,
          essayText: draft,
          minWords: active.minWords,
          targetTenses: active.targetTenses,
          preferredProvider: providerChoice,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAiError(data.error || 'AI 作文批改失败，请稍后重试。');
        return;
      }
      setEvaluatedDraft(draft);
      setAiEval(data as WritingAiEvaluation);
    } catch {
      setAiError('无法连接 AI 作文批改服务，请确认后端服务正常运行。');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {writingPrompts.map((wp) => {
          const hasSaved = Boolean(savedWritings[wp.id]?.text?.trim());
          return (
            <button
              key={wp.id}
              type="button"
              onClick={() => setSelectedId(wp.id)}
              className={`w-full text-left p-4 transition-colors ${
                wp.id === active.id ? 'bg-blue-50' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  {wp.type} · {wp.source}
                </span>
                {hasSaved && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
              </div>
              <div className="font-semibold text-sm text-slate-900 mt-1">{wp.title}</div>
            </button>
          );
        })}
      </div>

      <div className="lg:col-span-8 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <div className="text-xs text-slate-500">
              {active.type} · 建议词数 ≥ {active.minWords} 词 · 目标时态：{active.targetTenses.join(' / ')}
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900 mt-1">{active.title}</h2>
            <p className="text-sm text-slate-700 mt-2">{active.instructionZh}</p>
          </div>

          {/* Writing Helper Snippets */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div>
              <span className="font-medium text-slate-700 mr-2">常用连接词（点击插入）：</span>
              <div className="inline-flex flex-wrap gap-1.5 mt-1">
                {active.connectors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => insertSnippet(c)}
                    className="px-2 py-1 bg-white border border-slate-200 rounded hover:border-blue-400 text-slate-800"
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="font-medium text-slate-700 mr-2">推荐开头句型：</span>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {active.openers.map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => insertSnippet(op)}
                    className="px-2 py-1 bg-white border border-slate-200 rounded hover:border-blue-400 text-slate-800 text-left"
                  >
                    {op}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="font-medium text-slate-700 mr-2">推荐结尾句型：</span>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {active.closers.map((cl) => (
                  <button
                    key={cl}
                    type="button"
                    onClick={() => insertSnippet(cl)}
                    className="px-2 py-1 bg-white border border-slate-200 rounded hover:border-blue-400 text-slate-800 text-left"
                  >
                    {cl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Writing Textarea */}
          <div>
            <label htmlFor="writing-editor" className="sr-only">
              英文写作输入区
            </label>
            <textarea
              id="writing-editor"
              rows={7}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setSaveMessage('');
              }}
              placeholder="在此撰写你的英文作文..."
              className="w-full border border-slate-200 rounded-xl p-4 text-sm leading-relaxed text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </div>

          {/* Action Bar: Local Rule Check + Multi-Provider AI Zhongkao Grader */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="writing-ai-eval-btn"
                disabled={aiLoading}
                onClick={handleAiEvaluate}
                className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg flex items-center gap-1.5"
              >
                {aiLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>AI 中考阅卷中...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>AI 中考作文批改</span>
                  </>
                )}
              </button>

              <select
                aria-label="选择作文批改 AI 引擎"
                data-testid="writing-ai-provider-select"
                value={providerChoice}
                onChange={(e) => setProviderChoice(e.target.value as 'auto' | 'gemini' | 'openai')}
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="auto">AI 引擎：自动选择</option>
                <option value="gemini">Gemini 引擎</option>
                <option value="openai">OpenAI 兼容引擎 (DeepSeek/GPT等)</option>
              </select>

              <button
                type="button"
                onClick={handleRuleCheck}
                className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                <span>基础规则自检</span>
              </button>

              <button
                type="button"
                onClick={handleSave}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>保存草稿</span>
              </button>

              {active.referenceSample && (
                <button
                  type="button"
                  onClick={() => setShowSample((s) => !s)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5"
                >
                  <Eye className="w-4 h-4" />
                  <span>{showSample ? '隐藏参考范文' : '参考范文'}</span>
                </button>
              )}
            </div>
            <span className="text-xs text-emerald-700">{saveMessage}</span>
          </div>

          {aiError && (
            <div
              data-testid="writing-ai-error"
              className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{aiError}</span>
            </div>
          )}

          {/* AI Zhongkao Evaluation Result */}
          {aiEval && (
            <div
              data-testid="writing-ai-result"
              className="border border-indigo-200 rounded-xl bg-indigo-50/40 p-5 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-indigo-100 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl bg-indigo-600 text-white flex flex-col items-center justify-center shrink-0">
                    <span className="text-xl font-bold font-mono leading-none">
                      {aiEval.predictedScore}
                    </span>
                    <span className="text-[10px] opacity-85 mt-0.5">/ {aiEval.maxScore}分</span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <Award className="w-4 h-4 text-indigo-600" />
                      <span className="font-bold text-slate-900 text-sm">
                        中考作文预测评分 · {aiEval.gradeBand}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{aiEval.summaryZh}</p>
                  </div>
                </div>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700">
                  {aiEval.providerLabel}
                </span>
              </div>

              {/* 4 Sub-score Bars */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: '内容要点', val: aiEval.subScores.content, max: 4 },
                  { label: '语法准确', val: aiEval.subScores.grammar, max: 4 },
                  { label: '词汇丰富', val: aiEval.subScores.vocabulary, max: 4 },
                  { label: '行文连贯', val: aiEval.subScores.coherence, max: 3 },
                ].map((s) => (
                  <div key={s.label} className="bg-white rounded-lg p-3 border border-indigo-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600">{s.label}</span>
                      <span className="font-mono font-bold text-indigo-700">
                        {s.val}/{s.max}
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
                      <div
                        className="h-full bg-indigo-600 rounded-full"
                        style={{ width: `${Math.min(100, Math.round((s.val / s.max) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Side-by-Side Color-Highlighted Comparison View */}
              <WritingComparisonView
                originalText={evaluatedDraft || draft}
                evaluation={aiEval}
                onApplyRevised={(revisedText) => {
                  setDraft(revisedText);
                  setSaveMessage('已采用 AI 修改版覆盖草稿，可点击保存草稿留存');
                }}
              />

              {/* Grammar Corrections */}
              {aiEval.grammarFixes.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800">语法纠错与句式润色</div>
                  <div className="space-y-2">
                    {aiEval.grammarFixes.map((fix, idx) => (
                      <div
                        key={idx}
                        className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="line-through text-rose-600">{fix.original}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-semibold text-emerald-700">{fix.corrected}</span>
                        </div>
                        <div className="text-slate-600">{fix.reasonZh}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Vocabulary Upgrades */}
              {aiEval.wordUpgrades.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800">中考高分用词升级建议</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {aiEval.wordUpgrades.map((up, idx) => (
                      <div
                        key={idx}
                        className="bg-white border border-sky-200/80 rounded-lg p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            {up.basic}
                          </span>
                          <ArrowRight className="w-3 h-3 text-sky-600" />
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 font-semibold">
                            {up.upgraded}
                          </span>
                        </div>
                        <div className="text-slate-600">{up.usageZh}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Coherence & Logic Adjustments */}
              {aiEval.coherenceFixes && aiEval.coherenceFixes.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800">行文逻辑与衔接调整</div>
                  <div className="space-y-2">
                    {aiEval.coherenceFixes.map((cf, idx) => (
                      <div
                        key={idx}
                        className="bg-white border border-amber-200/90 rounded-lg p-3 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900">
                            {cf.original}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 font-semibold">
                            {cf.revised}
                          </span>
                        </div>
                        <div className="text-slate-600">{cf.reasonZh}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {showSample && active.referenceSample && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800 space-y-1">
              <div className="text-xs text-slate-500">系统原创参考范文（仅供参考结构与用词）</div>
              <p className="leading-relaxed">{active.referenceSample}</p>
            </div>
          )}

          {/* Rule-based Checker Output */}
          {checkResult && (
            <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  统计：<strong className="font-mono tabular-nums">{checkResult.wordCount}</strong> 词 ·{' '}
                  <strong className="font-mono tabular-nums">{checkResult.sentenceCount}</strong> 句
                </span>
                <span>
                  说明：本检查基于本地规则引擎（大小写、标点、常见拼写、主谓一致与冠词）
                </span>
              </div>

              {checkResult.positiveNotes.length > 0 && (
                <ul className="text-xs text-emerald-800 space-y-1">
                  {checkResult.positiveNotes.map((note, idx) => (
                    <li key={idx}>• {note}</li>
                  ))}
                </ul>
              )}

              {checkResult.issues.length === 0 ? (
                <div className="text-xs text-emerald-700 font-medium">
                  在基础语法与拼写规则范围内未发现明显问题！建议再使用上方“AI 中考作文批改”获取深度语法润色与预测分。
                </div>
              ) : (
                <ul className="space-y-2">
                  {checkResult.issues.map((iss, idx) => (
                    <li key={idx} className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                      <div className="font-medium text-amber-800">
                        [{iss.category}] {iss.messageZh}
                      </div>
                      <div className="text-slate-500">
                        片段：<code className="text-slate-700">{iss.excerpt}</code> → 建议：{iss.suggestion}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
