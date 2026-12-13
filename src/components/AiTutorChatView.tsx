import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  User,
  Volume2,
} from 'lucide-react';
import {
  AI_TUTOR_ROLES,
  getAiTutorRole,
  type AiChatHistoryItem,
  type AiTutorRoleId,
} from '../utils/aiTutorConfig';
import { speakEnglishText } from '../utils/audioSpeech';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  providerLabel?: string;
  timestamp: string;
}

interface AiTutorChatViewProps {
  currentBookTitle: string;
  ttsRate: number;
}

type ChatProviderChoice = 'auto' | 'gemini' | 'openai';

function formatTimeNow(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export const AiTutorChatView: React.FC<AiTutorChatViewProps> = ({
  currentBookTitle,
  ttsRate,
}) => {
  const [activeRoleId, setActiveRoleId] = useState<AiTutorRoleId>('tutor');
  const [provider, setProvider] = useState<ChatProviderChoice>('auto');
  const [threads, setThreads] = useState<Record<AiTutorRoleId, ChatMessage[]>>({
    tutor: [],
    speaking_partner: [],
    quick_qa: [],
  });
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const activeRole = getAiTutorRole(activeRoleId);
  const messages = threads[activeRoleId];

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending, activeRoleId]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    const historyForApi: AiChatHistoryItem[] = messages.map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: formatTimeNow(),
    };

    const roleAtSend = activeRoleId;
    setThreads((prev) => ({
      ...prev,
      [roleAtSend]: [...prev[roleAtSend], userMsg],
    }));
    setInputText('');
    setErrorMsg('');
    setIsSending(true);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roleId: roleAtSend,
          message: trimmed,
          history: historyForApi,
          currentBookTitle,
          preferredProvider: provider,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        providerLabel?: string;
        error?: string;
      };

      if (!resp.ok || !data.reply) {
        throw new Error(data.error || `AI 助教响应失败 (HTTP ${resp.status})`);
      }

      const aiMsg: ChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: data.reply,
        providerLabel: data.providerLabel,
        timestamp: formatTimeNow(),
      };

      setThreads((prev) => ({
        ...prev,
        [roleAtSend]: [...prev[roleAtSend], aiMsg],
      }));
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : '发送失败，请检查网络连接或 API 密钥配置。');
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(inputText);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(inputText);
    }
  };

  const handleClearCurrentThread = () => {
    setThreads((prev) => ({
      ...prev,
      [activeRoleId]: [],
    }));
    setErrorMsg('');
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Role Selector & Engine Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                AI 英语多轮对话助教
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                结合当前册别（{currentBookTitle}）保持多轮上下文记忆，支持语法精讲、全英口语陪练与极速答疑
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <span>AI 引擎</span>
              <select
                aria-label="选择 AI 对话引擎"
                data-testid="ai-chat-provider-select"
                value={provider}
                onChange={(e) => setProvider(e.target.value as ChatProviderChoice)}
                className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white text-slate-800"
              >
                <option value="auto">自动选择（Gemini / DeepSeek）</option>
                <option value="gemini">优先 Gemini 引擎</option>
                <option value="openai">优先 DeepSeek / OpenAI 兼容</option>
              </select>
            </label>

            <button
              type="button"
              data-testid="ai-chat-clear-btn"
              onClick={handleClearCurrentThread}
              disabled={messages.length === 0 || isSending}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>开启新对话</span>
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="选择 AI 助教角色"
          className="grid grid-cols-1 md:grid-cols-3 gap-3"
        >
          {AI_TUTOR_ROLES.map((role) => {
            const active = role.id === activeRoleId;
            return (
              <button
                key={role.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`ai-chat-role-${role.id}`}
                onClick={() => {
                  setActiveRoleId(role.id);
                  setErrorMsg('');
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors ${
                  active
                    ? 'bg-blue-50/80 border-blue-500 text-blue-950'
                    : 'bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{role.label}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                      active
                        ? 'bg-white border-blue-200 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-500'
                    }`}
                  >
                    {role.modelLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{role.subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Scrollable Multi-Turn Conversation Thread */}
      <section className="bg-white border border-slate-200 rounded-xl flex flex-col h-[560px]">
        <div
          data-testid="ai-chat-thread"
          aria-live="polite"
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {/* Welcome System Role Card */}
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Bot className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="bg-slate-50 border border-slate-200/90 rounded-2xl rounded-tl-sm px-4 py-3 max-w-[85%] space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-800">{activeRole.label}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px]">{activeRole.modelLabel}</span>
              </div>
              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                {activeRole.welcomeMessage}
              </p>
            </div>
          </div>

          {/* Starter Prompt Suggestions when thread is empty */}
          {messages.length === 0 && (
            <div className="pl-11 space-y-2">
              <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>试试点击下方高频问题开启多轮对话：</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeRole.starterPrompts.map((promptText, idx) => (
                  <button
                    key={promptText}
                    type="button"
                    data-testid={`ai-chat-starter-${idx}`}
                    disabled={isSending}
                    onClick={() => void sendMessage(promptText)}
                    className="text-left text-xs text-blue-700 bg-blue-50/70 hover:bg-blue-100 border border-blue-200/80 rounded-lg px-3 py-2 transition-colors disabled:opacity-50"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Conversation History Messages */}
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                data-testid={`ai-chat-msg-${msg.role}`}
                className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                    isUser
                      ? 'bg-slate-800 text-white'
                      : 'bg-blue-600 text-white'
                  }`}
                >
                  {isUser ? (
                    <User className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Bot className="w-4 h-4" aria-hidden="true" />
                  )}
                </div>

                <div
                  className={`rounded-2xl px-4 py-3 max-w-[82%] space-y-2 ${
                    isUser
                      ? 'bg-blue-600 text-white rounded-tr-sm'
                      : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-tl-sm'
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-3 text-[11px] ${
                      isUser ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    <span className="font-medium">
                      {isUser ? '我' : msg.providerLabel || activeRole.label}
                    </span>
                    <span className="font-mono tabular-nums">{msg.timestamp}</span>
                  </div>

                  <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {msg.text}
                  </div>

                  {!isUser && (
                    <div className="pt-1 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => speakEnglishText(msg.text, ttsRate)}
                        className="text-[11px] text-slate-500 hover:text-blue-600 inline-flex items-center gap-1 transition-colors"
                      >
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>朗读回复</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-slate-500">
                {activeRole.label}正在思考回复...
              </div>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div
            role="alert"
            data-testid="ai-chat-error"
            className="mx-5 mb-3 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-slate-200 bg-slate-50/50 rounded-b-xl flex items-end gap-3"
        >
          <textarea
            rows={2}
            aria-label="输入英语学习问题或对话内容"
            data-testid="ai-chat-input"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isSending}
            placeholder={
              activeRoleId === 'speaking_partner'
                ? 'Type in English to chat with your speaking partner... (Enter 发送，Shift+Enter 换行)'
                : '输入语法疑问、易混单词或句子翻译...（Enter 发送，Shift+Enter 换行）'
            }
            className="flex-1 resize-none border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:bg-slate-100"
          />
          <button
            type="submit"
            data-testid="ai-chat-send-btn"
            disabled={!inputText.trim() || isSending}
            className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl inline-flex items-center gap-1.5 transition-colors shrink-0 h-[44px]"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>发送</span>
          </button>
        </form>
      </section>
    </div>
  );
};
