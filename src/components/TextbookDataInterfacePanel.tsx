import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Play,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  BookId,
  CurriculumImportPayload,
  CurriculumUnit,
  GrammarPoint,
  TextbookVolume,
  VocabularyWord,
} from '../types/learning';
import { defaultTextbookDataBridge } from '../core/content/textbookDataInterface';

interface TextbookDataInterfacePanelProps {
  books: TextbookVolume[];
  units: CurriculumUnit[];
  vocabulary: VocabularyWord[];
  grammar: GrammarPoint[];
  importedPayloads: CurriculumImportPayload[];
  onImportTextbookPayload: (payload: CurriculumImportPayload) => void;
}

export const TextbookDataInterfacePanel: React.FC<TextbookDataInterfacePanelProps> = ({
  books,
  units,
  vocabulary,
  grammar,
  importedPayloads,
  onImportTextbookPayload,
}) => {
  const [targetBookId, setTargetBookId] = useState<BookId>('8b');
  const [jsonText, setJsonText] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const slots = useMemo(
    () =>
      defaultTextbookDataBridge.inspectVolumeSlots({
        books,
        units,
        vocabulary,
        grammar,
        importedPayloads,
      }),
    [books, units, vocabulary, grammar, importedPayloads],
  );

  const handleLoadSamplePack = () => {
    const pack = defaultTextbookDataBridge.createSampleExtensionPack(targetBookId);
    const check = defaultTextbookDataBridge.validatePackage(pack);
    if (!check.valid || !check.payload) {
      setFeedback({ ok: false, message: check.errors.join('；') });
      return;
    }
    onImportTextbookPayload(check.payload);
    setFeedback({
      ok: true,
      message: `已通过标准教材接口挂载 ${targetBookId.toUpperCase()} 示例扩展包（新增 1 个示例单元、${pack.vocabulary?.length ?? 0} 个词汇及 ${pack.questions?.length ?? 0} 道配套试题）。`,
    });
  };

  const handleDownloadTemplate = () => {
    const tpl = defaultTextbookDataBridge.createStarterTemplate(targetBookId);
    const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `textbook-interface-template-${targetBookId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ ok: true, message: `已下载 ${targetBookId.toUpperCase()} 标准教材数据接口模板 JSON。` });
  };

  const handleImportJson = () => {
    if (!jsonText.trim()) {
      setFeedback({ ok: false, message: '请先粘贴教材数据包 JSON 内容或加载示例。' });
      return;
    }
    try {
      const parsed = JSON.parse(jsonText);
      const check = defaultTextbookDataBridge.validatePackage(parsed);
      if (!check.valid || !check.payload) {
        setFeedback({ ok: false, message: check.errors.join('；') || '数据格式校验未通过' });
        return;
      }
      onImportTextbookPayload(check.payload);
      setJsonText('');
      setFeedback({
        ok: true,
        message: `已成功校验并挂载 ${check.payload.bookId.toUpperCase()} 教材数据包，系统词库、单元目录与题库已实时更新。`,
      });
    } catch {
      setFeedback({ ok: false, message: 'JSON 语法解析失败，请检查引号与逗号格式。' });
    }
  };

  const templatePreview = useMemo(
    () => JSON.stringify(defaultTextbookDataBridge.createStarterTemplate(targetBookId), null, 2),
    [targetBookId],
  );

  return (
    <section
      data-testid="textbook-interface-panel"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500">
            标准接口版本 v{defaultTextbookDataBridge.interfaceVersion} · 零硬编码动态挂载契约
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            预留教材数据接口与六册插槽状态
          </h3>
          <p className="text-xs text-slate-600 max-w-3xl">
            当前系统已搭好完整的学习面板、数据结构与核心算法框架，无需一次性导入全部六册完整课文即可运行；后续可随时通过下方标准 JSON 接口按册、按单元热挂载教材数据。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="选择目标教材册别"
            value={targetBookId}
            onChange={(e) => setTargetBookId(e.target.value as BookId)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 bg-white"
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="load-sample-pack-btn"
            onClick={handleLoadSamplePack}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>一键加载示例扩展包</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            下载接口模板
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="textbook-interface-feedback"
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center gap-2 ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* 6 Volume Slots */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {slots.map((slot) => (
          <div
            key={slot.bookId}
            data-testid={`book-slot-${slot.bookId}`}
            className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-slate-900">
                {slot.title}
              </span>
              <span className="font-mono text-xs text-slate-500 uppercase">
                {slot.bookId}
              </span>
            </div>
            <div className="text-xs text-slate-600 font-mono tabular-nums">
              单元 {slot.unitCount} · 词汇 {slot.vocabCount} · 语法 {slot.grammarCount}
            </div>
            <div className="text-xs text-emerald-700 font-medium">
              {slot.statusLabelZh}
            </div>
          </div>
        ))}
      </div>

      {/* JSON Paste & Schema Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>导入自定义教材数据包（JSON）</span>
            <button
              type="button"
              onClick={() => setJsonText(templatePreview)}
              className="text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>填入标准示例</span>
            </button>
          </div>
          <textarea
            rows={8}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder="粘贴符合 CurriculumImportPayload 规范的 JSON 教材包..."
            className="w-full border border-slate-200 rounded-xl p-3 text-xs font-mono text-slate-800 bg-slate-50/50 focus-visible:outline-2 focus-visible:outline-blue-600"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleImportJson}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
            >
              校验并挂载数据包
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <ClipboardList className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>ITextbookDataBridge 标准接口结构参考</span>
          </div>
          <pre className="rounded-xl border border-slate-200 bg-slate-900 text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto max-h-[215px]">
            {templatePreview}
          </pre>
        </div>
      </div>
    </section>
  );
};
