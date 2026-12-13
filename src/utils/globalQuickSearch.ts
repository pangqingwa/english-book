import type { GrammarPoint, VocabularyWord } from '../types/learning';
import { scoreVocabularyFuzzyMatch, type FuzzyMatchType } from './vocabSearchSort';

export type GlobalSearchFilter = 'all' | 'vocab' | 'grammar';

export type GlobalSearchItemKind = 'vocab' | 'grammar';

export interface GlobalSearchResult {
  kind: GlobalSearchItemKind;
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  matchLabel: string;
  score: number;
  word?: VocabularyWord;
  grammarPoint?: GrammarPoint;
}

export interface SearchGlobalLearningOptions {
  vocabulary: VocabularyWord[];
  grammar: GrammarPoint[];
  filter?: GlobalSearchFilter;
  limit?: number;
}

const BOOK_LABELS: Record<string, string> = {
  '7a': '七上',
  '7b': '七下',
  '8a': '八上',
  '8b': '八下',
  '9a': '九上',
  '9b': '九下',
};

function getVocabMatchLabel(word: VocabularyWord, rawQuery: string, matchType: FuzzyMatchType): string {
  const q = rawQuery.trim().toLowerCase();
  if (matchType === 'exact') return '精确拼写';
  if (matchType === 'prefix') return '词首匹配';
  if (matchType === 'typo') return '拼写容错';
  if (matchType === 'subsequence') return '简拼匹配';
  if (word.word.toLowerCase().includes(q)) return '词汇包含';
  if (word.meaningZh.toLowerCase().includes(q)) return '中文释义';
  return '拓展搭配';
}

export function scoreGrammarSearchMatch(
  point: GrammarPoint,
  rawQuery: string,
): { matched: boolean; score: number; matchLabel: string } {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return { matched: false, score: 0, matchLabel: '' };
  }

  const titleLower = point.title.toLowerCase();
  const subtitleLower = point.subtitle.toLowerCase();
  const categoryLower = point.category.toLowerCase();

  if (titleLower === q) {
    return { matched: true, score: 100, matchLabel: '精确语法' };
  }
  if (titleLower.startsWith(q)) {
    return { matched: true, score: 94, matchLabel: '语法前缀' };
  }
  if (titleLower.includes(q)) {
    return { matched: true, score: 88, matchLabel: '标题匹配' };
  }
  if (subtitleLower.includes(q) || categoryLower.includes(q)) {
    return { matched: true, score: 80, matchLabel: '专题/分类' };
  }
  if (point.structures.some((s) => s.toLowerCase().includes(q))) {
    return { matched: true, score: 74, matchLabel: '句型结构' };
  }
  if (
    point.examples.some(
      (ex) => ex.en.toLowerCase().includes(q) || ex.zh.toLowerCase().includes(q),
    )
  ) {
    return { matched: true, score: 66, matchLabel: '语法例句' };
  }
  if (
    point.plainExplanation.toLowerCase().includes(q) ||
    point.usageConditions.some((u) => u.toLowerCase().includes(q)) ||
    point.memoryTip.toLowerCase().includes(q)
  ) {
    return { matched: true, score: 58, matchLabel: '语法讲解' };
  }

  return { matched: false, score: 0, matchLabel: '' };
}

export function searchGlobalLearningItems(
  query: string,
  options: SearchGlobalLearningOptions,
): GlobalSearchResult[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const { vocabulary, grammar, filter = 'all', limit = 12 } = options;
  const results: GlobalSearchResult[] = [];

  if (filter === 'all' || filter === 'vocab') {
    for (const word of vocabulary) {
      const scored = scoreVocabularyFuzzyMatch(word, trimmed);
      if (!scored.matched) continue;
      const bookTag = BOOK_LABELS[word.bookId] ?? word.bookId.toUpperCase();
      results.push({
        kind: 'vocab',
        id: `vocab:${word.id}`,
        title: word.word,
        subtitle: word.meaningZh,
        meta: `${bookTag} · ${word.pos}${word.ipa ? ` · ${word.ipa}` : ''}`,
        matchLabel: getVocabMatchLabel(word, trimmed, scored.matchType),
        score: scored.score,
        word,
      });
    }
  }

  if (filter === 'all' || filter === 'grammar') {
    for (const point of grammar) {
      const scored = scoreGrammarSearchMatch(point, trimmed);
      if (!scored.matched) continue;
      const bookTag = point.bookId ? BOOK_LABELS[point.bookId] ?? point.bookId.toUpperCase() : '全阶段';
      results.push({
        kind: 'grammar',
        id: `grammar:${point.id}`,
        title: point.title,
        subtitle: point.subtitle,
        meta: `${point.category} · ${bookTag}`,
        matchLabel: scored.matchLabel,
        score: scored.score,
        grammarPoint: point,
      });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.kind !== b.kind) return a.kind === 'grammar' ? -1 : 1;
    return a.title.localeCompare(b.title);
  });

  return results.slice(0, Math.max(1, limit));
}

export function buildQuickSearchStarterItems(options: {
  vocabulary: VocabularyWord[];
  grammar: GrammarPoint[];
  filter?: GlobalSearchFilter;
}): GlobalSearchResult[] {
  const { vocabulary, grammar, filter = 'all' } = options;
  const items: GlobalSearchResult[] = [];

  if (filter === 'all' || filter === 'grammar') {
    for (const point of grammar.slice(0, filter === 'grammar' ? 6 : 3)) {
      const bookTag = point.bookId ? BOOK_LABELS[point.bookId] ?? point.bookId.toUpperCase() : '全阶段';
      items.push({
        kind: 'grammar',
        id: `grammar:${point.id}`,
        title: point.title,
        subtitle: point.subtitle,
        meta: `${point.category} · ${bookTag}`,
        matchLabel: '高频语法',
        score: 90,
        grammarPoint: point,
      });
    }
  }

  if (filter === 'all' || filter === 'vocab') {
    const sampleIndices =
      vocabulary.length > 6
        ? [0, Math.floor(vocabulary.length * 0.35), Math.floor(vocabulary.length * 0.7)]
        : vocabulary.map((_, idx) => idx);
    const maxVocab = filter === 'vocab' ? Math.min(6, vocabulary.length) : 3;
    const picked =
      filter === 'vocab'
        ? vocabulary.slice(0, maxVocab)
        : sampleIndices.map((idx) => vocabulary[idx]).filter(Boolean);

    for (const word of picked) {
      const bookTag = BOOK_LABELS[word.bookId] ?? word.bookId.toUpperCase();
      items.push({
        kind: 'vocab',
        id: `vocab:${word.id}`,
        title: word.word,
        subtitle: word.meaningZh,
        meta: `${bookTag} · ${word.pos}${word.ipa ? ` · ${word.ipa}` : ''}`,
        matchLabel: '常用词汇',
        score: 85,
        word,
      });
    }
  }

  return items;
}
