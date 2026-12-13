import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  EyeOff,
  FileSpreadsheet,
  LayoutGrid,
  Printer,
  X,
} from 'lucide-react';
import type { MistakeRecord, QuizQuestion } from '../types/learning';
import { deriveMistakeTags } from '../utils/mistakeTags';
import {
  getMistakeCardsPerPage,
  paginateMistakeItems,
  renderMistakePrintPageToPngDataUrl,
  selectMistakesForPrint,
  type MistakeAnswerDisplay,
  type MistakePrintLayout,
  type MistakePrintScope,
} from '../utils/mistakePrintCards';

interface MistakePrintCardsModalProps {
  open: boolean;
  onClose: () => void;
  filteredMistakes: MistakeRecord[];
  allEffectiveMistakes: MistakeRecord[];
  questionsById: Map<string, QuizQuestion>;
}

export const MistakePrintCardsModal: React.FC<MistakePrintCardsModalProps> = ({
  open,
  onClose,
  filteredMistakes,
  allEffectiveMistakes,
  questionsById,
}) => {
  const [scope, setScope] = useState<MistakePrintScope>('current_filter');
  const [layout, setLayout] = useState<MistakePrintLayout>('correction_cards');
  const [maxCount, setMaxCount] = useState<number>(12);
  const [answerDisplay, setAnswerDisplay] = useState<MistakeAnswerDisplay>('practice_blank');
  const [showOptions, setShowOptions] = useState<boolean>(true);
  const [pngPageNumber, setPngPageNumber] = useState<number>(1);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setScope(filteredMistakes.length > 0 ? 'current_filter' : 'all_effective');
    setPngPageNumber(1);
    setNotice(null);
  }, [open, filteredMistakes.length]);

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
      selectMistakesForPrint({
        filteredMistakes,
        allEffectiveMistakes,
        scope,
        maxCount,
      }),
    [filteredMistakes, allEffectiveMistakes, scope, maxCount],
  );

  const perPage = getMistakeCardsPerPage(layout);
  const pages = useMemo(
    () => paginateMistakeItems(selection.mistakes, perPage),
    [selection.mistakes, perPage],
  );

  const safePngPage = Math.min(Math.max(1, pngPageNumber), Math.max(1, pages.length));

  useEffect(() => {
    setPngPageNumber(1);
  }, [scope, layout, maxCount]);

  if (!open) return null;

  const handlePrintPdf = () => {
    if (selection.mistakes.length === 0) return;
    const root = document.documentElement;
    root.setAttribute('data-mistake-print', 'true');

    const cleanup = () => {
      root.removeAttribute('data-mistake-print');
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    window.setTimeout(cleanup, 3000);

    setNotice('已调起打印预览，在目标打印机中选择“另存为 PDF”或直接打印后裁切即可纸质重练。');
    window.print();
  };

  const handleDownloadPng = () => {
    const pageMistakes = pages[safePngPage - 1];
    if (!pageMistakes || pageMistakes.length === 0) return;
    const dataUrl = renderMistakePrintPageToPngDataUrl(pageMistakes, questionsById, {
      layout,
      answerDisplay,
      showOptions,
      scopeLabel: selection.scopeLabel,
      pageNumber: safePngPage,
      totalPages: Math.max(1, pages.length),
    });
    if (!dataUrl) {
      setNotice('导出图片失败，请尝试使用“打印 / 另存 PDF”。');
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `错题纠错重练卡-${layout}-p${safePngPage}-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setNotice(`已导出第 ${safePngPage} 页高清错题纠错卡片图 (PNG)，可直接打印或手机离线查看！`);
  };

  return (
    <div
      data-testid="mistake-print-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mistake-print-modal-title"
        data-testid="mistake-print-modal"
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="mistake-print-modal-title" className="font-display text-lg font-bold text-slate-900">
              错题清单打印与 PDF 纠错小卡片生成器
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              支持隐藏答案纸质重练版与含解析复盘版，一键生成 A4 打印/PDF 或便携纠错小卡图
            </p>
          </div>
          <button
            type="button"
            data-testid="mistake-print-modal-close"
            aria-label="关闭错题打印与纠错卡片生成器"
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
              <span className="text-slate-600 font-medium">错题范围</span>
              <select
                aria-label="错题打印范围"
                data-testid="mistake-print-scope-select"
                value={scope}
                onChange={(e) => setScope(e.target.value as MistakePrintScope)}
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
              >
                <option value="current_filter">当前筛选错题（{filteredMistakes.length} 题）</option>
                <option value="active_only">全部待订正错题</option>
                <option value="favorites">仅收藏错题</option>
                <option value="all_effective">全部错题记录（{allEffectiveMistakes.length} 题）</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-slate-600 font-medium">排版样式</span>
              <select
                aria-label="错题排版样式"
                data-testid="mistake-print-layout-select"
                value={layout}
                onChange={(e) => setLayout(e.target.value as MistakePrintLayout)}
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
              >
                <option value="correction_cards">PDF 纠错小卡片（2×3 虚线裁切）</option>
                <option value="mistake_sheet">A4 错题重练整理清单</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-slate-600 font-medium">题量上限</span>
              <select
                aria-label="错题打印数量上限"
                data-testid="mistake-print-count-select"
                value={maxCount}
                onChange={(e) => setMaxCount(Number(e.target.value))}
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
              >
                <option value={6}>精选 6 题（1 页小卡）</option>
                <option value={12}>12 题（2 页小卡）</option>
                <option value={18}>18 题（3 页小卡）</option>
                <option value={30}>30 题（5 页小卡）</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-slate-600 font-medium">答案与解析显示</span>
              <select
                aria-label="错题答案显示模式"
                data-testid="mistake-print-answer-select"
                value={answerDisplay}
                onChange={(e) => setAnswerDisplay(e.target.value as MistakeAnswerDisplay)}
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 text-xs"
              >
                <option value="practice_blank">纸质重练版（隐藏答案留空作答）</option>
                <option value="with_answers">考前复盘版（附原错答与解析）</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 p-0.5">
                <button
                  type="button"
                  data-testid="mistake-layout-chip-correction_cards"
                  onClick={() => setLayout('correction_cards')}
                  className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${
                    layout === 'correction_cards'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>纠错小卡片</span>
                </button>
                <button
                  type="button"
                  data-testid="mistake-layout-chip-mistake_sheet"
                  onClick={() => setLayout('mistake_sheet')}
                  className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${
                    layout === 'mistake_sheet'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>重练清单</span>
                </button>
              </div>

              <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOptions}
                  onChange={(e) => setShowOptions(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>附带原题选项</span>
              </label>

              <span data-testid="mistake-print-summary" className="text-slate-500 tabular-nums">
                已选中 <strong>{selection.mistakes.length}</strong> 题（共 {pages.length} 页）
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {pages.length > 1 && (
                <select
                  aria-label="选择导出的错题页码"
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
                data-testid="mistake-export-png-btn"
                disabled={selection.mistakes.length === 0}
                onClick={handleDownloadPng}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>生成纠错卡片图 (PNG)</span>
              </button>

              <button
                type="button"
                data-testid="mistake-print-pdf-btn"
                disabled={selection.mistakes.length === 0}
                onClick={handlePrintPdf}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>立即打印 / 生成 PDF</span>
              </button>
            </div>
          </div>

          {notice && (
            <div
              data-testid="mistake-print-notice"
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
              <div className="text-sm font-medium text-slate-700">当前筛选条件下暂无错题可打印</div>
              <p className="text-xs text-slate-500">
                可切换上方「错题范围」为「全部错题记录」查看所有错题与典型易错题。
              </p>
            </div>
          ) : (
            <div
              id="mistake-print-sheet"
              data-testid="mistake-print-sheet"
              className="space-y-6 max-w-4xl mx-auto"
            >
              {pages.map((pageMistakes, pageIdx) => (
                <section
                  key={pageIdx}
                  className="vocab-paper-sheet vocab-print-page rounded-xl border border-slate-300 p-5 sm:p-7 shadow-sm space-y-4"
                >
                  {/* Page Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {layout === 'correction_cards'
                          ? '初中英语 · 便携式错题纠错重练小卡片'
                          : '初中英语 · A4 错题重练与订正清单'}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {selection.scopeLabel} ·{' '}
                        {answerDisplay === 'practice_blank' ? '纸质重练版（已隐藏答案）' : '复盘精读版（含解析）'} · 第{' '}
                        {pageIdx + 1}/{pages.length} 页
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">
                      {new Date().toISOString().slice(0, 10)}
                    </span>
                  </div>

                  {layout === 'correction_cards' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {pageMistakes.map((m, idx) => {
                        const no = pageIdx * perPage + idx + 1;
                        const linkedQ = questionsById.get(m.questionId);
                        const derived = deriveMistakeTags(m, linkedQ);
                        return (
                          <div
                            key={m.id}
                            data-testid="mistake-print-card-item"
                            className="vocab-print-card border-2 border-dashed border-slate-300 rounded-xl p-4 flex flex-col justify-between gap-2.5 min-h-[235px]"
                          >
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-semibold">
                                  #{String(no).padStart(2, '0')} · {derived.topicTag}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-medium">
                                  错 {m.wrongCount} 次
                                </span>
                              </div>

                              <p className="text-xs font-medium text-slate-900 leading-relaxed whitespace-pre-line">
                                {m.prompt}
                              </p>

                              {showOptions && linkedQ?.options && linkedQ.options.length > 0 && (
                                <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600 pt-0.5">
                                  {linkedQ.options.slice(0, 4).map((opt, oIdx) => (
                                    <div key={oIdx} className="truncate">
                                      {opt}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="pt-2.5 border-t border-slate-200 space-y-1.5">
                              {answerDisplay === 'practice_blank' ? (
                                <>
                                  <div className="text-[11px] text-slate-600">
                                    重练作答：___________________________
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    错因反思：___________________________
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="text-[11px] font-semibold text-slate-900">
                                    正解：<span className="text-emerald-700">{m.correctAnswer}</span>
                                    <span className="mx-1.5 text-slate-300">|</span>
                                    <span className="text-rose-700 font-normal">原误选：{m.lastUserAnswer}</span>
                                  </div>
                                  <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                                    解析：{m.explanationZh}
                                  </p>
                                </>
                              )}
                              <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                                <span className="truncate max-w-[155px]">{m.knowledgeLabel}</span>
                                <span className="font-mono shrink-0">重练 □ 对 □ 错</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {pageMistakes.map((m, idx) => {
                        const no = pageIdx * perPage + idx + 1;
                        const linkedQ = questionsById.get(m.questionId);
                        const derived = deriveMistakeTags(m, linkedQ);
                        return (
                          <div
                            key={m.id}
                            data-testid="mistake-print-card-item"
                            className="vocab-print-card border border-slate-300 rounded-lg p-3.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-bold text-blue-700">
                                  #{String(no).padStart(2, '0')}
                                </span>
                                <span className="font-semibold text-slate-700">{m.knowledgeLabel}</span>
                                <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                                  {derived.topicTag}
                                </span>
                              </div>
                              <span className="text-rose-700 font-medium">错 {m.wrongCount} 次</span>
                            </div>

                            <p className="text-xs font-medium text-slate-900 leading-relaxed whitespace-pre-line">
                              {m.prompt}
                            </p>

                            {showOptions && linkedQ?.options && linkedQ.options.length > 0 && (
                              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                                {linkedQ.options.map((opt, oIdx) => (
                                  <span key={oIdx}>{opt}</span>
                                ))}
                              </div>
                            )}

                            <div className="pt-1.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              {answerDisplay === 'practice_blank' ? (
                                <>
                                  <span className="text-slate-600">
                                    纸质重练订正：________________________________________
                                  </span>
                                  <span className="font-mono text-slate-500">订正打卡：□ 已掌握  □ 待二刷</span>
                                </>
                              ) : (
                                <div className="space-y-0.5 w-full">
                                  <div className="font-semibold text-slate-900">
                                    正确答案：<span className="text-emerald-700">{m.correctAnswer}</span>
                                    <span className="mx-2 text-slate-300">|</span>
                                    <span className="text-rose-700 font-normal">原误选：{m.lastUserAnswer}</span>
                                  </div>
                                  <div className="text-slate-600">解析：{m.explanationZh}</div>
                                </div>
                              )}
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
