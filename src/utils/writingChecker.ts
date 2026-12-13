import type { WritingCheckResult, WritingRuleIssue } from '../types/learning';

const COMMON_MISSPELLINGS: Record<string, string> = {
  teh: 'the',
  becuase: 'because',
  beacuse: 'because',
  beleive: 'believe',
  recieve: 'receive',
  freind: 'friend',
  frend: 'friend',
  favouite: 'favourite',
  favorit: 'favorite',
  libraray: 'library',
  libary: 'library',
  scool: 'school',
  shcool: 'school',
  tommorow: 'tomorrow',
  tomorow: 'tomorrow',
  enviroment: 'environment',
  intresting: 'interesting',
  diffrent: 'different',
  togehter: 'together',
  grammer: 'grammar',
  langauge: 'language',
};

export function checkEnglishWritingRules(text: string): WritingCheckResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      wordCount: 0,
      sentenceCount: 0,
      issues: [],
      positiveNotes: [],
    };
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const rawSentences = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const sentenceCount = rawSentences.length;

  const issues: WritingRuleIssue[] = [];
  const positiveNotes: string[] = [];

  // 1. Capitalization & ending punctuation per sentence
  rawSentences.forEach((sentence) => {
    if (/^[a-z]/.test(sentence)) {
      issues.push({
        category: '拼写与大小写',
        messageZh: '英文句子首字母应大写。',
        excerpt: sentence.slice(0, 36),
        suggestion: sentence.charAt(0).toUpperCase() + sentence.slice(1),
      });
    }
    if (!/[.!?]$/.test(sentence)) {
      issues.push({
        category: '标点符号',
        messageZh: '句子末尾缺少结束标点（. / ! / ?）。',
        excerpt: sentence.slice(-28),
        suggestion: `${sentence}.`,
      });
    }
  });

  // 2. Standalone lowercase "i"
  if (/\bi\b/.test(trimmed)) {
    issues.push({
      category: '拼写与大小写',
      messageZh: '人称代词“我”(I) 在英文中任何位置都必须大写。',
      excerpt: '... i ...',
      suggestion: '将单独的小写 i 改为大写 I',
    });
  }

  // 3. Common spelling mistakes
  for (const rawWord of words) {
    const clean = rawWord.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '').toLowerCase();
    if (clean && COMMON_MISSPELLINGS[clean]) {
      issues.push({
        category: '拼写与大小写',
        messageZh: `疑似拼写错误：“${clean}” 正确拼写通常为 “${COMMON_MISSPELLINGS[clean]}”。`,
        excerpt: rawWord,
        suggestion: COMMON_MISSPELLINGS[clean],
      });
    }
  }

  // 4. Subject-verb agreement patterns
  const svChecks: { pattern: RegExp; msg: string; tip: string }[] = [
    {
      pattern: /\b(he|she|it)\s+don't\b/i,
      msg: '第三人称单数主语 (he/she/it) 的否定助动词应使用 doesn’t，而非 don’t。',
      tip: '将 don’t 改为 doesn’t',
    },
    {
      pattern: /\b(he|she|it)\s+are\b/i,
      msg: '第三人称单数主语 (he/she/it) 应搭配 is / was，不能搭配 are。',
      tip: '将 are 改为 is',
    },
    {
      pattern: /\b(they|we|you)\s+is\b/i,
      msg: '复数主语或 you 应搭配 are，不能搭配 is。',
      tip: '将 is 改为 are',
    },
    {
      pattern: /\bthere\s+(have|has)\b/i,
      msg: '表示“某地存在有某物”时应使用 There is / There are，不能使用 There have/has。',
      tip: '改为 There is 或 There are',
    },
  ];

  for (const rule of svChecks) {
    const match = trimmed.match(rule.pattern);
    if (match) {
      issues.push({
        category: '主谓一致',
        messageZh: rule.msg,
        excerpt: match[0],
        suggestion: rule.tip,
      });
    }
  }

  // 5. Article a/an quick check
  const aBeforeVowel = trimmed.match(/\ba\s+(apple|orange|egg|elephant|hour|umbrella|email|island|idea)\b/i);
  if (aBeforeVowel) {
    issues.push({
      category: '冠词与单复数',
      messageZh: `元音音素开头的单数可数名词前通常使用不定冠词 an（而非 a）。`,
      excerpt: aBeforeVowel[0],
      suggestion: `an ${aBeforeVowel[1]}`,
    });
  }

  // Positive feedback for connectors & length
  if (/\b(first|second|besides|because|however|although|finally|in a word)\b/i.test(trimmed)) {
    positiveNotes.push('使用了逻辑连接词（如 because / first / finally），文章条理更清晰。');
  }
  if (wordCount >= 35) {
    positiveNotes.push(`当前词数 ${wordCount} 词，句意较为充实。`);
  }

  return {
    wordCount,
    sentenceCount,
    issues,
    positiveNotes,
  };
}
