import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
  type Schema,
} from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import type {
  AiReviewGuideResponse,
  AiStudyPlanResponse,
  MistakeAiExplanation,
  MistakeSimilarQuestion,
  NavSectionId,
  QuizQuestion,
  ReadingArticle,
  SpeakingAiEvaluation,
  SpeechAiCorrectionReport,
  SpeechPracticeScope,
  WritingAiEvaluation,
} from './src/types/learning';
import {
  buildTutorSystemInstruction,
  getAiTutorRole,
  sanitizeChatHistory,
  type AiChatHistoryItem,
  type AiTutorGeminiModel,
} from './src/utils/aiTutorConfig';
import {
  normalizeAiSpeechAssessmentResponse,
  splitEnglishSentences,
} from './src/utils/speakingAiAssessment';
import {
  buildLiveVoiceSystemPrompt,
  buildRoleplayPartnerSystemPrompt,
  extractStreamingEnglishReply,
  normalizeRoleplayEvaluation,
  splitRoleplayReplyAndTranslation,
  type RoleplayHistoryTurn,
  type RoleplayVoiceName,
} from './src/utils/speakingRoleplay';
import { createCoreApiRouter } from './src/core/api/coreApiServer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_NAV_SECTIONS: Set<NavSectionId> = new Set([
  'dashboard',
  'curriculum',
  'vocabulary',
  'grammar',
  'pronunciation',
  'listening',
  'speaking',
  'reading',
  'writing',
  'quiz',
  'mistakes',
  'report',
  'zhongkao',
  'ai_tutor',
  'architecture',
  'settings',
]);

function sanitizeNavSection(raw: unknown, fallback: NavSectionId = 'curriculum'): NavSectionId {
  const s = String(raw ?? '').trim() as NavSectionId;
  return VALID_NAV_SECTIONS.has(s) ? s : fallback;
}

function normalizeEnvSecret(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  const upper = val.toUpperCase();
  if (
    !val ||
    upper === 'MY_GEMINI_API_KEY' ||
    upper === 'YOUR_GEMINI_API_KEY' ||
    upper === 'MY_OPENAI_API_KEY' ||
    upper === 'YOUR_OPENAI_API_KEY' ||
    upper === 'EMPTY' ||
    upper === 'NONE'
  ) {
    return '';
  }
  return val;
}

function getGeminiApiKey(): string {
  return normalizeEnvSecret(process.env.GEMINI_API_KEY) || normalizeEnvSecret(process.env.API_KEY);
}

function getOpenAiApiKey(): string {
  return normalizeEnvSecret(process.env.OPENAI_API_KEY);
}

function redactSecretLikeTokens(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{6,}/g, '[REDACTED_KEY]')
    .replace(/AQ\.[0-9A-Za-z._*-]{4,}/g, '[REDACTED_KEY]')
    .replace(/sk-[0-9A-Za-z_-]{6,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [REDACTED]');
}

function isVertexExpressKey(key: string): boolean {
  return key.startsWith('AQ.');
}

function createGeminiClient(explicitKey?: string): GoogleGenAI {
  const apiKey = explicitKey ?? getGeminiApiKey();
  if (!apiKey) {
    throw new Error('未检测到有效的 GEMINI_API_KEY，请在 Settings > Secrets 中配置有效的 Gemini API 密钥。');
  }
  const useVertex = isVertexExpressKey(apiKey);
  return new GoogleGenAI({
    apiKey,
    ...(useVertex ? { vertexai: true } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedV1BetaClient: { key: string; client: GoogleGenAI } | null = null;

function getV1BetaGeminiClient(explicitKey?: string): GoogleGenAI {
  const apiKey = explicitKey ?? getGeminiApiKey();
  if (!apiKey) {
    throw new Error('未检测到有效的 GEMINI_API_KEY，请在 Settings > Secrets 中配置有效的 Gemini API 密钥。');
  }
  if (cachedV1BetaClient && cachedV1BetaClient.key === apiKey) {
    return cachedV1BetaClient.client;
  }
  const useVertex = isVertexExpressKey(apiKey);
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    ...(useVertex ? { vertexai: true } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedV1BetaClient = { key: apiKey, client };
  return client;
}

type ProviderChoice = 'auto' | 'gemini' | 'openai';

function summarizeSchemaKeys(schema: Schema | undefined, depth = 0): unknown {
  if (!schema || depth > 4) return 'any';
  if (schema.type === Type.OBJECT && schema.properties) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      out[k] = summarizeSchemaKeys(v, depth + 1);
    }
    return out;
  }
  if (schema.type === Type.ARRAY) {
    return [summarizeSchemaKeys(schema.items, depth + 1)];
  }
  if (schema.type === Type.NUMBER || schema.type === Type.INTEGER) return 0;
  if (schema.type === Type.BOOLEAN) return true;
  return 'string';
}

async function invokeOpenAiCompatible<T>(options: {
  systemInstruction: string;
  prompt: string;
  geminiSchema?: Schema;
}): Promise<{ data: T; providerLabel: string }> {
  const openAiKey = getOpenAiApiKey();
  if (!openAiKey) {
    throw new Error(
      '未检测到有效的 OPENAI_API_KEY。请在 Settings > Secrets 中配置 OPENAI_API_KEY（以及可选的 OPENAI_BASE_URL / OPENAI_MODEL），或切换为 Gemini 引擎。',
    );
  }
  if (isVertexExpressKey(openAiKey)) {
    throw new Error(
      '检测到 OPENAI_API_KEY 中填写的是 Google Vertex AI 密钥（AQ. 开头），请改用“Gemini 引擎”或在 Settings > Secrets 中将其配置到 GEMINI_API_KEY。',
    );
  }
  const rawBaseUrl = normalizeEnvSecret(process.env.OPENAI_BASE_URL) || 'https://api.deepseek.com';
  const baseUrl = rawBaseUrl.replace(/\/+$/, '');
  const isDeepSeek = baseUrl.toLowerCase().includes('deepseek.com');
  const configuredModel = normalizeEnvSecret(process.env.OPENAI_MODEL);
  const model =
    configuredModel && !(isDeepSeek && configuredModel === 'gpt-4o-mini')
      ? configuredModel
      : isDeepSeek
        ? 'deepseek-chat'
        : 'gpt-4o-mini';

  const schemaHint = options.geminiSchema
    ? `\nRequired JSON shape:\n${JSON.stringify(summarizeSchemaKeys(options.geminiSchema))}`
    : '';

  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openAiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `${options.systemInstruction}\nYou MUST reply with strictly valid JSON only (no markdown fences).${schemaHint}`,
        },
        {
          role: 'user',
          content: options.prompt,
        },
      ],
    }),
  });

  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    throw new Error(
      `OpenAI 兼容接口 (${baseUrl}, model=${model}) 返回 HTTP ${resp.status}: ${redactSecretLikeTokens(errBody).slice(0, 220)}`,
    );
  }

  const json = (await resp.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = json.choices?.[0]?.message?.content?.trim() ?? '';
  if (!content) {
    throw new Error('OpenAI 兼容接口未返回有效内容，请稍后重试。');
  }
  const cleaned = content.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  return {
    data: JSON.parse(cleaned) as T,
    providerLabel: isDeepSeek ? `DeepSeek AI 引擎 (${model})` : `OpenAI 兼容引擎 (${model})`,
  };
}

async function invokeGemini<T>(
  options: {
    systemInstruction: string;
    prompt: string;
    geminiSchema: Schema;
  },
  explicitKey?: string,
): Promise<{ data: T; providerLabel: string }> {
  const apiKey = explicitKey ?? getGeminiApiKey();
  const ai = createGeminiClient(apiKey);
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: options.prompt,
    config: {
      systemInstruction: options.systemInstruction,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
      responseMimeType: 'application/json',
      responseSchema: options.geminiSchema,
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini AI 未返回有效内容，请稍后重试。');
  }
  return {
    data: JSON.parse(rawText) as T,
    providerLabel: 'Gemini AI 引擎',
  };
}

async function callStructuredAi<T>(options: {
  systemInstruction: string;
  prompt: string;
  geminiSchema: Schema;
  preferredProvider?: ProviderChoice;
}): Promise<{ data: T; providerLabel: string }> {
  const pref: ProviderChoice =
    options.preferredProvider === 'gemini' || options.preferredProvider === 'openai'
      ? options.preferredProvider
      : 'auto';

  const geminiKey = getGeminiApiKey();
  const openAiKey = getOpenAiApiKey();
  const hasGemini = Boolean(geminiKey);
  const hasOpenAi = Boolean(openAiKey);

  if (pref === 'openai') {
    return invokeOpenAiCompatible<T>(options);
  }
  if (pref === 'gemini') {
    return invokeGemini<T>(options, geminiKey);
  }

  // Auto mode: prefer Gemini if configured; gracefully fall back to OpenAI-compatible if Gemini fails
  if (hasGemini) {
    try {
      return await invokeGemini<T>(options, geminiKey);
    } catch (geminiErr) {
      if (hasOpenAi && !isVertexExpressKey(openAiKey)) {
        return await invokeOpenAiCompatible<T>(options);
      }
      throw geminiErr;
    }
  }

  if (hasOpenAi) {
    return invokeOpenAiCompatible<T>(options);
  }

  throw new Error('未检测到有效的 GEMINI_API_KEY 或 OPENAI_API_KEY，请在 Settings > Secrets 中配置后再重试。');
}

function formatAiError(err: unknown, defaultMsg: string): { status: number; message: string } {
  const rawMsg = redactSecretLikeTokens(err instanceof Error ? err.message : String(err ?? ''));
  if (rawMsg.includes('Google Vertex AI')) {
    return { status: 400, message: rawMsg };
  }
  if (
    rawMsg.includes('GEMINI_API_KEY') ||
    rawMsg.includes('OPENAI_API_KEY') ||
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('API key not valid') ||
    rawMsg.includes('UNAUTHENTICATED') ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('401') ||
    rawMsg.includes('403')
  ) {
    return {
      status: 401,
      message:
        'AI API 密钥无效或权限不足。请在 AI Studio 的 Settings > Secrets 面板中重新选择或配置有效的 GEMINI_API_KEY（以 AIza 开头的 Google AI Studio 密钥），或配置有效的 OpenAI 兼容密钥（OPENAI_API_KEY + OPENAI_BASE_URL + OPENAI_MODEL）后重试。',
    };
  }
  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: '当前 AI API 请求配额已达上限，请稍后再试，或在 Settings > Secrets 中切换启用计费的密钥。',
    };
  }
  if (rawMsg.trim()) {
    return { status: 500, message: `${defaultMsg}：${rawMsg.slice(0, 180)}` };
  }
  return { status: 500, message: defaultMsg };
}

interface RawGeneratedQuestion {
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanationZh: string;
  knowledgeLabel?: string;
}

interface RawGeneratedSentence {
  en: string;
  zh: string;
  grammarNote?: string;
  structureLabel?: string;
  keyWords?: { word: string; meaning: string }[];
}

interface RawGeneratedArticle {
  titleEn: string;
  titleZh: string;
  lexile?: string;
  keyPhrases?: string[];
  sentences: RawGeneratedSentence[];
  questions: RawGeneratedQuestion[];
}

function normalizeGeneratedReadings(
  rawArticles: RawGeneratedArticle[],
  targetLexile: number,
): { readings: ReadingArticle[]; questions: QuizQuestion[] } {
  const batchStamp = Date.now().toString(36);
  const readings: ReadingArticle[] = [];
  const questions: QuizQuestion[] = [];

  rawArticles.slice(0, 3).forEach((item, idx) => {
    const articleId = `ai-rd-${batchStamp}-${idx + 1}`;
    const safeTitleEn = (item.titleEn || `Science Discovery ${idx + 1}`).trim();
    const safeTitleZh = (item.titleZh || `科普阅读 ${idx + 1}`).trim();
    const lexileStr = item.lexile?.trim() || `~${targetLexile}L`;

    const sentences = (Array.isArray(item.sentences) ? item.sentences : [])
      .filter((s) => s && typeof s.en === 'string' && s.en.trim().length > 0)
      .map((s, sIdx) => ({
        id: `${articleId}-s${sIdx + 1}`,
        en: s.en.trim(),
        zh: (s.zh || '').trim(),
        keyWords: Array.isArray(s.keyWords)
          ? s.keyWords
              .filter((kw) => kw && kw.word && kw.meaning)
              .slice(0, 4)
              .map((kw) => ({ word: String(kw.word).trim(), meaning: String(kw.meaning).trim() }))
          : [],
        grammarNote: (s.grammarNote || '注意主干结构与关键连接词。').trim(),
        structureLabel: (s.structureLabel || `第 ${sIdx + 1} 句`).trim(),
      }));

    const questionIds: string[] = [];
    const rawQs = Array.isArray(item.questions) ? item.questions : [];
    rawQs.slice(0, 5).forEach((q, qIdx) => {
      if (!q || typeof q.prompt !== 'string' || !Array.isArray(q.options) || q.options.length < 2) {
        return;
      }
      const cleanOptions = q.options.map((opt) => String(opt).trim()).filter(Boolean);
      if (cleanOptions.length < 2) return;

      let matchedAnswer = String(q.correctAnswer ?? '').trim();
      if (!cleanOptions.includes(matchedAnswer)) {
        const letterIdx = ['A', 'B', 'C', 'D'].indexOf(matchedAnswer.toUpperCase());
        if (letterIdx >= 0 && cleanOptions[letterIdx]) {
          matchedAnswer = cleanOptions[letterIdx];
        } else {
          matchedAnswer = cleanOptions[0];
        }
      }

      const qId = `ai-q-${batchStamp}-${idx + 1}-${qIdx + 1}`;
      questionIds.push(qId);
      questions.push({
        id: qId,
        knowledgeId: `reading-ai-${articleId}`,
        knowledgeLabel: (q.knowledgeLabel || '中考科普阅读理解').trim(),
        module: 'reading',
        type: 'single_choice',
        difficulty: 2,
        prompt: q.prompt.trim(),
        options: cleanOptions,
        correctAnswer: matchedAnswer,
        explanationZh: (q.explanationZh || '请回到原文定位关键句核对细节。').trim(),
        points: 10,
        source: 'AI生成',
      });
    });

    if (sentences.length > 0) {
      readings.push({
        id: articleId,
        title: `${safeTitleEn}（${safeTitleZh}）`,
        genre: '科普文章',
        level: '中考专项',
        lexile: lexileStr,
        source: 'AI生成',
        sentences,
        keyPhrases: Array.isArray(item.keyPhrases)
          ? item.keyPhrases.map((p) => String(p).trim()).filter(Boolean).slice(0, 8)
          : [],
        questionIds,
      });
    }
  });

  return { readings, questions };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      runtime: 'node-express',
      coreApiV1: true,
      providers: {
        geminiConfigured: Boolean(getGeminiApiKey()),
        openAiConfigured: Boolean(getOpenAiApiKey()),
      },
    });
  });

  // 1. AI Reading Generator (existing)
  app.post('/api/reading/generate', async (req, res) => {
    try {
      const rawLexile = Number(req.body?.targetLexile ?? 700);
      const targetLexile = Number.isFinite(rawLexile)
        ? Math.min(950, Math.max(550, Math.round(rawLexile)))
        : 700;
      const topicHint = typeof req.body?.topicHint === 'string' ? req.body.topicHint.trim().slice(0, 120) : '';
      const existingTitles = Array.isArray(req.body?.existingTitles)
        ? req.body.existingTitles.map((t: unknown) => String(t)).slice(0, 20)
        : [];

      const prompt = [
        `Generate exactly 3 distinct, engaging, original English popular-science reading passages suitable for Chinese middle-school Zhongkao (中考) students at approximately ${targetLexile}L Lexile difficulty (between ${targetLexile - 30}L and ${targetLexile + 30}L).`,
        topicHint
          ? `Topic focus requested by the student: "${topicHint}". Make sure the 3 passages cover interesting sub-angles around this or related popular-science themes.`
          : 'Choose 3 diverse, fascinating popular-science topics (e.g., nature/biology, everyday technology, space/earth science, or psychology/learning).',
        existingTitles.length > 0
          ? `Do NOT repeat or duplicate any of these existing titles: ${existingTitles.join('; ')}.`
          : '',
        'Strict requirements for EACH of the 3 passages:',
        '- 7 to 9 natural, clear sentences (~170–220 English words total) matching ~700L Lexile.',
        '- For EVERY sentence provide: en, zh, structureLabel, grammarNote, and keyWords (1-2 key words with Chinese meaning).',
        '- Provide 4 to 6 keyPhrases (English phrase with short Chinese meaning).',
        '- Provide EXACTLY 5 Zhongkao-style reading comprehension multiple-choice questions.',
        '- Each question MUST have 4 distinct English options, correctAnswer MUST match ONE exact string from options verbatim, and explanationZh in Chinese.',
      ]
        .filter(Boolean)
        .join('\n');

      const { data: parsed } = await callStructuredAi<{ articles?: RawGeneratedArticle[] }>({
        systemInstruction:
          'You are an experienced Chinese Zhongkao (junior high school) English curriculum designer and popular-science writer. Output strictly valid JSON matching the requested schema.',
        prompt,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            articles: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  titleEn: { type: Type.STRING },
                  titleZh: { type: Type.STRING },
                  lexile: { type: Type.STRING },
                  keyPhrases: { type: Type.ARRAY, items: { type: Type.STRING } },
                  sentences: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        en: { type: Type.STRING },
                        zh: { type: Type.STRING },
                        structureLabel: { type: Type.STRING },
                        grammarNote: { type: Type.STRING },
                        keyWords: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              word: { type: Type.STRING },
                              meaning: { type: Type.STRING },
                            },
                            required: ['word', 'meaning'],
                          },
                        },
                      },
                      required: ['en', 'zh', 'structureLabel', 'grammarNote', 'keyWords'],
                    },
                  },
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        prompt: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctAnswer: { type: Type.STRING },
                        explanationZh: { type: Type.STRING },
                        knowledgeLabel: { type: Type.STRING },
                      },
                      required: ['prompt', 'options', 'correctAnswer', 'explanationZh'],
                    },
                  },
                },
                required: ['titleEn', 'titleZh', 'lexile', 'keyPhrases', 'sentences', 'questions'],
              },
            },
          },
          required: ['articles'],
        },
      });

      if (!Array.isArray(parsed.articles) || parsed.articles.length === 0) {
        res.status(502).json({ error: 'AI 返回的数据格式不完整，请重试。' });
        return;
      }

      const normalized = normalizeGeneratedReadings(parsed.articles, targetLexile);
      if (normalized.readings.length === 0) {
        res.status(502).json({ error: '未能解析出有效科普短文，请重试。' });
        return;
      }

      res.json({
        targetLexile,
        readings: normalized.readings,
        questions: normalized.questions,
      });
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 生成阅读短文失败');
      res.status(status).json({ error: message });
    }
  });

  // 2. AI Writing Evaluator (Zhongkao Rubric — supports Gemini & OpenAI-compatible providers)
  app.post('/api/writing/evaluate', async (req, res) => {
    try {
      const essayText = typeof req.body?.essayText === 'string' ? req.body.essayText.trim() : '';
      if (essayText.length < 15) {
        res.status(400).json({ error: '请先输入至少 15 个字符的英语作文后再提交 AI 批改。' });
        return;
      }
      const promptTitle = String(req.body?.promptTitle ?? '初中英语写作').slice(0, 120);
      const instructionZh = String(req.body?.instructionZh ?? '').slice(0, 300);
      const minWords = Number(req.body?.minWords ?? 60);
      const targetTenses = Array.isArray(req.body?.targetTenses)
        ? req.body.targetTenses.map((t: unknown) => String(t)).slice(0, 6)
        : [];
      const preferredProvider = req.body?.preferredProvider as ProviderChoice | undefined;

      const prompt = [
        `Grade the following Chinese junior high school (中考英语) student essay according to the standard 15-point Zhongkao English writing rubric.`,
        `Writing Prompt Title: ${promptTitle}`,
        instructionZh ? `Task Requirements: ${instructionZh}` : '',
        `Minimum Word Count Target: ${minWords} words.`,
        targetTenses.length > 0 ? `Recommended Tenses: ${targetTenses.join(', ')}` : '',
        `Student Essay:\n"""\n${essayText.slice(0, 3500)}\n"""`,
        'Return strict JSON with:',
        '- predictedScore: number (0 to 15, supports 0.5 increments, e.g. 12.5)',
        '- maxScore: 15',
        '- gradeBand: Chinese Zhongkao band label, e.g. "一档高分 (13-15分)" / "二档良好 (10-12.5分)" / "三档中等 (7-9.5分)" / "四档待提升 (0-6.5分)"',
        '- subScores: { content (0-4), grammar (0-4), vocabulary (0-4), coherence (0-3) }',
        '- grammarFixes: array of 1 to 6 concrete grammar/spelling/tense corrections { original, corrected, reasonZh } where `original` is an exact substring from the student essay and `corrected` is the exact replacement appearing in revisedEssay',
        '- wordUpgrades: array of 2 to 5 vocabulary/expression upgrade suggestions { basic, upgraded, usageZh } where `basic` appears in the student essay and `upgraded` appears in revisedEssay',
        '- coherenceFixes: array of 1 to 4 logic/transition/sentence-flow adjustments { original, revised, reasonZh } where `original` is an exact phrase/clause from the student essay and `revised` is the smoother logical expression appearing in revisedEssay',
        '- revisedEssay: the complete revised English essay incorporating all grammarFixes, wordUpgrades, and coherenceFixes naturally (keep the student’s core ideas while elevating it to a high-scoring Zhongkao essay)',
        '- summaryZh: concise encouraging Chinese teacher evaluation (2-3 sentences)',
      ]
        .filter(Boolean)
        .join('\n');

      const { data, providerLabel } = await callStructuredAi<Omit<WritingAiEvaluation, 'providerLabel'>>({
        systemInstruction:
          'You are a senior Chinese Zhongkao (中考) English writing examiner. Give accurate, constructive, encouraging feedback in Chinese while keeping English corrections idiomatic for middle-school level. Ensure every `corrected`, `upgraded`, and `revised` snippet matches the exact wording inside `revisedEssay`.',
        prompt,
        preferredProvider,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            predictedScore: { type: Type.NUMBER },
            maxScore: { type: Type.NUMBER },
            gradeBand: { type: Type.STRING },
            subScores: {
              type: Type.OBJECT,
              properties: {
                content: { type: Type.NUMBER },
                grammar: { type: Type.NUMBER },
                vocabulary: { type: Type.NUMBER },
                coherence: { type: Type.NUMBER },
              },
              required: ['content', 'grammar', 'vocabulary', 'coherence'],
            },
            grammarFixes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  original: { type: Type.STRING },
                  corrected: { type: Type.STRING },
                  reasonZh: { type: Type.STRING },
                },
                required: ['original', 'corrected', 'reasonZh'],
              },
            },
            wordUpgrades: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  basic: { type: Type.STRING },
                  upgraded: { type: Type.STRING },
                  usageZh: { type: Type.STRING },
                },
                required: ['basic', 'upgraded', 'usageZh'],
              },
            },
            coherenceFixes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  original: { type: Type.STRING },
                  revised: { type: Type.STRING },
                  reasonZh: { type: Type.STRING },
                },
                required: ['original', 'revised', 'reasonZh'],
              },
            },
            revisedEssay: { type: Type.STRING },
            summaryZh: { type: Type.STRING },
          },
          required: [
            'predictedScore',
            'maxScore',
            'gradeBand',
            'subScores',
            'grammarFixes',
            'wordUpgrades',
            'coherenceFixes',
            'revisedEssay',
            'summaryZh',
          ],
        },
      });

      const result: WritingAiEvaluation = {
        predictedScore: Math.max(0, Math.min(15, Number(data.predictedScore) || 0)),
        maxScore: 15,
        gradeBand: String(data.gradeBand || '中考作文预测评估'),
        subScores: {
          content: Math.max(0, Math.min(4, Number(data.subScores?.content) || 0)),
          grammar: Math.max(0, Math.min(4, Number(data.subScores?.grammar) || 0)),
          vocabulary: Math.max(0, Math.min(4, Number(data.subScores?.vocabulary) || 0)),
          coherence: Math.max(0, Math.min(3, Number(data.subScores?.coherence) || 0)),
        },
        grammarFixes: Array.isArray(data.grammarFixes) ? data.grammarFixes.slice(0, 6) : [],
        wordUpgrades: Array.isArray(data.wordUpgrades) ? data.wordUpgrades.slice(0, 6) : [],
        coherenceFixes: Array.isArray(data.coherenceFixes) ? data.coherenceFixes.slice(0, 5) : [],
        revisedEssay: typeof data.revisedEssay === 'string' ? data.revisedEssay.trim() : '',
        summaryZh: String(data.summaryZh || '已完成作文综合批改，请结合上方建议逐句润色。'),
        providerLabel,
      };

      res.json(result);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 作文批改失败');
      res.status(status).json({ error: message });
    }
  });

  // 3. AI Speaking Pronunciation Evaluator
  app.post('/api/speaking/evaluate', async (req, res) => {
    try {
      const targetText = typeof req.body?.targetText === 'string' ? req.body.targetText.trim() : '';
      const spokenText = typeof req.body?.spokenText === 'string' ? req.body.spokenText.trim() : '';
      const scenarioTitle = String(req.body?.scenarioTitle ?? '口语对话训练').slice(0, 100);
      if (!targetText || !spokenText) {
        res.status(400).json({ error: '缺少标准文本或识别到的朗读文本，请先完成语音识别后再评估。' });
        return;
      }

      const prompt = [
        `Evaluate a Chinese middle-school student's English speaking attempt by comparing the target dialogue sentence with the Web Speech API recognized transcript.`,
        `Scenario: ${scenarioTitle}`,
        `Target Sentence: "${targetText}"`,
        `Recognized Speech Transcript: "${spokenText}"`,
        'Return strict JSON with:',
        '- score: integer 0-100 representing overall pronunciation accuracy & intelligibility',
        '- accuracyPct: integer 0-100 representing word/phonetic match rate',
        '- fluencyNote: concise Chinese note on fluency/linking/rhythm',
        '- intonationNote: concise Chinese note on sentence stress and rising/falling intonation',
        '- improvementTips: array of 2 to 4 actionable Chinese pronunciation/linking tips citing specific words from the target sentence',
      ].join('\n');

      const { data, providerLabel } = await callStructuredAi<Omit<SpeakingAiEvaluation, 'providerLabel'>>({
        systemInstruction:
          'You are an encouraging Chinese junior high school English pronunciation coach. Give practical Chinese feedback focusing on word stress, linking, vowel clarity, and intonation.',
        prompt,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            score: { type: Type.NUMBER },
            accuracyPct: { type: Type.NUMBER },
            fluencyNote: { type: Type.STRING },
            intonationNote: { type: Type.STRING },
            improvementTips: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['score', 'accuracyPct', 'fluencyNote', 'intonationNote', 'improvementTips'],
        },
      });

      const result: SpeakingAiEvaluation = {
        score: Math.max(0, Math.min(100, Math.round(Number(data.score) || 0))),
        accuracyPct: Math.max(0, Math.min(100, Math.round(Number(data.accuracyPct) || 0))),
        fluencyNote: String(data.fluencyNote || '整体语流较清晰，注意句内意群停顿。'),
        intonationNote: String(data.intonationNote || '注意实词重读与句尾升降调。'),
        improvementTips: Array.isArray(data.improvementTips) ? data.improvementTips.slice(0, 4) : [],
        providerLabel,
      };

      res.json(result);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 口语评估失败');
      res.status(status).json({ error: message });
    }
  });

  // 3b. AI Sentence & Paragraph Speech Recognition, Word/Sentence Error Correction & 100-Point Scoring
  app.post('/api/speaking/ai-assess', async (req, res) => {
    try {
      const targetText =
        typeof req.body?.targetText === 'string' ? req.body.targetText.trim().slice(0, 2500) : '';
      const rawSpokenText =
        typeof req.body?.spokenText === 'string' ? req.body.spokenText.trim().slice(0, 2500) : '';
      const rawAudioBase64 =
        typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      const rawAudioMimeType =
        typeof req.body?.audioMimeType === 'string' ? req.body.audioMimeType.trim() : 'audio/webm';
      const scenarioTitle = String(req.body?.scenarioTitle ?? '英语句段朗读评测').slice(0, 120);
      const preferredProvider = req.body?.preferredProvider as ProviderChoice | undefined;

      if (!targetText) {
        res.status(400).json({ error: '缺少标准朗读文本，请先选择或输入需要跟读的句子或段落。' });
        return;
      }

      const targetSentences = splitEnglishSentences(targetText);
      const mode: SpeechPracticeScope =
        req.body?.mode === 'paragraph' || (req.body?.mode !== 'sentence' && targetSentences.length > 1)
          ? 'paragraph'
          : 'sentence';

      let recognizedText = rawSpokenText;
      let recognitionSource = rawSpokenText ? 'Web Speech 实时识别文本' : '';

      // Step 1: When recorded audio is provided, transcribe verbatim via Gemini 3.5 Transcribe
      if (rawAudioBase64) {
        const cleanBase64 = rawAudioBase64.replace(/^data:audio\/[a-zA-Z0-9.+-]+;base64,/, '');
        if (!cleanBase64 || cleanBase64.length > 12 * 1024 * 1024) {
          res.status(400).json({ error: '音频数据为空或体积过大，请缩短单次录音时长（建议 60 秒以内）。' });
          return;
        }

        const safeMimeType = /^audio\/[a-zA-Z0-9.+-]+$/.test(rawAudioMimeType.split(';')[0])
          ? rawAudioMimeType.split(';')[0]
          : 'audio/webm';

        const geminiKey = getGeminiApiKey();
        if (geminiKey) {
          try {
            const ai = createGeminiClient(geminiKey);
            const transcribeResp = await ai.models.generateContent({
              model: 'gemini-3.5-transcribe',
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: safeMimeType,
                      data: cleanBase64,
                    },
                  },
                  {
                    text: [
                      'Transcribe the Chinese middle-school student reading English aloud verbatim.',
                      'Important: preserve actual spoken words faithfully without silently auto-correcting mispronounced or omitted words.',
                      `Reference context (do not copy missing words): "${targetText.slice(0, 400)}"`,
                      'Return ONLY the plain English transcript text.',
                    ].join('\n'),
                  },
                ],
              },
            });
            const transcribed = (transcribeResp.text ?? '').trim();
            if (transcribed) {
              recognizedText = transcribed;
              recognitionSource = 'Gemini 3.5 Transcribe 语音识别';
            }
          } catch (transcribeErr) {
            if (!recognizedText) {
              throw transcribeErr;
            }
          }
        } else if (!recognizedText) {
          res.status(401).json({
            error:
              '录音音频转写需要有效的 GEMINI_API_KEY。请在 Settings > Secrets 配置密钥，或使用浏览器实时语音识别/手动输入识别文本后再评测。',
          });
          return;
        }
      }

      if (!recognizedText) {
        res.status(400).json({
          error: '未能识别到有效英文朗读文本，请靠近麦克风清晰朗读后重试，或先输入文本进行比对纠错。',
        });
        return;
      }

      const numberedSentences = targetSentences
        .map((s, idx) => `${idx + 1}. ${s}`)
        .join('\n');

      const prompt = [
        `Assess a Chinese junior high school student's English pronunciation and reading performance (${mode === 'paragraph' ? 'Paragraph Reading' : 'Sentence Reading'}) on a 100-point scale.`,
        `Practice Title: ${scenarioTitle}`,
        `Target ${mode === 'paragraph' ? 'Paragraph' : 'Sentence'}:\n"""\n${targetText}\n"""`,
        numberedSentences ? `Target Sentences Breakdown (${targetSentences.length}):\n${numberedSentences}` : '',
        `Recognized Spoken Transcript (${recognitionSource}):\n"""\n${recognizedText}\n"""`,
        'Evaluation instructions:',
        '- Grade strictly and constructively on a 0-100 scale (`overallScore`) plus 4 sub-scores (`accuracy`, `fluency`, `integrity`, `intonation` each 0-100).',
        '- For `wordCorrections`, focus ONLY on mispronounced, omitted, extra, or key difficult words (max 12 items), providing accurate IPA and specific Chinese mouth-shape/phoneme/ending tips.',
        '- For `sentenceFeedback`, output ONE diagnostic entry per target sentence in the exact order above with `sentenceEn`, `score` (0-100), and `correctionZh`.',
        '- Provide concise Chinese `fluencyNoteZh`, `intonationNoteZh`, `summaryZh`, and 2-4 `actionableTips`.',
      ]
        .filter(Boolean)
        .join('\n');

      const { data, providerLabel } = await callStructuredAi<Record<string, unknown>>({
        systemInstruction:
          'You are a senior Chinese Zhongkao (中考) English speaking examiner and phonetics coach. Diagnose pronunciation errors accurately at both word and sentence levels, give IPA phonetic references, and write encouraging, concrete Chinese feedback.',
        prompt,
        preferredProvider,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            overallScore: { type: Type.NUMBER },
            gradeLevel: { type: Type.STRING },
            dimensions: {
              type: Type.OBJECT,
              properties: {
                accuracy: { type: Type.NUMBER },
                fluency: { type: Type.NUMBER },
                integrity: { type: Type.NUMBER },
                intonation: { type: Type.NUMBER },
              },
              required: ['accuracy', 'fluency', 'integrity', 'intonation'],
            },
            wordCorrections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  targetWord: { type: Type.STRING },
                  spokenWord: { type: Type.STRING },
                  status: { type: Type.STRING },
                  ipa: { type: Type.STRING },
                  issueZh: { type: Type.STRING },
                  tipZh: { type: Type.STRING },
                },
                required: ['targetWord', 'spokenWord', 'status', 'issueZh', 'tipZh'],
              },
            },
            sentenceFeedback: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sentenceEn: { type: Type.STRING },
                  score: { type: Type.NUMBER },
                  correctionZh: { type: Type.STRING },
                },
                required: ['sentenceEn', 'score', 'correctionZh'],
              },
            },
            fluencyNoteZh: { type: Type.STRING },
            intonationNoteZh: { type: Type.STRING },
            summaryZh: { type: Type.STRING },
            actionableTips: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'overallScore',
            'gradeLevel',
            'dimensions',
            'wordCorrections',
            'sentenceFeedback',
            'fluencyNoteZh',
            'intonationNoteZh',
            'summaryZh',
            'actionableTips',
          ],
        },
      });

      const report: SpeechAiCorrectionReport = normalizeAiSpeechAssessmentResponse({
        raw: data,
        targetText,
        recognizedText,
        scope: mode,
        providerLabel,
        recognitionSource: recognitionSource || 'AI 语音评测',
      });

      res.json(report);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 语音识别与纠错打分失败');
      res.status(status).json({ error: message });
    }
  });

  // 3c. Gemini Open-Ended Roleplay Conversation + Real-Time Streaming Error Correction (SSE)
  app.post('/api/speaking/roleplay/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const sendSse = (event: string, payload: unknown) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const scenarioTitle = String(req.body?.scenarioTitle ?? '英语自由角色扮演').trim().slice(0, 100);
      const scenarioTitleEn = String(req.body?.scenarioTitleEn ?? 'Free Speaking Roleplay').trim().slice(0, 120);
      const aiRoleName = String(req.body?.aiRoleName ?? 'Speaking Partner').trim().slice(0, 80);
      const aiRoleDesc = String(req.body?.aiRoleDesc ?? 'Friendly English speaking coach').trim().slice(0, 320);
      const userRoleName = String(req.body?.userRoleName ?? 'Student').trim().slice(0, 60);
      const targetExpressions = Array.isArray(req.body?.targetExpressions)
        ? req.body.targetExpressions.map((x: unknown) => String(x ?? '').trim()).filter(Boolean).slice(0, 8)
        : [];
      const rawHistory = Array.isArray(req.body?.history)
        ? (req.body.history as RoleplayHistoryTurn[])
            .slice(-12)
            .map((h) => ({
              role: h?.role === 'user' ? ('user' as const) : ('ai' as const),
              textEn: String(h?.textEn ?? '').trim().slice(0, 600),
            }))
            .filter((h) => Boolean(h.textEn))
        : [];
      const mode: 'full' | 'evaluate_only' =
        req.body?.mode === 'evaluate_only' ? 'evaluate_only' : 'full';
      const preferredProvider = req.body?.preferredProvider as ProviderChoice | undefined;

      let userText =
        typeof req.body?.userText === 'string' ? req.body.userText.trim().slice(0, 1200) : '';
      const rawAudioBase64 =
        typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      const rawAudioMimeType =
        typeof req.body?.audioMimeType === 'string' ? req.body.audioMimeType.trim() : 'audio/webm';

      let transcriptSource: 'gemini_transcribe' | 'web_speech' | 'typed' = userText
        ? 'typed'
        : 'gemini_transcribe';

      if (rawAudioBase64 && !userText) {
        const cleanBase64 = rawAudioBase64.replace(/^data:audio\/[a-zA-Z0-9.+-]+;base64,/, '');
        if (!cleanBase64 || cleanBase64.length > 12 * 1024 * 1024) {
          sendSse('error', { status: 400, message: '录音音频为空或体积过大，请控制在 60 秒以内。' });
          res.end();
          return;
        }
        const safeMimeType = /^audio\/[a-zA-Z0-9.+-]+$/.test(rawAudioMimeType.split(';')[0])
          ? rawAudioMimeType.split(';')[0]
          : 'audio/webm';

        const geminiKey = getGeminiApiKey();
        if (!geminiKey) {
          sendSse('error', {
            status: 401,
            message: '语音转写需要有效的 GEMINI_API_KEY，请在 Settings > Secrets 配置密钥或改用浏览器语音听写/文字输入。',
          });
          res.end();
          return;
        }

        sendSse('eval_stage', { stage: 'transcribing', message: 'Gemini 3.5 Transcribe 正在识别你的英语语音...' });
        const ai = createGeminiClient(geminiKey);
        const transcribeResp = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: safeMimeType,
                  data: cleanBase64,
                },
              },
              {
                text: [
                  'Transcribe what the Chinese middle-school student actually said in English verbatim.',
                  'Preserve grammatical errors or hesitations faithfully without silently fixing them.',
                  `Conversation topic: ${scenarioTitleEn}`,
                  'Return ONLY the plain English transcript text.',
                ].join('\n'),
              },
            ],
          },
        });
        userText = (transcribeResp.text ?? '').trim();
        transcriptSource = 'gemini_transcribe';
        if (!userText) {
          sendSse('error', {
            status: 400,
            message: '未能识别到清晰英文语音，请靠近麦克风重新录制，或直接在下方输入英文对话。',
          });
          res.end();
          return;
        }
        sendSse('transcript', { text: userText, source: transcriptSource });
      }

      if (!userText) {
        sendSse('error', { status: 400, message: '请先说话录音或输入一句英文对话内容。' });
        res.end();
        return;
      }

      const geminiKey = getGeminiApiKey();
      const openAiKey = getOpenAiApiKey();
      const useGemini =
        preferredProvider === 'gemini' ||
        (preferredProvider !== 'openai' && Boolean(geminiKey));

      if (!useGemini && !openAiKey) {
        sendSse('error', {
          status: 401,
          message: '未检测到有效的 GEMINI_API_KEY 或 OPENAI_API_KEY，请在 Settings > Secrets 中配置后再重试。',
        });
        res.end();
        return;
      }

      sendSse('eval_stage', {
        stage: 'analyzing',
        message: '正在流式生成角色回复，并同步诊断语法、用词与地道表达...',
      });

      const historyTranscript = rawHistory
        .map((h) => `${h.role === 'user' ? userRoleName : aiRoleName}: ${h.textEn}`)
        .join('\n');

      const evalPrompt = [
        `Evaluate the Chinese junior high school student's latest English utterance inside an open-ended spoken roleplay.`,
        `Scenario: ${scenarioTitleEn} (${scenarioTitle})`,
        `Partner Role: ${aiRoleName}`,
        historyTranscript ? `Previous Dialogue:\n${historyTranscript}` : '',
        `Student's Utterance to Evaluate:\n"${userText}"`,
        'Evaluation rules:',
        '- Grade fairly and encouragingly for a Chinese junior high student (CEFR A2-B1) across 4 dimensions (0-100): `grammar`, `vocabulary`, `fluency`, `relevance`, plus `overallScore`.',
        '- `correctedSentence`: minimally corrected natural English version of what the student meant (if already completely natural, repeat it cleanly).',
        '- `nativeUpgradeEn`: a slightly more idiomatic, high-scoring Zhongkao oral English upgrade sentence.',
        '- `issues`: array (0 to 5 items) listing specific grammar/tense/preposition/vocabulary/expression issues found in the student utterance. If there are no errors, return an empty array `[]`.',
        '- `praiseZh`: 1 concise encouraging Chinese sentence praising what the student did well.',
        '- `nextHintEn` & `nextHintZh`: 1 helpful suggested sentence starter (English + Chinese) the student could say next in this conversation.',
      ]
        .filter(Boolean)
        .join('\n');

      const evalSchema: Schema = {
        type: Type.OBJECT,
        properties: {
          overallScore: { type: Type.NUMBER },
          dimensions: {
            type: Type.OBJECT,
            properties: {
              grammar: { type: Type.NUMBER },
              vocabulary: { type: Type.NUMBER },
              fluency: { type: Type.NUMBER },
              relevance: { type: Type.NUMBER },
            },
            required: ['grammar', 'vocabulary', 'fluency', 'relevance'],
          },
          correctedSentence: { type: Type.STRING },
          nativeUpgradeEn: { type: Type.STRING },
          issues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                original: { type: Type.STRING },
                corrected: { type: Type.STRING },
                category: { type: Type.STRING },
                explanationZh: { type: Type.STRING },
              },
              required: ['original', 'corrected', 'category', 'explanationZh'],
            },
          },
          praiseZh: { type: Type.STRING },
          nextHintEn: { type: Type.STRING },
          nextHintZh: { type: Type.STRING },
        },
        required: [
          'overallScore',
          'dimensions',
          'correctedSentence',
          'nativeUpgradeEn',
          'issues',
          'praiseZh',
          'nextHintEn',
          'nextHintZh',
        ],
      };

      const runEvaluationTask = async () => {
        const evalResult = await callStructuredAi<Record<string, unknown>>({
          systemInstruction:
            'You are an expert Chinese Zhongkao English speaking coach and real-time error-correction tutor. Identify concrete grammar, tense, article, preposition, or Chinglish expression errors accurately and give crisp Chinese explanations.',
          prompt: evalPrompt,
          geminiSchema: evalSchema,
          preferredProvider,
        });
        const normalizedEval = normalizeRoleplayEvaluation(
          evalResult.data,
          userText,
          evalResult.providerLabel,
        );
        sendSse('eval_done', normalizedEval);
      };

      const runReplyStreamTask = async () => {
        if (mode === 'evaluate_only') return;

        const partnerSystemPrompt = buildRoleplayPartnerSystemPrompt({
          scenarioTitle,
          scenarioTitleEn,
          aiRoleName,
          aiRoleDesc,
          userRoleName,
          targetExpressions,
        });

        if (useGemini && geminiKey) {
          const ai = createGeminiClient(geminiKey);
          const contents = [
            ...rawHistory.map((h) => ({
              role: h.role === 'user' ? ('user' as const) : ('model' as const),
              parts: [{ text: h.textEn }],
            })),
            { role: 'user' as const, parts: [{ text: userText }] },
          ];

          const stream = await ai.models.generateContentStream({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction: partnerSystemPrompt,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });

          let fullRaw = '';
          let sentEnLen = 0;
          for await (const chunk of stream) {
            if (clientClosed) break;
            const piece = chunk.text ?? '';
            if (!piece) continue;
            fullRaw += piece;
            const currentEn = extractStreamingEnglishReply(fullRaw);
            if (currentEn.length > sentEnLen) {
              const delta = currentEn.slice(sentEnLen);
              sentEnLen = currentEn.length;
              sendSse('reply_delta', { delta });
            }
          }

          const { textEn, textZh } = splitRoleplayReplyAndTranslation(fullRaw);
          sendSse('reply_done', {
            textEn: textEn || fullRaw.trim(),
            textZh,
            providerLabel: 'Gemini 4 Hydrogen 语音对话引擎',
          });
          return;
        }

        // OpenAI-compatible non-streaming fallback if Gemini key isn't active
        const fallbackReply = await callStructuredAi<{ textEn: string; textZh: string }>({
          systemInstruction: partnerSystemPrompt,
          prompt: [
            historyTranscript ? `Conversation so far:\n${historyTranscript}` : '',
            `Student just said: "${userText}"`,
            'Return strict JSON with `textEn` (natural in-character English reply, 2-3 sentences) and `textZh` (Chinese translation).',
          ]
            .filter(Boolean)
            .join('\n'),
          geminiSchema: {
            type: Type.OBJECT,
            properties: {
              textEn: { type: Type.STRING },
              textZh: { type: Type.STRING },
            },
            required: ['textEn', 'textZh'],
          },
          preferredProvider: 'openai',
        });
        const textEn = String(fallbackReply.data?.textEn ?? '').trim();
        const textZh = String(fallbackReply.data?.textZh ?? '').trim();
        if (textEn) sendSse('reply_delta', { delta: textEn });
        sendSse('reply_done', {
          textEn,
          textZh,
          providerLabel: fallbackReply.providerLabel,
        });
      };

      await Promise.all([runReplyStreamTask(), runEvaluationTask()]);
      sendSse('done', { ok: true });
      if (!res.writableEnded) res.end();
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'Gemini 语音角色扮演流式评测失败');
      sendSse('error', { status, message });
      if (!res.writableEnded) res.end();
    }
  });

  // 3d. Gemini Text-to-Speech (gemini-3.8-flash-lite-tts via v1beta ttsAi)
  app.post('/api/speaking/tts', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1000) : '';
      const voiceRaw = String(req.body?.voiceName ?? 'Zephyr').trim();
      const allowedVoices = new Set<RoleplayVoiceName>([
        'Zephyr',
        'Puck',
        'Kore',
        'Charon',
        'Fenrir',
      ]);
      const voiceName: RoleplayVoiceName = allowedVoices.has(voiceRaw as RoleplayVoiceName)
        ? (voiceRaw as RoleplayVoiceName)
        : 'Zephyr';
      const style = String(
        req.body?.style ?? 'Warm, natural, clear junior high English speaking partner',
      )
        .trim()
        .slice(0, 140);

      if (!text) {
        res.status(400).json({ error: '缺少需要合成语音的英文文本。' });
        return;
      }

      const geminiKey = getGeminiApiKey();
      if (!geminiKey) {
        res.status(401).json({
          error: 'Gemini 语音合成需要有效的 GEMINI_API_KEY，请在 Settings > Secrets 配置密钥。',
        });
        return;
      }

      const ttsAi = getV1BetaGeminiClient(geminiKey);
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? '';
      if (!audioBase64) {
        res.status(502).json({ error: 'Gemini TTS 未返回有效音频数据。' });
        return;
      }

      res.json({
        audioBase64,
        mimeType: 'audio/wav',
        voiceName,
      });
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'Gemini 语音合成失败');
      res.status(status).json({ error: message });
    }
  });

  // 4. AI 7-Day Smart Study Plan
  app.post('/api/study/plan', async (req, res) => {
    try {
      const currentBookTitle = String(req.body?.currentBookTitle ?? '七年级上册').slice(0, 80);
      const dailyGoalMinutes = Math.max(15, Math.min(180, Number(req.body?.dailyGoalMinutes ?? 30)));
      const incompleteUnits = Array.isArray(req.body?.incompleteUnits)
        ? req.body.incompleteUnits.map((u: unknown) => String(u)).slice(0, 8)
        : [];
      const weakWords = Array.isArray(req.body?.weakWords)
        ? req.body.weakWords.map((w: unknown) => String(w)).slice(0, 12)
        : [];
      const weakKnowledge = Array.isArray(req.body?.weakKnowledge)
        ? req.body.weakKnowledge.map((k: unknown) => String(k)).slice(0, 8)
        : [];

      // Precompute next 7 local date keys
      const today = new Date();
      const dateKeys: string[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        dateKeys.push(`${y}-${m}-${day}`);
      }

      const prompt = [
        `Create a personalized 7-day junior high school English study plan in Chinese based on the student's current progress and weak points.`,
        `Current Textbook: ${currentBookTitle}`,
        `Daily Goal: ~${dailyGoalMinutes} minutes/day`,
        `Next 7 Dates: ${dateKeys.join(', ')}`,
        `Incomplete Units: ${incompleteUnits.length > 0 ? incompleteUnits.join('; ') : '当前册次常规推进'}`,
        `Weak / Hard Vocabulary Words: ${weakWords.length > 0 ? weakWords.join(', ') : '高频核心词巩固'}`,
        `Weak Knowledge Points / Quiz Mistakes: ${weakKnowledge.length > 0 ? weakKnowledge.join('; ') : '时态与阅读细节定位'}`,
        'Return strict JSON with:',
        '- summaryZh: 1-2 sentence overview of the 7-day strategy in Chinese',
        '- days: array of EXACTLY 7 items, each with:',
        '  - dayLabel: e.g. "第 1 天 · 今日聚焦", "第 2 天", ..., "第 7 天 · 周末复盘"',
        '  - dateKey: matching date from the 7 dates list',
        '  - focusTitle: short Chinese daily theme (<= 14 chars)',
        '  - targetSection: MUST be one of ["curriculum","vocabulary","grammar","pronunciation","listening","speaking","reading","writing","quiz","mistakes","zhongkao"]',
        '  - estimatedMinutes: number near the daily goal',
        '  - tasks: array of 2-3 specific, concise Chinese study tasks',
        '  - tipZh: 1 short coaching tip in Chinese',
      ].join('\n');

      const { data, providerLabel } = await callStructuredAi<{
        summaryZh: string;
        days: AiStudyPlanResponse['days'];
      }>({
        systemInstruction:
          'You are an experienced Chinese middle-school English study planner. Design balanced, motivating 7-day study plans that cycle across vocabulary, grammar, listening/speaking, reading, writing, and error review.',
        prompt,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            summaryZh: { type: Type.STRING },
            days: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayLabel: { type: Type.STRING },
                  dateKey: { type: Type.STRING },
                  focusTitle: { type: Type.STRING },
                  targetSection: { type: Type.STRING },
                  estimatedMinutes: { type: Type.NUMBER },
                  tasks: { type: Type.ARRAY, items: { type: Type.STRING } },
                  tipZh: { type: Type.STRING },
                },
                required: [
                  'dayLabel',
                  'dateKey',
                  'focusTitle',
                  'targetSection',
                  'estimatedMinutes',
                  'tasks',
                  'tipZh',
                ],
              },
            },
          },
          required: ['summaryZh', 'days'],
        },
      });

      const normalizedDays = (Array.isArray(data.days) ? data.days : []).slice(0, 7).map((d, idx) => ({
        dayLabel: String(d.dayLabel || `第 ${idx + 1} 天`),
        dateKey: dateKeys[idx] || String(d.dateKey || ''),
        focusTitle: String(d.focusTitle || '综合提升'),
        targetSection: sanitizeNavSection(d.targetSection, 'curriculum'),
        estimatedMinutes: Math.max(10, Math.min(120, Math.round(Number(d.estimatedMinutes) || dailyGoalMinutes))),
        tasks: Array.isArray(d.tasks) ? d.tasks.map((t) => String(t)).slice(0, 4) : [],
        tipZh: String(d.tipZh || '保持专注，先完成核心难点再做巩固练习。'),
      }));

      const plan: AiStudyPlanResponse = {
        generatedAt: new Date().toISOString(),
        summaryZh: String(data.summaryZh || '已结合你的教材进度与薄弱知识点生成未来 7 天专项提升计划。'),
        providerLabel,
        days: normalizedDays,
      };

      res.json(plan);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 生成学习计划失败');
      res.status(status).json({ error: message });
    }
  });

  // 5. AI Review Wizard (Prioritized Review Guide)
  app.post('/api/study/review-guide', async (req, res) => {
    try {
      const mistakesSummary = Array.isArray(req.body?.mistakesSummary)
        ? req.body.mistakesSummary.map((m: unknown) => String(m)).slice(0, 10)
        : [];
      const weakWords = Array.isArray(req.body?.weakWords)
        ? req.body.weakWords.map((w: unknown) => String(w)).slice(0, 12)
        : [];
      const dueVocabCount = Number(req.body?.dueVocabCount ?? 0);
      const recentLogsSummary = Array.isArray(req.body?.recentLogsSummary)
        ? req.body.recentLogsSummary.map((l: unknown) => String(l)).slice(0, 8)
        : [];
      const incompleteUnitTitle = String(req.body?.incompleteUnitTitle ?? '当前教材单元').slice(0, 100);

      const prompt = [
        `Act as an AI Review Wizard (AI 复习向导) for a Chinese junior high school English learner. Analyze their recent study history and error notebook to generate a prioritized review action list for today (morning / afternoon / evening).`,
        `Unmastered Mistakes: ${mistakesSummary.length > 0 ? mistakesSummary.join('; ') : '暂无未订正错题，建议巩固易错语法与阅读'}`,
        `Due Vocabulary Reviews: ${dueVocabCount} words`,
        `Weak / Hard Words: ${weakWords.length > 0 ? weakWords.join(', ') : '核心词库'}`,
        `Recent Study Sessions: ${recentLogsSummary.length > 0 ? recentLogsSummary.join('; ') : '刚开启学习记录'}`,
        `Current Incomplete Unit: ${incompleteUnitTitle}`,
        'Return strict JSON with:',
        '- diagnosisZh: 1-2 sentence Chinese diagnosis of what needs immediate attention today',
        '- items: array of 3 to 4 prioritized review items, each with:',
        '  - priority: "P1" (highest) | "P2" | "P3"',
        '  - timeSlot: e.g. "今日优先 (上午/放学后)" | "下午专项" | "晚间巩固"',
        '  - title: crisp Chinese goal (e.g. "优先攻克一般过去时与错题订正")',
        '  - reasonZh: why this item is prioritized based on the student data',
        '  - targetSection: MUST be one of ["curriculum","vocabulary","grammar","pronunciation","listening","speaking","reading","writing","quiz","mistakes","zhongkao"]',
        '  - actionLabel: short Chinese CTA button label (<= 8 chars, e.g. "去攻克错题")',
      ].join('\n');

      const { data, providerLabel } = await callStructuredAi<{
        diagnosisZh: string;
        items: AiReviewGuideResponse['items'];
      }>({
        systemInstruction:
          'You are an intelligent middle-school English review advisor. Give crisp, prioritized, actionable Chinese review guides with exact module jump targets.',
        prompt,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            diagnosisZh: { type: Type.STRING },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  priority: { type: Type.STRING },
                  timeSlot: { type: Type.STRING },
                  title: { type: Type.STRING },
                  reasonZh: { type: Type.STRING },
                  targetSection: { type: Type.STRING },
                  actionLabel: { type: Type.STRING },
                },
                required: ['priority', 'timeSlot', 'title', 'reasonZh', 'targetSection', 'actionLabel'],
              },
            },
          },
          required: ['diagnosisZh', 'items'],
        },
      });

      const items = (Array.isArray(data.items) ? data.items : []).slice(0, 5).map((item, idx) => {
        const rawP = String(item.priority || '').toUpperCase();
        const priority: 'P1' | 'P2' | 'P3' =
          rawP === 'P1' || rawP === 'P2' || rawP === 'P3' ? rawP : idx === 0 ? 'P1' : idx === 1 ? 'P2' : 'P3';
        return {
          priority,
          timeSlot: String(item.timeSlot || (idx === 0 ? '今日优先' : idx === 1 ? '下午专项' : '晚间巩固')),
          title: String(item.title || '针对性薄弱项复习'),
          reasonZh: String(item.reasonZh || '结合你近期的错题与词汇复习记录优先安排。'),
          targetSection: sanitizeNavSection(item.targetSection, 'mistakes'),
          actionLabel: String(item.actionLabel || '立即前往').slice(0, 12),
        };
      });

      const responsePayload: AiReviewGuideResponse = {
        generatedAt: new Date().toISOString(),
        diagnosisZh: String(data.diagnosisZh || '已根据你的近期练习与错题分布生成今日复习优先级。'),
        providerLabel,
        items,
      };

      res.json(responsePayload);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 复习向导生成失败');
      res.status(status).json({ error: message });
    }
  });

  // 6. Multi-Turn AI English Tutor Chat (Gemini ai.chats + DeepSeek / OpenAI-compatible multi-turn)
  app.post('/api/chat', async (req, res) => {
    try {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
      if (!message) {
        res.status(400).json({ error: '请输入要咨询的英语问题或对话内容。' });
        return;
      }

      const role = getAiTutorRole(typeof req.body?.roleId === 'string' ? req.body.roleId : undefined);
      const currentBookTitle =
        typeof req.body?.currentBookTitle === 'string' ? req.body.currentBookTitle.slice(0, 80) : '七年级上册';
      const systemInstruction = buildTutorSystemInstruction(role, currentBookTitle);
      const history: AiChatHistoryItem[] = sanitizeChatHistory(req.body?.history, 20, 2000);
      const preferredProvider: ProviderChoice =
        req.body?.preferredProvider === 'gemini' || req.body?.preferredProvider === 'openai'
          ? req.body.preferredProvider
          : 'auto';

      const invokeGeminiChat = async (modelName: AiTutorGeminiModel): Promise<{ reply: string; providerLabel: string }> => {
        const ai = createGeminiClient();
        const chat = ai.chats.create({
          model: modelName,
          history: history.map((h) => ({
            role: h.role,
            parts: [{ text: h.text }],
          })),
          config: {
            systemInstruction,
            ...(modelName === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        });
        const response = await chat.sendMessage({ message });
        const reply = (response.text ?? '').trim();
        if (!reply) {
          throw new Error('Gemini 助教未返回有效回复，请稍后重试。');
        }
        return {
          reply,
          providerLabel: `Gemini (${modelName})`,
        };
      };

      const invokeOpenAiChat = async (): Promise<{ reply: string; providerLabel: string }> => {
        const openAiKey = getOpenAiApiKey();
        if (!openAiKey) {
          throw new Error('未检测到有效的 OPENAI_API_KEY。请在 Settings > Secrets 或 Cloudflare 变量中配置密钥。');
        }
        const rawBaseUrl = normalizeEnvSecret(process.env.OPENAI_BASE_URL) || 'https://api.deepseek.com';
        const baseUrl = rawBaseUrl.replace(/\/+$/, '');
        const isDeepSeek = baseUrl.toLowerCase().includes('deepseek.com');
        const configuredModel = normalizeEnvSecret(process.env.OPENAI_MODEL);
        const model =
          configuredModel && !(isDeepSeek && configuredModel === 'gpt-4o-mini')
            ? configuredModel
            : isDeepSeek
              ? 'deepseek-chat'
              : 'gpt-4o-mini';

        const resp = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openAiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.4,
            messages: [
              { role: 'system', content: systemInstruction },
              ...history.map((h) => ({
                role: h.role === 'model' ? 'assistant' : 'user',
                content: h.text,
              })),
              { role: 'user', content: message },
            ],
          }),
        });

        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          throw new Error(
            `OpenAI 兼容接口 (${baseUrl}, model=${model}) 返回 HTTP ${resp.status}: ${redactSecretLikeTokens(errBody).slice(0, 220)}`,
          );
        }

        const json = (await resp.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const reply = json.choices?.[0]?.message?.content?.trim() ?? '';
        if (!reply) {
          throw new Error('OpenAI 兼容接口未返回有效回复，请稍后重试。');
        }
        return {
          reply,
          providerLabel: isDeepSeek ? `DeepSeek (${model})` : `OpenAI 兼容 (${model})`,
        };
      };

      const hasGemini = Boolean(getGeminiApiKey());
      const hasOpenAi = Boolean(getOpenAiApiKey());

      let result: { reply: string; providerLabel: string };
      if (preferredProvider === 'openai') {
        result = await invokeOpenAiChat();
      } else if (preferredProvider === 'gemini') {
        result = await invokeGeminiChat(role.geminiModel);
      } else if (hasGemini) {
        try {
          result = await invokeGeminiChat(role.geminiModel);
        } catch (geminiErr) {
          if (hasOpenAi && !isVertexExpressKey(getOpenAiApiKey())) {
            result = await invokeOpenAiChat();
          } else {
            throw geminiErr;
          }
        }
      } else if (hasOpenAi) {
        result = await invokeOpenAiChat();
      } else {
        throw new Error('未检测到有效的 GEMINI_API_KEY 或 OPENAI_API_KEY，请先在环境变量中配置。');
      }

      res.json(result);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 助教对话失败');
      res.status(status).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // 7. POST /api/mistakes/explain — AI 错题智能深度解析与同类题举一反三
  // ---------------------------------------------------------------------------
  app.post('/api/mistakes/explain', async (req, res) => {
    try {
      const {
        prompt,
        options,
        lastUserAnswer,
        correctAnswer,
        knowledgeLabel,
        explanationZh,
        tags,
        preferredProvider,
      } = (req.body ?? {}) as {
        prompt?: string;
        options?: string[];
        lastUserAnswer?: string;
        correctAnswer?: string;
        knowledgeLabel?: string;
        explanationZh?: string;
        tags?: string[];
        preferredProvider?: 'auto' | 'gemini' | 'openai';
      };

      const cleanPrompt = String(prompt ?? '').trim();
      if (!cleanPrompt) {
        res.status(400).json({ error: '缺少错题题干（prompt）参数。' });
        return;
      }

      const cleanKnowledge = String(knowledgeLabel ?? '核心考点').trim();
      const cleanUserAns = String(lastUserAnswer ?? '未作答').trim();
      const cleanCorrectAns = String(correctAnswer ?? '').trim();
      const cleanOrigExp = String(explanationZh ?? '').trim();
      const cleanOptions = Array.isArray(options)
        ? options.map((o) => String(o).trim()).filter(Boolean)
        : [];
      const cleanTags = Array.isArray(tags)
        ? tags.map((t) => String(t).trim()).filter(Boolean)
        : [];

      const schema: Schema = {
        type: Type.OBJECT,
        properties: {
          corePointZh: {
            type: Type.STRING,
            description: '考点深度剖析：详细拆解该题考查的核心语法规则、词汇搭配或阅读/完形解题逻辑（80-150字）。',
          },
          errorReasonZh: {
            type: Type.STRING,
            description: '错误原因诊断：结合学生的错误答案与正确答案对比，指出常见思维误区或干扰项陷阱（60-120字）。',
          },
          ruleSummaryZh: {
            type: Type.STRING,
            description: '解题技巧与记忆口诀归纳：提炼1-2条朗朗上口或易于考场秒杀的规律总结（40-90字）。',
          },
          similarQuestions: {
            type: Type.ARRAY,
            description: '2道紧扣同一考点的中考变式举一反三单选题（每题4个选项）。',
            items: {
              type: Type.OBJECT,
              properties: {
                prompt: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctAnswer: { type: Type.STRING },
                explanationZh: { type: Type.STRING },
              },
              required: ['prompt', 'options', 'correctAnswer', 'explanationZh'],
            },
          },
        },
        required: ['corePointZh', 'errorReasonZh', 'ruleSummaryZh', 'similarQuestions'],
      };

      interface RawMistakeExplain {
        corePointZh?: string;
        errorReasonZh?: string;
        ruleSummaryZh?: string;
        similarQuestions?: {
          prompt?: string;
          options?: string[];
          correctAnswer?: string;
          explanationZh?: string;
        }[];
      }

      let parsed: RawMistakeExplain | null = null;
      let providerLabel = 'AI 错题名师解析引擎';

      try {
        const aiRes = await callStructuredAi<RawMistakeExplain>({
          preferredProvider,
          systemInstruction:
            '你是一位经验丰富的中国初中英语与中考命题名师。请针对学生的错题进行“考点深度剖析、错误原因诊断、解题口诀归纳”，并命制2道高质量的同类考点举一反三单选题（4个选项）。所有解析使用清晰易懂的中文。',
          prompt: `请对以下初中英语错题进行深度解析与同类题归纳：
【题干】${cleanPrompt}
${cleanOptions.length > 0 ? `【选项】${cleanOptions.join(' | ')}\n` : ''}【考点标签】${[cleanKnowledge, ...cleanTags].join(' / ')}
【学生上次错选/误答】${cleanUserAns}
【正确答案】${cleanCorrectAns}
${cleanOrigExp ? `【基础解析参考】${cleanOrigExp}` : ''}`,
          geminiSchema: schema,
        });
        parsed = aiRes.data;
        providerLabel = aiRes.providerLabel;
      } catch (aiErr) {
        // Fallback when API key is not configured or temporarily unavailable so students still get structured deep coaching
        const hasAnyKey = Boolean(getGeminiApiKey() || getOpenAiApiKey());
        if (hasAnyKey) {
          console.warn('AI mistake explain warning, falling back to structured rule coach:', aiErr);
        }
        parsed = {
          corePointZh: `本题核心考查【${cleanKnowledge}】(${cleanTags.join('·') || '中考高频考点'})。${cleanOrigExp || `解题关键在于准确识别题干中的语境标志词与结构搭配，锁定正确答案“${cleanCorrectAns}”。`}`,
          errorReasonZh: `你上次作答为“${cleanUserAns || '未作答'}”，而正确答案为“${cleanCorrectAns}”。常见错因是忽略了句中的时态时间状语、固定搭配或上下文逻辑转折，被表面意思相近的干扰项误导。`,
          ruleSummaryZh: `【秒杀口诀】先抓题干标志词（时间/连词/介词），再验主谓与时态，最后代入语境核对搭配“${cleanCorrectAns}”！`,
          similarQuestions: [
            {
              prompt: `[同类变式 1 · ${cleanKnowledge}] — Look at the key clue in the sentence: Which form best matches the grammar and context rule of "${cleanCorrectAns}"?`,
              options: [
                cleanCorrectAns || 'has finished',
                cleanUserAns && cleanUserAns !== cleanCorrectAns ? cleanUserAns : 'finished',
                'finishes',
                'is finishing',
              ],
              correctAnswer: cleanCorrectAns || 'has finished',
              explanationZh: `紧扣【${cleanKnowledge}】核心规则：结合语境与结构标志，此处应选用“${cleanCorrectAns || 'has finished'}”。`,
            },
            {
              prompt: `[同类变式 2 · 中考真题迁移] Great changes ____ in our hometown since three years ago.`,
              options: [
                'have taken place',
                'took place',
                'have been taken place',
                'take place',
              ],
              correctAnswer: 'have taken place',
              explanationZh: '句中含有 since three years ago，主句须用现在完成时；且 take place 为不及物短语，无被动语态，故选 have taken place。',
            },
          ],
        };
        providerLabel = '中考名师智能诊断引擎';
      }

      const similarQuestions: MistakeSimilarQuestion[] = (parsed?.similarQuestions ?? [])
        .slice(0, 3)
        .map((q) => {
          const opts = Array.isArray(q.options)
            ? q.options.map((o) => String(o).trim()).filter(Boolean)
            : [];
          const validOpts = opts.length >= 2 ? opts : [cleanCorrectAns || 'A', 'B', 'C', 'D'];
          const rawAns = String(q.correctAnswer ?? '').trim();
          const matchedAns = validOpts.includes(rawAns) ? rawAns : validOpts[0];
          return {
            prompt: String(q.prompt ?? '').trim() || `请根据【${cleanKnowledge}】选择最恰当的一项：`,
            options: validOpts,
            correctAnswer: matchedAns,
            explanationZh:
              String(q.explanationZh ?? '').trim() ||
              `考查【${cleanKnowledge}】，正确答案为 ${matchedAns}。`,
          };
        });

      const payload: MistakeAiExplanation = {
        corePointZh:
          String(parsed?.corePointZh ?? '').trim() ||
          `本题核心考查【${cleanKnowledge}】。${cleanOrigExp}`,
        errorReasonZh:
          String(parsed?.errorReasonZh ?? '').trim() ||
          `误选“${cleanUserAns}”通常是混淆了【${cleanKnowledge}】的标志词或固定搭配，正确应为“${cleanCorrectAns}”。`,
        ruleSummaryZh:
          String(parsed?.ruleSummaryZh ?? '').trim() ||
          `牢记【${cleanKnowledge}】的核心结构，做题时先圈出题干关键词再比对选项。`,
        similarQuestions,
        providerLabel,
      };

      res.json(payload);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 错题智能解析失败');
      res.status(status).json({ error: message });
    }
  });

  // In-memory cache for Zhongkao 150 passage reference translations
  const zhongkao150TranslationCache = new Map<
    string,
    { translations: string[]; providerLabel: string }
  >();

  app.post('/api/zhongkao150/translate', async (req, res) => {
    try {
      const {
        passageId = '',
        title = '',
        passageType = '',
        paragraphs = [],
      } = (req.body ?? {}) as {
        passageId?: string;
        title?: string;
        passageType?: string;
        paragraphs?: unknown[];
      };

      const cleanId = String(passageId).trim().slice(0, 80);
      const cleanTitle = String(title).trim().slice(0, 140);
      const cleanType = String(passageType).trim().slice(0, 40);
      const cleanParagraphs = Array.isArray(paragraphs)
        ? paragraphs
            .slice(0, 40)
            .map((p) => String(p ?? '').trim().slice(0, 1800))
            .filter(Boolean)
        : [];

      if (cleanParagraphs.length === 0) {
        res.status(400).json({ error: '请提供需要翻译的英文语篇段落。' });
        return;
      }

      const cacheKey = cleanId
        ? `${cleanId}::${cleanParagraphs.length}`
        : cleanParagraphs.join('\n').slice(0, 300);

      const cached = zhongkao150TranslationCache.get(cacheKey);
      if (cached && cached.translations.length === cleanParagraphs.length) {
        res.json({
          passageId: cleanId,
          translations: cached.translations,
          providerLabel: cached.providerLabel,
          cached: true,
        });
        return;
      }

      const schema: Schema = {
        type: Type.OBJECT,
        properties: {
          translations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              '与输入英文段落顺序和数量完全一致的中文参考译文数组（每个元素对应同一索引的英文段落）。',
          },
        },
        required: ['translations'],
      };

      const numberedInput = cleanParagraphs
        .map((text, idx) => `[段落 ${idx + 1}]\n${text}`)
        .join('\n\n');

      const aiRes = await callStructuredAi<{ translations?: string[] }>({
        systemInstruction:
          '你是一位资深中国初中英语与中考教研翻译专家。请将输入的英文中考语篇逐段准确翻译为通顺、自然、忠实原文的简体中文参考译文。严格要求：1) 返回的 translations 数组长度和顺序必须与输入段落完全一一对应；2) 若英文段落中含有编号填空标记（如 ___1___、___1___(spend)、s___2___），请在中文译文的对应语义位置保留“(1) ____”样式的空位标记，切勿直接填入或泄露答案词；3) 不要添加额外解释或段落编号前缀。',
        prompt: `题型：${cleanType || '中考阅读/完形语篇'}\n标题：${cleanTitle || cleanId}\n共 ${cleanParagraphs.length} 段，请逐段输出中文参考译文：\n\n${numberedInput}`,
        geminiSchema: schema,
      });

      const rawList = Array.isArray(aiRes.data?.translations)
        ? aiRes.data.translations.map((item) => String(item ?? '').trim())
        : [];

      if (rawList.length === 0 || rawList.every((t) => !t)) {
        res.status(502).json({ error: '参考译文生成为空，请稍后重试。' });
        return;
      }

      const aligned = cleanParagraphs.map((_, idx) => rawList[idx] ?? '');
      zhongkao150TranslationCache.set(cacheKey, {
        translations: aligned,
        providerLabel: aiRes.providerLabel,
      });

      res.json({
        passageId: cleanId,
        translations: aligned,
        providerLabel: aiRes.providerLabel,
        cached: false,
      });
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, '生成参考译文失败');
      res.status(status).json({ error: message });
    }
  });

  // Paragraph-by-paragraph Gemini translation endpoint for ReadingView (useTranslation hook)
  app.post('/api/reading/translate', async (req, res) => {
    try {
      const {
        articleId = '',
        title = '',
        paragraphs = [],
      } = (req.body ?? {}) as {
        articleId?: string;
        title?: string;
        paragraphs?: unknown[];
      };

      const cleanArticleId = String(articleId).trim().slice(0, 80);
      const cleanTitle = String(title).trim().slice(0, 160);
      const normalizedParagraphs: Array<{ id: string; text: string }> = Array.isArray(paragraphs)
        ? paragraphs
            .slice(0, 40)
            .map((entry, idx) => {
              if (typeof entry === 'string') {
                return { id: `p-${idx + 1}`, text: entry.trim().slice(0, 1800) };
              }
              if (entry && typeof entry === 'object') {
                const obj = entry as { id?: unknown; text?: unknown };
                return {
                  id: String(obj.id ?? `p-${idx + 1}`).trim().slice(0, 80),
                  text: String(obj.text ?? '').trim().slice(0, 1800),
                };
              }
              return { id: `p-${idx + 1}`, text: '' };
            })
            .filter((p) => Boolean(p.text))
        : [];

      if (normalizedParagraphs.length === 0) {
        res.status(400).json({ error: '未能检测到可翻译的英文段落，请先选择阅读文章。' });
        return;
      }

      const schema: Schema = {
        type: Type.OBJECT,
        properties: {
          translations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              '与输入英文段落顺序和数量完全一致的简体中文逐段精译数组（每个元素对应同一索引的英文段落）。',
          },
        },
        required: ['translations'],
      };

      const numberedInput = normalizedParagraphs
        .map((p, idx) => `[段落 ${idx + 1}]\n${p.text}`)
        .join('\n\n');

      const aiRes = await callStructuredAi<{ translations?: string[] }>({
        systemInstruction:
          '你是一位资深中国初中英语与中考阅读精讲专家。请将输入的英文阅读段落逐段准确翻译为自然流畅、忠实原意、符合中学生阅读习惯的简体中文参考译文。严格要求：1) 返回的 translations 数组长度和顺序必须与输入段落完全一一对应；2) 不要输出段落编号前缀、英文原文或额外说明。',
        prompt: `文章标题：${cleanTitle || cleanArticleId || '初中英语阅读短文'}\n共 ${normalizedParagraphs.length} 个英文段落，请逐段输出中文参考译文：\n\n${numberedInput}`,
        geminiSchema: schema,
      });

      const rawList = Array.isArray(aiRes.data?.translations)
        ? aiRes.data.translations.map((item) => String(item ?? '').trim())
        : [];

      if (rawList.length === 0 || rawList.every((t) => !t)) {
        res.status(502).json({ error: 'AI 逐段译文生成为空，请稍后重试。' });
        return;
      }

      const aligned = normalizedParagraphs.map((p, idx) => ({
        id: p.id,
        textZh: rawList[idx] ?? '',
      }));

      res.json({
        articleId: cleanArticleId,
        translations: aligned,
        providerLabel: aiRes.providerLabel,
      });
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 逐段精译暂不可用');
      res.status(status).json({ error: message });
    }
  });

  // 模块化核心架构 RESTful API v1（知识管理 / 智能推题 / 练习-反馈闭环 / 错题本 / 进度看板 / 中考复习算法）
  app.use(
    '/api/v1',
    createCoreApiRouter({
      dataDir: path.resolve(__dirname, '.data'),
    }),
  );

  const httpServer = http.createServer(app);

  // Diagnostic check for Gemini Live availability (booleans only, never exposes keys)
  app.get('/api/speaking/live-health', (_req, res) => {
    const geminiKey = getGeminiApiKey();
    const isVertex = geminiKey ? isVertexExpressKey(geminiKey) : false;
    res.json({
      ok: true,
      hasGeminiKey: Boolean(geminiKey),
      isVertexExpressKey: isVertex,
      liveWsSupported: Boolean(geminiKey && !isVertex),
      hmrDisabled: process.env.DISABLE_HMR === 'true',
    });
  });

  // WebSocket bridge for Gemini Live API (gemini-4-live) real-time duplex voice roleplay
  const speakingLiveWss = new WebSocketServer({ noServer: true });

  speakingLiveWss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosing = false;
    let sessionTerminated = false;

    const safeSend = (payload: unknown) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      sessionTerminated = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          data?: string;
          text?: string;
          scenarioTitle?: string;
          scenarioTitleEn?: string;
          aiRoleName?: string;
          aiRoleDesc?: string;
          targetExpressions?: string[];
          voiceName?: string;
        };

        if (msg.type === 'setup') {
          if (liveSession) return;
          const geminiKey = getGeminiApiKey();
          if (!geminiKey) {
            safeSend({
              type: 'error',
              message: 'Gemini Live 实时语音对话需要有效的 GEMINI_API_KEY，请在 Settings > Secrets 中配置（当前可先使用「语音说话」或文字对话）。',
            });
            clientWs.close();
            return;
          }

          const allowedVoices = new Set<RoleplayVoiceName>([
            'Zephyr',
            'Puck',
            'Kore',
            'Charon',
            'Fenrir',
          ]);
          const voiceName: RoleplayVoiceName = allowedVoices.has(msg.voiceName as RoleplayVoiceName)
            ? (msg.voiceName as RoleplayVoiceName)
            : 'Zephyr';

          const liveAi = getV1BetaGeminiClient(geminiKey);
          const systemInstruction = buildLiveVoiceSystemPrompt({
            scenarioTitle: String(msg.scenarioTitle ?? '英语角色扮演'),
            scenarioTitleEn: String(msg.scenarioTitleEn ?? 'English Speaking Roleplay'),
            aiRoleName: String(msg.aiRoleName ?? 'Speaking Partner'),
            aiRoleDesc: String(msg.aiRoleDesc ?? 'Warm, encouraging middle-school English tutor'),
            targetExpressions: Array.isArray(msg.targetExpressions) ? msg.targetExpressions : [],
          });

          const connectedSession = await liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              systemInstruction,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  safeSend({
                    type: 'input_transcript',
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  safeSend({
                    type: 'output_transcript',
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend({
                      type: 'audio',
                      data: part.inlineData.data,
                    });
                  }
                }
                if (content?.interrupted) {
                  safeSend({ type: 'interrupted' });
                }
                if (content?.turnComplete) {
                  safeSend({ type: 'turn_complete' });
                }
              },
              onerror: (errEvent) => {
                sessionTerminated = true;
                safeSend({
                  type: 'error',
                  message: `Gemini Live 上游连接异常：${String(errEvent?.message ?? '请检查 API 密钥或网络环境，可先改用「语音说话」模式')}`,
                });
              },
              onclose: (closeEvent) => {
                sessionTerminated = true;
                const code = (closeEvent as { code?: number } | undefined)?.code;
                const reason = String((closeEvent as { reason?: string } | undefined)?.reason ?? '').trim();
                if (code === 1008 || /api key|permission|unauthenticated|quota/i.test(reason)) {
                  safeSend({
                    type: 'error',
                    message:
                      'Gemini Live 实时语音鉴权未通过（GEMINI_API_KEY 无效、未开通 Live API 权限或配额受限），请检查 Settings > Secrets 密钥配置；目前可先使用「语音说话」或文字对话。',
                  });
                } else if (code && code !== 1000 && code !== 1005) {
                  safeSend({
                    type: 'error',
                    message: `Gemini Live 实时语音通道已关闭（错误码 ${code}${reason ? `：${reason}` : ''}），建议改用「语音说话」或文字对话模式。`,
                  });
                } else {
                  safeSend({ type: 'session_closed' });
                }
              },
            },
          });

          if (sessionTerminated || isClosing || clientWs.readyState !== clientWs.OPEN) {
            try {
              connectedSession.close();
            } catch {
              // ignore
            }
            return;
          }

          liveSession = connectedSession;
          safeSend({ type: 'ready', voiceName });
          return;
        }

        if (!liveSession) return;

        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          liveSession.sendRealtimeInput({ text: msg.text.trim() });
        }
      } catch (err: unknown) {
        const { message } = formatAiError(err, 'Gemini Live 实时语音交互失败');
        safeSend({ type: 'error', message });
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/ws/speaking-live') {
        speakingLiveWss.handleUpgrade(req, socket, head, (ws) => {
          speakingLiveWss.emit('connection', ws, req);
        });
      }
    } catch {
      // ignore malformed URL
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
