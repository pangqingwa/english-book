import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  Brain,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { GrammarPoint, VocabularyWord } from '../types/learning';
import {
  buildQuickSearchStarterItems,
  searchGlobalLearningItems,
  type GlobalSearchFilter,
  type GlobalSearchResult,
} from '../utils/globalQuickSearch';

interface GlobalQuickSearchProps {
  vocabulary: VocabularyWord[];
  grammar: GrammarPoint[];
  onSelectVocabWord: (word: VocabularyWord) => void;
  onSelectGrammarPoint: (point: GrammarPoint) => void;
}

const FILTER_TABS: { id: GlobalSearchFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'vocab', label: '单词' },
  { id: 'grammar', label: '语法' },
];

export const GlobalQuickSearch: React.FC<GlobalQuickSearchProps> = ({
  vocabulary,
  grammar,
  onSelectVocabWord,
  onSelectGrammarPoint,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<GlobalSearchFilter>('all');
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  const hasQuery = query.trim().length > 0;

  const results = useMemo(() => {
    if (!hasQuery) {
      return buildQuickSearchStarterItems({ vocabulary, grammar, filter });
    }
    return searchGlobalLearningItems(query, {
      vocabulary,
      grammar,
      filter,
      limit: 12,
    });
  }, [query, hasQuery, vocabulary, grammar, filter]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filter]);

  // Global Ctrl+K / Cmd+K or "/" shortcut to focus quick search
  useEffect(() => {
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable),
      );

      const isModK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      const isSlash = event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditable;

      if (!isModK && !isSlash) return;

      event.preventDefault();
      if (window.innerWidth < 768) {
        setMobileOpen(true);
        requestAnimationFrame(() => mobileInputRef.current?.focus());
      } else {
        setDesktopOpen(true);
        desktopInputRef.current?.focus();
        desktopInputRef.current?.select();
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  // Close desktop popover on outside pointer down
  useEffect(() => {
    if (!desktopOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setDesktopOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [desktopOpen]);

  useEffect(() => {
    if (mobileOpen) {
      requestAnimationFrame(() => mobileInputRef.current?.focus());
    }
  }, [mobileOpen]);

  const handleSelectItem = (item: GlobalSearchResult) => {
    if (item.kind === 'vocab' && item.word) {
      onSelectVocabWord(item.word);
    } else if (item.kind === 'grammar' && item.grammarPoint) {
      onSelectGrammarPoint(item.grammarPoint);
    }
    setDesktopOpen(false);
    setMobileOpen(false);
    setQuery('');
    setFilter('all');
    desktopInputRef.current?.blur();
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      return;
    }
    if (event.key === 'Enter') {
      if (results.length === 0) return;
      event.preventDefault();
      const chosen = results[activeIndex] ?? results[0];
      if (chosen) handleSelectItem(chosen);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setDesktopOpen(false);
      setMobileOpen(false);
      desktopInputRef.current?.blur();
    }
  };

  const renderResultRows = (listTestId: string) => (
    <div data-testid={listTestId}>
      {/* Filter tabs + status summary */}
      <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
        <div className="flex items-center gap-1" role="tablist" aria-label="搜索分类筛选">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`global-search-filter-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-slate-400 whitespace-nowrap">
          {hasQuery ? `命中 ${results.length} 条` : '快速直达推荐'}
        </span>
      </div>

      {/* Results list */}
      {results.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-700">未找到匹配的单词或语法知识点</p>
          <p className="text-xs text-slate-500 mt-1">
            试试英文单词（如 environment）、中文释义（如 保护）或语法专题（如 定语从句）
          </p>
        </div>
      ) : (
        <ul
          role="listbox"
          aria-label="全局快速搜索结果"
          className="max-h-80 overflow-y-auto divide-y divide-slate-100"
        >
          {results.map((item, idx) => {
            const isHighlighted = idx === activeIndex;
            const rawId = item.word?.id ?? item.grammarPoint?.id ?? item.id;
            const isVocab = item.kind === 'vocab';

            return (
              <li key={item.id} role="option" aria-selected={isHighlighted}>
                <button
                  type="button"
                  data-testid={`global-search-item-${item.kind}-${rawId}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelectItem(item)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                    isHighlighted ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isVocab
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-indigo-100 text-indigo-700'
                      }`}
                    >
                      {isVocab ? (
                        <BookMarked className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Brain className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {item.title}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${
                            isVocab
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {isVocab ? '单词' : '语法'}
                        </span>
                        <span className="text-[11px] text-slate-400 whitespace-nowrap">
                          · {item.matchLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">{item.subtitle}</p>
                      <p className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                        {item.meta}
                      </p>
                    </div>
                  </div>

                  <ArrowRight
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      isHighlighted ? 'text-blue-600 translate-x-0.5' : 'text-slate-300'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Keyboard footer */}
      <div className="px-3 py-1.5 border-t border-slate-100 bg-slate-50/70 hidden sm:flex items-center justify-between text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-blue-500" aria-hidden="true" />
          支持拼写容错与语法例句检索
        </span>
        <span>↑↓ 选择 · Enter 直达 · Esc 关闭</span>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop inline quick search bar */}
      <div ref={containerRef} className="hidden md:block relative w-44 lg:w-52 xl:w-64 shrink-0">
        <div className="relative flex items-center">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={desktopInputRef}
            type="text"
            role="combobox"
            aria-expanded={desktopOpen}
            aria-label="全局搜索单词和语法知识点"
            data-testid="global-search-input"
            value={query}
            onFocus={() => setDesktopOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!desktopOpen) setDesktopOpen(true);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="搜单词 / 语法 (Ctrl+K)..."
            className="w-full pl-9 pr-14 py-1.5 text-sm bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          {hasQuery ? (
            <button
              type="button"
              aria-label="清空全局搜索"
              data-testid="global-search-clear"
              onClick={() => {
                setQuery('');
                desktopInputRef.current?.focus();
              }}
              className="absolute right-2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden lg:inline-block absolute right-2 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-white border border-slate-200 rounded pointer-events-none">
              Ctrl K
            </kbd>
          )}
        </div>

        {desktopOpen && (
          <div className="absolute right-0 xl:right-auto xl:left-0 top-full mt-2 w-[min(420px,calc(100vw-2rem))] bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden z-50">
            {renderResultRows('global-search-results')}
          </div>
        )}
      </div>

      {/* Mobile compact search trigger */}
      <button
        type="button"
        data-testid="global-search-mobile-btn"
        aria-label="搜索单词和语法知识点"
        onClick={() => setMobileOpen(true)}
        className="md:hidden p-2 rounded-lg text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <Search className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* Mobile full-width quick-search overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex flex-col">
          <div
            className="fixed inset-0 bg-slate-900/45"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative bg-white border-b border-slate-200 shadow-xl z-10 flex flex-col max-h-[85vh]">
            <div className="p-3 flex items-center gap-2 border-b border-slate-100">
              <div className="relative flex-1 flex items-center">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={mobileInputRef}
                  type="text"
                  aria-label="全局搜索单词和语法知识点"
                  data-testid="global-search-mobile-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder="搜单词、中文释义或语法知识点..."
                  className="w-full pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
                {hasQuery && (
                  <button
                    type="button"
                    aria-label="清空搜索词"
                    onClick={() => {
                      setQuery('');
                      mobileInputRef.current?.focus();
                    }}
                    className="absolute right-2 p-1 rounded text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                取消
              </button>
            </div>
            <div className="overflow-y-auto">
              {renderResultRows('global-search-mobile-results')}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
