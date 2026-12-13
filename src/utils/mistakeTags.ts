import type { MistakeCategoryTag, MistakeRecord, QuizQuestion } from '../types/learning';

export const ALL_MISTAKE_CATEGORY_TAGS: MistakeCategoryTag[] = [
  '语法',
  '词汇',
  '完形填空',
  '阅读理解',
  '听力理解',
  '发音音标',
];

export interface DerivedMistakeTags {
  primaryTag: MistakeCategoryTag;
  categoryTags: MistakeCategoryTag[];
  topicTag: string;
  allTags: string[];
}

const CLOZE_KEYWORDS = [
  '完形填空',
  '完形',
  '语篇填空',
  '短文填空',
  '选词填空',
  '综合填空',
  'cloze',
];

const READING_KEYWORDS = [
  '阅读理解',
  '阅读',
  '主旨大意',
  '细节理解',
  '推理判断',
  '词义猜测',
  '篇章理解',
  '科普阅读',
  '记叙文',
  '说明文',
];

const GRAMMAR_KEYWORDS = [
  '语法',
  '时态',
  '现在完成',
  '一般过去',
  '一般现在',
  '一般将来',
  '正在进行',
  '过去完成',
  '被动语态',
  '定语从句',
  '宾语从句',
  '状语从句',
  '条件状语',
  '情态动词',
  '非谓语',
  '不定式',
  '动名词',
  '冠词',
  '介词',
  '代词',
  '连词',
  '比较级',
  '最高级',
  '主谓一致',
  '感叹句',
  '祈使句',
  '反意疑问',
  '倒装',
  '虚拟语气',
];

const VOCAB_KEYWORDS = [
  '词汇',
  '单词',
  '词义',
  '短语',
  '固定搭配',
  '词形转换',
  '拼写',
  '同义词',
  '近义词',
  '反义词',
  '动词短语',
  '介词短语',
];

const LISTENING_KEYWORDS = ['听力', '听辨', '对话理解', '短文听解'];

const PRONUNCIATION_KEYWORDS = [
  '音标',
  '发音',
  '重音',
  '连读',
  '语调',
  '元音',
  '辅音',
  '自然拼读',
  '读音',
];

function includesAnyKeyword(haystack: string, keywords: string[]): boolean {
  const lower = haystack.toLowerCase();
  return keywords.some((kw) => lower.includes(kw.toLowerCase()));
}

/**
 * Extracts a concise sub-topic tag from knowledgeLabel (e.g., "现在完成时", "宾语从句语序", "词义辨析").
 */
export function extractCleanTopicTag(knowledgeLabel: string): string {
  const raw = (knowledgeLabel || '').trim();
  if (!raw) return '综合考点';
  const stripped = raw
    .replace(/^(中考专项|中考真题|中考语法|中考词汇|中考阅读|中考完形|语法专项|词汇专项)[：:·\-\s]*/i, '')
    .replace(/^(语法|词汇|完形填空|阅读理解|听力理解|发音音标)[：:·\-\s]*/i, '')
    .trim();
  return stripped || raw;
}

/**
 * Automatically derives structured category tags and a fine-grained topic tag for a MistakeRecord.
 */
export function deriveMistakeTags(
  mistake: MistakeRecord,
  linkedQuestion?: QuizQuestion,
): DerivedMistakeTags {
  const combinedText = [
    mistake.knowledgeLabel || '',
    mistake.knowledgeId || '',
    mistake.prompt || '',
    mistake.explanationZh || '',
    linkedQuestion?.knowledgeLabel || '',
    linkedQuestion?.prompt || '',
  ].join(' ');

  const detected = new Set<MistakeCategoryTag>();

  // 1. Check explicit Cloze / 完形填空 signals first
  const hasBlankInPassage =
    (mistake.prompt.includes('____') || mistake.prompt.includes('___')) &&
    (mistake.prompt.length >= 95 ||
      mistake.module === 'reading' ||
      mistake.module === 'zhongkao' ||
      includesAnyKeyword(combinedText, ['上下文', '语境', '短文', 'passage']));

  if (
    includesAnyKeyword(combinedText, CLOZE_KEYWORDS) ||
    mistake.knowledgeId.toLowerCase().includes('cloze') ||
    hasBlankInPassage
  ) {
    detected.add('完形填空');
  }

  // 2. Module-based primary mapping
  if (mistake.module === 'grammar') {
    detected.add('语法');
  } else if (mistake.module === 'vocabulary') {
    detected.add('词汇');
  } else if (mistake.module === 'reading') {
    detected.add('阅读理解');
  } else if (mistake.module === 'listening') {
    detected.add('听力理解');
  } else if (mistake.module === 'pronunciation') {
    detected.add('发音音标');
  }

  // 3. Content & knowledgeLabel keyword enrichment (especially helpful for 'zhongkao' or cross-skill questions)
  if (includesAnyKeyword(combinedText, READING_KEYWORDS)) {
    detected.add('阅读理解');
  }
  if (includesAnyKeyword(combinedText, GRAMMAR_KEYWORDS)) {
    detected.add('语法');
  }
  if (includesAnyKeyword(combinedText, VOCAB_KEYWORDS)) {
    detected.add('词汇');
  }
  if (includesAnyKeyword(combinedText, LISTENING_KEYWORDS)) {
    detected.add('听力理解');
  }
  if (includesAnyKeyword(combinedText, PRONUNCIATION_KEYWORDS)) {
    detected.add('发音音标');
  }

  // 4. Fallback if still empty (e.g. generic zhongkao question)
  if (detected.size === 0) {
    detected.add('语法');
  }

  // Order tags consistently according to priority:
  // If 完形填空 is detected on a cloze item, surface it first when knowledgeLabel/prompt explicitly indicates cloze
  const orderedCategoryTags: MistakeCategoryTag[] = [];
  const explicitCloze =
    includesAnyKeyword(
      `${mistake.knowledgeLabel} ${mistake.knowledgeId} ${mistake.prompt}`,
      CLOZE_KEYWORDS,
    ) ||
    (mistake.module === 'zhongkao' && detected.has('完形填空'));

  if (explicitCloze && detected.has('完形填空')) {
    orderedCategoryTags.push('完形填空');
  }

  const moduleDefaultMap: Partial<Record<MistakeRecord['module'], MistakeCategoryTag>> = {
    grammar: '语法',
    vocabulary: '词汇',
    reading: '阅读理解',
    listening: '听力理解',
    pronunciation: '发音音标',
  };

  const modulePrimary = moduleDefaultMap[mistake.module];
  if (modulePrimary && detected.has(modulePrimary) && !orderedCategoryTags.includes(modulePrimary)) {
    orderedCategoryTags.push(modulePrimary);
  }

  for (const tag of ALL_MISTAKE_CATEGORY_TAGS) {
    if (detected.has(tag) && !orderedCategoryTags.includes(tag)) {
      orderedCategoryTags.push(tag);
    }
  }

  const primaryTag = orderedCategoryTags[0] ?? '语法';
  const categoryTags = orderedCategoryTags.slice(0, 3);
  const topicTag = extractCleanTopicTag(mistake.knowledgeLabel);
  const allTags = Array.from(new Set([...categoryTags, topicTag]));

  return {
    primaryTag,
    categoryTags,
    topicTag,
    allTags,
  };
}

/**
 * Counts how many mistakes match each category tag.
 */
export function countMistakesByTag(
  mistakes: MistakeRecord[],
  questionsById?: Map<string, QuizQuestion>,
): Record<'all' | MistakeCategoryTag, number> {
  const counts: Record<'all' | MistakeCategoryTag, number> = {
    all: mistakes.length,
    语法: 0,
    词汇: 0,
    完形填空: 0,
    阅读理解: 0,
    听力理解: 0,
    发音音标: 0,
  };

  for (const m of mistakes) {
    const linked = questionsById?.get(m.questionId);
    const { categoryTags } = deriveMistakeTags(m, linked);
    for (const tag of categoryTags) {
      counts[tag] = (counts[tag] ?? 0) + 1;
    }
  }

  return counts;
}

/**
 * Filters mistakes by selected category tag ('all' or one of MistakeCategoryTag).
 */
export function filterMistakesByTag(
  mistakes: MistakeRecord[],
  selectedTag: 'all' | MistakeCategoryTag,
  questionsById?: Map<string, QuizQuestion>,
): MistakeRecord[] {
  if (selectedTag === 'all') return mistakes;
  return mistakes.filter((m) => {
    const linked = questionsById?.get(m.questionId);
    const { categoryTags } = deriveMistakeTags(m, linked);
    return categoryTags.includes(selectedTag);
  });
}
