import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookMarked, Check, Plus, Volume2, X } from 'lucide-react';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import { lookupWordInVocabulary } from '../utils/speechAnalysis';
import { speakEnglishText } from '../utils/audioSpeech';
import { calculateWordPopoverPosition } from '../utils/popoverPosition';

interface InteractiveWordTextProps {
  text: string;
  vocabulary: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  ttsRate: number;
  onAddWordToVocab: (word: VocabularyWord) => void;
  onSentenceSelect?: () => void;
  className?: string;
}

interface PopoverState {
  clickedToken: string;
  matchedWord: VocabularyWord | null;
  top: number;
  left: number;
  arrowLeft: number;
}

const POPOVER_WIDTH = 288; // w-72 = 18rem = 288px

export const InteractiveWordText: React.FC<InteractiveWordTextProps> = ({
  text,
  vocabulary,
  vocabProgress,
  ttsRate,
  onAddWordToVocab,
  onSentenceSelect,
  className = '',
}) => {
  const anchorElRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const updatePopoverCoordinates = useCallback(() => {
    const anchorEl = anchorElRef.current;
    if (!anchorEl) return;

    const rect = anchorEl.getBoundingClientRect();
    const scrollX = window.scrollX || window.pageXOffset || document.documentElement.scrollLeft || 0;
    const scrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1024;

    const coords = calculateWordPopoverPosition(
      rect,
      { scrollX, scrollY, viewportWidth },
      POPOVER_WIDTH,
      8,
      12,
    );

    setPopover((prev) =>
      prev
        ? {
            ...prev,
            top: coords.top,
            left: coords.left,
            arrowLeft: coords.arrowLeft,
          }
        : null,
    );
  }, []);

  useEffect(() => {
    if (!popover) return;

    const handleOutsideClick = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      const insidePopover = popoverRef.current?.contains(target) ?? false;
      const insideAnchor = anchorElRef.current?.contains(target) ?? false;
      if (!insidePopover && !insideAnchor) {
        anchorElRef.current = null;
        setPopover(null);
      }
    };

    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        anchorElRef.current = null;
        setPopover(null);
      }
    };

    const handleReposition = () => {
      updatePopoverCoordinates();
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [Boolean(popover), updatePopoverCoordinates]);

  // Split text into English word tokens vs non-word delimiters/punctuation
  const tokens = text.split(/([A-Za-z]+(?:['’-][A-Za-z]+)*)/g);

  const handleWordClick = (ev: React.MouseEvent<HTMLButtonElement>, token: string) => {
    onSentenceSelect?.();
    ev.stopPropagation();
    const clean = token.replace(/^['’-]+|['’-]+$/g, '');
    if (clean.length < 2) return;

    const buttonEl = ev.currentTarget;
    anchorElRef.current = buttonEl;

    const matched = lookupWordInVocabulary(clean, vocabulary);
    const rect = buttonEl.getBoundingClientRect();
    const scrollX = window.scrollX || window.pageXOffset || document.documentElement.scrollLeft || 0;
    const scrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1024;

    const coords = calculateWordPopoverPosition(
      rect,
      { scrollX, scrollY, viewportWidth },
      POPOVER_WIDTH,
      8,
      12,
    );

    setJustAddedId(null);
    setPopover({
      clickedToken: clean,
      matchedWord: matched,
      top: coords.top,
      left: coords.left,
      arrowLeft: coords.arrowLeft,
    });
  };

  const handleAdd = (word: VocabularyWord) => {
    onAddWordToVocab(word);
    setJustAddedId(word.id);
  };

  const handleAddCustomWord = (rawWord: string) => {
    const clean = rawWord.trim();
    if (!clean) return;
    const customEntry: VocabularyWord = {
      id: `custom-${clean.toLowerCase()}`,
      word: clean,
      ipa: '/—/',
      pos: '生词收藏',
      meaningZh: '阅读/听力即时摘录生词（待巩固）',
      bookId: '7a',
      unitId: 'custom-reading',
      topic: '阅读听力生词摘录',
      exampleEn: text.slice(0, 140),
      exampleZh: '摘录自原文例句',
      source: '系统原创',
    };
    onAddWordToVocab(customEntry);
    setJustAddedId(customEntry.id);
  };

  const activeWordId =
    popover?.matchedWord?.id ?? (popover ? `custom-${popover.clickedToken.toLowerCase()}` : null);
  const alreadyInProgress = Boolean(
    activeWordId && (vocabProgress[activeWordId] || justAddedId === activeWordId),
  );

  const popoverNode =
    popover && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="单词快捷词典卡片"
            data-testid="word-mini-popover"
            style={{ top: popover.top, left: popover.left }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute z-50 w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-3.5 text-left"
          >
            {/* Upward arrow pointing directly at the clicked word */}
            <span
              aria-hidden="true"
              style={{ left: popover.arrowLeft - 6 }}
              className="absolute -top-1.5 w-3 h-3 bg-white border-l border-t border-slate-200 rotate-45"
            />

            <div className="relative flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-base font-bold text-slate-900">
                    {popover.matchedWord ? popover.matchedWord.word : popover.clickedToken}
                  </span>
                  {popover.matchedWord?.pos && (
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {popover.matchedWord.pos}
                    </span>
                  )}
                </div>
                <div className="text-xs font-mono text-blue-700 mt-0.5">
                  {popover.matchedWord?.ipa || '点击右侧喇叭收听发音'}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    speakEnglishText(popover.matchedWord?.word || popover.clickedToken, ttsRate)
                  }
                  aria-label="朗读该单词"
                  className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    anchorElRef.current = null;
                    setPopover(null);
                  }}
                  aria-label="关闭查词卡片"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-2.5 pt-2.5 border-t border-slate-100 text-xs text-slate-700 leading-relaxed">
              {popover.matchedWord ? (
                <>
                  <div className="font-medium text-slate-900">{popover.matchedWord.meaningZh}</div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    出处：{popover.matchedWord.bookId.toUpperCase()} ·{' '}
                    {popover.matchedWord.unitLabel || popover.matchedWord.topic}
                  </div>
                </>
              ) : (
                <div className="text-slate-600">
                  该词为课外拓展词汇（未在教材基础词库中直接收录），可先听读并一键加入生词本复习。
                </div>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              {alreadyInProgress ? (
                <div
                  data-testid="word-mini-added-badge"
                  className="w-full py-1.5 px-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>已加入词汇复习库</span>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="word-mini-add-btn"
                  onClick={() =>
                    popover.matchedWord
                      ? handleAdd(popover.matchedWord)
                      : handleAddCustomWord(popover.clickedToken)
                  }
                  className="w-full py-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>一键加入词汇复习库</span>
                </button>
              )}
            </div>

            <div className="mt-2 flex items-center gap-1 text-[10px] text-slate-400">
              <BookMarked className="w-3 h-3" />
              <span>加入后将自动同步至间隔重复与每日词汇挑战</span>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <span className={`inline ${className}`}>
      {tokens.map((part, idx) => {
        const isWord = /^[A-Za-z]+(?:['’-][A-Za-z]+)*$/.test(part);
        if (!isWord) {
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        }
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => handleWordClick(e, part)}
            data-word-token={part.toLowerCase()}
            className="inline px-0.5 -mx-0.5 rounded hover:bg-blue-100 hover:text-blue-800 focus:outline-none focus:bg-blue-100 transition-colors cursor-pointer text-left font-inherit"
            title="点击查词并一键加入复习库"
          >
            {part}
          </button>
        );
      })}
      {popoverNode}
    </span>
  );
};
