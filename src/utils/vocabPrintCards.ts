import type { VocabProgressRecord, VocabularyWord } from '../types/learning';

export type VocabPrintScope = 'unfamiliar' | 'current_filter' | 'favorites' | 'hard';
export type VocabPrintLayout = 'pocket_cards' | 'fold_cards' | 'study_sheet';
export type VocabDictationMode = 'none' | 'hide_meaning' | 'hide_word';

export interface VocabPrintSelectionOptions {
  vocabulary: VocabularyWord[];
  filteredWords: VocabularyWord[];
  vocabProgress: Record<string, VocabProgressRecord>;
  scope: VocabPrintScope;
  maxCount: number;
}

export interface VocabPrintSelectionResult {
  words: VocabularyWord[];
  totalMatching: number;
  scopeLabel: string;
}

export interface PocketCardPngRenderOptions {
  layout: VocabPrintLayout;
  showPhoneticUs: boolean;
  showExample: boolean;
  dictationMode: VocabDictationMode;
  scopeLabel: string;
  pageNumber: number;
  totalPages: number;
}

export function getCardsPerPage(layout: VocabPrintLayout): number {
  if (layout === 'pocket_cards') return 8;
  if (layout === 'fold_cards') return 6;
  return 16;
}

export function getPrintScopeLabel(scope: VocabPrintScope): string {
  switch (scope) {
    case 'unfamiliar':
      return '智能生词本（薄弱/待巩固）';
    case 'current_filter':
      return '当前筛选词表';
    case 'favorites':
      return '已收藏单词';
    case 'hard':
      return '难词标记词表';
  }
}

function getWordPriorityScore(
  word: VocabularyWord,
  progress: Record<string, VocabProgressRecord>,
  now: number,
): number {
  const rec = progress[word.id];
  if (!rec) {
    // Unseen word: moderate priority
    return 40;
  }
  let score = 0;
  if (rec.isHardWord) score += 120;
  score += rec.wrongCount * 35;
  if (rec.nextReviewAt > 0 && rec.nextReviewAt <= now) score += 60;
  if (rec.isFavorite) score += 20;
  score += Math.max(0, 5 - rec.masteryLevel) * 12;
  return score;
}

export function selectWordsForPrint(
  options: VocabPrintSelectionOptions,
  now: number = Date.now(),
): VocabPrintSelectionResult {
  const { vocabulary, filteredWords, vocabProgress, scope, maxCount } = options;
  const safeLimit = Math.max(1, Math.min(200, Math.floor(maxCount)));

  let pool: VocabularyWord[] = [];
  if (scope === 'current_filter') {
    pool = [...filteredWords];
  } else if (scope === 'favorites') {
    pool = vocabulary.filter((w) => vocabProgress[w.id]?.isFavorite);
  } else if (scope === 'hard') {
    pool = vocabulary.filter((w) => vocabProgress[w.id]?.isHardWord);
  } else {
    // 'unfamiliar': prioritize words from filteredWords (or full vocabulary if filtered is empty)
    // that are not yet mastered (< level 4), marked hard, or have mistakes.
    const base = filteredWords.length > 0 ? filteredWords : vocabulary;
    const candidates = base.filter((w) => {
      const rec = vocabProgress[w.id];
      if (!rec) return true;
      return rec.masteryLevel < 4 || rec.wrongCount > 0 || rec.isHardWord;
    });
    pool = [...candidates].sort((a, b) => {
      const diff = getWordPriorityScore(b, vocabProgress, now) - getWordPriorityScore(a, vocabProgress, now);
      if (diff !== 0) return diff;
      return a.word.localeCompare(b.word);
    });
  }

  return {
    words: pool.slice(0, safeLimit),
    totalMatching: pool.length,
    scopeLabel: getPrintScopeLabel(scope),
  };
}

export function paginatePrintItems<T>(items: T[], perPage: number): T[][] {
  const size = Math.max(1, Math.floor(perPage));
  if (items.length === 0) return [];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

export function truncatePrintText(text: string, maxChars: number): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return [];

  const lines: string[] = [];
  let current = '';
  for (const char of clean) {
    const candidate = current + char;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = char === ' ' ? '' : char;
      if (lines.length >= maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  if (lines.length === maxLines && clean.length > lines.join('').length) {
    lines[maxLines - 1] = truncatePrintText(lines[maxLines - 1], Math.max(4, lines[maxLines - 1].length - 1));
  }
  return lines;
}

/**
 * Renders a crisp A4-proportioned (1240x1754) PNG sheet for offline phone viewing or printing.
 */
export function renderVocabPrintPageToPngDataUrl(
  pageWords: VocabularyWord[],
  vocabProgress: Record<string, VocabProgressRecord>,
  options: PocketCardPngRenderOptions,
): string | null {
  const canvas = document.createElement('canvas');
  const W = 1240;
  const H = 1754;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Crisp paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  const marginX = 56;
  const headerTop = 52;

  // Header bar
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 30px "Segoe UI", "PingFang SC", sans-serif';
  const titleText =
    options.layout === 'pocket_cards'
      ? '初中英语 · 便携式随身单词小卡片'
      : options.layout === 'fold_cards'
        ? '初中英语 · 对折双面记忆卡片'
        : '初中英语 · A4 生词记忆与默写清单';
  ctx.fillText(titleText, marginX, headerTop + 26);

  ctx.fillStyle = '#475569';
  ctx.font = '18px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(
    `${options.scopeLabel} · 第 ${options.pageNumber}/${options.totalPages} 页 · 本页 ${pageWords.length} 词 · 沿虚线裁切即可随身背诵`,
    marginX,
    headerTop + 60,
  );

  // Subtle divider
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(marginX, headerTop + 80);
  ctx.lineTo(W - marginX, headerTop + 80);
  ctx.stroke();

  const contentTop = headerTop + 104;
  const contentWidth = W - marginX * 2;
  const contentHeight = H - contentTop - 68;

  if (options.layout === 'study_sheet') {
    const rowCount = Math.max(16, pageWords.length);
    const rowH = Math.min(88, Math.floor(contentHeight / (rowCount + 1)));

    // Table header
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(marginX, contentTop, contentWidth, rowH);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(marginX, contentTop, contentWidth, rowH);

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 18px "Segoe UI", "PingFang SC", sans-serif';
    ctx.fillText('#', marginX + 16, contentTop + rowH * 0.62);
    ctx.fillText('单词 / 音标', marginX + 68, contentTop + rowH * 0.62);
    ctx.fillText('词性与中文释义', marginX + 430, contentTop + rowH * 0.62);
    ctx.fillText('复习打卡', marginX + contentWidth - 115, contentTop + rowH * 0.62);

    pageWords.forEach((word, idx) => {
      const y = contentTop + rowH * (idx + 1);
      if (idx % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(marginX, y, contentWidth, rowH);
      }
      ctx.strokeStyle = '#E2E8F0';
      ctx.strokeRect(marginX, y, contentWidth, rowH);

      const globalNo = (options.pageNumber - 1) * 16 + idx + 1;
      ctx.fillStyle = '#64748B';
      ctx.font = '16px monospace';
      ctx.fillText(String(globalNo).padStart(2, '0'), marginX + 16, y + rowH * 0.6);

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 22px "Segoe UI", sans-serif';
      const wordDisplay =
        options.dictationMode === 'hide_word' ? '________________' : truncatePrintText(word.word, 22);
      ctx.fillText(wordDisplay, marginX + 68, y + rowH * 0.48);

      ctx.fillStyle = '#64748B';
      ctx.font = '15px monospace';
      const ipaLine = options.showPhoneticUs && word.ipaUs ? `${word.ipa}  美${word.ipaUs}` : word.ipa;
      ctx.fillText(truncatePrintText(ipaLine || '', 30), marginX + 68, y + rowH * 0.82);

      ctx.fillStyle = '#1E293B';
      ctx.font = '19px "Segoe UI", "PingFang SC", sans-serif';
      const meaningDisplay =
        options.dictationMode === 'hide_meaning'
          ? `${word.pos} ______________________`
          : truncatePrintText(`${word.pos} ${word.meaningZh}`, 34);
      ctx.fillText(meaningDisplay, marginX + 430, y + rowH * 0.6);

      // 3 check boxes
      for (let b = 0; b < 3; b++) {
        ctx.strokeStyle = '#94A3B8';
        ctx.strokeRect(marginX + contentWidth - 110 + b * 28, y + rowH * 0.38, 18, 18);
      }
    });
  } else if (options.layout === 'fold_cards') {
    const rows = 6;
    const gapY = 20;
    const cardH = Math.floor((contentHeight - gapY * (rows - 1)) / rows);

    pageWords.forEach((word, idx) => {
      const y = contentTop + idx * (cardH + gapY);
      const midX = marginX + contentWidth / 2;

      // Outer dashed cut guide
      ctx.save();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(marginX, y, contentWidth, cardH);

      // Center fold line
      ctx.strokeStyle = '#3B82F6';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(midX, y + 10);
      ctx.lineTo(midX, y + cardH - 10);
      ctx.stroke();
      ctx.restore();

      // Left half: Word + IPA + Book tag
      ctx.fillStyle = '#2563EB';
      ctx.font = 'bold 14px "Segoe UI", sans-serif';
      ctx.fillText(`${word.bookId.toUpperCase()} · ${word.pos}`, marginX + 24, y + 34);

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 34px "Segoe UI", sans-serif';
      const wordStr = options.dictationMode === 'hide_word' ? '____________' : truncatePrintText(word.word, 22);
      ctx.fillText(wordStr, marginX + 24, y + 86);

      ctx.fillStyle = '#475569';
      ctx.font = '18px monospace';
      const ipaText = options.showPhoneticUs && word.ipaUs ? `${word.ipa}  美${word.ipaUs}` : word.ipa;
      ctx.fillText(truncatePrintText(ipaText || '—', 32), marginX + 24, y + 124);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '14px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillText('正面（沿蓝虚线对折）', marginX + 24, y + cardH - 22);

      // Right half: Meaning + Example
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 23px "Segoe UI", "PingFang SC", sans-serif';
      const meaningStr =
        options.dictationMode === 'hide_meaning'
          ? '释义：________________________'
          : truncatePrintText(`${word.pos} ${word.meaningZh}`, 26);
      ctx.fillText(meaningStr, midX + 24, y + 52);

      if (options.showExample && word.exampleEn) {
        ctx.fillStyle = '#334155';
        ctx.font = '16px "Segoe UI", sans-serif';
        const exLines = wrapCanvasText(ctx, word.exampleEn, contentWidth / 2 - 48, 2);
        exLines.forEach((line, lIdx) => {
          ctx.fillText(line, midX + 24, y + 92 + lIdx * 24);
        });
      }

      ctx.fillStyle = '#64748B';
      ctx.font = '14px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillText('复习打卡：□  □  □', midX + 24, y + cardH - 22);
    });
  } else {
    // 'pocket_cards': 2 columns x 4 rows
    const cols = 2;
    const rows = 4;
    const gapX = 24;
    const gapY = 24;
    const cardW = Math.floor((contentWidth - gapX) / cols);
    const cardH = Math.floor((contentHeight - gapY * (rows - 1)) / rows);

    pageWords.forEach((word, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = marginX + col * (cardW + gapX);
      const y = contentTop + row * (cardH + gapY);
      const rec = vocabProgress[word.id];

      // Cut-line card border
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(x, y, cardW, cardH);
      ctx.restore();

      // Top metadata row
      const globalNo = (options.pageNumber - 1) * 8 + idx + 1;
      ctx.fillStyle = '#EFF6FF';
      ctx.fillRect(x + 20, y + 20, 74, 28);
      ctx.fillStyle = '#1D4ED8';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(`#${String(globalNo).padStart(2, '0')} ${word.bookId.toUpperCase()}`, x + 28, y + 40);

      if (rec?.isHardWord || (rec?.wrongCount ?? 0) > 0) {
        ctx.fillStyle = '#FEF2F2';
        ctx.fillRect(x + cardW - 114, y + 20, 94, 28);
        ctx.fillStyle = '#BE123C';
        ctx.font = 'bold 14px "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillText(rec?.isHardWord ? '重点难词' : `错 ${rec?.wrongCount} 次`, x + cardW - 102, y + 40);
      }

      // Word
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 34px "Segoe UI", sans-serif';
      const wordStr = options.dictationMode === 'hide_word' ? '_____________' : truncatePrintText(word.word, 20);
      ctx.fillText(wordStr, x + 24, y + 100);

      // IPA
      ctx.fillStyle = '#64748B';
      ctx.font = '18px monospace';
      const ipaText = options.showPhoneticUs && word.ipaUs ? `${word.ipa}  美${word.ipaUs}` : word.ipa;
      ctx.fillText(truncatePrintText(ipaText || '—', 30), x + 24, y + 134);

      // Divider inside card
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 24, y + 154);
      ctx.lineTo(x + cardW - 24, y + 154);
      ctx.stroke();

      // POS + Chinese Meaning
      ctx.fillStyle = '#1E293B';
      ctx.font = 'bold 22px "Segoe UI", "PingFang SC", sans-serif';
      const meaningText =
        options.dictationMode === 'hide_meaning'
          ? `${word.pos}  ________________________`
          : `${word.pos}  ${word.meaningZh}`;
      const meaningLines = wrapCanvasText(ctx, meaningText, cardW - 48, 2);
      meaningLines.forEach((line, lIdx) => {
        ctx.fillText(line, x + 24, y + 190 + lIdx * 30);
      });

      // Example sentence
      if (options.showExample && word.exampleEn) {
        ctx.fillStyle = '#475569';
        ctx.font = '16px "Segoe UI", sans-serif';
        const exLines = wrapCanvasText(ctx, word.exampleEn, cardW - 48, 2);
        exLines.forEach((line, lIdx) => {
          ctx.fillText(line, x + 24, y + 258 + lIdx * 22);
        });
      }

      // Bottom review boxes
      ctx.fillStyle = '#64748B';
      ctx.font = '14px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillText('记住打卡：', x + 24, y + cardH - 22);
      for (let b = 0; b < 3; b++) {
        ctx.strokeStyle = '#94A3B8';
        ctx.strokeRect(x + 106 + b * 28, y + cardH - 36, 18, 18);
      }
      ctx.fillStyle = '#94A3B8';
      ctx.font = '13px "Segoe UI", sans-serif';
      ctx.fillText(truncatePrintText(word.unitLabel ?? word.topic, 18), x + cardW - 180, y + cardH - 22);
    });
  }

  // Footer
  ctx.fillStyle = '#94A3B8';
  ctx.font = '14px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(
    `English Master Builder · 离线随身背诵卡 (${new Date().toISOString().slice(0, 10)})`,
    marginX,
    H - 28,
  );

  return canvas.toDataURL('image/png');
}
