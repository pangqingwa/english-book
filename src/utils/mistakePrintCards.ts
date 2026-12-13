import type { MistakeRecord, QuizQuestion } from '../types/learning';

export type MistakePrintScope = 'current_filter' | 'active_only' | 'favorites' | 'all_effective';
export type MistakePrintLayout = 'correction_cards' | 'mistake_sheet';
export type MistakeAnswerDisplay = 'practice_blank' | 'with_answers';

export interface MistakePrintSelectionOptions {
  filteredMistakes: MistakeRecord[];
  allEffectiveMistakes: MistakeRecord[];
  scope: MistakePrintScope;
  maxCount: number;
}

export interface MistakePrintSelectionResult {
  mistakes: MistakeRecord[];
  totalMatching: number;
  scopeLabel: string;
}

export interface MistakePrintPngOptions {
  layout: MistakePrintLayout;
  answerDisplay: MistakeAnswerDisplay;
  showOptions: boolean;
  scopeLabel: string;
  pageNumber: number;
  totalPages: number;
}

export function getMistakeCardsPerPage(layout: MistakePrintLayout): number {
  return layout === 'correction_cards' ? 6 : 8;
}

export function getMistakePrintScopeLabel(scope: MistakePrintScope): string {
  switch (scope) {
    case 'current_filter':
      return '当前筛选错题';
    case 'active_only':
      return '全部待订正错题';
    case 'favorites':
      return '收藏重点错题';
    case 'all_effective':
      return '全部错题记录';
  }
}

export function selectMistakesForPrint(
  options: MistakePrintSelectionOptions,
): MistakePrintSelectionResult {
  const { filteredMistakes, allEffectiveMistakes, scope, maxCount } = options;
  const safeLimit = Math.max(1, Math.min(100, Math.floor(maxCount)));

  let pool: MistakeRecord[];
  if (scope === 'current_filter') {
    pool = [...filteredMistakes];
  } else if (scope === 'active_only') {
    pool = allEffectiveMistakes.filter((m) => !m.mastered);
  } else if (scope === 'favorites') {
    pool = allEffectiveMistakes.filter((m) => m.isFavorite);
  } else {
    pool = [...allEffectiveMistakes];
  }

  return {
    mistakes: pool.slice(0, safeLimit),
    totalMatching: pool.length,
    scopeLabel: getMistakePrintScopeLabel(scope),
  };
}

export function paginateMistakeItems<T>(items: T[], perPage: number): T[][] {
  const size = Math.max(1, Math.floor(perPage));
  if (items.length === 0) return [];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

export function truncateMistakeText(text: string, maxChars: number): string {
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
  for (const ch of clean) {
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch === ' ' ? '' : ch;
      if (lines.length >= maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  if (lines.length === maxLines && clean.length > lines.join('').length) {
    lines[maxLines - 1] = truncateMistakeText(
      lines[maxLines - 1],
      Math.max(4, lines[maxLines - 1].length - 1),
    );
  }
  return lines;
}

export function renderMistakePrintPageToPngDataUrl(
  pageMistakes: MistakeRecord[],
  questionsById: Map<string, QuizQuestion>,
  options: MistakePrintPngOptions,
): string | null {
  const canvas = document.createElement('canvas');
  const W = 1240;
  const H = 1754;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  const marginX = 56;
  const headerTop = 52;

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 30px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(
    options.layout === 'correction_cards'
      ? '初中英语 · 便携式错题纠错重练小卡片'
      : '初中英语 · A4 错题重练与订正清单',
    marginX,
    headerTop + 26,
  );

  ctx.fillStyle = '#475569';
  ctx.font = '18px "Segoe UI", "PingFang SC", sans-serif';
  const modeLabel =
    options.answerDisplay === 'practice_blank' ? '纸质重练版（已隐藏答案）' : '复盘精读版（含答案解析）';
  ctx.fillText(
    `${options.scopeLabel} · ${modeLabel} · 第 ${options.pageNumber}/${options.totalPages} 页 · 共 ${pageMistakes.length} 题`,
    marginX,
    headerTop + 60,
  );

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(marginX, headerTop + 80);
  ctx.lineTo(W - marginX, headerTop + 80);
  ctx.stroke();

  const contentTop = headerTop + 104;
  const contentWidth = W - marginX * 2;
  const contentHeight = H - contentTop - 68;

  if (options.layout === 'correction_cards') {
    const cols = 2;
    const rows = 3;
    const gapX = 24;
    const gapY = 24;
    const cardW = Math.floor((contentWidth - gapX) / cols);
    const cardH = Math.floor((contentHeight - gapY * (rows - 1)) / rows);

    pageMistakes.forEach((m, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = marginX + col * (cardW + gapX);
      const y = contentTop + row * (cardH + gapY);
      const linkedQ = questionsById.get(m.questionId);
      const globalNo = (options.pageNumber - 1) * 6 + idx + 1;

      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(x, y, cardW, cardH);
      ctx.restore();

      // Badge header
      ctx.fillStyle = '#EEF2FF';
      ctx.fillRect(x + 20, y + 20, 128, 28);
      ctx.fillStyle = '#3730A3';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(`#${String(globalNo).padStart(2, '0')} · 错 ${m.wrongCount} 次`, x + 28, y + 40);

      ctx.fillStyle = '#475569';
      ctx.font = 'bold 14px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillText(truncateMistakeText(m.knowledgeLabel, 24), x + 162, y + 40);

      // Prompt
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 18px "Segoe UI", sans-serif';
      const promptLines = wrapCanvasText(ctx, m.prompt, cardW - 44, 4);
      promptLines.forEach((line, lIdx) => {
        ctx.fillText(line, x + 22, y + 84 + lIdx * 26);
      });

      let nextY = y + 84 + Math.max(1, promptLines.length) * 26 + 12;

      if (options.showOptions && linkedQ?.options && linkedQ.options.length > 0) {
        ctx.fillStyle = '#334155';
        ctx.font = '15px "Segoe UI", sans-serif';
        const optSummary = linkedQ.options.slice(0, 4).join('   ');
        const optLines = wrapCanvasText(ctx, optSummary, cardW - 44, 2);
        optLines.forEach((line, lIdx) => {
          ctx.fillText(line, x + 22, nextY + lIdx * 22);
        });
        nextY += optLines.length * 22 + 12;
      }

      // Bottom area: either practice blank or answer/explanation
      const bottomTop = y + cardH - 134;
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 22, bottomTop);
      ctx.lineTo(x + cardW - 22, bottomTop);
      ctx.stroke();

      if (options.answerDisplay === 'practice_blank') {
        ctx.fillStyle = '#475569';
        ctx.font = '15px "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillText('重练订正作答：____________________________________', x + 22, bottomTop + 34);
        ctx.fillText('错因反思记录：____________________________________', x + 22, bottomTop + 70);
      } else {
        ctx.fillStyle = '#047857';
        ctx.font = 'bold 16px "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillText(
          `正确答案：${truncateMistakeText(m.correctAnswer, 28)}（原错答：${truncateMistakeText(m.lastUserAnswer, 18)}）`,
          x + 22,
          bottomTop + 28,
        );
        ctx.fillStyle = '#475569';
        ctx.font = '14px "Segoe UI", "PingFang SC", sans-serif';
        const expLines = wrapCanvasText(ctx, `解析：${m.explanationZh}`, cardW - 44, 2);
        expLines.forEach((line, lIdx) => {
          ctx.fillText(line, x + 22, bottomTop + 58 + lIdx * 21);
        });
      }

      ctx.fillStyle = '#94A3B8';
      ctx.font = '13px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillText('重练打卡：□ 已攻克   □ 仍模糊', x + 22, y + cardH - 18);
    });
  } else {
    const rows = Math.max(8, pageMistakes.length);
    const rowH = Math.floor(contentHeight / rows);

    pageMistakes.forEach((m, idx) => {
      const y = contentTop + idx * rowH;
      const globalNo = (options.pageNumber - 1) * 8 + idx + 1;

      if (idx % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(marginX, y, contentWidth, rowH - 8);
      }
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(marginX, y, contentWidth, rowH - 8);

      ctx.fillStyle = '#1D4ED8';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(`#${String(globalNo).padStart(2, '0')}`, marginX + 18, y + 32);

      ctx.fillStyle = '#475569';
      ctx.font = 'bold 15px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillText(
        `${truncateMistakeText(m.knowledgeLabel, 38)} · 错 ${m.wrongCount} 次`,
        marginX + 76,
        y + 32,
      );

      ctx.fillStyle = '#0F172A';
      ctx.font = '17px "Segoe UI", sans-serif';
      const promptLines = wrapCanvasText(ctx, m.prompt, contentWidth - 44, 2);
      promptLines.forEach((line, lIdx) => {
        ctx.fillText(line, marginX + 20, y + 66 + lIdx * 25);
      });

      if (options.answerDisplay === 'practice_blank') {
        ctx.fillStyle = '#64748B';
        ctx.font = '15px "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillText(
          '纸质重练答案：__________________________    订正结果：□ 对  □ 错',
          marginX + 20,
          y + rowH - 28,
        );
      } else {
        ctx.fillStyle = '#047857';
        ctx.font = 'bold 15px "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillText(
          `正解：${truncateMistakeText(m.correctAnswer, 26)}   原误选：${truncateMistakeText(m.lastUserAnswer, 20)}`,
          marginX + 20,
          y + rowH - 46,
        );
        ctx.fillStyle = '#475569';
        ctx.font = '14px "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillText(truncateMistakeText(`解析：${m.explanationZh}`, 68), marginX + 20, y + rowH - 22);
      }
    });
  }

  ctx.fillStyle = '#94A3B8';
  ctx.font = '14px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(
    `English Master Builder · 错题纠错重练卡片 (${new Date().toISOString().slice(0, 10)})`,
    marginX,
    H - 28,
  );

  return canvas.toDataURL('image/png');
}
