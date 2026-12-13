import React, { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  CheckCircle2,
  Columns2,
  Download,
  EyeOff,
  FileSpreadsheet,
  Grid3X3,
  LayoutGrid,
  Printer,
  Scissors,
  Sparkles,
  X,
} from 'lucide-react';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import { analyzeVocabularyMorphology } from '../utils/vocabMorphology';
import {
  getCardsPerPage,
  getLayoutDisplayTitle,
  getSinglePageMaxCount,
  isSinglePagePresetLayout,
  paginatePrintItems,
  renderVocabPrintPageToPngDataUrl,
  selectWordsForPrint,
  slicePagesForSinglePageLock,
  truncatePrintText,
  type VocabDictationMode,
  type VocabPrintLayout,
  type VocabPrintScope,
} from '../utils/vocabPrintCards';

export interface VocabPrintStudioProps {
  variant?: 'inline' | 'modal';
  vocabulary: VocabularyWord[];
  filteredWords: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  showPhoneticUs: boolean;
  initialLayout?: VocabPrintLayout;
  initialScope?: VocabPrintScope;
  initialLockSinglePage?: boolean;
  onClose?: () => void;
}

const LAYOUT_OPTIONS: Array<{
  id: VocabPrintLayout;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'pocket_single_sheet',
    label: '随身背单页 · 24词',
    shortDesc: '双栏对折 A4 单页',
    icon: Columns2,
  },
  {
    id: 'mini_cards_single',
    label: '迷你裁切卡 · 12张',
    shortDesc: '3×4 单页小卡',
    icon: Grid3X3,
  },
  {
    id: 'pocket_cards',
    label: '标准随身卡 · 8张',
    shortDesc: '2×4 大字裁切卡',
    icon: LayoutGrid,
  },
  {
    id: 'fold_cards',
    label: '对折双面卡 · 6张',
    shortDesc: '左词右义对折卡',
    icon: Scissors,
  },
  {
    id: 'study_sheet',
    label: '默写清单 · 16词',
    shortDesc: '表格式默写表',
    icon: FileSpreadsheet,
  },
];

export const VocabPrintStudio: React.FC<VocabPrintStudioProps> = ({
  variant = 'inline',
  vocabulary,
  filteredWords,
  vocabProgress,
  showPhoneticUs,
  initialLayout = variant === 'inline' ? 'pocket_single_sheet' : 'pocket_cards',
  initialScope = 'unfamiliar',
  initialLockSinglePage = variant === 'inline',
  onClose,
}) => {
  const [scope, setScope] = useState<VocabPrintScope>(initialScope);
  const [layout, setLayout] = useState<VocabPrintLayout>(initialLayout);
  const [maxCount, setMaxCount] = useState<number>(() =>
    variant === 'inline' ? getSinglePageMaxCount(initialLayout) : 16,
  );
  const [lockSinglePage, setLockSinglePage] = useState<boolean>(initialLockSinglePage);
  const [dictationMode, setDictationMode] = useState<VocabDictationMode>('none');
  const [showExample, setShowExample] = useState<boolean>(variant === 'modal');
  const [showMorphology, setShowMorphology] = useState<boolean>(true);
  const [pngPageNumber, setPngPageNumber] = useState<number>(1);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setScope(initialScope);
    setLayout(initialLayout);
    setLockSinglePage(initialLockSinglePage);
    if (variant === 'inline') {
      setMaxCount(getSinglePageMaxCount(initialLayout));
    }
    setPngPageNumber(1);
    setNotice(null);
  }, [initialLayout, initialScope, initialLockSinglePage, variant]);

  const morphologyHintMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!showMorphology) return map;
    const pool = [...filteredWords, ...vocabulary];
    for (const w of pool) {
      if (map.has(w.id)) continue;
      const analysis = analyzeVocabularyMorphology(w);
      if (analysis.strategy === 'affix_root' || analysis.strategy === 'compound') {
        map.set(w.id, analysis.mnemonicEquation);
      }
    }
    return map;
  }, [vocabulary, filteredWords, showMorphology]);

  const selection = useMemo(
    () =>
      selectWordsForPrint({
        vocabulary,
        filteredWords,
        vocabProgress,
        scope,
        maxCount,
      }),
    [vocabulary, filteredWords, vocabProgress, scope, maxCount],
  );

  const perPage = getCardsPerPage(layout);
  const rawPages = useMemo(
    () => paginatePrintItems(selection.words, perPage),
    [selection.words, perPage],
  );
  const pages = useMemo(
    () => slicePagesForSinglePageLock(rawPages, lockSinglePage),
    [rawPages, lockSinglePage],
  );

  const displayedWordsCount = useMemo(
    () => pages.reduce((sum, page) => sum + page.length, 0),
    [pages],
  );

  const safePngPage = Math.min(Math.max(1, pngPageNumber), Math.max(1, pages.length));

  useEffect(() => {
    setPngPageNumber(1);
  }, [scope, layout, maxCount, lockSinglePage]);

  const triggerSystemPrint = (message: string) => {
    const root = document.documentElement;
    root.setAttribute('data-vocab-print', 'true');

    const cleanup = () => {
      root.removeAttribute('data-vocab-print');
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    window.setTimeout(cleanup, 3000);

    setNotice(message);
    window.print();
  };

  const handlePrintPdf = () => {
    if (displayedWordsCount === 0) return;
    triggerSystemPrint(
      lockSinglePage
        ? `已锁定第 1 页（共 ${displayedWordsCount} 词）并调起打印预览，可直接打印或“另存为 PDF”。`
        : `已调起打印预览（共 ${pages.length} 页 · ${displayedWordsCount} 词），可直接打印或选择“另存为 PDF”。`,
    );
  };

  const handleQuickPrintSingleSheet = () => {
    const targetLayout: VocabPrintLayout = isSinglePagePresetLayout(layout)
      ? layout
      : 'pocket_single_sheet';
    const targetCount = getSinglePageMaxCount(targetLayout);

    const previewSelection = selectWordsForPrint({
      vocabulary,
      filteredWords,
      vocabProgress,
      scope,
      maxCount: targetCount,
    });
    if (previewSelection.words.length === 0) return;

    flushSync(() => {
      setLayout(targetLayout);
      setMaxCount(targetCount);
      setLockSinglePage(true);
      setPngPageNumber(1);
    });

    triggerSystemPrint(
      `已切换至「${targetLayout === 'mini_cards_single' ? '迷你裁切卡单页（12张）' : '随身背 A4 折叠单页（24词）'}」并锁定 1 页纸质单页，打印后对折/裁切即可随身背诵！`,
    );
  };

  const handleDownloadPocketPng = () => {
    const pageWords = pages[safePngPage - 1];
    if (!pageWords || pageWords.length === 0) return;
    const dataUrl = renderVocabPrintPageToPngDataUrl(pageWords, vocabProgress, {
      layout,
      showPhoneticUs,
      showExample,
      showMorphology,
      getMorphologyHint: (w) => morphologyHintMap.get(w.id),
      dictationMode,
      scopeLabel: selection.scopeLabel,
      pageNumber: safePngPage,
      totalPages: Math.max(1, pages.length),
    });
    if (!dataUrl) {
      setNotice('生成图片失败，请尝试使用“打印 / 另存 PDF”。');
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `随身单词-${layout}-p${safePngPage}-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setNotice(`已导出第 ${safePngPage} 页高清 A4 便携单词卡片图 (PNG)，可保存至手机相册或直接打印！`);
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div
      data-testid="vocab-print-studio"
      className={
        variant === 'modal'
          ? 'flex flex-col h-full overflow-hidden'
          : 'bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs'
      }
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white">
        <div className="min-w-0">
          <h2
            id={variant === 'modal' ? 'vocab-print-modal-title' : undefined}
            className="font-display text-lg font-bold text-slate-900"
          >
            {variant === 'modal'
              ? '生词打印与便携式随身单词小卡片生成器'
              : '随身背纸质单页 · 单词卡与词表打印排版'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            专为初中生课间与通勤背诵设计：支持 A4 双栏折叠单页（24词）、3×4 裁切卡（12张）与遮挡自测，一键锁定单页打印或导出高清 PNG
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="vocab-quick-print-single-btn"
            disabled={selection.totalMatching === 0 && vocabulary.length === 0}
            onClick={handleQuickPrintSingleSheet}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>一键打印随身背纸质单页</span>
          </button>

          {variant === 'modal' && onClose && (
            <button
              type="button"
              data-testid="vocab-print-modal-close"
              aria-label="关闭生词打印与卡片生成器"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Config Toolbar */}
      <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 space-y-3 shrink-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <label className="space-y-1 block">
            <span className="text-slate-600 font-medium">选词范围</span>
            <select
              aria-label="选词范围"
              data-testid="vocab-print-scope-select"
              value={scope}
              onChange={(e) => setScope(e.target.value as VocabPrintScope)}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
            >
              <option value="unfamiliar">智能生词本（薄弱/待巩固）</option>
              <option value="current_filter">当前筛选词表（{filteredWords.length} 词）</option>
              <option value="favorites">已收藏单词</option>
              <option value="hard">难词标记词表</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-slate-600 font-medium">卡片与打印版式</span>
            <select
              aria-label="卡片与打印版式"
              data-testid="vocab-print-layout-select"
              value={layout}
              onChange={(e) => {
                const next = e.target.value as VocabPrintLayout;
                setLayout(next);
                if (isSinglePagePresetLayout(next)) {
                  setMaxCount(getSinglePageMaxCount(next));
                  setLockSinglePage(true);
                }
              }}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
            >
              <option value="pocket_single_sheet">随身背折叠单页（A4 双栏 24 词）</option>
              <option value="mini_cards_single">迷你裁切小卡单页（3×4 共 12 张）</option>
              <option value="pocket_cards">随身裁切小卡（2×4 便携卡）</option>
              <option value="fold_cards">对折双面记忆卡（左词右义）</option>
              <option value="study_sheet">A4 生词记忆 / 默写清单</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-slate-600 font-medium">生成数量上限</span>
            <select
              aria-label="生成数量上限"
              data-testid="vocab-print-count-select"
              value={maxCount}
              onChange={(e) => setMaxCount(Number(e.target.value))}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
            >
              <option value={8}>精选 8 词（1 页标准小卡）</option>
              <option value={12}>12 词（1 页迷你裁切卡）</option>
              <option value={16}>16 词（1 页默写清单）</option>
              <option value={24}>24 词（1 页随身折叠单页）</option>
              <option value={40}>40 词（多页完整词表）</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-slate-600 font-medium">离线自测遮罩</span>
            <select
              aria-label="离线自测遮罩"
              data-testid="vocab-print-dictation-select"
              value={dictationMode}
              onChange={(e) => setDictationMode(e.target.value as VocabDictationMode)}
              className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
            >
              <option value="none">正常显示（英汉双全）</option>
              <option value="hide_meaning">遮住中文释义（看词默义）</option>
              <option value="hide_word">遮住英文单词（看义默写）</option>
            </select>
          </label>
        </div>

        {/* Layout Chips + Toggles + Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-white border border-slate-200 p-0.5">
              {LAYOUT_OPTIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`vocab-layout-chip-${item.id}`}
                    onClick={() => {
                      setLayout(item.id);
                      if (isSinglePagePresetLayout(item.id)) {
                        setMaxCount(getSinglePageMaxCount(item.id));
                        setLockSinglePage(true);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                      layout === item.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                data-testid="vocab-lock-single-page-checkbox"
                checked={lockSinglePage}
                onChange={(e) => setLockSinglePage(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>仅打印第 1 页（锁定单页）</span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                data-testid="vocab-show-morphology-checkbox"
                checked={showMorphology}
                onChange={(e) => setShowMorphology(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>附带词根记忆提示</span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showExample}
                onChange={(e) => setShowExample(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>附带例句</span>
            </label>

            <span data-testid="vocab-print-summary" className="text-slate-500 tabular-nums">
              已排版 <strong>{displayedWordsCount}</strong> 词（共 {pages.length} 页）
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pages.length > 1 && (
              <select
                aria-label="选择导出的卡片页码"
                value={safePngPage}
                onChange={(e) => setPngPageNumber(Number(e.target.value))}
                className="border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-white text-slate-700"
              >
                {pages.map((_, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    导出第 {idx + 1} 页 PNG
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              data-testid="vocab-export-pocket-png-btn"
              disabled={displayedWordsCount === 0}
              onClick={handleDownloadPocketPng}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>生成随身卡片图 (PNG)</span>
            </button>

            <button
              type="button"
              data-testid="vocab-print-pdf-btn"
              disabled={displayedWordsCount === 0}
              onClick={handlePrintPdf}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>打印 / 另存 PDF</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            data-testid="vocab-print-notice"
            className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
      </div>

      {/* Printable Sheet Preview Area */}
      <div
        className={
          variant === 'modal'
            ? 'flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100'
            : 'p-4 sm:p-6 bg-slate-100'
        }
      >
        {pages.length === 0 ? (
          <div className="vocab-paper-sheet max-w-2xl mx-auto rounded-xl p-10 text-center space-y-2 border border-slate-200">
            <EyeOff className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-medium text-slate-700">当前选词范围下暂无单词</div>
            <p className="text-xs text-slate-500">
              可切换上方「选词范围」为「智能生词本」或「当前筛选词表」后立即预览并一键打印随身单页。
            </p>
          </div>
        ) : (
          <div
            id="vocab-print-sheet"
            data-testid="vocab-print-sheet"
            className="space-y-6 max-w-4xl mx-auto"
          >
            {pages.map((pageWords, pageIdx) => (
              <section
                key={pageIdx}
                data-testid={`vocab-print-page-${pageIdx + 1}`}
                className="vocab-paper-sheet vocab-print-page rounded-xl border border-slate-300 p-4 sm:p-6 shadow-sm space-y-3.5"
              >
                {/* Page Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {getLayoutDisplayTitle(layout)}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {selection.scopeLabel} · 第 {pageIdx + 1}/{pages.length} 页 · 本页 {pageWords.length} 词 ·{' '}
                      {layout === 'pocket_single_sheet'
                        ? '沿中央蓝色虚线对折即可放入口袋，遮住右半边即可自测'
                        : layout === 'study_sheet'
                          ? '可勾选右栏复盘打卡'
                          : '打印后沿虚线剪下即可随身背诵'}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {todayStr}
                  </span>
                </div>

                {/* Page Body */}
                {layout === 'pocket_single_sheet' ? (
                  <div className="relative">
                    <div className="hidden md:flex items-center justify-center mb-1.5">
                      <span className="text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-0.5">
                        沿下方蓝色虚线对折 · 一页纸囊括 24 词随身背
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 relative">
                      {/* Center Fold Crease Line */}
                      <div
                        aria-hidden="true"
                        className="hidden md:block absolute top-0 bottom-0 left-1/2 -translate-x-1/2 border-l-2 border-dashed border-blue-400 pointer-events-none"
                      />

                      {[pageWords.slice(0, 12), pageWords.slice(12, 24)].map(
                        (colWords, colIdx) => (
                          <div key={colIdx} className="divide-y divide-slate-200 border-y border-slate-200">
                            {colWords.map((word, rowIdx) => {
                              const no = pageIdx * perPage + colIdx * 12 + rowIdx + 1;
                              const rec = vocabProgress[word.id];
                              const morphCue = showMorphology
                                ? morphologyHintMap.get(word.id)
                                : undefined;
                              return (
                                <div
                                  key={word.id}
                                  data-testid="vocab-pocket-card-item"
                                  className="vocab-print-card py-2 px-1.5 flex items-start justify-between gap-2 odd:bg-white even:bg-slate-50/60"
                                >
                                  <div className="flex items-start gap-2 min-w-0 flex-1">
                                    <span
                                      className={`font-mono text-[11px] font-semibold tabular-nums pt-0.5 shrink-0 ${
                                        rec?.isHardWord || (rec?.wrongCount ?? 0) > 0
                                          ? 'text-rose-700'
                                          : 'text-blue-700'
                                      }`}
                                    >
                                      {String(no).padStart(2, '0')}
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                        <span className="text-sm font-bold text-slate-900 tracking-tight">
                                          {dictationMode === 'hide_word' ? '___________' : word.word}
                                        </span>
                                        <span className="font-mono text-[11px] text-slate-500">
                                          {word.ipa || ''}
                                          {showPhoneticUs && word.ipaUs ? ` · 美${word.ipaUs}` : ''}
                                        </span>
                                      </div>
                                      <div className="text-xs text-slate-800 leading-snug">
                                        <span className="font-mono text-blue-700 mr-1">{word.pos}</span>
                                        <span>
                                          {dictationMode === 'hide_meaning'
                                            ? '__________________'
                                            : word.meaningZh}
                                        </span>
                                      </div>
                                      {morphCue && (
                                        <div className="text-[10px] text-slate-500 truncate">
                                          词根记忆：{morphCue}
                                        </div>
                                      )}
                                      {!morphCue && showExample && word.exampleEn && (
                                        <div className="text-[10px] text-slate-500 truncate">
                                          {truncatePrintText(word.exampleEn, 46)}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <span className="font-mono text-[11px] text-slate-400 tracking-widest shrink-0 pt-0.5">
                                    □□□
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ),
                      )}
                    </div>
                  </div>
                ) : layout === 'mini_cards_single' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {pageWords.map((word, idx) => {
                      const no = pageIdx * perPage + idx + 1;
                      const rec = vocabProgress[word.id];
                      const morphCue = showMorphology ? morphologyHintMap.get(word.id) : undefined;
                      return (
                        <div
                          key={word.id}
                          data-testid="vocab-pocket-card-item"
                          className="vocab-print-card border-2 border-dashed border-slate-300 rounded-lg p-3 flex flex-col justify-between gap-1.5 min-h-[146px]"
                        >
                          <div className="flex items-center justify-between gap-1.5 text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-semibold tabular-nums">
                              #{String(no).padStart(2, '0')} · {word.bookId.toUpperCase()}
                            </span>
                            {(rec?.isHardWord || (rec?.wrongCount ?? 0) > 0) && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-medium">
                                {rec?.isHardWord ? '难词' : `错${rec?.wrongCount}次`}
                              </span>
                            )}
                          </div>

                          <div>
                            <div className="text-base font-bold text-slate-900 tracking-tight leading-snug">
                              {dictationMode === 'hide_word' ? '___________' : word.word}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {word.ipa || '—'}
                              {showPhoneticUs && word.ipaUs ? ` · 美${word.ipaUs}` : ''}
                            </div>
                          </div>

                          <div className="pt-1.5 border-t border-slate-200 space-y-0.5">
                            <div className="text-xs font-semibold text-slate-800 leading-snug">
                              <span className="font-mono text-blue-700 mr-1">{word.pos}</span>
                              <span>
                                {dictationMode === 'hide_meaning'
                                  ? '______________'
                                  : word.meaningZh}
                              </span>
                            </div>
                            {morphCue && (
                              <p className="text-[10px] text-slate-500 line-clamp-1">
                                词根：{morphCue}
                              </p>
                            )}
                            {!morphCue && showExample && word.exampleEn && (
                              <p className="text-[10px] text-slate-500 line-clamp-1">
                                {word.exampleEn}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                            <span className="truncate max-w-[110px]">
                              {word.unitLabel ?? word.topic}
                            </span>
                            <span className="font-mono shrink-0">□□□</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : layout === 'study_sheet' ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 border-y border-slate-300">
                          <th className="py-2 px-2.5 w-10">#</th>
                          <th className="py-2 px-2.5">单词与音标</th>
                          <th className="py-2 px-2.5">词性与中文释义</th>
                          {(showExample || showMorphology) && (
                            <th className="py-2 px-2.5 hidden sm:table-cell">记忆提示 / 例句</th>
                          )}
                          <th className="py-2 px-2.5 text-right w-20">打卡</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {pageWords.map((word, idx) => {
                          const no = pageIdx * perPage + idx + 1;
                          const morphCue = showMorphology
                            ? morphologyHintMap.get(word.id)
                            : undefined;
                          return (
                            <tr
                              key={word.id}
                              data-testid="vocab-pocket-card-item"
                              className="vocab-print-card"
                            >
                              <td className="py-2.5 px-2.5 font-mono text-slate-500 tabular-nums">
                                {no}
                              </td>
                              <td className="py-2.5 px-2.5">
                                <div className="font-bold text-sm text-slate-900">
                                  {dictationMode === 'hide_word' ? '____________' : word.word}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">
                                  {word.ipa}
                                  {showPhoneticUs && word.ipaUs ? ` · 美 ${word.ipaUs}` : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 text-slate-800">
                                <span className="font-mono text-blue-700 mr-1">{word.pos}</span>
                                <span>
                                  {dictationMode === 'hide_meaning'
                                    ? '__________________'
                                    : word.meaningZh}
                                </span>
                              </td>
                              {(showExample || showMorphology) && (
                                <td className="py-2.5 px-2.5 text-slate-600 hidden sm:table-cell max-w-[240px]">
                                  {morphCue
                                    ? `词根：${morphCue}`
                                    : showExample && word.exampleEn
                                      ? word.exampleEn
                                      : '—'}
                                </td>
                              )}
                              <td className="py-2.5 px-2.5 text-right font-mono text-slate-400 tracking-widest">
                                □ □ □
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : layout === 'fold_cards' ? (
                  <div className="space-y-3">
                    {pageWords.map((word, idx) => {
                      const no = pageIdx * perPage + idx + 1;
                      const morphCue = showMorphology
                        ? morphologyHintMap.get(word.id)
                        : undefined;
                      return (
                        <div
                          key={word.id}
                          data-testid="vocab-pocket-card-item"
                          className="vocab-print-card grid grid-cols-1 sm:grid-cols-2 border-2 border-dashed border-slate-300 rounded-xl overflow-hidden"
                        >
                          <div className="p-3.5 sm:border-r-2 sm:border-dashed sm:border-blue-300 space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span className="font-mono font-semibold text-blue-700 tabular-nums">
                                #{String(no).padStart(2, '0')} · {word.bookId.toUpperCase()}
                              </span>
                              <span>正面（沿中线对折）</span>
                            </div>
                            <div className="text-xl font-bold text-slate-900">
                              {dictationMode === 'hide_word' ? '____________' : word.word}
                            </div>
                            <div className="text-xs font-mono text-slate-500">
                              英 {word.ipa || '—'}
                              {showPhoneticUs && word.ipaUs ? ` · 美 ${word.ipaUs}` : ''}
                            </div>
                          </div>
                          <div className="p-3.5 flex flex-col justify-between space-y-1.5 bg-slate-50/60">
                            <div>
                              <div className="text-sm font-semibold text-slate-900">
                                <span className="font-mono text-blue-700 mr-1.5">{word.pos}</span>
                                <span>
                                  {dictationMode === 'hide_meaning'
                                    ? '____________________'
                                    : word.meaningZh}
                                </span>
                              </div>
                              {morphCue && (
                                <p className="text-[11px] text-slate-600 mt-1">
                                  词根记忆：{morphCue}
                                </p>
                              )}
                              {showExample && word.exampleEn && (
                                <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                                  {word.exampleEn}
                                </p>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center justify-between">
                              <span>{word.unitLabel ?? word.topic}</span>
                              <span className="font-mono">打卡 □ □ □</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* pocket_cards 2x4 grid */
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {pageWords.map((word, idx) => {
                      const no = pageIdx * perPage + idx + 1;
                      const rec = vocabProgress[word.id];
                      const morphCue = showMorphology
                        ? morphologyHintMap.get(word.id)
                        : undefined;
                      return (
                        <div
                          key={word.id}
                          data-testid="vocab-pocket-card-item"
                          className="vocab-print-card border-2 border-dashed border-slate-300 rounded-xl p-4 flex flex-col justify-between gap-2.5 min-h-[175px]"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-semibold tabular-nums">
                              #{String(no).padStart(2, '0')} · {word.bookId.toUpperCase()}
                            </span>
                            {(rec?.isHardWord || (rec?.wrongCount ?? 0) > 0) && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-medium">
                                {rec?.isHardWord ? '难词' : `错${rec?.wrongCount}次`}
                              </span>
                            )}
                          </div>

                          <div>
                            <div className="text-xl font-bold text-slate-900 tracking-tight">
                              {dictationMode === 'hide_word' ? '_____________' : word.word}
                            </div>
                            <div className="text-xs font-mono text-slate-500 mt-0.5">
                              {word.ipa || '—'}
                              {showPhoneticUs && word.ipaUs ? ` · 美 ${word.ipaUs}` : ''}
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-200 space-y-1">
                            <div className="text-xs font-semibold text-slate-800">
                              <span className="font-mono text-blue-700 mr-1">{word.pos}</span>
                              <span>
                                {dictationMode === 'hide_meaning'
                                  ? '__________________'
                                  : word.meaningZh}
                              </span>
                            </div>
                            {morphCue && (
                              <p className="text-[11px] text-slate-600 line-clamp-1">
                                词根：{morphCue}
                              </p>
                            )}
                            {showExample && word.exampleEn && (
                              <p className="text-[11px] text-slate-500 line-clamp-2 leading-snug">
                                {word.exampleEn}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                            <span className="truncate max-w-[140px]">
                              {word.unitLabel ?? word.topic}
                            </span>
                            <span className="font-mono shrink-0">复习 □ □ □</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
