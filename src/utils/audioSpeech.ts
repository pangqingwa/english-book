import type { SpeechAccentPreference } from '../types/learning';
import { resolveMorphemeSpeechTarget, type MorphemeRole } from './vocabMorphology';

export interface SpeechPlaybackResult {
  ok: boolean;
  reason?: string;
}

export interface SpeechPlaybackOptions {
  accent?: SpeechAccentPreference;
  onEnd?: () => void;
  onError?: (errorCode?: string) => void;
}

export interface SpeechVoiceLike {
  voiceURI: string;
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export interface SpeechVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  isDefault: boolean;
  isEnglish: boolean;
  regionLabel: string;
}

let preferredVoiceURI = '';
let preferredAccent: SpeechAccentPreference = 'en-GB';

export function setPreferredSpeechVoiceURI(voiceURI?: string): void {
  preferredVoiceURI = (voiceURI ?? '').trim();
}

export function getPreferredSpeechVoiceURI(): string {
  return preferredVoiceURI;
}

export function setPreferredSpeechAccent(accent?: SpeechAccentPreference): void {
  preferredAccent = accent === 'en-US' ? 'en-US' : 'en-GB';
}

export function getPreferredSpeechAccent(): SpeechAccentPreference {
  return preferredAccent;
}

export function getVoiceRegionLabel(lang: string): string {
  const normalized = (lang || '').replace('_', '-').toLowerCase();
  if (normalized.startsWith('en-gb')) return '英式英语';
  if (normalized.startsWith('en-us')) return '美式英语';
  if (normalized.startsWith('en-au')) return '澳式英语';
  if (normalized.startsWith('en-ca')) return '加拿大英语';
  if (normalized.startsWith('en-in')) return '印度英语';
  if (normalized.startsWith('en-ie')) return '爱尔兰英语';
  if (normalized.startsWith('en')) return '英语';
  if (normalized.startsWith('zh')) return '中文';
  return lang || '系统默认';
}

function getVoiceSortPriority(lang: string, accent: SpeechAccentPreference = preferredAccent): number {
  const normalized = (lang || '').replace('_', '-').toLowerCase();
  const primaryPrefix = accent === 'en-US' ? 'en-us' : 'en-gb';
  const secondaryPrefix = accent === 'en-US' ? 'en-gb' : 'en-us';
  if (normalized.startsWith(primaryPrefix)) return 0;
  if (normalized.startsWith(secondaryPrefix)) return 1;
  if (normalized.startsWith('en-au') || normalized.startsWith('en-ca')) return 2;
  if (normalized.startsWith('en')) return 3;
  return 4;
}

export function normalizeSpeechVoices(
  voices: readonly SpeechVoiceLike[],
  accent: SpeechAccentPreference = preferredAccent,
): SpeechVoiceOption[] {
  const deduped = new Map<string, SpeechVoiceOption>();

  for (const voice of voices) {
    if (!voice || !voice.voiceURI) continue;
    const lang = (voice.lang || '').replace('_', '-');
    const isEnglish = lang.toLowerCase().startsWith('en');
    if (!deduped.has(voice.voiceURI)) {
      deduped.set(voice.voiceURI, {
        voiceURI: voice.voiceURI,
        name: voice.name || voice.voiceURI,
        lang: lang || 'unknown',
        localService: Boolean(voice.localService),
        isDefault: Boolean(voice.default),
        isEnglish,
        regionLabel: getVoiceRegionLabel(lang),
      });
    }
  }

  return Array.from(deduped.values()).sort((a, b) => {
    const prioDiff = getVoiceSortPriority(a.lang, accent) - getVoiceSortPriority(b.lang, accent);
    if (prioDiff !== 0) return prioDiff;
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function selectBestSpeechVoice<T extends SpeechVoiceLike>(
  voices: readonly T[],
  requestedVoiceURI?: string,
  accent: SpeechAccentPreference = preferredAccent,
): T | undefined {
  if (!voices || voices.length === 0) return undefined;

  const targetURI = (requestedVoiceURI ?? '').trim();
  if (targetURI) {
    const exact = voices.find((v) => v.voiceURI === targetURI);
    if (exact) return exact;
    const byName = voices.find((v) => v.name === targetURI);
    if (byName) return byName;
  }

  const normLang = (lang: string) => (lang || '').replace('_', '-').toLowerCase();
  const primaryPrefix = accent === 'en-US' ? 'en-us' : 'en-gb';
  const secondaryPrefix = accent === 'en-US' ? 'en-gb' : 'en-us';
  return (
    voices.find((v) => normLang(v.lang).startsWith(primaryPrefix)) ??
    voices.find((v) => normLang(v.lang).startsWith(secondaryPrefix)) ??
    voices.find((v) => normLang(v.lang).startsWith('en'))
  );
}

export function isSystemTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function getAvailableSystemVoices(
  accent: SpeechAccentPreference = preferredAccent,
): SpeechVoiceOption[] {
  if (!isSystemTtsSupported()) return [];
  try {
    return normalizeSpeechVoices(window.speechSynthesis.getVoices(), accent);
  } catch {
    return [];
  }
}

export function subscribeSystemVoicesChanged(
  onChange: (voices: SpeechVoiceOption[]) => void,
  accent: SpeechAccentPreference = preferredAccent,
): () => void {
  if (!isSystemTtsSupported()) {
    onChange([]);
    return () => {};
  }

  const update = () => {
    onChange(getAvailableSystemVoices(accent));
  };

  update();

  const synth = window.speechSynthesis;
  if (typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', update);
    return () => {
      synth.removeEventListener('voiceschanged', update);
    };
  }

  const prevHandler = synth.onvoiceschanged;
  synth.onvoiceschanged = () => {
    update();
  };
  return () => {
    if (synth.onvoiceschanged !== prevHandler) {
      synth.onvoiceschanged = prevHandler ?? null;
    }
  };
}

export function speakEnglishText(
  text: string,
  rate = 0.95,
  overrideVoiceURI?: string,
  options?: SpeechPlaybackOptions,
): SpeechPlaybackResult {
  if (!isSystemTtsSupported()) {
    return {
      ok: false,
      reason: '当前浏览器不支持 Web Speech API 语音合成，请查看音标与文字示例。',
    };
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = Math.max(0.5, Math.min(1.5, rate));
    const accent = options?.accent ?? preferredAccent;
    const voices = window.speechSynthesis.getVoices();
    const voiceTarget = overrideVoiceURI !== undefined ? overrideVoiceURI : preferredVoiceURI;
    const chosenVoice = selectBestSpeechVoice(voices, voiceTarget, accent);
    if (chosenVoice) {
      utterance.voice = chosenVoice;
      utterance.lang = chosenVoice.lang || accent;
    } else {
      utterance.lang = accent;
    }
    if (options?.onEnd) {
      utterance.onend = () => options.onEnd?.();
    }
    if (options?.onError) {
      utterance.onerror = (ev) => {
        const code = (ev as SpeechSynthesisErrorEvent | undefined)?.error;
        if (code === 'canceled' || code === 'interrupted') return;
        options.onError?.(code);
      };
    }
    window.speechSynthesis.speak(utterance);
    return { ok: true };
  } catch {
    return {
      ok: false,
      reason: '语音合成调用失败，请检查系统音频设备。',
    };
  }
}

export function pauseEnglishSpeech(): boolean {
  if (!isSystemTtsSupported()) return false;
  try {
    window.speechSynthesis.pause();
    return true;
  } catch {
    return false;
  }
}

export function resumeEnglishSpeech(): boolean {
  if (!isSystemTtsSupported()) return false;
  try {
    window.speechSynthesis.resume();
    return true;
  } catch {
    return false;
  }
}

export function stopEnglishSpeech(): void {
  if (isSystemTtsSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

export function speakMorphemeSegment(
  part: string,
  role?: MorphemeRole,
  baseRate = 0.95,
  options?: SpeechPlaybackOptions,
): SpeechPlaybackResult {
  const target = resolveMorphemeSpeechTarget(part, role);
  const adjustedRate = Math.max(0.55, Math.min(1.4, baseRate * target.rateMultiplier));
  return speakEnglishText(target.spokenText, adjustedRate, undefined, options);
}

