import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReadingArticle } from '../types/learning';
import {
  appendTranslationHistoryEntries,
  buildTranslationPromptPayload,
  classifyTranslationFailure,
  clearTranslationHistory,
  extractReadingParagraphs,
  getCachedParagraphTranslation,
  loadTranslationHistory,
  partitionArticleParagraphsByCache,
  removeTranslationHistoryEntry,
  saveCachedParagraphTranslations,
  type ReadingParagraphItem,
  type TranslationHistoryEntry,
} from '../utils/readingTranslation';

export type TranslationRequestStatus =
  | 'idle'
  | 'loading'
  | 'success'
  | 'cached'
  | 'unavailable';

export interface ParagraphTranslationEntry {
  textZh: string;
  providerLabel: string;
  fromCache: boolean;
}

export interface UseTranslationResult {
  paragraphs: ReadingParagraphItem[];
  translationsById: Record<string, ParagraphTranslationEntry>;
  history: TranslationHistoryEntry[];
  status: TranslationRequestStatus;
  isLoading: boolean;
  isUnavailable: boolean;
  loadingParagraphIds: string[];
  errorMessage: string | null;
  providerLabel: string | null;
  cachedCount: number;
  translateArticle: (options?: { forceRefresh?: boolean }) => Promise<boolean>;
  translateParagraph: (
    paragraphId: string,
    options?: { forceRefresh?: boolean },
  ) => Promise<boolean>;
  removeHistoryItem: (entryId: string) => void;
  clearHistory: () => void;
  clearError: () => void;
}

interface TranslateApiResponse {
  translations?: Array<{ id?: string; textZh?: string } | string>;
  providerLabel?: string;
  error?: string;
}

export function useTranslation(article: ReadingArticle | null | undefined): UseTranslationResult {
  const paragraphs = useMemo(() => extractReadingParagraphs(article), [article]);
  const articleId = article?.id ?? '';

  const [translationsById, setTranslationsById] = useState<
    Record<string, ParagraphTranslationEntry>
  >({});
  const [history, setHistory] = useState<TranslationHistoryEntry[]>(() =>
    loadTranslationHistory(),
  );
  const [status, setStatus] = useState<TranslationRequestStatus>('idle');
  const [loadingParagraphIds, setLoadingParagraphIds] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);

  const activeArticleIdRef = useRef<string>(articleId);
  const reqSeqRef = useRef<number>(0);

  // Hydrate any already-cached paragraph translations from sessionStorage when switching articles
  useEffect(() => {
    activeArticleIdRef.current = articleId;
    reqSeqRef.current += 1;
    setLoadingParagraphIds([]);
    setErrorMessage(null);

    if (!articleId || paragraphs.length === 0) {
      setTranslationsById({});
      setStatus('idle');
      setProviderLabel(null);
      return;
    }

    const { cachedById, missingParagraphs } = partitionArticleParagraphsByCache(
      articleId,
      paragraphs,
    );
    const hydrated: Record<string, ParagraphTranslationEntry> = {};
    let lastProvider: string | null = null;
    for (const [pid, entry] of Object.entries(cachedById)) {
      hydrated[pid] = {
        textZh: entry.textZh,
        providerLabel: entry.providerLabel,
        fromCache: true,
      };
      lastProvider = entry.providerLabel;
    }

    setTranslationsById(hydrated);
    setProviderLabel(lastProvider);
    setStatus(
      Object.keys(hydrated).length > 0 && missingParagraphs.length === 0 ? 'cached' : 'idle',
    );
  }, [articleId, paragraphs]);

  const requestParagraphTranslationsFromApi = useCallback(
    async (
      targetArticle: ReadingArticle,
      targetParagraphs: ReadingParagraphItem[],
    ): Promise<boolean> => {
      if (targetParagraphs.length === 0) return true;

      const targetIds = targetParagraphs.map((p) => p.id);
      const reqId = reqSeqRef.current + 1;
      reqSeqRef.current = reqId;

      setStatus('loading');
      setErrorMessage(null);
      setLoadingParagraphIds((prev) => Array.from(new Set([...prev, ...targetIds])));

      try {
        const payload = buildTranslationPromptPayload(targetArticle, targetParagraphs);
        const resp = await fetch('/api/reading/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = (await resp.json().catch(() => ({}))) as TranslateApiResponse;

        if (activeArticleIdRef.current !== targetArticle.id) {
          return false;
        }

        if (!resp.ok || !Array.isArray(data.translations) || data.translations.length === 0) {
          const fallbackMsg =
            resp.status === 429
              ? '请求过于频繁（429 限流），请稍后点击重试。'
              : data.error || `逐段翻译服务返回异常（HTTP ${resp.status}）`;
          const failure = classifyTranslationFailure(resp.status, fallbackMsg);
          setStatus('unavailable');
          setErrorMessage(failure.userMessage);
          return false;
        }

        const resolvedProvider = data.providerLabel || 'Gemini AI 引擎';
        const nextEntries: Record<string, ParagraphTranslationEntry> = {};
        const cacheBatch: Array<{
          id: string;
          textEn: string;
          textZh: string;
          providerLabel: string;
        }> = [];
        const historyBatch: Array<{
          paragraphId: string;
          paragraphLabel: string;
          textEn: string;
          textZh: string;
          providerLabel: string;
        }> = [];

        targetParagraphs.forEach((paragraph, idx) => {
          const rawItem = data.translations?.[idx];
          const textZh =
            typeof rawItem === 'string'
              ? rawItem.trim()
              : typeof rawItem?.textZh === 'string'
                ? rawItem.textZh.trim()
                : '';

          if (textZh) {
            nextEntries[paragraph.id] = {
              textZh,
              providerLabel: resolvedProvider,
              fromCache: false,
            };
            cacheBatch.push({
              id: paragraph.id,
              textEn: paragraph.textEn,
              textZh,
              providerLabel: resolvedProvider,
            });
            historyBatch.push({
              paragraphId: paragraph.id,
              paragraphLabel: paragraph.label,
              textEn: paragraph.textEn,
              textZh,
              providerLabel: resolvedProvider,
            });
          }
        });

        if (cacheBatch.length === 0) {
          const failure = classifyTranslationFailure(502, 'AI 返回译文为空，请稍后重试。');
          setStatus('unavailable');
          setErrorMessage(failure.userMessage);
          return false;
        }

        saveCachedParagraphTranslations(targetArticle.id, cacheBatch);
        const updatedHistory = appendTranslationHistoryEntries(
          targetArticle.id,
          targetArticle.title,
          historyBatch,
        );
        setHistory(updatedHistory);
        setTranslationsById((prev) => ({ ...prev, ...nextEntries }));
        setProviderLabel(resolvedProvider);
        setStatus('success');
        setErrorMessage(null);
        return true;
      } catch (err: unknown) {
        if (activeArticleIdRef.current !== targetArticle.id) {
          return false;
        }
        const rawMsg =
          err instanceof Error
            ? `网络连接异常或请求中断（${err.message}）`
            : '网络请求中断，无法连接到翻译服务';
        const failure = classifyTranslationFailure(null, rawMsg);
        setStatus('unavailable');
        setErrorMessage(failure.userMessage);
        return false;
      } finally {
        if (activeArticleIdRef.current === targetArticle.id) {
          setLoadingParagraphIds((prev) => prev.filter((id) => !targetIds.includes(id)));
        }
      }
    },
    [],
  );

  const translateArticle = useCallback(
    async (options?: { forceRefresh?: boolean }): Promise<boolean> => {
      if (!article || paragraphs.length === 0) return false;

      if (!options?.forceRefresh) {
        const { cachedById, missingParagraphs } = partitionArticleParagraphsByCache(
          article.id,
          paragraphs,
        );

        if (Object.keys(cachedById).length > 0) {
          const hydrated: Record<string, ParagraphTranslationEntry> = {};
          let cachedProvider: string | null = null;
          for (const [pid, entry] of Object.entries(cachedById)) {
            hydrated[pid] = {
              textZh: entry.textZh,
              providerLabel: entry.providerLabel,
              fromCache: true,
            };
            cachedProvider = entry.providerLabel;
          }
          setTranslationsById((prev) => ({ ...prev, ...hydrated }));
          if (cachedProvider) setProviderLabel(cachedProvider);
        }

        if (missingParagraphs.length === 0) {
          setErrorMessage(null);
          setStatus('cached');
          return true;
        }

        return requestParagraphTranslationsFromApi(article, missingParagraphs);
      }

      return requestParagraphTranslationsFromApi(article, paragraphs);
    },
    [article, paragraphs, requestParagraphTranslationsFromApi],
  );

  const translateParagraph = useCallback(
    async (
      paragraphId: string,
      options?: { forceRefresh?: boolean },
    ): Promise<boolean> => {
      if (!article) return false;
      const target = paragraphs.find((p) => p.id === paragraphId);
      if (!target) return false;

      if (!options?.forceRefresh) {
        const cached = getCachedParagraphTranslation(article.id, target);
        if (cached) {
          setTranslationsById((prev) => ({
            ...prev,
            [target.id]: {
              textZh: cached.textZh,
              providerLabel: cached.providerLabel,
              fromCache: true,
            },
          }));
          setProviderLabel(cached.providerLabel);
          setErrorMessage(null);
          setStatus('cached');
          return true;
        }
      }

      return requestParagraphTranslationsFromApi(article, [target]);
    },
    [article, paragraphs, requestParagraphTranslationsFromApi],
  );

  const removeHistoryItem = useCallback((entryId: string) => {
    setHistory(removeTranslationHistoryEntry(entryId));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory(clearTranslationHistory());
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    setStatus((prev) => (prev === 'unavailable' ? 'idle' : prev));
  }, []);

  const cachedCount = useMemo(
    () => Object.values(translationsById).filter((entry) => entry.fromCache).length,
    [translationsById],
  );

  return {
    paragraphs,
    translationsById,
    history,
    status,
    isLoading: loadingParagraphIds.length > 0 || status === 'loading',
    isUnavailable: status === 'unavailable' || Boolean(errorMessage),
    loadingParagraphIds,
    errorMessage,
    providerLabel,
    cachedCount,
    translateArticle,
    translateParagraph,
    removeHistoryItem,
    clearHistory,
    clearError,
  };
}
