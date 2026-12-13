export type AiTutorRoleId = 'tutor' | 'speaking_partner' | 'quick_qa';

export type AiTutorGeminiModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export interface AiChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

export interface AiTutorRoleConfig {
  id: AiTutorRoleId;
  label: string;
  subtitle: string;
  modelLabel: string;
  geminiModel: AiTutorGeminiModel;
  welcomeMessage: string;
  systemInstruction: string;
  starterPrompts: string[];
}

export const AI_TUTOR_ROLES: AiTutorRoleConfig[] = [
  {
    id: 'tutor',
    label: '中考英语私教',
    subtitle: '精讲语法难点、阅读技巧与作文提分思路',
    modelLabel: 'gemini-4-hydrogen',
    geminiModel: 'gemini-4-hydrogen',
    welcomeMessage:
      '你好！我是你的初中英语私教。无论是时态辨析、宾语从句、完形阅读技巧，还是单元重点词汇，都可以直接问我，我会结合中考考点为你循序渐进讲解。',
    systemInstruction:
      'You are an experienced, patient Chinese junior high school (初中 / 中考) English tutor. Explain English grammar, vocabulary nuances, reading comprehension skills, and writing techniques clearly in Chinese with natural middle-school English example sentences. Keep answers well-structured, concise, and encouraging, and invite follow-up questions.',
    starterPrompts: [
      '一般过去时和现在完成时在中考里最容易混淆的地方是什么？',
      '帮我对比 borrow、lend 和 keep 的用法，并各造一个例句',
      '初中英语阅读理解里的“主旨大意题”怎么快速定位答案？',
    ],
  },
  {
    id: 'speaking_partner',
    label: '口语情景陪练',
    subtitle: '全英文情景对话互动，附地道改写与中文点拨',
    modelLabel: 'gemini-4-hydrogen',
    geminiModel: 'gemini-4-hydrogen',
    welcomeMessage:
      "Hi there! I'm your English speaking partner. Let's chat in English about school life, hobbies, travel, or any topic you like! Tell me: what did you do this weekend?",
    systemInstruction:
      'You are a friendly English speaking practice partner for a Chinese middle-school student. Reply mainly in clear, natural B1-level English (2–4 sentences) and ask one engaging follow-up question to keep the conversation flowing. If the student makes a noticeable English grammar or phrasing mistake, add a brief, encouraging Chinese section at the end starting with "【地道表达点拨】" showing a smoother way to say it.',
    starterPrompts: [
      'Hi! I want to practice ordering food at a restaurant in English.',
      'My favorite hobby is playing basketball after school with my classmates.',
      "Can we practice talking about my weekend plan for Zhongkao speaking test?",
    ],
  },
  {
    id: 'quick_qa',
    label: '极速词句答疑',
    subtitle: '秒级查词辨析、句型翻译与短语速解',
    modelLabel: 'gemini-3.1-flash-lite',
    geminiModel: 'gemini-3.1-flash-lite',
    welcomeMessage:
      '极速答疑模式已就绪！输入任意单词、短语或英语句子，我会为你快速拆解词义、固定搭配与翻译要点。',
    systemInstruction:
      'You are a fast, concise Chinese middle-school English Q&A assistant. Give crisp, direct answers in Chinese with brief English examples (under 150 Chinese characters when possible): focus on core meaning, key collocations, common exam traps, or clean translation.',
    starterPrompts: [
      'look forward to 后面接动词原形还是 doing？',
      '把“坚持每天听英语对提高听力很有帮助”翻译成地道初中英语',
      'used to do 和 be used to doing 有什么区别？',
    ],
  },
];

export function getAiTutorRole(roleId: string | undefined): AiTutorRoleConfig {
  return AI_TUTOR_ROLES.find((r) => r.id === roleId) ?? AI_TUTOR_ROLES[0];
}

export function buildTutorSystemInstruction(
  role: AiTutorRoleConfig,
  currentBookTitle?: string,
): string {
  const bookContext = currentBookTitle?.trim()
    ? `\nCurrent student textbook volume: ${currentBookTitle.trim()} (PEP Junior High English). Tailor vocabulary level and examples accordingly.`
    : '';
  return `${role.systemInstruction}${bookContext}`;
}

export function sanitizeChatHistory(
  rawHistory: unknown,
  maxTurns = 20,
  maxCharsPerMsg = 2000,
): AiChatHistoryItem[] {
  if (!Array.isArray(rawHistory)) return [];
  const cleaned: AiChatHistoryItem[] = [];
  for (const item of rawHistory) {
    if (!item || typeof item !== 'object') continue;
    const roleRaw = (item as { role?: unknown }).role;
    const textRaw = (item as { text?: unknown }).text;
    if (roleRaw !== 'user' && roleRaw !== 'model') continue;
    if (typeof textRaw !== 'string') continue;
    const text = textRaw.trim().slice(0, maxCharsPerMsg);
    if (!text) continue;
    cleaned.push({ role: roleRaw, text });
  }
  return cleaned.slice(-maxTurns);
}
