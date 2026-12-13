import React, { useMemo, useState } from 'react';
import { Calendar, Check, Clock, Edit3, Flag, RotateCcw, X } from 'lucide-react';
import type { NavSectionId, UserSettings } from '../types/learning';
import {
  computeExamCountdown,
  getDefaultZhongkaoDate,
  parseLocalDateKey,
} from '../utils/dashboardAnalytics';
import { getDateKey } from '../utils/storage';

interface ZhongkaoCountdownBannerProps {
  settings: UserSettings;
  onUpdateSettings?: (next: UserSettings) => void;
  onNavigate?: (section: NavSectionId) => void;
}

export const ZhongkaoCountdownBanner: React.FC<ZhongkaoCountdownBannerProps> = ({
  settings,
  onUpdateSettings,
  onNavigate,
}) => {
  const effectiveTargetDate = settings.zhongkaoTargetDate || getDefaultZhongkaoDate();
  const effectiveLabel = settings.zhongkaoExamLabel?.trim() || '中考英语倒计时';

  const [isEditing, setIsEditing] = useState(false);
  const [draftDate, setDraftDate] = useState(effectiveTargetDate);
  const [draftLabel, setDraftLabel] = useState(effectiveLabel);
  const [errorMsg, setErrorMsg] = useState('');

  const countdown = useMemo(
    () => computeExamCountdown(effectiveTargetDate),
    [effectiveTargetDate],
  );

  const openEditor = () => {
    setDraftDate(effectiveTargetDate);
    setDraftLabel(effectiveLabel);
    setErrorMsg('');
    setIsEditing(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLocalDateKey(draftDate);
    if (!parsed) {
      setErrorMsg('请选择有效的目标考试日期（格式：YYYY-MM-DD）。');
      return;
    }
    const cleanLabel = draftLabel.trim() || '中考英语倒计时';
    setErrorMsg('');
    onUpdateSettings?.({
      ...settings,
      zhongkaoTargetDate: getDateKey(parsed.getTime()),
      zhongkaoExamLabel: cleanLabel,
    });
    setIsEditing(false);
  };

  const applyPresetOffset = (daysFromToday: number, label: string) => {
    const today = new Date();
    const target = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + daysFromToday,
    );
    setDraftDate(getDateKey(target.getTime()));
    setDraftLabel(label);
    setErrorMsg('');
  };

  const applyDefaultZhongkao = () => {
    const def = getDefaultZhongkaoDate();
    const year = def.slice(0, 4);
    setDraftDate(def);
    setDraftLabel(`${year}年中考英语倒计时`);
    setErrorMsg('');
  };

  const isUrgent = countdown.status === 'upcoming' && countdown.remainingDays <= 30;
  const isPassed = countdown.status === 'passed';

  return (
    <section
      data-testid="zhongkao-countdown-banner"
      aria-label="中考倒计时"
      className={`rounded-xl border p-5 transition-colors ${
        isUrgent
          ? 'bg-gradient-to-r from-rose-50/90 via-amber-50/70 to-white border-rose-200'
          : 'bg-gradient-to-r from-blue-50/80 via-indigo-50/50 to-white border-blue-200'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {/* Left: Countdown Number & Exam Info */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <div
            className={`px-4 py-3 rounded-xl border text-center min-w-[116px] shrink-0 ${
              isUrgent
                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                : isPassed
                  ? 'bg-slate-700 text-white border-slate-700'
                  : 'bg-blue-600 text-white border-blue-600 shadow-xs'
            }`}
          >
            <div className="text-[11px] font-medium opacity-90">
              {countdown.status === 'today'
                ? '目标考试日'
                : isPassed
                  ? '已过目标日'
                  : '距离考试仅剩'}
            </div>
            <div className="mt-0.5 flex items-baseline justify-center gap-1">
              <span
                data-testid="zhongkao-countdown-days"
                className="text-3xl font-extrabold font-mono tabular-nums leading-none"
              >
                {Math.abs(countdown.remainingDays)}
              </span>
              <span className="text-xs font-semibold">天</span>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Flag
                className={`w-4 h-4 shrink-0 ${isUrgent ? 'text-rose-600' : 'text-blue-600'}`}
                aria-hidden="true"
              />
              <h2
                data-testid="zhongkao-countdown-label"
                className="font-display text-base sm:text-lg font-bold text-slate-900"
              >
                {effectiveLabel}
              </h2>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${
                  isUrgent
                    ? 'bg-rose-100 text-rose-800 border-rose-200'
                    : isPassed
                      ? 'bg-slate-100 text-slate-700 border-slate-200'
                      : 'bg-blue-100/80 text-blue-800 border-blue-200'
                }`}
              >
                {countdown.phaseLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <Calendar className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>
                  目标日期：
                  <strong
                    data-testid="zhongkao-target-date-text"
                    className="font-mono tabular-nums text-slate-900"
                  >
                    {countdown.targetDateKey}
                  </strong>
                </span>
              </span>
              {countdown.status === 'upcoming' && (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    折合 {countdown.weeks} 周 {countdown.extraDays} 天
                  </span>
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              {countdown.encouragementZh}
            </p>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onUpdateSettings && (
            <button
              type="button"
              data-testid="zhongkao-edit-date-btn"
              onClick={() => (isEditing ? setIsEditing(false) : openEditor())}
              aria-expanded={isEditing}
              className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isEditing ? '收起日期设置' : '自定义考试日期'}</span>
            </button>
          )}
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('zhongkao')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
            >
              进入中考冲刺专练
            </button>
          )}
        </div>
      </div>

      {/* Inline Custom Exam Date Form */}
      {isEditing && onUpdateSettings && (
        <form
          onSubmit={handleSave}
          data-testid="zhongkao-date-editor-form"
          className="mt-4 pt-4 border-t border-blue-200/80 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
            <div>
              <label
                htmlFor="zhongkao-target-date-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                目标考试日期
              </label>
              <input
                id="zhongkao-target-date-input"
                data-testid="zhongkao-target-date-input"
                type="date"
                value={draftDate}
                onChange={(e) => {
                  setDraftDate(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label
                htmlFor="zhongkao-exam-label-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                倒计时名称（可选）
              </label>
              <input
                id="zhongkao-exam-label-input"
                data-testid="zhongkao-exam-label-input"
                type="text"
                maxLength={24}
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                placeholder="例如：2027年中考英语倒计时"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                data-testid="zhongkao-save-date-btn"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>保存目标日期</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setErrorMsg('');
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>取消</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="zhongkao-date-error"
              className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
            >
              {errorMsg}
            </div>
          )}

          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium">快捷设定：</span>
            <button
              type="button"
              onClick={applyDefaultZhongkao}
              className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200 transition-colors flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>默认中考日 (6月20日)</span>
            </button>
            <button
              type="button"
              onClick={() => applyPresetOffset(100, '中考百日冲刺倒计时')}
              className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200 transition-colors"
            >
              百日冲刺 (+100天)
            </button>
            <button
              type="button"
              onClick={() => applyPresetOffset(30, '中考一模冲刺倒计时')}
              className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200 transition-colors"
            >
              阶段模考 (+30天)
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
