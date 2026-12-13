import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  EyeOff,
  FileSpreadsheet,
  LayoutGrid,
  Printer,
  Scissors,
  X,
} from 'lucide-react';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import {
  getCardsPerPage,
  paginatePrintItems,
  renderVocabPrintPageToPngDataUrl,
  selectWordsForPrint,
  type VocabDictationMode,
  type VocabPrintLayout,
  type VocabPrintScope,
} from '../utils/vocabPrintCards';

interface VocabPrintCardsModalProps {
  open: boolean;
  onClose: () => void;
  vocabulary: VocabularyWord[];
  filteredWords: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  showPhoneticUs: boolean;
  initialLayout?: VocabPrintLayout;
  initialScope?: VocabPrintScope;
}

export const VocabPrintCardsModal: React.FC<VocabPrintCardsModalProps> = ({
  open,
  onClose,
  vocabulary,
  filteredWords,
  vocabProgress,
  showPhoneticUs,
  initialLayout = 'pocket_cards',
  initialScope = 'unfamiliar',
}) => {
  const [scope, setScope] = useState<VocabPrintScope>(initialScope);
  const [layout, setLayout] = useState<VocabPrintLayout>(initialLayout);
  const [maxCount, setMaxCount] = useState<number>(16);
  const [dictationMode, setDictationMode] = useState<VocabDictationMode>('none');
  const [showExample, setShowExample] = useState<boolean>(true);
  const [pngPageNumber, setPngPageNumber] = useState<number>(1);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setScope(initialScope);
    setLayout(initialLayout);
    setPngPageNumber(1);
    setNotice(null);
  }, [open, initialLayout, initialScope]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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
  const pages = useMemo(
    () => paginatePrintItems(selection.words, perPage),
    [selection.words, perPage],
  );

  const safePngPage = Math.min(Math.max(1, pngPageNumber), Math.max(1, pages.length));

  useEffect(() => {
    setPngPageNumber(1);
  }, [scope, layout, maxCount]);

  if (!open) return null;

  const handlePrintPdf = () => {
    if (selection.words.length === 0) return;
    const root = document.documentElement;
    root.setAttribute('data-vocab-print', 'true');

    const cleanup = () => {
      root.removeAttribute('data-vocab-print');
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    window.setTimeout(cleanup, 3000);

    setNotice('已调起打印预览，可直接打印沿虚线裁切或选择“另存为 PDF”离线保存。');
    window.print();
  };

  const handleDownloadPocketPng = () => {
    const pageWords = pages[safePngPage - 1];
    if (!pageWords || pageWords.length === 0) return;
    const dataUrl = renderVocabPrintPageToPngDataUrl(pageWords, vocabProgress, {
      layout,
      showPhoneticUs,
      showExample,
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
    a.download = `随身单词卡片-${layout}-p${safePngPage}-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setNotice(`已导出第 ${safePngPage} 页高清便携单词卡片图 (PNG)，可保存至手机相册离线复习！`);
  };

  return (
    <div
      data-testid="vocab-print-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vocab-print-modal-title"
        data-testid="vocab-print-modal"
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="vocab-print-modal-title" className="font-display text-lg font-bold text-slate-900">
              生词打印与便携式随身单词小卡片生成器
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              支持 A4 随身裁切卡（2×4）、对折双面卡与生词默写清单，一键打印/存 PDF 或导出高清手机卡图
            </p>
          </div>
          <button
            type="button"
            data-testid="vocab-print-modal-close"
            aria-label="关闭生词打印与卡片生成器"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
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
                onChange={(e) => setLayout(e.target.value as VocabPrintLayout)}
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
              >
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
                <option value={8}>精选 8 词（1 页小卡）</option>
                <option value={16}>16 词（2 页小卡 / 1 页清单）</option>
                <option value={24}>24 词（3 页小卡）</option>
                <option value={40}>40 词（5 页小卡）</option>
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 p-0.5">
                {[
                  { id: 'pocket_cards' as const, label: '随身小卡', icon: LayoutGrid },
                  { id: 'fold_cards' as const, label: '对折双面', icon: Scissors },
                  { id: 'study_sheet' as const, label: '默写清单', icon: FileSpreadsheet },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`vocab-layout-chip-${item.id}`}
                      onClick={() => setLayout(item.id)}
                      className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${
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
                  checked={showExample}
                  onChange={(e) => setShowExample(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>卡片附带例句</span>
              </label>

              <span data-testid="vocab-print-summary" className="text-slate-500 tabular-nums">
                已选中 <strong>{selection.words.length}</strong> 词（共 {pages.length} 页）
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
                disabled={selection.words.length === 0}
                onClick={handleDownloadPocketPng}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>生成随身卡片图 (PNG)</span>
              </button>

              <button
                type="button"
                data-testid="vocab-print-pdf-btn"
                disabled={selection.words.length === 0}
                onClick={handlePrintPdf}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>立即打印 / 另存 PDF</span>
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
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100">
          {pages.length === 0 ? (
            <div className="vocab-paper-sheet max-w-2xl mx-auto rounded-xl p-10 text-center space-y-2 border border-slate-200">
              <EyeOff className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-medium text-slate-700">当前选词范围下暂无单词</div>
              <p className="text-xs text-slate-500">
                可切换上方「选词范围」为「智能生词本」或「当前筛选词表」后立即预览打印。
              </p>
            </div>
          ) : (
            <div id="vocab-print-sheet" data-testid="vocab-print-sheet" className="space-y-6 max-w-4xl mx-auto">
              {pages.map((pageWords, pageIdx) => (
                <section
                  key={pageIdx}
                  className="vocab-paper-sheet vocab-print-page rounded-xl border border-slate-300 p-5 sm:p-7 shadow-sm space-y-4"
                >
                  {/* Page Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {layout === 'pocket_cards'
                          ? '初中英语 · 便携式随身单词小卡片'
                          : layout === 'fold_cards'
                            ? '初中英语 · 对折双面记忆卡片'
                            : '初中英语 · 生词记忆与默写清单'}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {selection.scopeLabel} · 第 {pageIdx + 1}/{pages.length} 页 ·{' '}
                        {layout === 'study_sheet' ? '可勾选右栏复盘打卡' : '打印后沿虚线剪下即可随身背诵'}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">
                      {new Date().toISOString().slice(0, 10)}
                    </span>
                  </div>

                  {/* Page Body */}
                  {layout === 'study_sheet' ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 border-y border-slate-300">
                            <th className="py-2 px-2.5 w-10">#</th>
                            <th className="py-2 px-2.5">单词与音标</th>
                            <th className="py-2 px-2.5">词性与中文释义</th>
                            {showExample && <th className="py-2 px-2.5 hidden sm:table-cell">典型例句</th>}
                            <th className="py-2 px-2.5 text-right w-20">打卡</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {pageWords.map((word, idx) => {
                            const no = pageIdx * perPage + idx + 1;
                            return (
                              <tr key={word.id} className="vocab-print-card">
                                <td className="py-2.5 px-2.5 font-mono text-slate-500">{no}</td>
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
                                    {dictationMode === 'hide_meaning' ? '__________________' : word.meaningZh}
                                  </span>
                                </td>
                                {showExample && (
                                  <td className="py-2.5 px-2.5 text-slate-600 hidden sm:table-cell max-w-[240px]">
                                    {word.exampleEn || '—'}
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
                        return (
                          <div
                            key={word.id}
                            data-testid="vocab-pocket-card-item"
                            className="vocab-print-card grid grid-cols-1 sm:grid-cols-2 border-2 border-dashed border-slate-300 rounded-xl overflow-hidden"
                          >
                            <div className="p-3.5 sm:border-r-2 sm:border-dashed sm:border-blue-300 space-y-1">
                              <div className="flex items-center justify-between text-[11px] text-slate-500">
                                <span className="font-mono font-semibold text-blue-700">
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
                        return (
                          <div
                            key={word.id}
                            data-testid="vocab-pocket-card-item"
                            className="vocab-print-card border-2 border-dashed border-slate-300 rounded-xl p-4 flex flex-col justify-between gap-2.5 min-h-[175px]"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-semibold">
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
    </div>
  );
};
