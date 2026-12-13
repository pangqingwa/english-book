import React, { useState } from 'react';
import { ArrowRight, CalendarDays, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import type { AiStudyPlanResponse, NavSectionId } from '../types/learning';

interface AiStudyPlanCardProps {
  currentBookTitle: string;
  dailyGoalMinutes: number;
  incompleteUnits: string[];
  weakWords: string[];
  weakKnowledge: string[];
  savedPlan?: AiStudyPlanResponse;
  onSavePlan: (plan: AiStudyPlanResponse) => void;
  onNavigate: (section: NavSectionId) => void;
}

export const AiStudyPlanCard: React.FC<AiStudyPlanCardProps> = ({
  currentBookTitle,
  dailyGoalMinutes,
  incompleteUnits,
  weakWords,
  weakKnowledge,
  savedPlan,
  onSavePlan,
  onNavigate,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGeneratePlan = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/study/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentBookTitle,
          dailyGoalMinutes,
          incompleteUnits,
          weakWords,
          weakKnowledge,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'AI 生成学习计划失败，请稍后重试。');
        return;
      }
      onSavePlan(data as AiStudyPlanResponse);
    } catch {
      setErrorMsg('无法连接后端 AI 服务，请确认服务正常运行后重试。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-testid="ai-study-plan-card"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-blue-600" />
            <span>AI 智能学习计划（未来 7 天）</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            结合当前教材（{currentBookTitle}）、待巩固词汇（{weakWords.length} 词）与测评薄弱项自动规划每日重点
          </p>
        </div>

        <button
          type="button"
          data-testid="generate-ai-plan-btn"
          disabled={loading}
          onClick={handleGeneratePlan}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-medium flex items-center gap-1.5"
        >
          {loading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>AI 规划中...</span>
            </>
          ) : (
            <>
              {savedPlan ? <RefreshCw className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{savedPlan ? '重新生成 7 天计划' : '生成 7 天 AI 学习计划'}</span>
            </>
          )}
        </button>
      </div>

      {/* Diagnostic context pills */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="px-2 py-1 rounded-md bg-slate-100 text-slate-700">
          每日目标：{dailyGoalMinutes} 分钟
        </span>
        <span className="px-2 py-1 rounded-md bg-blue-50 text-blue-700">
          待完成单元：{incompleteUnits.slice(0, 2).join('、') || '按册次推进'}
        </span>
        {weakWords.length > 0 && (
          <span className="px-2 py-1 rounded-md bg-amber-50 text-amber-800">
            易错词：{weakWords.slice(0, 4).join(', ')}
          </span>
        )}
      </div>

      {errorMsg && (
        <div
          data-testid="ai-study-plan-error"
          className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
        >
          {errorMsg}
        </div>
      )}

      {savedPlan && savedPlan.days.length > 0 ? (
        <div className="space-y-3">
          <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-100 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
            <span>{savedPlan.summaryZh}</span>
            <span className="text-[11px] text-blue-600 font-medium">{savedPlan.providerLabel}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-2.5">
            {savedPlan.days.map((day, idx) => (
              <div
                key={`${day.dateKey}-${idx}`}
                className={`p-3 rounded-xl border flex flex-col justify-between gap-2 ${
                  idx === 0
                    ? 'bg-blue-50/50 border-blue-300'
                    : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-semibold text-blue-700">{day.dayLabel}</span>
                    <span className="text-slate-400">{day.estimatedMinutes}m</span>
                  </div>
                  <div className="text-[10px] text-slate-400">{day.dateKey}</div>
                  <div className="text-xs font-bold text-slate-900 mt-1.5">{day.focusTitle}</div>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600 list-disc pl-3.5">
                    {day.tasks.map((t, tIdx) => (
                      <li key={tIdx}>{t}</li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(day.targetSection)}
                  className="mt-2 w-full py-1.5 px-2 rounded-lg bg-white border border-slate-200 hover:border-blue-300 hover:text-blue-700 text-[11px] font-medium text-slate-700 flex items-center justify-center gap-1"
                >
                  <span>去练习</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="p-5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-1.5">
          <div className="text-sm font-medium text-slate-700">尚未生成未来 7 天 AI 专属学习计划</div>
          <p className="text-xs text-slate-500">
            点击右上角“生成 7 天 AI 学习计划”，系统将自动分析你的未完成单元、高频易错词与测评薄弱项并排定每日任务。
          </p>
        </div>
      )}
    </div>
  );
};
