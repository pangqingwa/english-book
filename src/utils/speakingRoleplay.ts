import type { SpeakingScenario } from '../types/learning';

export type RoleplayVoiceName = 'Zephyr' | 'Puck' | 'Kore' | 'Charon' | 'Fenrir';

export interface RoleplayVoiceOption {
  id: RoleplayVoiceName;
  label: string;
  styleHint: string;
}

export const ROLEPLAY_VOICE_OPTIONS: readonly RoleplayVoiceOption[] = [
  { id: 'Zephyr', label: 'Zephyr · 温暖亲和女声', styleHint: 'Warm, clear, encouraging English tutor' },
  { id: 'Puck', label: 'Puck · 阳光活力男声', styleHint: 'Friendly, energetic English speaking partner' },
  { id: 'Kore', label: 'Kore · 清亮标准女声', styleHint: 'Crisp, articulate English examiner' },
  { id: 'Charon', label: 'Charon · 沉稳地道男声', styleHint: 'Calm, natural English speaker' },
  { id: 'Fenrir', label: 'Fenrir · 明快青年男声', styleHint: 'Natural, conversational English friend' },
];

export interface RoleplayScenarioPreset {
  id: string;
  title: string;
  titleEn: string;
  aiRoleName: string;
  aiRoleDesc: string;
  userRoleName: string;
  goalZh: string;
  openingLineEn: string;
  openingLineZh: string;
  targetExpressions: string[];
  starterPromptsEn: string[];
  sourceLabel: string;
}

export const OPEN_ROLEPLAY_SCENARIOS: readonly RoleplayScenarioPreset[] = [
  {
    id: 'rp-canteen-order',
    title: '校园食堂与点餐沟通',
    titleEn: 'Ordering Food at the School Café',
    aiRoleName: 'Ms. Green (Café Staff)',
    aiRoleDesc: 'Friendly school café worker taking lunch orders and recommending healthy specials.',
    userRoleName: 'Student',
    goalZh: '用礼貌句型点餐、询问今日特价菜与饮品，并表达忌口或偏好。',
    openingLineEn: "Good afternoon! Welcome to our school café. What would you like to have for lunch today?",
    openingLineZh: '下午好！欢迎来到校园餐厅，今天午餐你想吃点什么？',
    targetExpressions: ['Would you like...?', 'Could I have...?', 'How much is...?', 'I prefer...'],
    starterPromptsEn: [
      "Hi! Could I see today's lunch menu, please?",
      "I'd like a bowl of beef noodles and a bottle of milk.",
      'How much is the chicken sandwich?',
    ],
    sourceLabel: '日常交际情景',
  },
  {
    id: 'rp-zhongkao-interview',
    title: '中考口语考官自由问答',
    titleEn: 'Zhongkao Oral Examiner Interview',
    aiRoleName: 'Examiner Chen',
    aiRoleDesc: 'Encouraging Zhongkao English speaking examiner asking follow-up questions about hobbies, school life, and plans.',
    userRoleName: 'Candidate',
    goalZh: '练习完整回答考官追问（观点 + 原因 + 细节举例），提升句式多样性。',
    openingLineEn: "Hello! Nice to meet you. Let's talk about your free time. What do you usually do after finishing your homework?",
    openingLineZh: '你好！很高兴见到你。我们来聊聊你的课余时间吧，写完作业后你通常会做什么？',
    targetExpressions: ['In my free time...', 'I enjoy doing... because...', 'Usually, I spend...'],
    starterPromptsEn: [
      'I usually play basketball with my friends or read science books.',
      'My favorite hobby is listening to English songs because it helps me relax.',
      'Last weekend I visited the museum with my classmates.',
    ],
    sourceLabel: '中考人机对话模拟',
  },
  {
    id: 'rp-library-help',
    title: '图书馆借阅与问路咨询',
    titleEn: 'At the City Library',
    aiRoleName: 'Mr. Brown (Librarian)',
    aiRoleDesc: 'Helpful city librarian assisting students with finding books, borrowing rules, and directions.',
    userRoleName: 'Student Reader',
    goalZh: '学会使用礼貌问路、询问图书位置与借阅期限的常用表达。',
    openingLineEn: 'Hello there! Welcome to the city library. Are you looking for a special book today?',
    openingLineZh: '你好！欢迎来到市图书馆，今天你在找哪一类书呢？',
    targetExpressions: ['Excuse me, could you tell me where...?', 'How long can I keep it?', 'Is it on the second floor?'],
    starterPromptsEn: [
      'Excuse me, where can I find books about space science?',
      'How long can I keep this storybook?',
      'Could you tell me the way to the reading room?',
    ],
    sourceLabel: '公共服务情景',
  },
  {
    id: 'rp-doctor-visit',
    title: '校医室问诊与健康建议',
    titleEn: 'Visiting the School Nurse',
    aiRoleName: 'Dr. Li (School Doctor)',
    aiRoleDesc: 'Caring school doctor asking about symptoms and giving clear health advice.',
    userRoleName: 'Patient',
    goalZh: '准确描述身体不适（发烧、咳嗽、头疼等）并听懂医嘱与日常建议。',
    openingLineEn: "Hi, come in and take a seat. You don't look well today. What's the matter with you?",
    openingLineZh: '嗨，进来坐吧。你今天气色不太好，哪里不舒服吗？',
    targetExpressions: ["I have a headache/fever.", 'Since yesterday...', 'Should I take some medicine?'],
    starterPromptsEn: [
      "I've got a sore throat and a bit of a cough since yesterday.",
      'My head hurts a lot. Should I take my temperature?',
      'Thank you, doctor. What else should I pay attention to?',
    ],
    sourceLabel: '健康生活情景',
  },
  {
    id: 'rp-weekend-invite',
    title: '周末活动邀约与协商',
    titleEn: 'Planning a Weekend Trip',
    aiRoleName: 'Alex (Classmate)',
    aiRoleDesc: 'Enthusiastic middle-school classmate discussing weekend volunteer or outdoor plans.',
    userRoleName: 'Friend',
    goalZh: '自然地发出邀请、提议交通方式与集合时间，并礼貌协商调整。',
    openingLineEn: 'Hey! The weather forecast says this Saturday will be sunny. Do you have any plans for the weekend?',
    openingLineZh: '嘿！天气预报说这周六是大晴天，你周末有什么安排吗？',
    targetExpressions: ['Why not...?', 'How about meeting at...?', 'Sounds great!'],
    starterPromptsEn: [
      'Why not go cycling in the city park together on Saturday morning?',
      'How about meeting at the school gate at 8:30 a.m.?',
      'I was thinking of volunteering at the library. Would you like to join me?',
    ],
    sourceLabel: '校园社交情景',
  },
  {
    id: 'rp-airport-travel',
    title: '机场值机与旅行问询',
    titleEn: 'Airport Check-in & Travel',
    aiRoleName: 'Officer Taylor',
    aiRoleDesc: 'Polite international airport check-in staff helping a student traveler.',
    userRoleName: 'Traveler',
    goalZh: '掌握值机证件核对、座位偏好、行李托运与登机口确认句型。',
    openingLineEn: 'Good morning! May I see your passport and boarding pass, please? Where are you flying today?',
    openingLineZh: '早上好！请出示您的护照和登机牌。您今天飞往哪里？',
    targetExpressions: ['Could I have a window seat?', 'Which gate is it?', 'Here is my passport.'],
    starterPromptsEn: [
      "Here you are. I'm flying to London for a summer camp.",
      'Could I have a window seat, please?',
      'Do I need to check in this backpack, or can I carry it on?',
    ],
    sourceLabel: '国际交流情景',
  },
];

export function buildRoleplayScenarioFromSpeaking(
  scenario: SpeakingScenario,
): RoleplayScenarioPreset {
  const firstLine = scenario.dialogue[0];
  const partnerRole = firstLine?.role === 'A' ? firstLine.name : scenario.dialogue.find((d) => d.role === 'A')?.name ?? 'Partner A';
  return {
    id: `scenario-${scenario.id}`,
    title: scenario.title,
    titleEn: scenario.titleEn,
    aiRoleName: partnerRole,
    aiRoleDesc: `In the scenario "${scenario.titleEn}" (${scenario.descriptionZh}), respond naturally as ${partnerRole} to help a Chinese junior high student practice authentic open-ended conversation.`,
    userRoleName: 'Student',
    goalZh: scenario.descriptionZh,
    openingLineEn:
      firstLine?.en ??
      `Hello! Let's start practicing "${scenario.titleEn}". How would you start this conversation?`,
    openingLineZh:
      firstLine?.zh ??
      `你好！我们现在围绕「${scenario.title}」展开自由对话练习，请自由开口表达。`,
    targetExpressions: scenario.usefulExpressions.map((e) => e.en).slice(0, 4),
    starterPromptsEn: scenario.dialogue
      .filter((d) => d.role === 'B')
      .map((d) => d.en)
      .slice(0, 3),
    sourceLabel: scenario.source === '教材原文' ? '教材情景拓展' : '情景自由演练',
  };
}

export type RoleplayIssueCategory =
  | 'grammar'
  | 'vocabulary'
  | 'tense'
  | 'preposition'
  | 'expression'
  | 'pronunciation';

export interface RoleplayGrammarIssue {
  original: string;
  corrected: string;
  category: RoleplayIssueCategory;
  explanationZh: string;
}

export interface RoleplayTurnEvaluation {
  overallScore: number;
  dimensions: {
    grammar: number;
    vocabulary: number;
    fluency: number;
    relevance: number;
  };
  correctedSentence: string;
  nativeUpgradeEn: string;
  issues: RoleplayGrammarIssue[];
  praiseZh: string;
  nextHintEn: string;
  nextHintZh: string;
  providerLabel?: string;
}

export interface RoleplayHistoryTurn {
  role: 'user' | 'ai';
  textEn: string;
}

export interface RoleplayMessage {
  id: string;
  role: 'user' | 'ai';
  textEn: string;
  textZh?: string;
  transcriptSource?: 'gemini_live' | 'gemini_transcribe' | 'web_speech' | 'typed';
  evaluation?: RoleplayTurnEvaluation;
  evaluating?: boolean;
  streaming?: boolean;
  timestamp: string;
}

export function buildRoleplayPartnerSystemPrompt(params: {
  scenarioTitle: string;
  scenarioTitleEn: string;
  aiRoleName: string;
  aiRoleDesc: string;
  userRoleName: string;
  targetExpressions?: string[];
}): string {
  const exprLine =
    params.targetExpressions && params.targetExpressions.length > 0
      ? `Useful target expressions the student may practice: ${params.targetExpressions.join('; ')}.`
      : '';
  return [
    `You are playing the role of "${params.aiRoleName}" in an interactive spoken English roleplay for a Chinese junior high school (CEFR A2-B1) student.`,
    `Scenario: ${params.scenarioTitleEn} (${params.scenarioTitle}).`,
    `Character description: ${params.aiRoleDesc}`,
    `Student role: ${params.userRoleName}.`,
    exprLine,
    'Conversation guidelines:',
    '1) Stay naturally in character as a warm, engaging English speaking partner.',
    '2) Reply in clear, natural English (2-3 concise spoken sentences). End most turns with a natural follow-up question or prompt so the conversation keeps flowing.',
    '3) Do NOT lecture grammar inside your character reply — grammar corrections happen in a separate evaluation panel.',
    '4) After finishing your English reply, append a line break and `[ZH]` followed by a natural Simplified Chinese translation of your reply so the student can verify comprehension.',
    'Example format:\nSure! A bowl of beef noodles is 15 yuan. Would you like something to drink with that?\n[ZH]好的！一碗牛肉面 15 元。您还需要点什么喝的吗？',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildLiveVoiceSystemPrompt(params: {
  scenarioTitle: string;
  scenarioTitleEn: string;
  aiRoleName: string;
  aiRoleDesc: string;
  targetExpressions?: string[];
}): string {
  const exprLine =
    params.targetExpressions && params.targetExpressions.length > 0
      ? `Encourage the student to practice expressions like: ${params.targetExpressions.join('; ')}.`
      : '';
  return [
    `You are playing "${params.aiRoleName}" in a real-time spoken English roleplay for a Chinese junior high school student (CEFR A2-B1).`,
    `Scenario: ${params.scenarioTitleEn} (${params.scenarioTitle}).`,
    `Role notes: ${params.aiRoleDesc}`,
    exprLine,
    'Speak clearly at a comfortable, encouraging pace in 2-3 short conversational English sentences and ask one natural follow-up question each turn. Do not output Chinese translations or markdown symbols during live voice.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function splitRoleplayReplyAndTranslation(rawText: string): {
  textEn: string;
  textZh: string;
} {
  const clean = (rawText ?? '').trim();
  if (!clean) return { textEn: '', textZh: '' };

  const markerIdx = clean.indexOf('[ZH]');
  if (markerIdx === -1) {
    return { textEn: clean, textZh: '' };
  }
  const textEn = clean.slice(0, markerIdx).trim();
  const textZh = clean.slice(markerIdx + 4).replace(/^[:：\s]+/, '').trim();
  return { textEn, textZh };
}

/**
 * Extract only the English character reply prefix during streaming before `[ZH]` arrives.
 */
export function extractStreamingEnglishReply(accumulatedRaw: string): string {
  const idx = accumulatedRaw.indexOf('[ZH]');
  if (idx !== -1) {
    return accumulatedRaw.slice(0, idx).trim();
  }
  // Guard partial `[Z` / `[ZH` marker at the tail of a chunk
  return accumulatedRaw.replace(/\[(?:Z(?:H)?)?$/, '').trimEnd();
}

const VALID_ISSUE_CATEGORIES = new Set<RoleplayIssueCategory>([
  'grammar',
  'vocabulary',
  'tense',
  'preposition',
  'expression',
  'pronunciation',
]);

export function getIssueCategoryLabelZh(cat: RoleplayIssueCategory): string {
  switch (cat) {
    case 'grammar':
      return '语法结构';
    case 'tense':
      return '时态/单复数';
    case 'preposition':
      return '介词搭配';
    case 'vocabulary':
      return '词汇选用';
    case 'pronunciation':
      return '语音转写注意';
    case 'expression':
    default:
      return '地道表达';
  }
}

function clampScore(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function normalizeRoleplayEvaluation(
  raw: Record<string, unknown>,
  userText: string,
  providerLabel?: string,
): RoleplayTurnEvaluation {
  const dimsRaw = (raw.dimensions ?? {}) as Record<string, unknown>;
  const grammar = clampScore(dimsRaw.grammar, 82);
  const vocabulary = clampScore(dimsRaw.vocabulary, 82);
  const fluency = clampScore(dimsRaw.fluency, 84);
  const relevance = clampScore(dimsRaw.relevance, 88);

  const weightedDefault = Math.round(
    grammar * 0.3 + vocabulary * 0.25 + fluency * 0.25 + relevance * 0.2,
  );
  const overallScore = clampScore(raw.overallScore, weightedDefault);

  const rawIssues = Array.isArray(raw.issues) ? (raw.issues as Record<string, unknown>[]) : [];
  const issues: RoleplayGrammarIssue[] = rawIssues
    .slice(0, 6)
    .map((item) => {
      const catRaw = String(item.category ?? 'expression').trim().toLowerCase() as RoleplayIssueCategory;
      const category: RoleplayIssueCategory = VALID_ISSUE_CATEGORIES.has(catRaw)
        ? catRaw
        : 'expression';
      return {
        original: String(item.original ?? '').trim(),
        corrected: String(item.corrected ?? '').trim(),
        category,
        explanationZh: String(item.explanationZh ?? '').trim(),
      };
    })
    .filter((i) => Boolean(i.explanationZh && (i.original || i.corrected)));

  const cleanUser = userText.trim();
  const correctedSentence =
    typeof raw.correctedSentence === 'string' && raw.correctedSentence.trim()
      ? raw.correctedSentence.trim()
      : cleanUser;
  const nativeUpgradeEn =
    typeof raw.nativeUpgradeEn === 'string' && raw.nativeUpgradeEn.trim()
      ? raw.nativeUpgradeEn.trim()
      : correctedSentence;

  return {
    overallScore,
    dimensions: {
      grammar,
      vocabulary,
      fluency,
      relevance,
    },
    correctedSentence,
    nativeUpgradeEn,
    issues,
    praiseZh:
      typeof raw.praiseZh === 'string' && raw.praiseZh.trim()
        ? raw.praiseZh.trim()
        : '表达清晰自然，能积极推进情景对话！',
    nextHintEn:
      typeof raw.nextHintEn === 'string' && raw.nextHintEn.trim()
        ? raw.nextHintEn.trim()
        : 'Could you tell me more about that?',
    nextHintZh:
      typeof raw.nextHintZh === 'string' && raw.nextHintZh.trim()
        ? raw.nextHintZh.trim()
        : '你可以结合具体原因或时间细节继续展开回答。',
    providerLabel,
  };
}

export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

/**
 * Parse a single SSE event block (lines separated by `\n`, terminated by `\n\n`).
 */
export function parseSseEventBlock(block: string): ParsedSseEvent | null {
  const lines = block.split(/\r?\n/);
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim() || 'message';
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  const rawPayload = dataLines.join('\n');
  try {
    return {
      event: eventName,
      data: JSON.parse(rawPayload),
    };
  } catch {
    return {
      event: eventName,
      data: rawPayload,
    };
  }
}

/**
 * Convert Float32 PCM samples (-1..1) from Web Audio API into 16-bit little-endian base64 PCM
 * required by Gemini Live API (`audio/pcm;rate=16000`).
 */
export function float32PcmToBase64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Decode 16-bit little-endian base64 PCM returned by Gemini Live API (24kHz) into Float32 samples.
 */
export function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length - (binary.length % 2);
  const sampleCount = len / 2;
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const lo = binary.charCodeAt(i * 2);
    const hi = binary.charCodeAt(i * 2 + 1);
    const val = (hi << 8) | lo;
    const signed = val >= 0x8000 ? val - 0x10000 : val;
    out[i] = signed / 32768;
  }
  return out;
}

export interface TargetExpressionCoverage {
  totalCount: number;
  usedCount: number;
  completionPct: number;
  items: Array<{ expression: string; matched: boolean }>;
}

function extractExpressionKeywords(expr: string): string[] {
  const cleaned = expr
    .toLowerCase()
    .replace(/\.\.\.|[?？!！.,，'"“”()]/g, ' ')
    .trim();
  const stopWords = new Set(['i', 'a', 'an', 'the', 'to', 'is', 'are', 'in', 'on', 'at', 'it', 'of']);
  const words = cleaned.split(/\s+/).filter((w) => w.length >= 2 && !stopWords.has(w));
  return words.length > 0 ? words : cleaned.split(/\s+/).filter(Boolean);
}

/**
 * Evaluate how many scenario target expressions the student has practiced in spoken/written turns.
 */
export function evaluateTargetExpressionCoverage(
  messages: readonly Pick<RoleplayMessage, 'role' | 'textEn'>[],
  targetExpressions: readonly string[],
): TargetExpressionCoverage {
  const cleanTargets = targetExpressions.map((t) => t.trim()).filter(Boolean);
  if (cleanTargets.length === 0) {
    return { totalCount: 0, usedCount: 0, completionPct: 0, items: [] };
  }

  const combinedStudentText = messages
    .filter((m) => m.role === 'user' && m.textEn.trim())
    .map((m) => m.textEn.toLowerCase())
    .join(' ');

  const items = cleanTargets.map((expression) => {
    if (!combinedStudentText) return { expression, matched: false };
    const stem = expression
      .toLowerCase()
      .replace(/\.\.\..*$/, '')
      .replace(/[?？!！.,，]+$/, '')
      .trim();
    if (stem.length >= 4 && combinedStudentText.includes(stem)) {
      return { expression, matched: true };
    }
    const keywords = extractExpressionKeywords(expression);
    const matchedKeywords = keywords.filter((kw) =>
      new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(combinedStudentText),
    );
    const needed = Math.max(1, Math.ceil(keywords.length * 0.65));
    return {
      expression,
      matched: matchedKeywords.length >= needed,
    };
  });

  const usedCount = items.filter((i) => i.matched).length;
  return {
    totalCount: items.length,
    usedCount,
    completionPct: Math.round((usedCount / items.length) * 100),
    items,
  };
}

export interface RoleplaySessionSummary {
  turnCount: number;
  evaluatedCount: number;
  avgOverallScore: number;
  avgGrammar: number;
  avgVocabulary: number;
  avgFluency: number;
  avgRelevance: number;
  totalIssuesCount: number;
}

/**
 * Aggregate real-time error-correction and 4-dimension scores across the active roleplay session.
 */
export function computeRoleplaySessionSummary(
  messages: readonly Pick<RoleplayMessage, 'role' | 'textEn' | 'evaluation'>[],
): RoleplaySessionSummary {
  const studentTurns = messages.filter((m) => m.role === 'user' && Boolean(m.textEn.trim()));
  const evaluated = studentTurns.filter((m) => Boolean(m.evaluation));
  if (evaluated.length === 0) {
    return {
      turnCount: studentTurns.length,
      evaluatedCount: 0,
      avgOverallScore: 0,
      avgGrammar: 0,
      avgVocabulary: 0,
      avgFluency: 0,
      avgRelevance: 0,
      totalIssuesCount: 0,
    };
  }

  let sumOverall = 0;
  let sumGrammar = 0;
  let sumVocab = 0;
  let sumFluency = 0;
  let sumRelevance = 0;
  let totalIssuesCount = 0;

  for (const turn of evaluated) {
    const ev = turn.evaluation!;
    sumOverall += ev.overallScore;
    sumGrammar += ev.dimensions.grammar;
    sumVocab += ev.dimensions.vocabulary;
    sumFluency += ev.dimensions.fluency;
    sumRelevance += ev.dimensions.relevance;
    totalIssuesCount += ev.issues.length;
  }

  const n = evaluated.length;
  return {
    turnCount: studentTurns.length,
    evaluatedCount: n,
    avgOverallScore: Math.round(sumOverall / n),
    avgGrammar: Math.round(sumGrammar / n),
    avgVocabulary: Math.round(sumVocab / n),
    avgFluency: Math.round(sumFluency / n),
    avgRelevance: Math.round(sumRelevance / n),
    totalIssuesCount,
  };
}

export interface VadTurnState {
  speechStartedAt: number | null;
  lastSpeechAt: number | null;
  hasSpeech: boolean;
}

export interface VadTurnStepResult {
  action: 'listening' | 'speech_active' | 'commit_utterance';
  nextState: VadTurnState;
}

/**
 * Pure Voice Activity Detection (VAD) state transition helper for hands-free mic connection.
 */
export function computeVadTurnAction(params: {
  state: VadTurnState;
  rmsLevel: number;
  nowMs: number;
  hasInterimTranscript?: boolean;
  speechThreshold?: number;
  minSpeechMs?: number;
  silenceCommitMs?: number;
}): VadTurnStepResult {
  const speechThreshold = params.speechThreshold ?? 0.045;
  const minSpeechMs = params.minSpeechMs ?? 420;
  const silenceCommitMs = params.silenceCommitMs ?? 1350;

  const { state, rmsLevel, nowMs, hasInterimTranscript = false } = params;
  const isVoiceDetected = rmsLevel >= speechThreshold;

  if (isVoiceDetected) {
    const startedAt = state.speechStartedAt ?? nowMs;
    return {
      action: 'speech_active',
      nextState: {
        speechStartedAt: startedAt,
        lastSpeechAt: nowMs,
        hasSpeech: true,
      },
    };
  }

  if (state.hasSpeech && state.speechStartedAt !== null && state.lastSpeechAt !== null) {
    const spokenDuration = state.lastSpeechAt - state.speechStartedAt;
    const silenceDuration = nowMs - state.lastSpeechAt;
    if (silenceDuration >= silenceCommitMs && (spokenDuration >= minSpeechMs || hasInterimTranscript)) {
      return {
        action: 'commit_utterance',
        nextState: {
          speechStartedAt: null,
          lastSpeechAt: null,
          hasSpeech: false,
        },
      };
    }
    return {
      action: 'speech_active',
      nextState: state,
    };
  }

  return {
    action: 'listening',
    nextState: state,
  };
}
