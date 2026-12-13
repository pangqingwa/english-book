import React, { useEffect, useState } from 'react';
import { ArrowRight, Compass, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import type { AiReviewGuideResponse, NavSectionId } from '../types/learning';

interface AiReviewWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  mistakesSummary: string[];
  dueVocabCount: number;
  weakWords: string[];
  recentLogsSummary: string[];
  incompleteUnitTitle: string;
  onNavigate: (section: NavSectionId) => void;
}

export const AiReviewWizardModal: React.FC<AiReviewWizardModalProps> = ({
  isOpen,
  onClose,
  mistakesSummary,
  dueVocabCount,
  weakWords,
  recentLogsSummary,
  incompleteUnitTitle,
  onNavigate,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guide, setGuide] = useState<AiReviewGuideResponse | null>(null);

  const fetchGuide = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/study/review-guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mistakesSummary,
          dueVocabCount,
          weakWords,
          recentLogsSummary,
          incompleteUnitTitle,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'AI 复习向导生成失败，请稍后重试。');
        return;
      }
      setGuide(data as AiReviewGuideResponse);
    } catch {
      setErrorMsg('无法连接后端 AI 服务，请稍后重试。');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && !guide && !loading && !errorMsg) {
      fetchGuide();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const priorityBadge = (p: 'P1' | 'P2' | 'P3') => {
    if (p === 'P1') return 'bg-red-100 text-red-700 border-red-200';
    if (p === 'P2') return 'bg-amber-100 text-amber-800 border-amber-200';
    return 'bg-blue-100 text-blue-700 border-blue-200';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="AI 复习向导"
        data-testid="ai-review-wizard-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
      >
        <div className="px-6 py-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5" />
            <div>
              <h3 className="text-base font-bold">AI 智能复习向导</h3>
              <p className="text-xs text-blue-100">
                实时分析近期练习记录、待复习单词与错题本，生成今日分时段复习优先级
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭 AI 复习向导"
            className="p-1.5 rounded-lg hover:bg-white/15 text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {/* Live learning snapshot */}
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">未订正错题</div>
              <div className="text-lg font-bold text-red-600 mt-0.5">{mistakesSummary.length} 题</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">待复习词汇</div>
              <div className="text-lg font-bold text-amber-600 mt-0.5">{dueVocabCount} 词</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">近期学习记录</div>
              <div className="text-lg font-bold text-blue-600 mt-0.5">{recentLogsSummary.length} 条</div>
            </div>
          </div>

          {loading && (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-600">
              <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
              <span className="text-xs font-medium">正在结合你的错题与学习记录生成个性化复习优先级...</span>
            </div>
          )}

          {errorMsg && !loading && (
            <div
              data-testid="ai-review-wizard-error"
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs text-amber-900"
            >
              <div>{errorMsg}</div>
              <button
                type="button"
                onClick={fetchGuide}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重新请求 AI 诊断</span>
              </button>
            </div>
          )}

          {guide && !loading && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-950 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <span>{guide.diagnosisZh}</span>
                </div>
                <span className="text-[11px] text-indigo-600 shrink-0 font-medium">
                  {guide.providerLabel}
                </span>
              </div>

              <div className="space-y-2.5">
                {guide.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 hover:border-blue-300 bg-white flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 flex-1 min-w-[220px]">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded border ${priorityBadge(
                            item.priority,
                          )}`}
                        >
                          {item.priority}
                        </span>
                        <span className="text-xs font-medium text-slate-500">{item.timeSlot}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900">{item.title}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.reasonZh}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(item.targetSection);
                        onClose();
                      }}
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 shrink-0"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            disabled={loading}
            onClick={fetchGuide}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新复习建议</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};
