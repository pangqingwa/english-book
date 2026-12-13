import type { Zhongkao150Passage, Zhongkao150Slot } from './zhongkao150Parser';

export const ZHONGKAO_150_ANSWER_ASSET_URL =
  '/assets/aistudio/2027____________150_________3a2fd640.md';

export interface Zhongkao150QuestionAnswer {
  number: number;
  /** Official display answer (e.g. "B", "spent", "started/appeared", or a full model sentence for open Q&A). */
  answer: string;
  /** Normalized acceptable answers for auto-grading objective items. */
  acceptedAnswers: string[];
  /** Detailed Chinese explanation from 答案详析. */
  explanationZh: string;
  /** Whether this question is an open-ended Q&A / translation / composite item graded by self-check. */
  isOpenEnded: boolean;
}

export interface Zhongkao150PassageAnswerKey {
  passageId: string;
  testNumber: number;
  slot: Zhongkao150Slot;
  summaryZh: string;
  answers: Record<number, Zhongkao150QuestionAnswer>;
}

export type Zhongkao150GradeStatus = 'correct' | 'wrong' | 'unanswered' | 'self_check';

export interface Zhongkao150GradeItem {
  number: number;
  userAnswer: string;
  officialAnswer: string;
  acceptedAnswers: string[];
  explanationZh: string;
  status: Zhongkao150GradeStatus;
  isOpenEnded: boolean;
}

export interface Zhongkao150GradeReport {
  passageId: string;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  gradableCount: number;
  selfCheckCount: number;
  totalCount: number;
  accuracyPct: number;
  items: Zhongkao150GradeItem[];
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<!\w)\*([^*\n]+)\*(?!\w)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\([_*[\]()])/g, '$1')
    .trim();
}

function isPageNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^<!--.*-->$/.test(t)) return true;
  if (/^---+$/.test(t)) return true;
  if (/^\[接上页\]$/.test(t)) return true;
  if (/^#\s*答案全解全析/.test(t)) return true;
  if (/^#\s*第[一二三四]部分/.test(t)) return true;
  return false;
}

/**
 * Normalize known OCR scan anomalies in the 2027 answer booklet so that
 * every single one of the 150 passages and ~1,100 questions parses cleanly.
 */
function repairSectionOcr(
  rawSections: Map<string, string>,
): Map<string, string> {
  const map = new Map(rawSections);

  const patch = (id: string, fn: (text: string) => string) => {
    const cur = map.get(id);
    if (cur !== undefined) {
      map.set(id, fn(cur));
    }
  };

  // 1. Two-column page-break cross-bleed: TEST 18 A Q9 bled into TEST 17 F Q9 (Page 44 -> 45)
  const t17f = map.get('zk150-t17-f');
  const t18a = map.get('zk150-t18-a');
  if (t17f && t18a) {
    const bleedRe = /\n?9\.\s*\*\*C\*\*\s*根据空前的\s*the paints float\s*和空后的\s*into\s*\n?/;
    if (bleedRe.test(t17f)) {
      map.set('zk150-t17-f', t17f.replace(bleedRe, '\n'));
      map.set(
        'zk150-t18-a',
        t18a.replace(
          /circles以及常识可知/,
          '9. **C** 根据空前的 the paints float 和空后的 into circles以及常识可知',
        ),
      );
    }
  }

  // 2. Two-column page-break cross-bleed: TEST 19 F Q2 bled into TEST 19 E 语篇解读 (Page 49)
  const t19e = map.get('zk150-t19-e');
  const t19f = map.get('zk150-t19-f');
  if (t19e && t19f) {
    const bleedRe = /\n?2\.\s*called\s*根据空前的\s*a village\s*及空后的\s*Jinxing\s*\n?/;
    if (bleedRe.test(t19e)) {
      map.set('zk150-t19-e', t19e.replace(bleedRe, ''));
      map.set(
        'zk150-t19-f',
        t19f.replace(
          /Village可知，此处指一个被叫作金星村的村庄/,
          '\n2. called 根据空前的 a village 及空后的 Jinxing Village可知，此处指一个被叫作金星村的村庄',
        ),
      );
    }
  }

  // 3. Two-column page-break cross-bleed: TEST 22 C Q1 bled into TEST 22 A Q9 (Page 55 -> 56)
  const t22a = map.get('zk150-t22-a');
  const t22c = map.get('zk150-t22-c');
  if (t22a && t22c) {
    const bleedRe = /e1\.\s*C\s*细节理解题。根据第一段中的[“"]For each\s*/;
    if (bleedRe.test(t22a)) {
      map.set('zk150-t22-a', t22a.replace(bleedRe, ''));
      map.set(
        'zk150-t22-c',
        t22c.replace(
          /tour,\s*half of the people can see/,
          '1. **C** 细节理解题。根据第一段中的“For each tour, half of the people can see',
        ),
      );
    }
  }

  // 4. Two-column page-break cross-bleed: TEST 24 B Q3 bled into TEST 24 A Q4 (Page 60 -> 61)
  const t24a = map.get('zk150-t24-a');
  const t24b = map.get('zk150-t24-b');
  if (t24a && t24b) {
    const bleedRe = /\n?3\.\s*\*\*C\*\*\s*细节理解题。根据第二则新闻中的[“"]They\s*\n?/;
    if (bleedRe.test(t24a)) {
      map.set('zk150-t24-a', t24a.replace(bleedRe, ''));
      map.set(
        'zk150-t24-b',
        t24b.replace(
          /collect seeds from gardens/,
          '3. **C** 细节理解题。根据第二则新闻中的“They collect seeds from gardens',
        ),
      );
    }
  }

  // 5. Merged question lines & missing option letters verified against the question booklet
  patch('zk150-t1-c', (s) =>
    s.replace(/(与\s*worried\s*意思相近。)\s*D\s*(句子还原题。)/, '$1\n4. **D** $2'),
  );
  patch('zk150-t3-a', (s) =>
    s
      .replace(/(作者对中国很好奇。)\s*B(根据上一句可知)/, '$1\n2. **B** $2')
      .replace(/(激动的心情难以言表。)\s*3\s*(根据下一句中的)/, '$1\n3. **C** $2'),
  );
  patch('zk150-t5-c', (s) =>
    s.replace(/(做的事情。)\s*D\s*(推理判断题。)/, '$1\n4. **D** $2'),
  );
  patch('zk150-t9-a', (s) =>
    s.replace(/(####\s*答案详析\s*\n+)(根据空后一句)/, '$11. **A** $2'),
  );
  patch('zk150-t9-f', (s) =>
    s.replace(/(^|\n)1\s+traditional\b/, '$11. traditional'),
  );
  patch('zk150-t12-a', (s) =>
    s
      .replace(/(^|\n)0\.\s*R\s*(根据下文可知)/, '$110. **B** $2')
      .replace(/(她应该很感动。)\s*11(根据语境可知)/, '$1\n11. **D** $2'),
  );
  patch('zk150-t12-f', (s) =>
    s
      .replace(/(故填\s*seen。)\s*alled\s*(根据空前的)/, '$1\n3. called $2')
      .replace(/(故填\s*called。)\s*nner\s*(根据空前的)/, '$1\n4. thinner $2'),
  );
  patch('zk150-t13-a', (s) =>
    s.replace(/(^|\n)15\.\s*(根据空前的\s*It also connects)/, '$115. **C** $2'),
  );
  patch('zk150-t15-c', (s) =>
    s.replace(/(即看不见任何东西。)\s*4A\s*(句子还原题。)/, '$1\n4. **A** $2'),
  );
  patch('zk150-t22-a', (s) =>
    s.replace(/(^|\n)5\.\s*(根据下一句[“"]He even thought)/, '$15. **C** $2'),
  );

  // 6. Individual OCR letter confusions (I -> l, Im -> In) verified via "故填 ..." in same line
  patch('zk150-t1-f', (s) => s.replace(/(^|\n)6\.\s*Iessons\b/, '$16. lessons'));
  patch('zk150-t7-f', (s) =>
    s
      .replace(/(^|\n)7\.\s*Im\b/, '$17. In')
      .replace(/故填\s*n。/, '故填In。'),
  );
  patch('zk150-t13-f', (s) => s.replace(/(^|\n)4\.\s*Ionely\b/, '$14. lonely'));

  return map;
}

function splitSectionSummaryAndBody(sectionText: string): {
  summaryZh: string;
  bodyLines: string[];
} {
  const lines = sectionText.split(/\r?\n/);
  let mode: 'none' | 'summary' | 'answers' = 'none';
  const summaryLines: string[] = [];
  const bodyLines: string[] = [];

  for (const raw of lines) {
    const t = raw.trim();
    if (isPageNoiseLine(t)) continue;
    if (/^####\s*语篇解读/.test(t)) {
      mode = 'summary';
      continue;
    }
    if (/^####\s*答案详析/.test(t)) {
      mode = 'answers';
      continue;
    }
    if (mode === 'summary') {
      summaryLines.push(stripInlineMarkdown(t));
    } else if (mode === 'answers') {
      bodyLines.push(t);
    }
  }

  return {
    summaryZh: summaryLines.join('').replace(/\s{2,}/g, ' ').trim(),
    bodyLines,
  };
}

/**
 * Group lines inside 答案详析 into sequential numbered question entries (1..maxExpected).
 * Guards against wrapped decimals/years/numbers like "30. ”可知", "2025. ”可知", "412. 5亿吨".
 */
function groupAnswerItems(
  bodyLines: string[],
  expectedMaxNumber: number,
): Array<{ number: number; raw: string }> {
  const items: Array<{ number: number; raw: string }> = [];
  const maxNum = Math.max(expectedMaxNumber, 15);

  for (const line of bodyLines) {
    const m = line.match(/^\*{0,2}(\d{1,2})\.\*{0,2}\s*(.*)$/);
    if (m) {
      const num = parseInt(m[1], 10);
      const rest = m[2];
      const prevNum = items.length > 0 ? items[items.length - 1].number : 0;

      // Reject wrapped quotation/number continuations such as `30. ”可知` or `5 亿吨`
      const looksLikeWrappedContinuation =
        /^[”"’'）),，。；;]|^\d+\s*[亿万千百]/.test(rest.trim());

      const isValidNext =
        !looksLikeWrappedContinuation &&
        num >= 1 &&
        num <= maxNum &&
        (items.length === 0 ? num <= 2 : num > prevNum && num <= prevNum + 2);

      if (isValidNext) {
        items.push({ number: num, raw: rest.trim() });
        continue;
      }
    }

    if (items.length > 0) {
      const prev = items[items.length - 1];
      // Join seamlessly: no extra space between adjacent CJK characters
      const needsSpace =
        /[A-Za-z0-9]$/.test(prev.raw) && /^[A-Za-z0-9]/.test(line);
      prev.raw = `${prev.raw}${needsSpace ? ' ' : ''}${line}`;
    }
  }

  return items;
}

/**
 * Determine if a question is strictly choice-based, objective fill-in-the-blank,
 * or open-ended Q&A based on the corresponding passage question metadata.
 */
function classifyQuestionMode(
  passage: Zhongkao150Passage | undefined,
  qNumber: number,
): 'choice' | 'short_fill' | 'table_fill' | 'open_qa' {
  if (!passage) return 'choice';
  const q = passage.questions.find((item) => item.number === qNumber);
  if (passage.type === 'cloze' || passage.type === 'reading') {
    return 'choice';
  }
  if (passage.type === 'short_fill') {
    return 'short_fill';
  }
  // task_reading
  if (q?.answerMode === 'choice') {
    return 'choice';
  }
  if (passage.taskSubtype === 'table_fill') {
    return 'table_fill';
  }
  return 'open_qa';
}

function normalizeForComparison(val: string): string {
  return val
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\.+$/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function expandAcceptedAnswers(answer: string, isChoice: boolean): string[] {
  const cleaned = answer.trim();
  if (!cleaned) return [];
  if (isChoice) {
    return [cleaned.toUpperCase()];
  }
  // Split slash-separated alternatives like "started/appeared" or "correctly/properly"
  // Also handle optional parenthetical words like "(the) result" or "a/an"
  const parts = cleaned
    .split(/\s*[/／]\s*|\s+or\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const out = new Set<string>();
  for (const part of parts) {
    out.add(part);
    // If answer contains parenthesized optional words like "(to) protect", accept both with & without
    if (/\([^)]+\)/.test(part)) {
      const withoutParens = part.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
      const withInner = part.replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
      if (withoutParens) out.add(withoutParens);
      if (withInner) out.add(withInner);
    }
  }
  return Array.from(out);
}

/**
 * Parse the leading answer token + Chinese explanation from a single numbered item.
 */
function extractAnswerAndExplanation(
  rawItem: string,
  mode: 'choice' | 'short_fill' | 'table_fill' | 'open_qa',
  passageQuestionOptions?: Array<{ key: string; text: string }>,
): Omit<Zhongkao150QuestionAnswer, 'number'> {
  const cleaned = stripInlineMarkdown(rawItem).trim();

  // 1. Choice questions (A-G)
  if (mode === 'choice') {
    const mChoice = cleaned.match(/^([A-G])\b[\.．、]?\s*(.*)$/);
    if (mChoice) {
      const letter = mChoice[1].toUpperCase();
      const explanationZh = mChoice[2].trim();
      return {
        answer: letter,
        acceptedAnswers: [letter],
        explanationZh,
        isOpenEnded: false,
      };
    }

    // Fallback: match explanation mentions like "故选C项" or match option word inside explanation
    const mFallback = cleaned.match(/故[选填]\s*([A-G])\s*项?/);
    if (mFallback) {
      const letter = mFallback[1].toUpperCase();
      return {
        answer: letter,
        acceptedAnswers: [letter],
        explanationZh: cleaned,
        isOpenEnded: false,
      };
    }
    if (passageQuestionOptions && passageQuestionOptions.length > 0) {
      for (const opt of passageQuestionOptions) {
        const token = opt.text.trim();
        if (token.length >= 2 && new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(cleaned)) {
          return {
            answer: opt.key.toUpperCase(),
            acceptedAnswers: [opt.key.toUpperCase()],
            explanationZh: cleaned,
            isOpenEnded: false,
          };
        }
      }
    }
  }

  // 2. Short-fill & Table-fill objective answers (English word or short English phrase before Chinese explanation)
  if (mode === 'short_fill' || mode === 'table_fill') {
    // Capture leading English/number/punctuation answer before first CJK character, Chinese quote/title mark, or digit+CJK
    const mFill = cleaned.match(
      /^([A-Za-z0-9][A-Za-z0-9\s'’\-/／.,()]*?)(?=\s*(?:[“”《》「」『』\u4e00-\u9fff]|\d+\s*[\u4e00-\u9fff]))/,
    );
    if (mFill) {
      let ans = mFill[1].trim().replace(/[。，；：]+$/, '').trim();
      let expl = cleaned.slice(mFill[0].length).trim();

      // Guard: if the explanation itself starts with an English quoted word glued to the answer
      // (e.g. "word Back then ..."), detect common Chinese explanation starters vs English phrases
      // For single-word short_fill, check if `故填 <word>` confirms an even cleaner answer
      if (mode === 'short_fill') {
        const words = ans.split(/\s+/);
        if (words.length > 3) {
          // Likely explanation began with an English phrase like "Back then" or "The villagers"
          const firstWord = words[0];
          const restEnglish = words.slice(1).join(' ');
          ans = firstWord;
          expl = `${restEnglish} ${expl}`.trim();
        }
      }

      // Cross-check single-word OCR noise against `故填 xxx` if present
      if (mode === 'short_fill' && !ans.includes('/')) {
        const mGuTian = expl.match(/故填\s*([A-Za-z][A-Za-z'’\-/]*)(?:[。.,，]|$)/);
        if (mGuTian && mGuTian[1].toLowerCase() === ans.toLowerCase()) {
          ans = mGuTian[1];
        }
      }

      return {
        answer: ans,
        acceptedAnswers: expandAcceptedAnswers(ans, false),
        explanationZh: expl,
        isOpenEnded: false,
      };
    }

    // Fallback: whole item is the answer (no Chinese explanation)
    return {
      answer: cleaned,
      acceptedAnswers: expandAcceptedAnswers(cleaned, false),
      explanationZh: '',
      isOpenEnded: false,
    };
  }

  // 3. Open-ended Task-Based Reading Q&A (sentences, translations, multi-part sub-blanks, subjective responses)
  // Pattern A: Chinese translation / open response with sub-parts "(1) ... (2) ..."
  if (/^\(1\)|^（1）/.test(cleaned)) {
    const subParts = [...cleaned.matchAll(/[（(](\d+)[)）]\s*([A-Za-z0-9][A-Za-z0-9\s'’\-/]*?)(?=[\u4e00-\u9fff])/g)];
    if (subParts.length >= 2) {
      const summaryAns = subParts.map((m) => `(${m[1]}) ${m[2].trim()}`).join('；');
      return {
        answer: summaryAns,
        acceptedAnswers: [summaryAns],
        explanationZh: cleaned,
        isOpenEnded: true,
      };
    }
  }

  // Pattern B: English answer sentence/phrase followed by Chinese explanation
  // e.g. "Because they can see the results soon after finishing the chores. 根据第二段第一句..."
  // or "Yes, it can. 根据..." or "In 2023. 根据..."
  const mOpenEn = cleaned.match(
    /^([A-Za-z0-9“"'(（][^\u4e00-\u9fff]*?)(?=(?:根据|由|通读|结合|本题|此题|此处|分析|答案|言之有理|合理即可|符合题意|句意|文章|文中|短文|作者|第一|第二|第三|第四|第五|最后|题干|本句|译文|划线|画线|该句|[\u4e00-\u9fff]))/,
  );
  if (mOpenEn && mOpenEn[1].trim().length > 0) {
    const ans = mOpenEn[1].trim();
    const expl = cleaned.slice(mOpenEn[0].length).trim();
    // Check if the answer is purely a short 1-3 word objective phrase with no subjective cue
    const isSubjectiveCue = /开放性|言之有理|合理即可|参考答案|答案不唯一/.test(expl);
    const wordCount = ans.split(/\s+/).length;
    const isObjectiveShortPhrase =
      !isSubjectiveCue &&
      wordCount <= 3 &&
      !/[.?!]$/.test(ans) &&
      /^[A-Za-z0-9\s'’\-/]+$/.test(ans);

    return {
      answer: ans,
      acceptedAnswers: expandAcceptedAnswers(ans, false),
      explanationZh: expl || cleaned,
      isOpenEnded: !isObjectiveShortPhrase,
    };
  }

  // Pattern C: Chinese translation answer followed by explanation (e.g. "学习的唯一方法就是实践。the only way...")
  const mZhSentence = cleaned.match(/^([^。！？!?]+[。！？!?])\s*(.+)$/);
  if (mZhSentence) {
    return {
      answer: mZhSentence[1].trim(),
      acceptedAnswers: [mZhSentence[1].trim()],
      explanationZh: mZhSentence[2].trim(),
      isOpenEnded: true,
    };
  }

  return {
    answer: cleaned,
    acceptedAnswers: [cleaned],
    explanationZh: cleaned,
    isOpenEnded: true,
  };
}

/**
 * Parse the full 2027 answer & detailed explanation markdown workbook into a lookup map
 * keyed by `passageId` (e.g. `zk150-t1-a`).
 */
export function parseZhongkao150AnswersMarkdown(
  markdown: string,
  passages?: Zhongkao150Passage[],
): Record<string, Zhongkao150PassageAnswerKey> {
  const passageMap = new Map<string, Zhongkao150Passage>();
  if (passages) {
    for (const p of passages) {
      passageMap.set(p.id, p);
    }
  }

  // Step 1: Split into raw sections keyed by zk150-t{N}-{slot}
  const rawSections = new Map<string, string>();
  const sectionMeta = new Map<string, { testNumber: number; slot: Zhongkao150Slot }>();

  let curTest = 0;
  let curSlot: Zhongkao150Slot | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (curTest > 0 && curSlot) {
      const id = `zk150-t${curTest}-${curSlot.toLowerCase()}`;
      const existing = rawSections.get(id);
      const chunk = buffer.join('\n');
      rawSections.set(id, existing ? `${existing}\n${chunk}` : chunk);
      sectionMeta.set(id, { testNumber: curTest, slot: curSlot });
    }
    buffer = [];
  };

  for (const line of markdown.split(/\r?\n/)) {
    const t = line.trim();
    const mTest = t.match(/^##\s*TEST\s+(\d+)/i);
    if (mTest) {
      flush();
      curTest = parseInt(mTest[1], 10);
      curSlot = null;
      continue;
    }
    const mSlot = t.match(/^###\s*([A-F])\b/i);
    if (mSlot) {
      flush();
      curSlot = mSlot[1].toUpperCase() as Zhongkao150Slot;
      continue;
    }
    if (curTest > 0 && curSlot) {
      buffer.push(line);
    }
  }
  flush();

  // Step 2: Repair known OCR anomalies across section boundaries
  const repairedSections = repairSectionOcr(rawSections);

  // Step 3: Parse each passage's 语篇解读 + 答案详析
  const result: Record<string, Zhongkao150PassageAnswerKey> = {};

  for (const [passageId, sectionText] of repairedSections.entries()) {
    const meta = sectionMeta.get(passageId)!;
    const passage = passageMap.get(passageId);
    const { summaryZh, bodyLines } = splitSectionSummaryAndBody(sectionText);

    const maxExpected = passage
      ? Math.max(...passage.questions.map((q) => q.number), passage.questions.length)
      : 15;

    const grouped = groupAnswerItems(bodyLines, maxExpected);
    const answers: Record<number, Zhongkao150QuestionAnswer> = {};

    for (const item of grouped) {
      const mode = classifyQuestionMode(passage, item.number);
      const qObj = passage?.questions.find((q) => q.number === item.number);
      const parsed = extractAnswerAndExplanation(item.raw, mode, qObj?.options);
      answers[item.number] = {
        number: item.number,
        ...parsed,
      };
    }

    result[passageId] = {
      passageId,
      testNumber: meta.testNumber,
      slot: meta.slot,
      summaryZh,
      answers,
    };
  }

  return result;
}

/**
 * Auto-grade a user's submission for a 2027 Zhongkao 150 passage against the official answer key.
 * - Choice questions (`cloze`, `reading`, `sentence_restore`): exact letter comparison (case-insensitive).
 * - Short-fill & objective table-fill: normalized case-insensitive match against all `acceptedAnswers` (e.g. `started` or `appeared`).
 * - Open-ended Q&A (`open_qa`): marked `self_check` so learners compare with official reference answers & explanations fairly.
 */
export function gradeZhongkao150Passage(
  passage: Zhongkao150Passage,
  answerKey: Zhongkao150PassageAnswerKey | undefined,
  userAnswers: Record<number, string>,
): Zhongkao150GradeReport {
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  let gradableCount = 0;
  let selfCheckCount = 0;

  const items: Zhongkao150GradeItem[] = passage.questions.map((q) => {
    const rawUser = (userAnswers[q.number] ?? '').trim();
    const ansObj = answerKey?.answers[q.number];
    const officialAnswer = ansObj?.answer ?? '';
    const acceptedAnswers = ansObj?.acceptedAnswers ?? (officialAnswer ? [officialAnswer] : []);
    const explanationZh = ansObj?.explanationZh ?? '';
    const isOpenEnded = ansObj ? ansObj.isOpenEnded : q.answerMode === 'text' && passage.type === 'task_reading';

    if (!ansObj || isOpenEnded) {
      selfCheckCount += 1;
      return {
        number: q.number,
        userAnswer: rawUser,
        officialAnswer,
        acceptedAnswers,
        explanationZh,
        status: 'self_check',
        isOpenEnded: true,
      };
    }

    gradableCount += 1;
    if (!rawUser) {
      unansweredCount += 1;
      return {
        number: q.number,
        userAnswer: '',
        officialAnswer,
        acceptedAnswers,
        explanationZh,
        status: 'unanswered',
        isOpenEnded: false,
      };
    }

    const normUser = normalizeForComparison(rawUser);
    const isMatch = acceptedAnswers.some(
      (candidate) => normalizeForComparison(candidate) === normUser,
    );

    if (isMatch) {
      correctCount += 1;
    } else {
      wrongCount += 1;
    }

    return {
      number: q.number,
      userAnswer: rawUser,
      officialAnswer,
      acceptedAnswers,
      explanationZh,
      status: isMatch ? 'correct' : 'wrong',
      isOpenEnded: false,
    };
  });

  const accuracyPct =
    gradableCount > 0 ? Math.round((correctCount / gradableCount) * 100) : 0;

  return {
    passageId: passage.id,
    correctCount,
    wrongCount,
    unansweredCount,
    gradableCount,
    selfCheckCount,
    totalCount: passage.questions.length,
    accuracyPct,
    items,
  };
}
