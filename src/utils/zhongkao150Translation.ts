import type { Zhongkao150Passage } from './zhongkao150Parser';

export const TRANSLATION_CACHE_KEY = 'zk150_passage_translations_v1';
export const MAX_CACHED_PASSAGES = 200;

const TRANSLATION_IDB_NAME = 'zk150_translations_db';
const TRANSLATION_IDB_VERSION = 1;
const TRANSLATION_IDB_STORE = 'passage_translations';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SavedPassageTranslationRecord {
  passageId: string;
  translations: string[];
  updatedAt: number;
}

/**
 * Extract ordered paragraph texts from a Zhongkao 150 passage so that
 * paragraph-level Chinese translations map 1-to-1 with rendered English paragraphs.
 */
export function extractPassageParagraphTexts(passage: Zhongkao150Passage): string[] {
  return passage.blocks
    .filter((block) => block.kind === 'paragraph' && Boolean(block.text?.trim()))
    .map((block) => (block.text ?? '').trim());
}

/**
 * Align raw AI-returned paragraph translations to match the exact paragraph count.
 */
export function alignParagraphTranslations(
  paragraphs: string[],
  rawTranslations: unknown,
): string[] {
  const list = Array.isArray(rawTranslations)
    ? rawTranslations.map((item) => String(item ?? '').trim())
    : [];

  return paragraphs.map((_, idx) => list[idx] ?? '');
}

/**
 * Format the toggle button label placed next to "朗读全文".
 */
export function formatTranslationToggleLabel(
  showTranslation: boolean,
  isLoading: boolean,
): string {
  if (isLoading) return '正在生成译文...';
  return showTranslation ? '隐藏参考译文' : '查看参考译文';
}

/**
 * Validate whether a cached translation array has meaningful text and optional exact length.
 */
export function isValidTranslationList(
  translations: unknown,
  expectedParagraphCount?: number,
): translations is string[] {
  if (!Array.isArray(translations) || translations.length === 0) {
    return false;
  }
  if (
    typeof expectedParagraphCount === 'number' &&
    translations.length !== expectedParagraphCount
  ) {
    return false;
  }
  return translations.some((line) => typeof line === 'string' && line.trim().length > 0);
}

export function hasSavedPassageTranslation(translations: unknown): boolean {
  return isValidTranslationList(translations);
}

interface TranslationCacheStore {
  order: string[];
  entries: Record<string, string[]>;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readTranslationStore(storage?: StorageLike | null): TranslationCacheStore {
  const ls = resolveStorage(storage);
  if (!ls) {
    return { order: [], entries: {} };
  }
  try {
    const raw = ls.getItem(TRANSLATION_CACHE_KEY);
    if (!raw) return { order: [], entries: {} };
    const parsed = JSON.parse(raw) as Partial<TranslationCacheStore>;
    const cleanEntries: Record<string, string[]> = {};
    if (parsed.entries && typeof parsed.entries === 'object') {
      for (const [id, list] of Object.entries(parsed.entries)) {
        if (isValidTranslationList(list)) {
          cleanEntries[id] = list.map((line) => String(line ?? '').trim());
        }
      }
    }
    const order = Array.isArray(parsed.order)
      ? parsed.order.map(String).filter((id) => Boolean(cleanEntries[id]))
      : Object.keys(cleanEntries);

    return {
      order,
      entries: cleanEntries,
    };
  } catch {
    return { order: [], entries: {} };
  }
}

export function loadAllCachedPassageTranslationsSync(
  storage?: StorageLike | null,
): Record<string, string[]> {
  return { ...readTranslationStore(storage).entries };
}

export function loadCachedPassageTranslation(
  passageId: string,
  expectedParagraphCount: number,
  storage?: StorageLike | null,
): string[] | null {
  const store = readTranslationStore(storage);
  const cached = store.entries[passageId];
  if (!isValidTranslationList(cached, expectedParagraphCount)) {
    return null;
  }
  return cached;
}

function writeTranslationStoreToLocalStorage(
  store: TranslationCacheStore,
  storage?: StorageLike | null,
): void {
  const ls = resolveStorage(storage);
  if (!ls) return;

  const order = [...store.order];
  const entries = { ...store.entries };

  while (order.length > MAX_CACHED_PASSAGES) {
    const oldest = order.shift();
    if (oldest) {
      delete entries[oldest];
    }
  }

  // Try writing all entries; if localStorage quota is exceeded, trim oldest entries gracefully
  while (order.length >= 0) {
    try {
      ls.setItem(TRANSLATION_CACHE_KEY, JSON.stringify({ order, entries }));
      return;
    } catch {
      if (order.length <= 1) return;
      const oldest = order.shift();
      if (oldest) {
        delete entries[oldest];
      }
    }
  }
}

function openTranslationDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(TRANSLATION_IDB_NAME, TRANSLATION_IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TRANSLATION_IDB_STORE)) {
        db.createObjectStore(TRANSLATION_IDB_STORE, { keyPath: 'passageId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open error'));
  });
}

async function savePassageTranslationToIdb(
  passageId: string,
  translations: string[],
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openTranslationDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TRANSLATION_IDB_STORE, 'readwrite');
      const store = tx.objectStore(TRANSLATION_IDB_STORE);
      const record: SavedPassageTranslationRecord = {
        passageId,
        translations,
        updatedAt: Date.now(),
      };
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('IndexedDB put error'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore IndexedDB availability or quota errors gracefully
  }
}

async function loadAllPassageTranslationsFromIdb(): Promise<Record<string, string[]>> {
  if (typeof indexedDB === 'undefined') return {};
  try {
    const db = await openTranslationDatabase();
    return await new Promise<Record<string, string[]>>((resolve, reject) => {
      const tx = db.transaction(TRANSLATION_IDB_STORE, 'readonly');
      const store = tx.objectStore(TRANSLATION_IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const out: Record<string, string[]> = {};
        const rows = Array.isArray(req.result)
          ? (req.result as Partial<SavedPassageTranslationRecord>[])
          : [];
        for (const row of rows) {
          if (row?.passageId && isValidTranslationList(row.translations)) {
            out[row.passageId] = row.translations.map((line) => String(line ?? '').trim());
          }
        }
        resolve(out);
      };
      req.onerror = () => reject(req.error ?? new Error('IndexedDB getAll error'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return {};
  }
}

export function saveCachedPassageTranslation(
  passageId: string,
  translations: string[],
  storage?: StorageLike | null,
): void {
  if (!passageId || !isValidTranslationList(translations)) return;
  const normalized = translations.map((line) => String(line ?? '').trim());
  const store = readTranslationStore(storage);
  const nextOrder = [
    ...store.order.filter((id) => id !== passageId),
    passageId,
  ];
  const nextEntries: Record<string, string[]> = {
    ...store.entries,
    [passageId]: normalized,
  };
  writeTranslationStoreToLocalStorage({ order: nextOrder, entries: nextEntries }, storage);

  if (storage === undefined) {
    void savePassageTranslationToIdb(passageId, normalized);
  }
}

export async function saveCachedPassageTranslationAsync(
  passageId: string,
  translations: string[],
  storage?: StorageLike | null,
): Promise<void> {
  if (!passageId || !isValidTranslationList(translations)) return;
  const normalized = translations.map((line) => String(line ?? '').trim());
  const store = readTranslationStore(storage);
  const nextOrder = [
    ...store.order.filter((id) => id !== passageId),
    passageId,
  ];
  const nextEntries: Record<string, string[]> = {
    ...store.entries,
    [passageId]: normalized,
  };
  writeTranslationStoreToLocalStorage({ order: nextOrder, entries: nextEntries }, storage);

  if (storage === undefined) {
    await savePassageTranslationToIdb(passageId, normalized);
  }
}

export async function hydrateAllCachedPassageTranslationsAsync(
  storage?: StorageLike | null,
): Promise<Record<string, string[]>> {
  const lsEntries = loadAllCachedPassageTranslationsSync(storage);
  if (storage !== undefined) {
    return lsEntries;
  }
  const idbEntries = await loadAllPassageTranslationsFromIdb();
  const merged: Record<string, string[]> = { ...idbEntries, ...lsEntries };

  // Backfill any entries found only in localStorage into IndexedDB for long-term durability
  for (const [passageId, translations] of Object.entries(lsEntries)) {
    if (!idbEntries[passageId]) {
      void savePassageTranslationToIdb(passageId, translations);
    }
  }

  return merged;
}
