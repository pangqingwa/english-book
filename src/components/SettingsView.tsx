import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FileUp,
  Flame,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Sun,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  BookId,
  CurriculumImportPayload,
  SpeechAccentPreference,
  TextbookVolume,
  ThemeMode,
  UserSettings,
} from '../types/learning';
import {
  getThemeOptionMeta,
  normalizeThemeMode,
  THEME_OPTIONS,
} from '../utils/theme';
import { validateImportPayload } from '../utils/curriculumData';
import {
  createFullBackupBundle,
  parseFullBackupBundle,
  type PersistedLearningState,
} from '../utils/storage';
import {
  getAvailableSystemVoices,
  isSystemTtsSupported,
  speakEnglishText,
  stopEnglishSpeech,
  subscribeSystemVoicesChanged,
  type SpeechVoiceOption,
} from '../utils/audioSpeech';
import { playInteractiveSound } from '../utils/interactiveFeedback';

interface SettingsViewProps {
  settings: UserSettings;
  books: TextbookVolume[];
  learningState: PersistedLearningState;
  onUpdateSettings: (next: UserSettings) => void;
  onRestoreBackup: (settings: UserSettings, state: PersistedLearningState) => void;
  onImportTextbookPayload: (payload: CurriculumImportPayload) => void;
  onResetAllData: () => void;
}

const SAMPLE_BOOK_IMPORT_JSON = `{
  "version": "1.0.0",
  "bookId": "7a",
  "vocabulary": [
    {
      "id": "v-7a-u4-biology",
      "word": "biology",
      "ipa": "/baɪˈɒlədʒi/",
      "pos": "n.",
      "meaningZh": "生物学",
      "bookId": "7a",
      "unitId": "7a-unit-4",
      "topic": "校园课程",
      "exampleEn": "Biology helps us learn about plants and animals.",
      "exampleZh": "生物学帮助我们认识植物和动物。",
      "source": "教师补充"
    }
  ]
}`;

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  books,
  learningState,
  onUpdateSettings,
  onRestoreBackup,
  onImportTextbookPayload,
  onResetAllData,
}) => {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [settingsMsg, setSettingsMsg] = useState('');
  const [systemVoices, setSystemVoices] = useState<SpeechVoiceOption[]>(() =>
    getAvailableSystemVoices(),
  );
  const [ttsPreviewMsg, setTtsPreviewMsg] = useState('');
  const [importJsonText, setImportJsonText] = useState('');
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [comboPreviewCount, setComboPreviewCount] = useState<number>(0);

  const ttsSupported = isSystemTtsSupported();

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const activeThemeMode: ThemeMode = normalizeThemeMode(draft.themeMode ?? settings.themeMode);

  const handleSelectThemeMode = (nextMode: ThemeMode) => {
    const updatedDraft: UserSettings = { ...draft, themeMode: nextMode };
    setDraft(updatedDraft);
    onUpdateSettings(updatedDraft);
    setSettingsMsg(`界面主题已即时切换为：${getThemeOptionMeta(nextMode).label}`);
  };

  const soundEffectsEnabled = draft.soundEffectsEnabled ?? true;
  const comboAnimationsEnabled = draft.comboAnimationsEnabled ?? true;

  const handleToggleSoundEffects = () => {
    const nextEnabled = !soundEffectsEnabled;
    const updatedDraft: UserSettings = { ...draft, soundEffectsEnabled: nextEnabled };
    setDraft(updatedDraft);
    onUpdateSettings(updatedDraft);
    if (nextEnabled) {
      playInteractiveSound('correct', { enabled: true, streak: 1 });
    }
    setSettingsMsg(nextEnabled ? '已开启答题与翻卡提示音效' : '已静音关闭答题提示音效');
  };

  const handleToggleComboAnimations = () => {
    const nextEnabled = !comboAnimationsEnabled;
    const updatedDraft: UserSettings = { ...draft, comboAnimationsEnabled: nextEnabled };
    setDraft(updatedDraft);
    onUpdateSettings(updatedDraft);
    if (nextEnabled) {
      setComboPreviewCount((c) => (c >= 5 ? 3 : Math.max(3, c + 1)));
    } else {
      setComboPreviewCount(0);
    }
    setSettingsMsg(nextEnabled ? '已开启连对连击动效' : '已关闭连击动效（保持简洁模式）');
  };

  const selectedAccent: SpeechAccentPreference = draft.ttsAccent ?? 'en-GB';

  useEffect(() => {
    return subscribeSystemVoicesChanged((voices) => {
      setSystemVoices(voices);
    }, selectedAccent);
  }, [selectedAccent]);

  const englishVoices = useMemo(
    () => systemVoices.filter((v) => v.isEnglish),
    [systemVoices],
  );
  const otherVoices = useMemo(
    () => systemVoices.filter((v) => !v.isEnglish),
    [systemVoices],
  );

  const selectedVoiceURI = draft.ttsVoiceURI ?? '';
  const hasSavedMissingVoice =
    Boolean(selectedVoiceURI) &&
    !systemVoices.some((v) => v.voiceURI === selectedVoiceURI);

  const handleRefreshVoices = () => {
    const nextVoices = getAvailableSystemVoices(selectedAccent);
    setSystemVoices(nextVoices);
    setTtsPreviewMsg(
      nextVoices.length > 0
        ? `已刷新系统语音列表，共检测到 ${nextVoices.length} 个可用声音（英语 ${nextVoices.filter((v) => v.isEnglish).length} 个）。`
        : '暂未检测到系统 TTS 语音列表，将使用浏览器默认朗读声音。',
    );
  };

  const handlePreviewVoice = () => {
    const sampleSentence =
      "Hello! Welcome to English Master. Let's practice listening and speaking together.";
    const res = speakEnglishText(sampleSentence, draft.ttsRate, selectedVoiceURI, {
      accent: selectedAccent,
    });
    if (!res.ok) {
      setTtsPreviewMsg(res.reason ?? '试听失败，请检查系统声音设置。');
      return;
    }
    const matched = systemVoices.find((v) => v.voiceURI === selectedVoiceURI);
    const accentLabel = selectedAccent === 'en-US' ? '美式 (en-US)' : '英式 (en-GB)';
    setTtsPreviewMsg(
      matched
        ? `正在试听：${matched.name}（${matched.regionLabel}，${draft.ttsRate.toFixed(2)}x）`
        : `正在使用${accentLabel}默认语音试听（${draft.ttsRate.toFixed(2)}x）`,
    );
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings(draft);
    setSettingsMsg('偏好设置已保存');
  };

  const handleExportBackup = () => {
    const bundle = createFullBackupBundle(settings, learningState);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `english-master-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg({ ok: true, text: '学习记录与设置已导出为 JSON 备份文件。' });
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseFullBackupBundle(JSON.parse(text));
      if (!parsed.valid || !parsed.bundle) {
        setBackupMsg({ ok: false, text: parsed.error ?? '备份解析失败' });
        return;
      }
      onRestoreBackup(parsed.bundle.settings, parsed.bundle.learningState);
      setDraft(parsed.bundle.settings);
      setBackupMsg({ ok: true, text: '备份恢复成功，所有学习进度已还原！' });
    } catch {
      setBackupMsg({ ok: false, text: '无法解析所选文件，请确认其为合法的 JSON 备份文件。' });
    }
    e.target.value = '';
  };

  const handleImportCurriculum = () => {
    try {
      const raw = JSON.parse(importJsonText);
      const validation = validateImportPayload(raw);
      if (!validation.valid || !validation.payload) {
        setImportMsg({ ok: false, text: validation.error ?? '数据校验失败' });
        return;
      }
      onImportTextbookPayload(validation.payload);
      setImportMsg({
        ok: true,
        text: `成功导入 ${validation.payload.bookId.toUpperCase()} 增量教材数据包！对应单元与词库已自动更新。`,
      });
      setImportJsonText('');
    } catch {
      setImportMsg({ ok: false, text: 'JSON 格式错误，请检查括号与引号后重试。' });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportJsonText(text);
    } catch {
      setImportMsg({ ok: false, text: '读取文件失败。' });
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Global Theme & Night Eye-Care Mode */}
      <section
        data-testid="settings-theme-section"
        aria-label="界面主题与护眼夜间模式"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              界面主题与护眼夜间模式
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              选择日间清晰、深邃暗夜或低蓝光护眼夜间主题；与顶部栏一键夜间开关实时双向同步并自动保存。
            </p>
          </div>
          <span
            data-testid="settings-active-theme-badge"
            className="text-xs font-medium px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200"
          >
            当前：{getThemeOptionMeta(activeThemeMode).label}
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="选择界面主题模式"
          className="grid grid-cols-1 md:grid-cols-3 gap-3"
        >
          {THEME_OPTIONS.map((opt) => {
            const selected = activeThemeMode === opt.id;
            const Icon = opt.id === 'eyecare' ? Eye : opt.id === 'dark' ? Moon : Sun;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`settings-theme-${opt.id}`}
                onClick={() => handleSelectThemeMode(opt.id)}
                className={`text-left p-4 rounded-xl border transition-all flex flex-col gap-2 ${
                  selected
                    ? opt.id === 'eyecare'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-1 ring-emerald-500/40'
                      : 'bg-blue-50 border-blue-500 text-blue-900 ring-1 ring-blue-500/40'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </span>
                  {selected && (
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-white border border-slate-200 whitespace-nowrap shrink-0">
                      使用中
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">{opt.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive Feedback: Sound Effects & Combo Animations */}
      <section
        data-testid="settings-interactive-feedback-section"
        aria-label="互动学习音效与连击动效"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              互动学习反馈（答题音效与连击动画）
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              开启后在词汇背诵、正反词卡翻转、听写自测与练习答题时提供即时音效与连击动效激励；切换后立即生效并自动保存。
            </p>
          </div>
          {comboAnimationsEnabled && comboPreviewCount >= 2 && (
            <span
              key={comboPreviewCount}
              data-testid="settings-combo-preview-badge"
              className="animate-combo-pop inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-xs font-semibold tabular-nums"
            >
              <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{comboPreviewCount} 连击 · 手感火热</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Sound Effects Toggle Card */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  {soundEffectsEnabled ? (
                    <Volume2 className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                  <span>答题与翻卡提示音效</span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  答对清脆提示音、3 连击进阶和弦、答错轻柔提示及词卡翻转微音效。
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={soundEffectsEnabled}
                aria-label="答题与翻卡提示音效开关"
                data-testid="settings-sound-toggle"
                onClick={handleToggleSoundEffects}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                  soundEffectsEnabled
                    ? 'bg-blue-600 border-blue-600'
                    : 'bg-slate-200 border-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    soundEffectsEnabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
              <span
                data-testid="settings-sound-status-text"
                className={soundEffectsEnabled ? 'text-blue-700 font-medium' : 'text-slate-500'}
              >
                状态：{soundEffectsEnabled ? '已开启' : '已静音'}
              </span>
              <button
                type="button"
                data-testid="settings-sound-preview-btn"
                disabled={!soundEffectsEnabled}
                onClick={() => {
                  playInteractiveSound('combo_milestone', { enabled: soundEffectsEnabled, streak: 5 });
                  setSettingsMsg('已试听连击答对提示音效');
                }}
                className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 font-medium disabled:opacity-45"
              >
                试听提示音
              </button>
            </div>
          </div>

          {/* Combo Animations Toggle Card */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Sparkles
                    className={`w-4 h-4 shrink-0 ${
                      comboAnimationsEnabled ? 'text-amber-600' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>连对连击动画 (Combo)</span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  连续答对 2 题及以上时弹出动态连击徽章（3/5/10 连击里程碑高亮）。
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={comboAnimationsEnabled}
                aria-label="连对连击动画开关"
                data-testid="settings-combo-toggle"
                onClick={handleToggleComboAnimations}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                  comboAnimationsEnabled
                    ? 'bg-blue-600 border-blue-600'
                    : 'bg-slate-200 border-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    comboAnimationsEnabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
              <span
                data-testid="settings-combo-status-text"
                className={comboAnimationsEnabled ? 'text-amber-700 font-medium' : 'text-slate-500'}
              >
                状态：{comboAnimationsEnabled ? '已开启' : '已关闭'}
              </span>
              <button
                type="button"
                data-testid="settings-combo-preview-btn"
                disabled={!comboAnimationsEnabled}
                onClick={() => setComboPreviewCount((c) => (c >= 10 ? 3 : c < 3 ? 3 : c + 2))}
                className="px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 font-medium disabled:opacity-45"
              >
                预览连击效果
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* User Preferences */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <h2 className="font-display text-lg font-semibold text-slate-900">学习偏好设置</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block text-xs text-slate-600 space-y-1.5">
            <span>学生称呼</span>
            <input
              type="text"
              value={draft.studentName}
              onChange={(e) => {
                setDraft({ ...draft, studentName: e.target.value });
                setSettingsMsg('');
              }}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900"
            />
          </label>

          <label className="block text-xs text-slate-600 space-y-1.5">
            <span>当前主修教材册别</span>
            <select
              value={draft.currentBookId}
              onChange={(e) => {
                setDraft({ ...draft, currentBookId: e.target.value as BookId });
                setSettingsMsg('');
              }}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white text-slate-900"
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs text-slate-600 space-y-1.5">
            <span>每日学习目标 (分钟)</span>
            <input
              type="number"
              min={10}
              max={180}
              value={draft.dailyGoalMinutes}
              onChange={(e) =>
                setDraft({ ...draft, dailyGoalMinutes: Number(e.target.value) || 30 })
              }
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm font-mono tabular-nums text-slate-900"
            />
          </label>

          <label className="block text-xs text-slate-600 space-y-1.5">
            <span>语音合成语速 ({draft.ttsRate.toFixed(2)}x)</span>
            <input
              type="range"
              min={0.7}
              max={1.25}
              step={0.05}
              value={draft.ttsRate}
              onChange={(e) => {
                setDraft({ ...draft, ttsRate: Number(e.target.value) });
                setSettingsMsg('');
              }}
              className="w-full mt-2"
            />
          </label>

          {/* Preferred English Accent */}
          <div className="sm:col-span-2 space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-600 font-medium">首选口音偏好</span>
              <span className="text-[11px] text-slate-500">
                当前首选：{selectedAccent === 'en-US' ? '美式 (en-US)' : '英式 (en-GB)'}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="首选口音偏好"
              data-testid="tts-accent-group"
              className="grid grid-cols-2 gap-2.5 max-w-md"
            >
              {(
                [
                  {
                    value: 'en-US' as const,
                    label: '美式 (en-US)',
                    desc: '优先调用美式英语语音包',
                  },
                  {
                    value: 'en-GB' as const,
                    label: '英式 (en-GB)',
                    desc: '优先调用英式英语语音包',
                  },
                ] as const
              ).map((opt) => {
                const active = selectedAccent === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`tts-accent-${opt.value}`}
                    onClick={() => {
                      setDraft({ ...draft, ttsAccent: opt.value });
                      setSettingsMsg('');
                      setTtsPreviewMsg('');
                    }}
                    className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-500 text-blue-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-sm font-medium">{opt.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-2 space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="tts-voice-select" className="text-xs text-slate-600 font-medium">
                朗读声音（基于系统 TTS）
              </label>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                {ttsSupported
                  ? systemVoices.length > 0
                    ? `检测到 ${englishVoices.length} 个英语声音 / 共 ${systemVoices.length} 个系统声音`
                    : '使用系统默认朗读引擎'
                  : '当前浏览器不支持系统 TTS'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <select
                id="tts-voice-select"
                data-testid="tts-voice-select"
                disabled={!ttsSupported}
                value={selectedVoiceURI}
                onChange={(e) => {
                  setDraft({ ...draft, ttsVoiceURI: e.target.value });
                  setSettingsMsg('');
                  setTtsPreviewMsg('');
                }}
                className="flex-1 min-w-0 border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="">
                  {selectedAccent === 'en-US'
                    ? '自动选择（优先美式英语 en-US）'
                    : '自动选择（优先英式英语 en-GB）'}
                </option>
                {hasSavedMissingVoice && (
                  <option value={selectedVoiceURI}>
                    已保存声音（当前设备未检测到）：{selectedVoiceURI}
                  </option>
                )}
                {englishVoices.length > 0 && (
                  <optgroup label="推荐英语声音">
                    {englishVoices.map((voice) => (
                      <option key={voice.voiceURI} value={voice.voiceURI}>
                        {voice.name} · {voice.regionLabel} ({voice.lang})
                        {voice.localService ? ' · 本地' : ' · 在线'}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherVoices.length > 0 && (
                  <optgroup label="其他系统声音">
                    {otherVoices.map((voice) => (
                      <option key={voice.voiceURI} value={voice.voiceURI}>
                        {voice.name} · {voice.regionLabel} ({voice.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="tts-voice-preview-btn"
                  disabled={!ttsSupported}
                  onClick={handlePreviewVoice}
                  className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>试听朗读</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopEnglishSpeech();
                    setTtsPreviewMsg('');
                  }}
                  aria-label="停止试听"
                  title="停止试听"
                  disabled={!ttsSupported}
                  className="px-2.5 py-2 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg inline-flex items-center justify-center"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRefreshVoices}
                  aria-label="刷新系统声音列表"
                  title="刷新系统声音列表"
                  disabled={!ttsSupported}
                  className="px-2.5 py-2 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg inline-flex items-center justify-center"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {ttsPreviewMsg ? (
              <p data-testid="tts-voice-status" className="text-xs text-blue-700">
                {ttsPreviewMsg}
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                声音列表直接读取当前操作系统与浏览器内置的 TTS 语音包，保存后将同步应用于单词、课文、听力、口语和语法例句朗读。
              </p>
            )}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.showPhoneticUs}
            onChange={(e) => setDraft({ ...draft, showPhoneticUs: e.target.checked })}
            className="w-4 h-4 rounded border-slate-300"
          />
          <span>音标显示同时标注美式发音差异（默认以英式音标为主）</span>
        </label>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-emerald-700">{settingsMsg}</span>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            <span>保存设置</span>
          </button>
        </div>
      </form>

      {/* Data Backup & Restore */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            学习数据备份与恢复 (IndexedDB + LocalStorage)
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            支持导出全部词汇记忆曲线、错题本、单元进度与测验历史为 JSON 文件，更换浏览器或设备时可一键恢复。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportBackup}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>导出学习数据备份 (JSON)</span>
          </button>

          <label className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>从 JSON 备份恢复</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreFile}
              className="hidden"
            />
          </label>
        </div>

        {backupMsg && (
          <div
            className={`text-xs p-3 rounded-lg ${
              backupMsg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
            }`}
          >
            {backupMsg.text}
          </div>
        )}
      </section>

      {/* Textbook Incremental JSON Importer */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              教材内容增量导入 (JSON)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              程序逻辑与教材数据完全分离。后续可按七上至九下顺序逐步导入单元词汇、阅读、听力与练习题包，无需修改系统代码。已导入数据包：
              <strong className="font-mono tabular-nums text-slate-800 ml-1">
                {learningState.importedPayloads.length}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setImportJsonText(SAMPLE_BOOK_IMPORT_JSON)}
            className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
          >
            填入导入示例 JSON
          </button>
        </div>

        <textarea
          rows={6}
          aria-label="教材 JSON 数据输入"
          value={importJsonText}
          onChange={(e) => setImportJsonText(e.target.value)}
          placeholder="粘贴符合 DATA-GUIDE.md 规范的教材数据包 JSON..."
          className="w-full border border-slate-200 rounded-xl p-3 text-xs font-mono text-slate-800"
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!importJsonText.trim()}
            onClick={handleImportCurriculum}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 disabled:bg-slate-300 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
          >
            <FileUp className="w-4 h-4" />
            <span>校验并导入教材数据</span>
          </button>

          <label className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
            从本地 JSON 文件读取
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>
        </div>

        {importMsg && (
          <div
            className={`text-xs p-3 rounded-lg ${
              importMsg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
            }`}
          >
            {importMsg.text}
          </div>
        )}
      </section>

      {/* Danger Zone: Reset */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="font-display text-base font-semibold text-slate-900">重置本地学习数据</h3>
        <p className="text-xs text-slate-500">
          清空当前浏览器的单元进度、单词记忆、错题本与学习报告统计（内置教材目录与示范题库不受影响）。
        </p>
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="px-4 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>清空学习记录</span>
          </button>
        ) : (
          <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-lg p-3">
            <span className="text-xs text-red-900">确定清空所有学习进度吗？建议先点击上方导出备份。</span>
            <button
              type="button"
              onClick={() => {
                onResetAllData();
                setConfirmReset(false);
              }}
              className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded"
            >
              确认清空
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded"
            >
              取消
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
