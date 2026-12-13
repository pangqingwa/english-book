import React, { useEffect } from 'react';
import type { VocabProgressRecord, VocabularyWord } from '../types/learning';
import type { VocabPrintLayout, VocabPrintScope } from '../utils/vocabPrintCards';
import { VocabPrintStudio } from './VocabPrintStudio';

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

  if (!open) return null;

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
        <VocabPrintStudio
          variant="modal"
          vocabulary={vocabulary}
          filteredWords={filteredWords}
          vocabProgress={vocabProgress}
          showPhoneticUs={showPhoneticUs}
          initialLayout={initialLayout}
          initialScope={initialScope}
          initialLockSinglePage={false}
          onClose={onClose}
        />
      </div>
    </div>
  );
};
