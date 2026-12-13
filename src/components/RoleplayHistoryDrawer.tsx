import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileJson,
  FileText,
  History,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatRoleplayTimestamp,
  type RoleplaySessionRecord,
} from '../utils/speakingRoleplayHistory';

export interface RoleplayHistoryDrawerProps {
  open: boolean;
  records: RoleplaySessionRecord[];
  activeSessionId: string;
  onClose: () => void;
  onLoadSession: (record: RoleplaySessionRecord) => void;
  onExportMarkdown: (record: RoleplaySessionRecord) => void;
  onExportJson: (record: RoleplaySessionRecord) => void;
  onDeleteSession: (recordId: string) => void;
  onClearAll: () => void;
}

export const RoleplayHistoryDrawer: React.FC<RoleplayHistoryDrawerProps> = ({
  open,
  records,
  activeSessionId,
  onClose,
  onLoadSession,
  onExportMarkdown,
  onExportJson,
  onDeleteSession,
  onClearAll,
}) => {
  const [query, setQuery] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmClearAll(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.scenarioTitle.toLowerCase().includes(q) ||
        r.scenarioTitleEn.toLowerCase().includes(q) ||
        r.aiRoleName.toLowerCase().includes(q) ||
        r.messages.some((m) => m.textEn.toLowerCase().includes(q)),
    );
  }, [records, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="角色扮演历史记录与复盘"
        data-testid="roleplay-history-drawer"
        className="w-full max-w-xl h-full bg-white border-l border-slate-200 flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <History className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <span>角色扮演对话历史与复盘</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              已保存 {records.length} 场对话记录 · 支持随时载入纠错明细或导出复盘笔记
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭历史记录抽屉"
            data-testid="roleplay-history-close-btn"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Clear Toolbar */}
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索情景名称、角色或英文对话内容..."
              aria-label="搜索角色扮演历史记录"
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>

          {records.length > 0 && (
            confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="roleplay-history-confirm-clear"
                  onClick={() => {
                    onClearAll();
                    setConfirmClearAll(false);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg whitespace-nowrap"
                >
                  确认清空
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg whitespace-nowrap"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="roleplay-history-clear-btn"
                onClick={() => setConfirmClearAll(true)}
                className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>清空记录</span>
              </button>
            )
          )}
        </div>

        {/* History List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {filteredRecords.length === 0 ? (
            <div
              data-testid="roleplay-history-empty"
              className="py-14 text-center space-y-2 text-xs text-slate-500"
            >
              <History className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
              <div className="font-medium text-slate-700">
                {records.length === 0 ? '暂无保存的角色扮演对话记录' : '没有匹配的历史记录'}
              </div>
              <p className="max-w-xs mx-auto leading-relaxed">
                在角色扮演中完成至少一轮英文表达后，系统会自动存档，也可以手动点击“保存当前复盘”。
              </p>
            </div>
          ) : (
            filteredRecords.map((rec) => {
              const isCurrent = rec.id === activeSessionId;
              const lastUserMsg = [...rec.messages].reverse().find((m) => m.role === 'user');

              return (
                <div
                  key={rec.id}
                  data-testid={`roleplay-history-item-${rec.id}`}
                  className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                    isCurrent
                      ? 'border-blue-500 bg-blue-50/30'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span>{formatRoleplayTimestamp(rec.updatedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.modeLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{rec.turnCount} 轮表达</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">纠错 {rec.issueCount} 处</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 truncate">
                        {rec.scenarioTitle}
                        {isCurrent && (
                          <span className="ml-2 text-[11px] font-medium text-blue-700">
                            (当前会话)
                          </span>
                        )}
                      </h3>
                      <div className="text-xs text-slate-600">
                        AI 角色：{rec.aiRoleName} · 音色：{rec.voiceName}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[11px] text-slate-500">平均得分</div>
                      <div
                        className={`text-lg font-bold font-mono tabular-nums ${
                          rec.averageScore === null
                            ? 'text-slate-400'
                            : rec.averageScore >= 85
                              ? 'text-emerald-700'
                              : rec.averageScore >= 70
                                ? 'text-blue-700'
                                : 'text-amber-700'
                        }`}
                      >
                        {rec.averageScore !== null ? `${rec.averageScore}` : '--'}
                      </div>
                    </div>
                  </div>

                  {lastUserMsg && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2 line-clamp-2">
                      “{lastUserMsg.textEn}”
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`roleplay-history-load-${rec.id}`}
                        onClick={() => {
                          onLoadSession(rec);
                          onClose();
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>载入复盘</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`roleplay-history-export-md-${rec.id}`}
                        onClick={() => onExportMarkdown(rec)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>导出 .md</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`roleplay-history-export-json-${rec.id}`}
                        onClick={() => onExportJson(rec)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>导出 JSON</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      aria-label={`删除历史对话 ${rec.scenarioTitle}`}
                      data-testid={`roleplay-history-delete-${rec.id}`}
                      onClick={() => onDeleteSession(rec.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer tip */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 text-[11px] text-slate-500 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>导出文件包含完整双语对话、四维评分、逐句纠错及地道升级句式</span>
          </span>
        </div>
      </div>
    </div>
  );
};
