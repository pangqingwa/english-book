export type Zhongkao150PartId = 'basic' | 'intermediate' | 'sprint' | 'exam';
export type Zhongkao150Slot = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type Zhongkao150PassageType = 'cloze' | 'reading' | 'task_reading' | 'short_fill';
export type Zhongkao150TaskSubtype = 'sentence_restore' | 'open_qa' | 'table_fill' | 'mixed';
export type Zhongkao150FillSubtype = 'word_bank' | 'grammar_fill' | 'first_letter';

export interface Zhongkao150Option {
  key: string;
  text: string;
}

export interface Zhongkao150Question {
  number: number;
  stem: string;
  statements?: string[];
  options: Zhongkao150Option[];
  answerMode: 'choice' | 'text';
  blankHint?: string;
}

export interface Zhongkao150ContentBlock {
  kind: 'paragraph' | 'table';
  text?: string;
  headers?: string[];
  rows?: string[][];
}

export interface Zhongkao150VocabItem {
  term: string;
  phonetic?: string;
  detail: string;
}

export interface Zhongkao150SentenceNote {
  original: string;
  translation?: string;
  analysis?: string;
}

export interface Zhongkao150Passage {
  id: string;
  testNumber: number;
  slot: Zhongkao150Slot;
  type: Zhongkao150PassageType;
  typeLabel: string;
  partId: Zhongkao150PartId;
  partLabel: string;
  topicZh: string;
  questionSkillTags: string[];
  themeCategory: string;
  genre: string;
  wordCount: number;
  difficultyStars: number;
  suggestedMinutes: number;
  answerPageRef: string;
  examOrigin?: string;
  instructionZh?: string;
  wordBank?: string[];
  paragraphs: string[];
  blocks: Zhongkao150ContentBlock[];
  sharedOptions?: Zhongkao150Option[];
  taskSubtype?: Zhongkao150TaskSubtype;
  fillSubtype?: Zhongkao150FillSubtype;
  questions: Zhongkao150Question[];
  vocabNotes: Zhongkao150VocabItem[];
  sentenceNotes: Zhongkao150SentenceNote[];
}

export interface Zhongkao150TestSet {
  testNumber: number;
  label: string;
  partId: Zhongkao150PartId;
  partLabel: string;
  passages: Zhongkao150Passage[];
}

export interface Zhongkao150Dataset {
  title: string;
  subtitle: string;
  sourceFileUrl: string;
  tests: Zhongkao150TestSet[];
  passages: Zhongkao150Passage[];
  stats: {
    totalTests: number;
    totalPassages: number;
    byType: Record<Zhongkao150PassageType, number>;
    byPart: Record<Zhongkao150PartId, number>;
  };
}

export const ZHONGKAO_150_ASSET_URL =
  '/assets/aistudio/2027____________150______b3268b13.md';

const PASSAGE_TYPE_LABELS: Record<Zhongkao150PassageType, string> = {
  cloze: '完形填空',
  reading: '阅读理解',
  task_reading: '任务型阅读',
  short_fill: '短文填空',
};

const PART_LABELS: Record<Zhongkao150PartId, string> = {
  basic: '第一部分 基础训练',
  intermediate: '第二部分 提升训练',
  sprint: '第三部分 冲刺训练',
  exam: '第四部分 实战考场',
};

interface TocEntry {
  topicZh: string;
  skillTags: string[];
}

function normalizeCircledLetter(ch: string): string {
  const map: Record<string, string> = {
    'Ⓐ': 'A',
    'Ⓑ': 'B',
    'Ⓒ': 'C',
    'Ⓓ': 'D',
    'Ⓔ': 'E',
    'Ⓕ': 'F',
  };
  return map[ch] ?? ch;
}

function cleanInlineMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<!\w)\*([^*\n]+)\*(?!\w)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\([_*[\]()])/g, '$1')
    .trim();
}

function detectPartFromHeading(line: string): Zhongkao150PartId | null {
  if (/第一部分/.test(line)) return 'basic';
  if (/第二部分/.test(line)) return 'intermediate';
  if (/第三部分/.test(line)) return 'sprint';
  if (/第四部分/.test(line)) return 'exam';
  return null;
}

function inferPartByTestNumber(testNumber: number): Zhongkao150PartId {
  if (testNumber <= 5) return 'basic';
  if (testNumber <= 15) return 'intermediate';
  if (testNumber <= 20) return 'sprint';
  return 'exam';
}

function parseTocEntries(lines: string[], bodyStartIndex: number): Map<string, TocEntry> {
  const tocMap = new Map<string, TocEntry>();
  const tocStart = lines.findIndex((l) => /CONTENTS|目录/.test(l));
  if (tocStart === -1 || tocStart >= bodyStartIndex) return tocMap;

  let curTest = 0;
  for (let i = tocStart; i < bodyStartIndex; i++) {
    const trimmed = lines[i].trim();
    const mTest = trimmed.match(/^##\s*TEST\s+(\d+)/i);
    if (mTest) {
      curTest = parseInt(mTest[1], 10);
      continue;
    }
    if (!curTest || !trimmed.startsWith('|')) continue;
    const cols = trimmed
      .split('|')
      .map((c) => c.trim())
      .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
    if (cols.length < 3) continue;
    const itemCol = cols[0];
    const topicCol = cols[2];
    if (/^项目$|^---/.test(itemCol) || /词句积累/.test(itemCol)) continue;

    const mSlot = itemCol.match(/^([A-FⒶ-Ⓕ])\s*(?:完形填空|阅读理解|任务型阅读|短文填空)/);
    if (!mSlot) continue;
    const slot = normalizeCircledLetter(mSlot[1]) as Zhongkao150Slot;

    const skillTags: string[] = [];
    const parenMatch = itemCol.match(/[（(]([^）)]+)[）)]/);
    if (parenMatch) {
      for (const tag of parenMatch[1].split(/[；;、,，]/)) {
        const t = tag.trim();
        if (t) skillTags.push(t);
      }
    }

    const topicZh = cleanInlineMarkdown(topicCol).replace(/\s+/g, ' ').trim();
    if (topicZh) {
      tocMap.set(`${curTest}-${slot}`, { topicZh, skillTags });
    }
  }
  return tocMap;
}

function classifyPassageHeading(
  heading: string,
  assignedReadingCount: number,
): { slot: Zhongkao150Slot; type: Zhongkao150PassageType } | null {
  const m = heading.match(
    /^###\s*(?:([A-ZQⒶ-Ⓕ])[\s　]+)?(完形填空|阅读理解|任务型阅读|短文填空)/,
  );
  if (!m) return null;
  const rawType = m[2];
  if (rawType === '完形填空') return { slot: 'A', type: 'cloze' };
  if (rawType === '任务型阅读') return { slot: 'E', type: 'task_reading' };
  if (rawType === '短文填空') return { slot: 'F', type: 'short_fill' };

  // 阅读理解: assign B / C / D sequentially regardless of OCR typos like "Q" or missing letter
  const readingSlots: Zhongkao150Slot[] = ['B', 'C', 'D'];
  const slot = readingSlots[Math.min(assignedReadingCount, 2)];
  return { slot, type: 'reading' };
}

function classifyVocabHeading(
  heading: string,
  prevSlot: Zhongkao150Slot | null,
): Zhongkao150Slot | null {
  const m = heading.match(
    /^###\s*(?:([A-ZQⒶ-Ⓕ])[\s　]+)?(完形填空|阅读理解|任务型阅读|短文填空)/,
  );
  if (!m) return null;
  const rawLetter = m[1] ? normalizeCircledLetter(m[1]) : '';
  const rawType = m[2];
  if (rawType === '完形填空') return 'A';
  if (rawType === '任务型阅读') return 'E';
  if (rawType === '短文填空') return 'F';
  if (rawLetter === 'B' || rawLetter === 'C' || rawLetter === 'D') {
    return rawLetter;
  }
  if (rawLetter === 'Q') return 'C';
  if (prevSlot === 'A') return 'B';
  if (prevSlot === 'B') return 'C';
  if (prevSlot === 'C') return 'D';
  return 'B';
}

function parseMetaLine(line: string): {
  themeCategory: string;
  genre: string;
  wordCount: number;
  difficultyStars: number;
  suggestedMinutes: number;
  answerPageRef: string;
} {
  const clean = line.replace(/^>\s*/, '').trim();
  const segments = clean.split(/[｜|]/).map((s) => s.trim());
  let themeCategory = '中考综合';
  let genre = '阅读语篇';
  let wordCount = 0;
  let difficultyStars = 3;
  let suggestedMinutes = 7;
  let answerPageRef = '';

  for (const seg of segments) {
    if (/主题范畴[:：]/.test(seg)) {
      themeCategory = seg.replace(/^.*主题范畴[:：]\s*/, '').trim();
    } else if (/语篇类型[:：]/.test(seg)) {
      genre = seg.replace(/^.*语篇类型[:：]\s*/, '').trim();
    } else if (/词数[:：]/.test(seg)) {
      const n = seg.match(/(\d+)/);
      if (n) wordCount = parseInt(n[1], 10);
    } else if (/难度[:：]/.test(seg)) {
      const stars = (seg.match(/★/g) ?? []).length;
      if (stars > 0) difficultyStars = Math.min(5, stars);
    } else if (/建议用时[:：]/.test(seg)) {
      const n = seg.match(/(\d+)/);
      if (n) suggestedMinutes = parseInt(n[1], 10);
    } else if (/参考答案[:：]/.test(seg)) {
      answerPageRef = seg.replace(/^.*参考答案[:：]\s*/, '').trim();
    }
  }

  return {
    themeCategory,
    genre,
    wordCount,
    difficultyStars,
    suggestedMinutes,
    answerPageRef,
  };
}

function splitOptionsFromString(raw: string): Zhongkao150Option[] {
  const text = raw.replace(/\r/g, '').trim();
  if (!text) return [];

  // Match option labels A. / B. / C. / D. / E. / F. / G. at start or after 2+ spaces / full-width space / tab / newline
  const markerRegex = /(?:^|(?<=[\s\u3000\t]{2,})|(?<=\u3000)|(?<=\n))\s*([A-G])[\.．、]\s*/g;
  const matches: Array<{ key: string; start: number; contentStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(text)) !== null) {
    matches.push({
      key: m[1],
      start: m.index,
      contentStart: m.index + m[0].length,
    });
  }

  // Fallback if options were separated by a single space (e.g. "A. yes B. no C. maybe D. never")
  if (matches.length <= 1 && /^A[\.．、]\s*/.test(text)) {
    const fallbackMatches: Array<{ key: string; start: number; contentStart: number }> = [];
    const looseRegex = /(?:^|\s+)([A-G])[\.．、]\s+/g;
    let prevCharCode = 64;
    let lm: RegExpExecArray | null;
    while ((lm = looseRegex.exec(text)) !== null) {
      const code = lm[1].charCodeAt(0);
      if (code === prevCharCode + 1) {
        fallbackMatches.push({
          key: lm[1],
          start: lm.index,
          contentStart: lm.index + lm[0].length,
        });
        prevCharCode = code;
      }
    }
    if (fallbackMatches.length >= 2) {
      return fallbackMatches.map((item, idx) => {
        const end =
          idx + 1 < fallbackMatches.length ? fallbackMatches[idx + 1].start : text.length;
        return {
          key: item.key,
          text: cleanInlineMarkdown(text.slice(item.contentStart, end)).trim(),
        };
      });
    }
  }

  if (matches.length === 0) return [];

  // Keep only strictly increasing A -> B -> C... sequences so stray "A." inside prose doesn't break things
  const filtered: typeof matches = [];
  for (const item of matches) {
    const code = item.key.charCodeAt(0);
    if (filtered.length === 0) {
      if (item.key === 'A' || code >= 65) filtered.push(item);
    } else {
      const lastCode = filtered[filtered.length - 1].key.charCodeAt(0);
      if (code > lastCode) {
        filtered.push(item);
      }
    }
  }

  return filtered
    .map((item, idx) => {
      const end = idx + 1 < filtered.length ? filtered[idx + 1].start : text.length;
      return {
        key: item.key,
        text: cleanInlineMarkdown(text.slice(item.contentStart, end)).trim(),
      };
    })
    .filter((opt) => opt.text.length > 0);
}

function isStandaloneNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^<!--.*-->$/.test(t)) return true;
  if (/^---+$/.test(t)) return true;
  if (/^\[图表[:：].*\]$/.test(t)) return true;
  if (/^\[接上页\]$/.test(t)) return true;
  if (/^#\s*第[一二三四]部分/.test(t)) return true;
  return false;
}

function isInstructionLine(line: string): boolean {
  const t = cleanInlineMarkdown(line);
  return /^(阅读下面短文|根据短文内容|请阅读下面|阅读短文|用方框中所给|从方框中|在空白处填入|回答下列问题|完成下面|阅读以下)/.test(
    t,
  );
}

function isWordBankLine(line: string): boolean {
  const t = cleanInlineMarkdown(line);
  if (!t || t.length > 220) return false;
  // Comma-separated English words (e.g. "along, tired, life, dangerous, realize, ...")
  const commaParts = t.split(/[,，、\u3000]+/).map((p) => p.trim()).filter(Boolean);
  if (
    commaParts.length >= 6 &&
    commaParts.length <= 15 &&
    commaParts.every((p) => /^[a-zA-Z'-]+(?:\s+[a-zA-Z'-]+){0,2}$/.test(p))
  ) {
    return true;
  }
  // Space/tab separated single English words (at least 6 words, no sentence punctuation)
  if (!/[.?!。？！]/.test(t)) {
    const spaceParts = t.split(/[\s\u3000\t]+/).filter(Boolean);
    if (
      spaceParts.length >= 8 &&
      spaceParts.length <= 15 &&
      spaceParts.every((p) => /^[a-zA-Z'-]+$/.test(p))
    ) {
      return true;
    }
  }
  return false;
}

function parseWordBankFromTable(table: { headers: string[]; rows: string[][] }): string[] | null {
  const cells = [...table.headers, ...table.rows.flat()]
    .map((c) => cleanInlineMarkdown(c))
    .filter(Boolean);
  if (
    cells.length >= 6 &&
    cells.length <= 15 &&
    cells.every((c) => /^[a-zA-Z'-]+(?:\s+[a-zA-Z'-]+){0,2}$/.test(c))
  ) {
    return cells;
  }
  return null;
}

function parseContentBlocks(lines: string[]): {
  blocks: Zhongkao150ContentBlock[];
  paragraphs: string[];
} {
  const blocks: Zhongkao150ContentBlock[] = [];
  const paragraphs: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (isStandaloneNoiseLine(trimmed)) {
      i++;
      continue;
    }

    // Markdown table block
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      if (tableLines.length >= 2) {
        const parseRow = (rowLine: string) =>
          rowLine
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((cell) => cleanInlineMarkdown(cell).replace(/<br\s*\/?>/gi, ' / ').trim());

        const headers = parseRow(tableLines[0]);
        const rows: string[][] = [];
        for (let r = 1; r < tableLines.length; r++) {
          if (/^\|[\s:|-]+\|$/.test(tableLines[r])) continue;
          rows.push(parseRow(tableLines[r]));
        }
        blocks.push({ kind: 'table', headers, rows });
        continue;
      }
    }

    const cleaned = cleanInlineMarkdown(trimmed);
    if (cleaned) {
      blocks.push({ kind: 'paragraph', text: cleaned });
      paragraphs.push(cleaned);
    }
    i++;
  }

  return { blocks, paragraphs };
}

function parseClozePassage(
  bodyLines: string[],
): {
  blocks: Zhongkao150ContentBlock[];
  paragraphs: string[];
  questions: Zhongkao150Question[];
} {
  const questionStartIdx = bodyLines.findIndex((l) =>
    /^\*{0,2}1\.\*{0,2}\s*A[\.．、]/.test(l.trim()),
  );

  const proseLines = questionStartIdx === -1 ? bodyLines : bodyLines.slice(0, questionStartIdx);
  const qLines = questionStartIdx === -1 ? [] : bodyLines.slice(questionStartIdx);

  const { blocks, paragraphs } = parseContentBlocks(proseLines);

  const questions: Zhongkao150Question[] = [];
  let current: { number: number; raw: string } | null = null;

  for (const rawLine of qLines) {
    const trimmed = rawLine.trim();
    if (isStandaloneNoiseLine(trimmed)) continue;

    const mStart = trimmed.match(/^\*{0,2}(\d+)\.\*{0,2}\s*(.*)$/);
    if (mStart) {
      if (current) {
        questions.push({
          number: current.number,
          stem: `第 ${current.number} 空`,
          options: splitOptionsFromString(current.raw),
          answerMode: 'choice',
        });
      }
      current = {
        number: parseInt(mStart[1], 10),
        raw: mStart[2],
      };
    } else if (current) {
      current.raw += '\n' + trimmed;
    }
  }
  if (current) {
    questions.push({
      number: current.number,
      stem: `第 ${current.number} 空`,
      options: splitOptionsFromString(current.raw),
      answerMode: 'choice',
    });
  }

  return { blocks, paragraphs, questions };
}

function parseReadingPassage(
  bodyLines: string[],
): {
  blocks: Zhongkao150ContentBlock[];
  paragraphs: string[];
  questions: Zhongkao150Question[];
} {
  // Find where **1.** question starts (distinguishing from prose numbered list if any by looking for subsequent A. option)
  let questionStartIdx = -1;
  for (let i = 0; i < bodyLines.length; i++) {
    const t = bodyLines[i].trim();
    if (/^\*\*1\.\*\*\s+/.test(t) || /^1\.\s+/.test(t)) {
      // Look ahead within next 10 non-empty lines for an option line starting with A.
      let foundOptionA = false;
      for (let j = i; j < Math.min(bodyLines.length, i + 12); j++) {
        const nt = bodyLines[j].trim();
        if (/^(?:\*\*\d+\.\*\*\s*)?A[\.．、]\s*/.test(nt)) {
          foundOptionA = true;
          break;
        }
      }
      if (foundOptionA) {
        questionStartIdx = i;
        break;
      }
    }
  }

  const proseLines = questionStartIdx === -1 ? bodyLines : bodyLines.slice(0, questionStartIdx);
  const qLines = questionStartIdx === -1 ? [] : bodyLines.slice(questionStartIdx);

  const { blocks, paragraphs } = parseContentBlocks(proseLines);

  const questions: Zhongkao150Question[] = [];
  let current: {
    number: number;
    stemLines: string[];
    statements: string[];
    optionLines: string[];
  } | null = null;

  const flushCurrent = () => {
    if (!current) return;
    const options = splitOptionsFromString(current.optionLines.join('\n'));
    questions.push({
      number: current.number,
      stem: cleanInlineMarkdown(current.stemLines.join(' ')),
      statements: current.statements.length > 0 ? current.statements : undefined,
      options,
      answerMode: options.length > 0 ? 'choice' : 'text',
    });
  };

  for (const rawLine of qLines) {
    const trimmed = rawLine.trim();
    if (isStandaloneNoiseLine(trimmed)) continue;

    // Handle OCR quirk like TEST 15 B: "**1.** A. traveler  B. veterinarian ..."
    const mDupOpt = trimmed.match(/^\*{0,2}(\d+)\.\*{0,2}\s*(A[\.．、].*)$/);
    if (mDupOpt && current && parseInt(mDupOpt[1], 10) === current.number) {
      current.optionLines.push(mDupOpt[2]);
      continue;
    }

    const mQuestion: RegExpMatchArray | null =
      trimmed.match(/^\*\*(\d+)\.\*\*\s*(.*)$/) ??
      (current && current.optionLines.length > 0
        ? trimmed.match(/^(\d+)\.\s+(.*)$/)
        : null);

    if (mQuestion) {
      const qNum = parseInt(mQuestion[1], 10);
      // Guard against numbered statements inside a question if qNum is not next sequential
      if (!current || qNum === current.number + 1 || qNum > current.number) {
        flushCurrent();
        current = {
          number: qNum,
          stemLines: [mQuestion[2]],
          statements: [],
          optionLines: [],
        };
        continue;
      }
    }

    if (!current) continue;

    if (/^[①②③④⑤⑥]/.test(trimmed)) {
      current.statements.push(cleanInlineMarkdown(trimmed));
      continue;
    }

    if (
      /^[A-D][\.．、]\s*/.test(trimmed) ||
      current.optionLines.length > 0
    ) {
      current.optionLines.push(trimmed);
    } else {
      current.stemLines.push(trimmed);
    }
  }

  flushCurrent();

  return { blocks, paragraphs, questions };
}

function parseTaskReadingPassage(
  bodyLines: string[],
): {
  instructionZh?: string;
  blocks: Zhongkao150ContentBlock[];
  paragraphs: string[];
  sharedOptions?: Zhongkao150Option[];
  taskSubtype: Zhongkao150TaskSubtype;
  questions: Zhongkao150Question[];
} {
  let instructionZh: string | undefined;
  const contentLines: string[] = [];
  const sharedOptionLines: string[] = [];
  const questionEntries: Array<{ number: number; text: string }> = [];

  let inQuestionSection = false;

  for (let i = 0; i < bodyLines.length; i++) {
    const trimmed = bodyLines[i].trim();
    if (isStandaloneNoiseLine(trimmed)) continue;

    // Instruction line (may appear before passage or before questions)
    if (isInstructionLine(trimmed)) {
      instructionZh = instructionZh
        ? `${instructionZh} ${cleanInlineMarkdown(trimmed)}`
        : cleanInlineMarkdown(trimmed);
      continue;
    }

    // Markdown table (keep inside contentLines so it renders in order)
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      contentLines.push(trimmed);
      continue;
    }

    // Shared option line A. ~ G. (may appear BEFORE passage as in TEST 4 E or AFTER passage as in TEST 1 E)
    if (/^[A-G][\.．、]\s+/.test(trimmed) && !inQuestionSection) {
      sharedOptionLines.push(trimmed);
      continue;
    }

    // Blank answer placeholder line like "**1.** ________　**2.** ________"
    if (/^\*\*\d+\.\*\*\s*_{3,}/.test(trimmed)) {
      inQuestionSection = true;
      const blankMatches = [...trimmed.matchAll(/\*\*(\d+)\.\*\*\s*([^*\n]*)/g)];
      for (const bm of blankMatches) {
        const num = parseInt(bm[1], 10);
        const rest = bm[2].replace(/_{2,}/g, '').trim();
        questionEntries.push({ number: num, text: rest });
      }
      continue;
    }

    // Numbered question line "**1.** When did ...?"
    const mQ = trimmed.match(/^\*\*(\d+)\.\*\*\s*(.+)$/);
    if (mQ) {
      inQuestionSection = true;
      questionEntries.push({
        number: parseInt(mQ[1], 10),
        text: cleanInlineMarkdown(mQ[2].replace(/_{3,}/g, '').trim()),
      });
      continue;
    }

    // Standalone underscore answer line
    if (/^_{3,}$/.test(trimmed)) continue;

    // Continuation of an open-ended question stem
    if (inQuestionSection && questionEntries.length > 0) {
      questionEntries[questionEntries.length - 1].text = `${
        questionEntries[questionEntries.length - 1].text
      } ${cleanInlineMarkdown(trimmed)}`.trim();
      continue;
    }

    // Otherwise this is a passage paragraph!
    contentLines.push(trimmed);
  }

  const { blocks, paragraphs } = parseContentBlocks(contentLines);

  const sharedOptions =
    sharedOptionLines.length > 0
      ? splitOptionsFromString(sharedOptionLines.join('\n'))
      : undefined;

  const hasTable = blocks.some((b) => b.kind === 'table');

  // Detect blank numbers referenced in passage or table
  const allText = [
    ...paragraphs,
    ...blocks
      .filter((b) => b.kind === 'table')
      .flatMap((b) => [...(b.headers ?? []), ...(b.rows ?? []).flat()]),
  ].join('\n');

  const inlineBlankNumbers = Array.from(
    new Set(
      [...allText.matchAll(/_{2,}\s*(\d+)\s*_{1,}/g)].map((m) => parseInt(m[1], 10)),
    ),
  ).sort((a, b) => a - b);

  let questions: Zhongkao150Question[] = [];
  let taskSubtype: Zhongkao150TaskSubtype = 'open_qa';

  if (sharedOptions && sharedOptions.length > 0) {
    const openEntries = questionEntries.filter((q) => q.text.length > 3);
    const restoreNums =
      inlineBlankNumbers.length > 0
        ? inlineBlankNumbers
        : questionEntries
            .filter((q) => q.text.length <= 3)
            .map((q) => q.number);

    const nums = restoreNums.length > 0 ? restoreNums : [1, 2, 3, 4, 5];
    for (const num of nums) {
      questions.push({
        number: num,
        stem: `第 ${num} 空（从方框选项中选择最佳句子）`,
        options: sharedOptions,
        answerMode: 'choice',
      });
    }
    for (const openQ of openEntries) {
      if (!questions.some((q) => q.number === openQ.number)) {
        questions.push({
          number: openQ.number,
          stem: openQ.text,
          options: [],
          answerMode: 'text',
        });
      }
    }
    questions.sort((a, b) => a.number - b.number);
    taskSubtype = openEntries.length > 0 ? 'mixed' : 'sentence_restore';
  } else if (questionEntries.some((q) => q.text.length > 3)) {
    taskSubtype = hasTable ? 'mixed' : 'open_qa';
    questions = questionEntries.map((q) => ({
      number: q.number,
      stem: q.text || `第 ${q.number} 题`,
      options: [],
      answerMode: 'text',
    }));
  } else {
    taskSubtype = hasTable ? 'table_fill' : 'open_qa';
    const blankNums =
      inlineBlankNumbers.length > 0
        ? inlineBlankNumbers
        : questionEntries.length > 0
          ? questionEntries.map((q) => q.number)
          : [1, 2, 3, 4, 5];
    questions = blankNums.map((num) => ({
      number: num,
      stem: hasTable ? `表格第 ${num} 空` : `第 ${num} 题`,
      options: [],
      answerMode: 'text',
    }));
  }

  return {
    instructionZh,
    blocks,
    paragraphs,
    sharedOptions,
    taskSubtype,
    questions,
  };
}

function parseShortFillPassage(
  bodyLines: string[],
): {
  instructionZh?: string;
  wordBank?: string[];
  fillSubtype: Zhongkao150FillSubtype;
  blocks: Zhongkao150ContentBlock[];
  paragraphs: string[];
  questions: Zhongkao150Question[];
} {
  let instructionZh: string | undefined;
  let wordBank: string[] | undefined;
  const proseLines: string[] = [];

  for (let i = 0; i < bodyLines.length; i++) {
    const trimmed = bodyLines[i].trim();
    if (isStandaloneNoiseLine(trimmed)) continue;

    // Stop at trailing answer blank lines "**1.** ________"
    if (/^\*\*\d+\.\*\*\s*_{2,}/.test(trimmed)) continue;

    if (!instructionZh && proseLines.length === 0 && isInstructionLine(trimmed)) {
      instructionZh = cleanInlineMarkdown(trimmed);
      continue;
    }

    if (!wordBank && proseLines.length === 0 && isWordBankLine(trimmed)) {
      const t = cleanInlineMarkdown(trimmed);
      wordBank = t.includes(',') || t.includes('，')
        ? t.split(/[,，、\u3000]+/).map((w) => w.trim()).filter(Boolean)
        : t.split(/[\s\u3000\t]+/).map((w) => w.trim()).filter(Boolean);
      continue;
    }

    proseLines.push(trimmed);
  }

  const parsed = parseContentBlocks(proseLines);
  let blocks = parsed.blocks;
  const paragraphs = parsed.paragraphs;

  // Check if first block is a word-bank markdown table
  if (!wordBank && blocks.length > 0 && blocks[0].kind === 'table') {
    const extracted = parseWordBankFromTable({
      headers: blocks[0].headers ?? [],
      rows: blocks[0].rows ?? [],
    });
    if (extracted) {
      wordBank = extracted;
      blocks = blocks.slice(1);
    }
  }

  const fullText = paragraphs.join('\n');

  // Extract inline blanks and hints:
  // 1) First-letter cue: e.g. "s___2___" or "A___1___"
  // 2) Bracketed grammar cue: e.g. "___1___(spend)" or "___2___ (cover)"
  // 3) Plain numbered blank: "___5___"
  const blankHints = new Map<number, string>();
  let hasBracketHints = false;
  let hasFirstLetterHints = false;

  const blankRegex = /([a-zA-Z])?_{2,}\s*(\d+)\s*_{1,}(?:\s*[（(]([^)）\n]{1,30})[)）])?/g;
  let bm: RegExpExecArray | null;
  while ((bm = blankRegex.exec(fullText)) !== null) {
    const firstLetter = bm[1];
    const num = parseInt(bm[2], 10);
    const bracketWord = bm[3]?.trim();

    if (firstLetter) {
      hasFirstLetterHints = true;
      blankHints.set(num, `首字母 ${firstLetter}`);
    } else if (bracketWord && /^[a-zA-Z'/\s-]+$/.test(bracketWord)) {
      hasBracketHints = true;
      blankHints.set(num, `所给词：${bracketWord}`);
    } else if (!blankHints.has(num)) {
      blankHints.set(num, wordBank ? '从方框选词并用适当形式填空' : '填写一个适当的词');
    }
  }

  let fillSubtype: Zhongkao150FillSubtype = 'grammar_fill';
  if (wordBank && wordBank.length > 0) {
    fillSubtype = 'word_bank';
  } else if (hasFirstLetterHints) {
    fillSubtype = 'first_letter';
  } else if (hasBracketHints) {
    fillSubtype = 'grammar_fill';
  }

  const blankNumbers = Array.from(blankHints.keys()).sort((a, b) => a - b);
  const effectiveNumbers = blankNumbers.length > 0 ? blankNumbers : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  const questions: Zhongkao150Question[] = effectiveNumbers.map((num) => ({
    number: num,
    stem: `第 ${num} 空`,
    options: [],
    answerMode: 'text',
    blankHint: blankHints.get(num),
  }));

  return {
    instructionZh,
    wordBank,
    fillSubtype,
    blocks,
    paragraphs,
    questions,
  };
}

function parseVocabSection(
  sectionLines: string[],
): Record<
  Zhongkao150Slot,
  { vocabNotes: Zhongkao150VocabItem[]; sentenceNotes: Zhongkao150SentenceNote[] }
> {
  const result: Record<
    Zhongkao150Slot,
    { vocabNotes: Zhongkao150VocabItem[]; sentenceNotes: Zhongkao150SentenceNote[] }
  > = {
    A: { vocabNotes: [], sentenceNotes: [] },
    B: { vocabNotes: [], sentenceNotes: [] },
    C: { vocabNotes: [], sentenceNotes: [] },
    D: { vocabNotes: [], sentenceNotes: [] },
    E: { vocabNotes: [], sentenceNotes: [] },
    F: { vocabNotes: [], sentenceNotes: [] },
  };

  let curSlot: Zhongkao150Slot | null = null;
  let subMode: 'vocab' | 'sentence' = 'vocab';
  let curSentence: Zhongkao150SentenceNote | null = null;

  const flushSentence = () => {
    if (curSlot && curSentence && curSentence.original) {
      result[curSlot].sentenceNotes.push(curSentence);
    }
    curSentence = null;
  };

  for (const rawLine of sectionLines) {
    const trimmed = rawLine.trim();
    if (isStandaloneNoiseLine(trimmed)) continue;
    if (/^#{1,2}\s*词句积累/.test(trimmed)) continue;

    if (/^###\s/.test(trimmed)) {
      flushSentence();
      const slot = classifyVocabHeading(trimmed, curSlot);
      if (slot) {
        curSlot = slot;
        subMode = 'vocab';
      }
      continue;
    }

    if (/^####\s*词汇短语/.test(trimmed)) {
      flushSentence();
      subMode = 'vocab';
      continue;
    }
    if (/^####\s*长难句/.test(trimmed)) {
      flushSentence();
      subMode = 'sentence';
      continue;
    }

    if (!curSlot) continue;

    if (subMode === 'vocab') {
      if (/^[*•-]\s+/.test(trimmed)) {
        const body = trimmed.replace(/^[*•-]\s+/, '').trim();
        const mBold = body.match(/^\*\*([^*]+)\*\*\s*(.*)$/);
        if (mBold) {
          const term = mBold[1].trim();
          let rest = mBold[2].trim();
          let phonetic: string | undefined;
          const mIpa = rest.match(/^(\/[^/]+\/)\s*(.*)$/);
          if (mIpa) {
            phonetic = mIpa[1];
            rest = mIpa[2].trim();
          }
          result[curSlot].vocabNotes.push({
            term,
            phonetic,
            detail: cleanInlineMarkdown(rest),
          });
        } else {
          result[curSlot].vocabNotes.push({
            term: cleanInlineMarkdown(body),
            detail: '',
          });
        }
      } else if (result[curSlot].vocabNotes.length > 0) {
        // Continuation line for previous vocab bullet
        const last = result[curSlot].vocabNotes[result[curSlot].vocabNotes.length - 1];
        last.detail = `${last.detail} ${cleanInlineMarkdown(trimmed)}`.trim();
      }
    } else {
      const clean = cleanInlineMarkdown(trimmed);
      if (/^原句[:：]/.test(clean)) {
        flushSentence();
        curSentence = { original: clean.replace(/^原句[:：]\s*/, '').trim() };
      } else if (/^译文[:：]/.test(clean) && curSentence) {
        curSentence.translation = clean.replace(/^译文[:：]\s*/, '').trim();
      } else if (/^分析[:：]/.test(clean) && curSentence) {
        curSentence.analysis = clean.replace(/^分析[:：]\s*/, '').trim();
      } else if (curSentence) {
        if (curSentence.analysis !== undefined) {
          curSentence.analysis += ` ${clean}`;
        } else if (curSentence.translation !== undefined) {
          curSentence.translation += ` ${clean}`;
        } else {
          curSentence.original += ` ${clean}`;
        }
      }
    }
  }

  flushSentence();
  return result;
}

/**
 * 解析《2027 中考英语完形填空与阅读理解 150 篇》完整 Markdown 文档。
 * 自动处理 OCR 编号异常（如 TEST 9 误标为 TEST 6、Q/F/B 题号误标、圆圈字母 Ⓐ-Ⓕ 及续页词句积累）。
 */
export function parseZhongkao150Markdown(markdown: string): Zhongkao150Dataset {
  const lines = markdown.split(/\r?\n/);

  // Locate body start: first "# 第一部分" after TOC (or Page 13)
  let bodyStart = lines.findIndex((l) => l.includes('<!-- Page 13 -->'));
  if (bodyStart === -1) {
    bodyStart = lines.findIndex((l, idx) => idx > 50 && /^##\s*TEST\s+1\b/i.test(l.trim()));
  }
  if (bodyStart === -1) bodyStart = 0;

  let bodyEnd = lines.findIndex((l, idx) => idx > bodyStart && /^#\s*"一本"/.test(l.trim()));
  if (bodyEnd === -1) bodyEnd = lines.length;

  const tocMap = parseTocEntries(lines, bodyStart);

  // Split body into TEST chunks
  interface RawTestChunk {
    testNumber: number;
    partId: Zhongkao150PartId;
    lines: string[];
  }

  const rawTests: RawTestChunk[] = [];
  let activePart: Zhongkao150PartId = 'basic';
  let prevTestNumber = 0;

  for (let i = bodyStart; i < bodyEnd; i++) {
    const trimmed = lines[i].trim();
    const detectedPart = detectPartFromHeading(trimmed);
    if (detectedPart && /^#\s/.test(trimmed)) {
      activePart = detectedPart;
      continue;
    }

    const mTest = trimmed.match(/^##\s*TEST\s+(\d+)/i);
    if (mTest) {
      let num = parseInt(mTest[1], 10);
      // Fix OCR typo where TEST 9 was labeled "## TEST 6" right after TEST 8
      if (num <= prevTestNumber) {
        num = prevTestNumber + 1;
      }
      prevTestNumber = num;
      rawTests.push({
        testNumber: num,
        partId: activePart ?? inferPartByTestNumber(num),
        lines: [],
      });
      continue;
    }

    if (rawTests.length > 0) {
      rawTests[rawTests.length - 1].lines.push(lines[i]);
    }
  }

  const tests: Zhongkao150TestSet[] = [];
  const allPassages: Zhongkao150Passage[] = [];

  for (const rawTest of rawTests) {
    const vocabStartIdx = rawTest.lines.findIndex((l) =>
      /^#{1,2}\s*词句积累/.test(l.trim()),
    );
    const passageAreaLines =
      vocabStartIdx === -1 ? rawTest.lines : rawTest.lines.slice(0, vocabStartIdx);
    const vocabAreaLines = vocabStartIdx === -1 ? [] : rawTest.lines.slice(vocabStartIdx);

    const vocabBySlot = parseVocabSection(vocabAreaLines);

    // Split passageAreaLines by ### headings
    const rawPassageChunks: Array<{ heading: string; lines: string[] }> = [];
    for (const line of passageAreaLines) {
      const trimmed = line.trim();
      if (/^###\s*(?:[A-ZQⒶ-Ⓕ][\s　]+)?(完形填空|阅读理解|任务型阅读|短文填空)/.test(trimmed)) {
        rawPassageChunks.push({ heading: trimmed, lines: [] });
      } else if (rawPassageChunks.length > 0) {
        rawPassageChunks[rawPassageChunks.length - 1].lines.push(line);
      }
    }

    let readingCount = 0;
    const passages: Zhongkao150Passage[] = [];

    for (const chunk of rawPassageChunks) {
      const classified = classifyPassageHeading(chunk.heading, readingCount);
      if (!classified) continue;
      if (classified.type === 'reading') readingCount++;

      const { slot, type } = classified;

      // Extract metadata blockquote and optional exam origin line
      let metaLine = '';
      let examOrigin: string | undefined;
      const bodyLines: string[] = [];

      for (const l of chunk.lines) {
        const t = l.trim();
        if (!metaLine && t.startsWith('>') && /主题范畴|语篇类型|词数/.test(t)) {
          metaLine = t;
          continue;
        }
        if (
          !examOrigin &&
          bodyLines.every((b) => isStandaloneNoiseLine(b)) &&
          /^[（(]\s*20\d{2}\s*[·•・．.]\s*[^）)]+[）)]$/.test(t)
        ) {
          examOrigin = t.replace(/^[（(]|[）)]$/g, '').trim();
          continue;
        }
        bodyLines.push(l);
      }

      const meta = parseMetaLine(metaLine);
      const tocEntry = tocMap.get(`${rawTest.testNumber}-${slot}`);
      const topicZh = tocEntry?.topicZh ?? `${meta.themeCategory}（TEST ${rawTest.testNumber} ${slot}）`;
      const questionSkillTags = tocEntry?.skillTags ?? [];

      let blocks: Zhongkao150ContentBlock[] = [];
      let paragraphs: string[] = [];
      let questions: Zhongkao150Question[] = [];
      let instructionZh: string | undefined;
      let wordBank: string[] | undefined;
      let sharedOptions: Zhongkao150Option[] | undefined;
      let taskSubtype: Zhongkao150TaskSubtype | undefined;
      let fillSubtype: Zhongkao150FillSubtype | undefined;

      if (type === 'cloze') {
        const res = parseClozePassage(bodyLines);
        blocks = res.blocks;
        paragraphs = res.paragraphs;
        questions = res.questions;
      } else if (type === 'reading') {
        const res = parseReadingPassage(bodyLines);
        blocks = res.blocks;
        paragraphs = res.paragraphs;
        questions = res.questions;
      } else if (type === 'task_reading') {
        const res = parseTaskReadingPassage(bodyLines);
        instructionZh = res.instructionZh;
        blocks = res.blocks;
        paragraphs = res.paragraphs;
        sharedOptions = res.sharedOptions;
        taskSubtype = res.taskSubtype;
        questions = res.questions;
      } else {
        const res = parseShortFillPassage(bodyLines);
        instructionZh = res.instructionZh;
        wordBank = res.wordBank;
        fillSubtype = res.fillSubtype;
        blocks = res.blocks;
        paragraphs = res.paragraphs;
        questions = res.questions;
      }

      const vocabEntry = vocabBySlot[slot] ?? { vocabNotes: [], sentenceNotes: [] };

      const passage: Zhongkao150Passage = {
        id: `zk150-t${rawTest.testNumber}-${slot.toLowerCase()}`,
        testNumber: rawTest.testNumber,
        slot,
        type,
        typeLabel: PASSAGE_TYPE_LABELS[type],
        partId: rawTest.partId,
        partLabel: PART_LABELS[rawTest.partId],
        topicZh,
        questionSkillTags,
        themeCategory: meta.themeCategory,
        genre: meta.genre,
        wordCount: meta.wordCount,
        difficultyStars: meta.difficultyStars,
        suggestedMinutes: meta.suggestedMinutes,
        answerPageRef: meta.answerPageRef,
        examOrigin,
        instructionZh,
        wordBank,
        paragraphs,
        blocks,
        sharedOptions,
        taskSubtype,
        fillSubtype,
        questions,
        vocabNotes: vocabEntry.vocabNotes,
        sentenceNotes: vocabEntry.sentenceNotes,
      };

      passages.push(passage);
      allPassages.push(passage);
    }

    tests.push({
      testNumber: rawTest.testNumber,
      label: `TEST ${rawTest.testNumber}`,
      partId: rawTest.partId,
      partLabel: PART_LABELS[rawTest.partId],
      passages,
    });
  }

  const byType: Record<Zhongkao150PassageType, number> = {
    cloze: 0,
    reading: 0,
    task_reading: 0,
    short_fill: 0,
  };
  const byPart: Record<Zhongkao150PartId, number> = {
    basic: 0,
    intermediate: 0,
    sprint: 0,
    exam: 0,
  };

  for (const p of allPassages) {
    byType[p.type] += 1;
    byPart[p.partId] += 1;
  }

  return {
    title: '2027 中考英语完形填空与阅读理解 150 篇',
    subtitle: '基础训练 · 提升训练 · 冲刺训练 · 实战考场（含全部 25 套 TEST 与词句积累）',
    sourceFileUrl: ZHONGKAO_150_ASSET_URL,
    tests,
    passages: allPassages,
    stats: {
      totalTests: tests.length,
      totalPassages: allPassages.length,
      byType,
      byPart,
    },
  };
}
