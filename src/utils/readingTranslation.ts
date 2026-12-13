import type {
  BookId,
  ReadingArticle,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning';

export const READING_TRANSLATION_SESSION_KEY = 'ems_reading_translation_session_v1';
export const READING_TRANSLATION_HISTORY_KEY = 'ems_reading_translation_history_v1';
const MAX_SESSION_ENTRIES = 240;
const MAX_HISTORY_ENTRIES = 120;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface ReadingParagraphItem {
  id: string;
  index: number;
  label: string;
  textEn: string;
  fallbackZh: string;
  keyWords: Array<{ word: string; meaning: string }>;
}

export interface CachedParagraphTranslation {
  textZh: string;
  providerLabel: string;
  cachedAt: number;
}

export interface TranslationHistoryEntry {
  id: string;
  articleId: string;
  articleTitle: string;
  paragraphId: string;
  paragraphLabel: string;
  textEn: string;
  textZh: string;
  providerLabel: string;
  translatedAt: number;
}

export interface ExtractedParagraphVocabItem {
  vocabWord: VocabularyWord;
  isFromTextbookBank: boolean;
  isInStudyPlan: boolean;
  isHardOrNew: boolean;
  matchedSurfaceForm: string;
}

export interface ReadingTranslationRequestPayload {
  articleId: string;
  title: string;
  paragraphs: Array<{ id: string; text: string }>;
}

interface SessionTranslationStore {
  order: string[];
  entries: Record<string, CachedParagraphTranslation>;
}

const COMMON_STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new',
  'now', 'old', 'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put', 'say',
  'she', 'too', 'use', 'that', 'with', 'have', 'this', 'will', 'your', 'from',
  'they', 'know', 'want', 'been', 'good', 'much', 'some', 'time', 'very', 'when',
  'come', 'here', 'just', 'like', 'long', 'make', 'many', 'more', 'only', 'over',
  'such', 'take', 'than', 'them', 'well', 'were', 'what', 'also', 'back', 'even',
  'into', 'most', 'must', 'need', 'said', 'same', 'tell', 'then', 'there', 'these',
  'thing', 'think', 'those', 'three', 'about', 'after', 'again', 'could', 'every',
  'first', 'found', 'great', 'house', 'large', 'little', 'might', 'never', 'other',
  'place', 'right', 'small', 'sound', 'still', 'study', 'their', 'there', 'under',
  'water', 'where', 'which', 'while', 'world', 'would', 'write', 'years', 'often',
  'should', 'people', 'around', 'before', 'between', 'called', 'during', 'through',
  'because', 'without', 'another', 'student', 'students', 'school', 'english',
]);

function hashParagraphText(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Automatically extracts ordered English source paragraphs from a ReadingArticle
 * so translation requests never ask the student to copy or type text manually.
 */
export function extractReadingParagraphs(article: ReadingArticle | null | undefined): ReadingParagraphItem[] {
  if (!article || !Array.isArray(article.sentences)) return [];
  const items: ReadingParagraphItem[] = [];
  article.sentences.forEach((sentence, idx) => {
    const textEn = (sentence.en ?? '').trim();
    if (!textEn) return;
    items.push({
      id: sentence.id || `p-${idx + 1}`,
      index: idx,
      label: `第 ${idx + 1} 段`,
      textEn,
      fallbackZh: (sentence.zh ?? '').trim(),
      keyWords: Array.isArray(sentence.keyWords) ? sentence.keyWords : [],
    });
  });
  return items;
}

export function buildParagraphCacheKey(
  articleId: string,
  paragraphId: string,
  textEn: string,
): string {
  return `${articleId}::${paragraphId}::${hashParagraphText(textEn.trim())}`;
}

export function buildTranslationPromptPayload(
  article: ReadingArticle,
  paragraphs: ReadingParagraphItem[],
): ReadingTranslationRequestPayload {
  return {
    articleId: article.id,
    title: article.title,
    paragraphs: paragraphs.map((p) => ({
      id: p.id,
      text: p.textEn,
    })),
  };
}

function resolveSessionStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function resolveLocalStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readSessionStore(storage?: StorageLike | null): SessionTranslationStore {
  const store = resolveSessionStorage(storage);
  if (!store) return { order: [], entries: {} };
  try {
    const raw = store.getItem(READING_TRANSLATION_SESSION_KEY);
    if (!raw) return { order: [], entries: {} };
    const parsed = JSON.parse(raw) as Partial<SessionTranslationStore>;
    if (!parsed || typeof parsed !== 'object') return { order: [], entries: {} };
    return {
      order: Array.isArray(parsed.order) ? parsed.order.map(String) : [],
      entries:
        parsed.entries && typeof parsed.entries === 'object'
          ? (parsed.entries as Record<string, CachedParagraphTranslation>)
          : {},
    };
  } catch {
    return { order: [], entries: {} };
  }
}

function writeSessionStore(data: SessionTranslationStore, storage?: StorageLike | null): boolean {
  const store = resolveSessionStorage(storage);
  if (!store) return false;
  try {
    const nextOrder = [...data.order];
    const nextEntries = { ...data.entries };
    while (nextOrder.length > MAX_SESSION_ENTRIES) {
      const oldest = nextOrder.shift();
      if (oldest) {
        delete nextEntries[oldest];
      }
    }
    store.setItem(
      READING_TRANSLATION_SESSION_KEY,
      JSON.stringify({ order: nextOrder, entries: nextEntries }),
    );
    return true;
  } catch {
    return false;
  }
}

export function getCachedParagraphTranslation(
  articleId: string,
  paragraph: Pick<ReadingParagraphItem, 'id' | 'textEn'>,
  storage?: StorageLike | null,
): CachedParagraphTranslation | null {
  const key = buildParagraphCacheKey(articleId, paragraph.id, paragraph.textEn);
  const store = readSessionStore(storage);
  const entry = store.entries[key];
  if (!entry || typeof entry.textZh !== 'string' || !entry.textZh.trim()) {
    return null;
  }
  return entry;
}

export function saveCachedParagraphTranslations(
  articleId: string,
  items: Array<{
    id: string;
    textEn: string;
    textZh: string;
    providerLabel: string;
  }>,
  storage?: StorageLike | null,
  nowMs: number = Date.now(),
): boolean {
  if (items.length === 0) return false;
  const store = readSessionStore(storage);
  const nextOrder = [...store.order];
  const nextEntries = { ...store.entries };

  for (const item of items) {
    const cleanZh = item.textZh.trim();
    if (!cleanZh) continue;
    const key = buildParagraphCacheKey(articleId, item.id, item.textEn);
    const existingIdx = nextOrder.indexOf(key);
    if (existingIdx !== -1) {
      nextOrder.splice(existingIdx, 1);
    }
    nextOrder.push(key);
    nextEntries[key] = {
      textZh: cleanZh,
      providerLabel: item.providerLabel || 'Gemini AI 引擎',
      cachedAt: nowMs,
    };
  }

  return writeSessionStore({ order: nextOrder, entries: nextEntries }, storage);
}

/**
 * Splits an article's paragraphs into cached session hits and uncached misses
 * so the translation hook only calls the AI API for paragraphs not yet cached.
 */
export function partitionArticleParagraphsByCache(
  articleId: string,
  paragraphs: ReadingParagraphItem[],
  storage?: StorageLike | null,
): {
  cachedById: Record<string, CachedParagraphTranslation>;
  missingParagraphs: ReadingParagraphItem[];
} {
  const store = readSessionStore(storage);
  const cachedById: Record<string, CachedParagraphTranslation> = {};
  const missingParagraphs: ReadingParagraphItem[] = [];

  for (const paragraph of paragraphs) {
    const key = buildParagraphCacheKey(articleId, paragraph.id, paragraph.textEn);
    const hit = store.entries[key];
    if (hit && typeof hit.textZh === 'string' && hit.textZh.trim()) {
      cachedById[paragraph.id] = hit;
    } else {
      missingParagraphs.push(paragraph);
    }
  }

  return { cachedById, missingParagraphs };
}

export function loadTranslationHistory(
  storage?: StorageLike | null,
): TranslationHistoryEntry[] {
  const store = resolveLocalStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(READING_TRANSLATION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is TranslationHistoryEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.articleId === 'string' &&
          typeof item.paragraphId === 'string' &&
          typeof item.textZh === 'string',
      )
      .sort((a, b) => (b.translatedAt || 0) - (a.translatedAt || 0));
  } catch {
    return [];
  }
}

export function appendTranslationHistoryEntries(
  articleId: string,
  articleTitle: string,
  items: Array<{
    paragraphId: string;
    paragraphLabel: string;
    textEn: string;
    textZh: string;
    providerLabel: string;
  }>,
  storage?: StorageLike | null,
  nowMs: number = Date.now(),
): TranslationHistoryEntry[] {
  const existing = loadTranslationHistory(storage);
  const next = [...existing];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const cleanZh = item.textZh.trim();
    const cleanEn = item.textEn.trim();
    if (!cleanZh || !cleanEn) continue;
    const dedupeId = `${articleId}::${item.paragraphId}::${hashParagraphText(cleanEn)}`;
    const filteredIdx = next.findIndex((entry) => entry.id === dedupeId);
    if (filteredIdx !== -1) {
      next.splice(filteredIdx, 1);
    }
    next.unshift({
      id: dedupeId,
      articleId,
      articleTitle: articleTitle.trim() || articleId,
      paragraphId: item.paragraphId,
      paragraphLabel: item.paragraphLabel,
      textEn: cleanEn,
      textZh: cleanZh,
      providerLabel: item.providerLabel || 'Gemini AI 引擎',
      translatedAt: nowMs + i,
    });
  }

  const trimmed = next
    .sort((a, b) => b.translatedAt - a.translatedAt)
    .slice(0, MAX_HISTORY_ENTRIES);

  const store = resolveLocalStorage(storage);
  if (store) {
    try {
      store.setItem(READING_TRANSLATION_HISTORY_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore quota exceeded
    }
  }
  return trimmed;
}

export function removeTranslationHistoryEntry(
  entryId: string,
  storage?: StorageLike | null,
): TranslationHistoryEntry[] {
  const existing = loadTranslationHistory(storage);
  const filtered = existing.filter((entry) => entry.id !== entryId);
  const store = resolveLocalStorage(storage);
  if (store) {
    try {
      store.setItem(READING_TRANSLATION_HISTORY_KEY, JSON.stringify(filtered));
    } catch {
      // Ignore storage error
    }
  }
  return filtered;
}

export function clearTranslationHistory(storage?: StorageLike | null): TranslationHistoryEntry[] {
  const store = resolveLocalStorage(storage);
  if (store) {
    try {
      if (typeof store.removeItem === 'function') {
        store.removeItem(READING_TRANSLATION_HISTORY_KEY);
      } else {
        store.setItem(READING_TRANSLATION_HISTORY_KEY, '[]');
      }
    } catch {
      // Ignore storage error
    }
  }
  return [];
}

export function formatHistoryTimestamp(timestamp: number): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '刚刚';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function buildLocalTranslationMarkdown(
  articleTitle: string,
  items: Array<{
    label: string;
    textEn: string;
    textZh: string;
    sourceNote?: string;
  }>,
  includeBilingual: boolean = true,
): string {
  const lines: string[] = [
    `# ${articleTitle || '英语阅读参考译文'}`,
    '',
    `导出时间：${formatHistoryTimestamp(Date.now())}`,
    `显示模式：${includeBilingual ? '双语对照' : '纯中文译文'}`,
    '',
    '---',
    '',
  ];

  items.forEach((item) => {
    lines.push(`## ${item.label}${item.sourceNote ? ` (${item.sourceNote})` : ''}`);
    if (includeBilingual) {
      lines.push('');
      lines.push(`> ${item.textEn}`);
    }
    lines.push('');
    lines.push(item.textZh || '（暂无译文）');
    lines.push('');
  });

  return lines.join('\n');
}

function normalizeToken(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z'-]/g, '').replace(/^'+|'+$/g, '');
}

function deriveCandidateStems(token: string): string[] {
  const stems = [token];
  if (token.endsWith('ies') && token.length > 4) {
    stems.push(`${token.slice(0, -3)}y`);
  }
  if (token.endsWith('es') && token.length > 3) {
    stems.push(token.slice(0, -2));
  }
  if (token.endsWith('s') && token.length > 3 && !token.endsWith('ss')) {
    stems.push(token.slice(0, -1));
  }
  if (token.endsWith('ied') && token.length > 4) {
    stems.push(`${token.slice(0, -3)}y`);
  }
  if (token.endsWith('ed') && token.length > 4) {
    stems.push(token.slice(0, -2));
    stems.push(token.slice(0, -1));
  }
  if (token.endsWith('ing') && token.length > 5) {
    stems.push(token.slice(0, -3));
    stems.push(`${token.slice(0, -3)}e`);
  }
  return Array.from(new Set(stems));
}

/**
 * Automatically identifies and flags new/unlearned vocabulary words inside a paragraph
 * by matching paragraph tokens against the textbook vocabulary bank and sentence keyWords,
 * and surfacing study-plan readiness based on vocabProgress.
 */
export function extractParagraphNewVocabulary(
  textEn: string,
  sentenceKeyWords: Array<{ word: string; meaning: string }> = [],
  vocabulary: VocabularyWord[] = [],
  vocabProgress: Record<string, VocabProgressRecord> = {},
  bookId: BookId = '8a',
  unitId: string = 'reading-extract',
): ExtractedParagraphVocabItem[] {
  const vocabIndex = new Map<string, VocabularyWord>();
  for (const item of vocabulary) {
    const key = item.word.trim().toLowerCase();
    if (key && !vocabIndex.has(key)) {
      vocabIndex.set(key, item);
    }
  }

  const results: ExtractedParagraphVocabItem[] = [];
  const seenWords = new Set<string>();

  // 1. Prioritize explicitly curated keyWords from the sentence/paragraph
  for (const kw of sentenceKeyWords) {
    const cleanWord = kw.word.trim();
    const lower = cleanWord.toLowerCase();
    if (!cleanWord || seenWords.has(lower)) continue;
    seenWords.add(lower);

    const bankMatch = vocabIndex.get(lower);
    const vocabWord: VocabularyWord = bankMatch ?? {
      id: `reading-kw-${lower.replace(/[^a-z0-9]+/g, '-')}`,
      word: cleanWord,
      ipa: '',
      pos: '词汇',
      meaningZh: kw.meaning.trim() || '语篇重点词汇',
      bookId,
      unitId,
      topic: '阅读生词提取',
      exampleEn: textEn,
      exampleZh: '',
      source: '系统原创',
    };
    const progress = vocabProgress[vocabWord.id];
    const isInStudyPlan = Boolean(progress);
    const isHardOrNew = !progress || progress.isHardWord || progress.masteryLevel < 3;
    results.push({
      vocabWord,
      isFromTextbookBank: Boolean(bankMatch),
      isInStudyPlan,
      isHardOrNew,
      matchedSurfaceForm: cleanWord,
    });
  }

  // 2. Auto-scan tokens in the English paragraph against the textbook vocabulary bank
  const tokens = textEn.match(/[A-Za-z][A-Za-z'-]{2,}/g) ?? [];
  for (const rawToken of tokens) {
    const clean = normalizeToken(rawToken);
    if (!clean || clean.length < 4 || COMMON_STOP_WORDS.has(clean)) continue;
    const stems = deriveCandidateStems(clean);
    let matched: VocabularyWord | undefined;
    for (const stem of stems) {
      const hit = vocabIndex.get(stem);
      if (hit) {
        matched = hit;
        break;
      }
    }
    if (!matched) continue;
    const lowerWord = matched.word.toLowerCase();
    if (seenWords.has(lowerWord)) continue;
    seenWords.add(lowerWord);

    const progress = vocabProgress[matched.id];
    const isInStudyPlan = Boolean(progress);
    const isHardOrNew = !progress || progress.isHardWord || progress.masteryLevel < 3;

    results.push({
      vocabWord: matched,
      isFromTextbookBank: true,
      isInStudyPlan,
      isHardOrNew,
      matchedSurfaceForm: rawToken,
    });
  }

  return results;
}

export function classifyTranslationFailure(
  httpStatus: number | null,
  rawMessage: string,
): {
  unavailable: boolean;
  userMessage: string;
} {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();
  const isUnavailable =
    httpStatus === null ||
    httpStatus === 0 ||
    httpStatus === 404 ||
    httpStatus === 429 ||
    httpStatus === 502 ||
    httpStatus === 503 ||
    httpStatus === 504 ||
    lower.includes('api_key') ||
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('暂不可用') ||
    lower.includes('未检测到');

  if (isUnavailable) {
    return {
      unavailable: true,
      userMessage:
        msg ||
        'AI 翻译服务暂时不可用（可能是网络波动或请求限流）。请点击下方“重试”按钮重新请求，或先切换内置参考译文。',
    };
  }

  return {
    unavailable: false,
    userMessage: msg || '逐段翻译请求未能完成，请点击重试。',
  };
}
