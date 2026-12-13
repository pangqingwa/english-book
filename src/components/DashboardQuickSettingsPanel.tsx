import React, { useState } from 'react';
import { SlidersHorizontal, Volume2 } from 'lucide-react';
import type { NavSectionId, SpeechAccentPreference, UserSettings } from '../types/learning';
import {
  isSystemTtsSupported,
  setPreferredSpeechAccent,
  speakEnglishText,
} from '../utils/audioSpeech';

interface DashboardQuickSettingsPanelProps {
  settings: UserSettings;
  onUpdateSettings: (next: UserSettings) => void;
  onNavigate?: (section: NavSectionId) => void;
}

const SPEED_PRESETS: Array<{ label: string; value: number }> = [
  { label: '0.80x', value: 0.8 },
  { label: '0.95x', value: 0.95 },
  { label: '1.15x', value: 1.15 },
];

export const DashboardQuickSettingsPanel: React.FC<DashboardQuickSettingsPanelProps> = ({
  settings,
  onUpdateSettings,
  onNavigate,
}) => {
  const [previewFeedback, setPreviewFeedback] = useState('');
  const ttsSupported = isSystemTtsSupported();
  const currentAccent: SpeechAccentPreference = settings.ttsAccent ?? 'en-GB';
  const currentRate = Number(
    Math.min(1.25, Math.max(0.7, Number.isFinite(settings.ttsRate) ? settings.ttsRate : 0.95)).toFixed(2),
  );

  const handleChangeAccent = (accent: SpeechAccentPreference) => {
    if (accent === currentAccent) return;
    setPreferredSpeechAccent(accent);
    onUpdateSettings({
      ...settings,
      ttsAccent: accent,
    });
    setPreviewFeedback('');
  };

  const handleChangeRate = (nextRate: number) => {
    const clamped = Number(Math.min(1.25, Math.max(0.7, nextRate)).toFixed(2));
    if (clamped === currentRate) return;
    onUpdateSettings({
      ...settings,
      ttsRate: clamped,
    });
    setPreviewFeedback('');
  };

  const handlePreview = () => {
    const result = speakEnglishText(
      "Good morning! Let's practice English listening and reading together.",
      currentRate,
      settings.ttsVoiceURI,
      { accent: currentAccent },
    );
    if (!result.ok) {
      setPreviewFeedback(result.reason ?? '试听失败，请检查系统声音设置。');
      return;
    }
    setPreviewFeedback(
      `正在试听：${currentAccent === 'en-US' ? '美式 (en-US)' : '英式 (en-GB)'} · ${currentRate.toFixed(2)}x`,
    );
  };

  return (
    <section
      data-testid="dashboard-quick-tts-panel"
      aria-label="语音朗读快速设置"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900">
                语音朗读快速设置
              </h3>
              <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded">
                实时生效
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              直接在仪表盘调节 TTS 语速与口音偏好，无需跳转设置页即可同步至全站单词、课文、听力与阅读朗读
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="quick-tts-preview-btn"
            disabled={!ttsSupported}
            onClick={handlePreview}
            className="px-3.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>试听效果</span>
          </button>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              全部设置
            </button>
          )}
        </div>
      </div>

      {/* Controls Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
        {/* Accent Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 border border-slate-200/80 rounded-lg px-4 py-3">
          <div>
            <div className="text-xs font-semibold text-slate-800">首选口音偏好</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              当前：{currentAccent === 'en-US' ? '美式英语 (en-US)' : '英式英语 (en-GB)'}
            </div>
          </div>
          <div
            role="radiogroup"
            aria-label="快速切换首选口音"
            data-testid="quick-tts-accent-group"
            className="inline-grid grid-cols-2 bg-white p-1 rounded-lg border border-slate-200 gap-1"
          >
            {(
              [
                { value: 'en-US' as const, label: '美式 (en-US)' },
                { value: 'en-GB' as const, label: '英式 (en-GB)' },
              ] as const
            ).map((opt) => {
              const active = currentAccent === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`quick-tts-accent-${opt.value}`}
                  onClick={() => handleChangeAccent(opt.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Rate Slider + Quick Presets */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 border border-slate-200/80 rounded-lg px-4 py-3">
          <div className="flex items-center justify-between sm:block shrink-0">
            <label
              htmlFor="dashboard-quick-tts-rate"
              className="text-xs font-semibold text-slate-800 block"
            >
              TTS 朗读语速
            </label>
            <span
              data-testid="quick-tts-rate-value"
              className="text-xs font-mono font-semibold tabular-nums text-blue-700"
            >
              {currentRate.toFixed(2)}x
            </span>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 flex-1 sm:justify-end">
            <input
              id="dashboard-quick-tts-rate"
              data-testid="quick-tts-rate-slider"
              type="range"
              min={0.7}
              max={1.25}
              step={0.05}
              value={currentRate}
              aria-label="快速调整朗读语速"
              onChange={(e) => handleChangeRate(Number(e.target.value))}
              className="w-full sm:w-36 accent-blue-600 cursor-pointer"
            />
            <div className="flex items-center gap-1 shrink-0">
              {SPEED_PRESETS.map((preset) => {
                const isSelected = Math.abs(currentRate - preset.value) < 0.001;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    data-testid={`quick-tts-rate-preset-${preset.label}`}
                    onClick={() => handleChangeRate(preset.value)}
                    className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors ${
                      isSelected
                        ? 'bg-blue-600 border-blue-600 text-white font-medium'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {previewFeedback && (
        <p
          data-testid="quick-tts-preview-status"
          className="text-xs text-blue-700 bg-blue-50/70 border border-blue-100 rounded-lg px-3 py-2"
        >
          {previewFeedback}
        </p>
      )}
    </section>
  );
};
