/**
 * Cloudflare Pages Functions catch-all handler for `/api/*`.
 *
 * When this repository is pushed to GitHub and connected to Cloudflare Pages:
 * - Build command: `npm run build`
 * - Build output directory: `dist`
 * - Configure Environment Variables / Secrets in Cloudflare Pages -> Settings -> Variables and Secrets:
 *   - `GEMINI_API_KEY` (for Google Gemini AI)
 *   - `OPENAI_API_KEY` (for DeepSeek / OpenAI-compatible AI)
 *   - `OPENAI_BASE_URL` (optional, defaults to `https://api.deepseek.com`)
 *   - `OPENAI_MODEL` (optional, defaults to `deepseek-chat`)
 */
import {
  buildTutorSystemInstruction,
  getAiTutorRole,
  sanitizeChatHistory,
  type AiChatHistoryItem,
  type AiTutorGeminiModel,
} from '../../src/utils/aiTutorConfig';
import type {
  AiReviewGuideResponse,
  AiStudyPlanResponse,
  MistakeAiExplanation,
  MistakeSimilarQuestion,
  NavSectionId,
  QuizQuestion,
  ReadingArticle,
  SpeakingAiEvaluation,
  WritingAiEvaluation,
} from '../../src/types/learning';
import type { IStorageDriver } from '../../src/core/contracts/modules';
import { InMemoryStorageDriver } from '../../src/core/storage/storageDrivers';
import { createCoreApiController } from '../../src/core/api/coreApiController';
import {
  normalizeAiSpeechAssessmentResponse,
  splitEnglishSentences,
} from '../../src/utils/speakingAiAssessment';
import {
  buildRoleplayPartnerSystemPrompt,
  extractStreamingEnglishReply,
  normalizeRoleplayEvaluation,
  splitRoleplayReplyAndTranslation,
  type RoleplayHistoryTurn,
  type RoleplayVoiceName,
} from '../../src/utils/speakingRoleplay';

interface EdgeKvNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete?(key: string): Promise<void>;
}

export interface CloudflareEnv {
  GEMINI_API_KEY?: string;
  API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
  OPENAI_MODEL?: string;
  CORE_KV?: EdgeKvNamespace;
}

interface PagesContext {
  request: Request;
  env: CloudflareEnv;
}

type ProviderChoice = 'auto' | 'gemini' | 'openai';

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

function redactSecretLikeTokens(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{6,}/g, '[REDACTED_KEY]')
    .replace(/AQ\.[0-9A-Za-z._*-]{4,}/g, '[REDACTED_KEY]')
    .replace(/sk-[0-9A-Za-z_-]{6,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [REDACTED]');
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function formatAiError(err: unknown, defaultMsg: string): { status: number; message: string } {
  const rawMsg = redactSecretLikeTokens(err instanceof Error ? err.message : String(err ?? ''));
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
        'AI API 密钥无效或尚未配置。请在 Cloudflare Pages 的 Settings > Variables and Secrets 中配置有效的 GEMINI_API_KEY 或 OPENAI_API_KEY（DeepSeek 需同时设置 OPENAI_BASE_URL=https://api.deepseek.com）后重新部署。',
    };
  }
  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: '当前 AI API 请求配额已达上限，请稍后再试或检查 API 账户余额。',
    };
  }
  if (rawMsg.trim()) {
    return { status: 500, message: `${defaultMsg}：${rawMsg.slice(0, 180)}` };
  }
  return { status: 500, message: defaultMsg };
}

async function invokeOpenAiCompatibleJson<T>(
  env: CloudflareEnv,
  options: {
    systemInstruction: string;
    prompt: string;
    jsonShapeHint: string;
  },
): Promise<{ data: T; providerLabel: string }> {
  const openAiKey = normalizeEnvSecret(env.OPENAI_API_KEY);
  if (!openAiKey) {
    throw new Error('未检测到有效的 OPENAI_API_KEY。请在 Cloudflare Pages 变量中配置 OPENAI_API_KEY。');
  }
  const rawBaseUrl = normalizeEnvSecret(env.OPENAI_BASE_URL) || 'https://api.deepseek.com';
  const baseUrl = rawBaseUrl.replace(/\/+$/, '');
  const isDeepSeek = baseUrl.toLowerCase().includes('deepseek.com');
  const configuredModel = normalizeEnvSecret(env.OPENAI_MODEL);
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
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `${options.systemInstruction}\nYou MUST reply with strictly valid JSON only (no markdown fences).\nRequired JSON shape:\n${options.jsonShapeHint}`,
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

async function invokeGeminiRestJson<T>(
  env: CloudflareEnv,
  options: {
    systemInstruction: string;
    prompt: string;
    jsonShapeHint: string;
    model?: AiTutorGeminiModel;
  },
): Promise<{ data: T; providerLabel: string }> {
  const apiKey = normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY);
  if (!apiKey) {
    throw new Error('未检测到有效的 GEMINI_API_KEY。请在 Cloudflare Pages 变量中配置 GEMINI_API_KEY。');
  }
  const model = options.model ?? 'gemini-4-hydrogen';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: `${options.systemInstruction}\nOutput strictly valid JSON matching this shape:\n${options.jsonShapeHint}`,
          },
        ],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: options.prompt }],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    throw new Error(
      `Gemini 接口 (${model}) 返回 HTTP ${resp.status}: ${redactSecretLikeTokens(errBody).slice(0, 220)}`,
    );
  }

  const json = (await resp.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
  if (!rawText) {
    throw new Error('Gemini AI 未返回有效内容，请稍后重试。');
  }
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  return {
    data: JSON.parse(cleaned) as T,
    providerLabel: 'Gemini AI 引擎',
  };
}

async function callStructuredEdgeAi<T>(
  env: CloudflareEnv,
  options: {
    systemInstruction: string;
    prompt: string;
    jsonShapeHint: string;
    preferredProvider?: ProviderChoice;
  },
): Promise<{ data: T; providerLabel: string }> {
  const pref: ProviderChoice =
    options.preferredProvider === 'gemini' || options.preferredProvider === 'openai'
      ? options.preferredProvider
      : 'auto';

  const hasGemini = Boolean(normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY));
  const hasOpenAi = Boolean(normalizeEnvSecret(env.OPENAI_API_KEY));

  if (pref === 'openai') {
    return invokeOpenAiCompatibleJson<T>(env, options);
  }
  if (pref === 'gemini') {
    return invokeGeminiRestJson<T>(env, options);
  }

  if (hasGemini) {
    try {
      return await invokeGeminiRestJson<T>(env, options);
    } catch (geminiErr) {
      if (hasOpenAi) {
        return invokeOpenAiCompatibleJson<T>(env, options);
      }
      throw geminiErr;
    }
  }

  if (hasOpenAi) {
    return invokeOpenAiCompatibleJson<T>(env, options);
  }

  throw new Error('未检测到有效的 GEMINI_API_KEY 或 OPENAI_API_KEY，请在 Cloudflare Pages 变量中配置。');
}

const sharedEdgeMemoryStorage = new InMemoryStorageDriver();
let sharedEdgeController: ReturnType<typeof createCoreApiController> | null = null;

function createEdgeKvBackedStorage(kv: EdgeKvNamespace): IStorageDriver {
  return {
    async getItem<T>(key: string): Promise<T | null> {
      try {
        const raw = await kv.get(key);
        if (raw === null) return null;
        return JSON.parse(raw) as T;
      } catch {
        return sharedEdgeMemoryStorage.getItem<T>(key);
      }
    },
    async setItem<T>(key: string, value: T): Promise<void> {
      try {
        await kv.put(key, JSON.stringify(value));
      } catch {
        sharedEdgeMemoryStorage.setItem(key, value);
      }
    },
    async removeItem(key: string): Promise<void> {
      try {
        if (typeof kv.delete === 'function') {
          await kv.delete(key);
        }
      } catch {
        sharedEdgeMemoryStorage.removeItem(key);
      }
    },
  };
}

function getEdgeCoreController(env: CloudflareEnv) {
  if (env.CORE_KV) {
    return createCoreApiController({
      storage: createEdgeKvBackedStorage(env.CORE_KV),
    });
  }
  if (!sharedEdgeController) {
    sharedEdgeController = createCoreApiController({
      storage: sharedEdgeMemoryStorage,
    });
  }
  return sharedEdgeController;
}

export const onRequest = async (context: PagesContext): Promise<Response> => {
  const { request, env } = context;
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/api/health' && request.method === 'GET') {
    return jsonResponse({
      ok: true,
      runtime: 'cloudflare-pages-functions',
      coreApiV1: true,
      kvBound: Boolean(env.CORE_KV),
      providers: {
        geminiConfigured: Boolean(normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY)),
        openAiConfigured: Boolean(normalizeEnvSecret(env.OPENAI_API_KEY)),
      },
    });
  }

  if (pathname === '/api/speaking/live-health' && request.method === 'GET') {
    const geminiKey = normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY);
    return jsonResponse({
      ok: true,
      hasGeminiKey: Boolean(geminiKey),
      isVertexExpressKey: geminiKey ? geminiKey.startsWith('AQ.') : false,
      liveWsSupported: false,
      runtime: 'cloudflare-pages-functions',
    });
  }

  // Core Business RESTful API v1 (/api/v1/*)
  if (pathname === '/api/v1' || pathname.startsWith('/api/v1/')) {
    const subPath = pathname.slice('/api/v1'.length) || '/';
    const query: Record<string, string | undefined> = {};
    url.searchParams.forEach((value, key) => {
      query[key] = value;
    });

    let parsedBody: unknown = undefined;
    if (request.method === 'POST' || request.method === 'PATCH' || request.method === 'PUT') {
      const rawText = await request.text().catch(() => '');
      if (rawText.trim()) {
        try {
          parsedBody = JSON.parse(rawText);
        } catch {
          return jsonResponse({ ok: false, error: '请求体必须为有效的 JSON 格式。' }, 400);
        }
      } else {
        parsedBody = {};
      }
    }

    const controller = getEdgeCoreController(env);
    const result = await controller.handleRequest({
      method: request.method,
      path: subPath,
      query,
      body: parsedBody,
    });
    return jsonResponse(result.data, result.status);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: `Method ${request.method} not allowed` }, 405);
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  // 1. Multi-Turn AI English Tutor Chat (/api/chat)
  if (pathname === '/api/chat') {
    try {
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
      if (!message) {
        return jsonResponse({ error: '请输入要咨询的英语问题或对话内容。' }, 400);
      }

      const role = getAiTutorRole(typeof body.roleId === 'string' ? body.roleId : undefined);
      const currentBookTitle =
        typeof body.currentBookTitle === 'string' ? body.currentBookTitle.slice(0, 80) : '七年级上册';
      const systemInstruction = buildTutorSystemInstruction(role, currentBookTitle);
      const history: AiChatHistoryItem[] = sanitizeChatHistory(body.history, 20, 2000);
      const preferredProvider: ProviderChoice =
        body.preferredProvider === 'gemini' || body.preferredProvider === 'openai'
          ? body.preferredProvider
          : 'auto';

      const invokeEdgeGeminiChat = async (): Promise<{ reply: string; providerLabel: string }> => {
        const apiKey = normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY);
        if (!apiKey) {
          throw new Error('未检测到有效的 GEMINI_API_KEY。');
        }
        const model = role.geminiModel;
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'aistudio-build',
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemInstruction }],
            },
            contents: [
              ...history.map((h) => ({
                role: h.role,
                parts: [{ text: h.text }],
              })),
              {
                role: 'user',
                parts: [{ text: message }],
              },
            ],
          }),
        });
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          throw new Error(`Gemini (${model}) HTTP ${resp.status}: ${redactSecretLikeTokens(errBody).slice(0, 200)}`);
        }
        const json = (await resp.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const reply = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
        if (!reply) throw new Error('Gemini 未返回有效回复。');
        return { reply, providerLabel: `Gemini (${model})` };
      };

      const invokeEdgeOpenAiChat = async (): Promise<{ reply: string; providerLabel: string }> => {
        const openAiKey = normalizeEnvSecret(env.OPENAI_API_KEY);
        if (!openAiKey) {
          throw new Error('未检测到有效的 OPENAI_API_KEY。');
        }
        const rawBaseUrl = normalizeEnvSecret(env.OPENAI_BASE_URL) || 'https://api.deepseek.com';
        const baseUrl = rawBaseUrl.replace(/\/+$/, '');
        const isDeepSeek = baseUrl.toLowerCase().includes('deepseek.com');
        const configuredModel = normalizeEnvSecret(env.OPENAI_MODEL);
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
          throw new Error(`OpenAI 兼容接口 HTTP ${resp.status}: ${redactSecretLikeTokens(errBody).slice(0, 200)}`);
        }
        const json = (await resp.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const reply = json.choices?.[0]?.message?.content?.trim() ?? '';
        if (!reply) throw new Error('OpenAI 兼容接口未返回有效回复。');
        return {
          reply,
          providerLabel: isDeepSeek ? `DeepSeek (${model})` : `OpenAI 兼容 (${model})`,
        };
      };

      const hasGemini = Boolean(normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY));
      const hasOpenAi = Boolean(normalizeEnvSecret(env.OPENAI_API_KEY));

      let result: { reply: string; providerLabel: string };
      if (preferredProvider === 'openai') {
        result = await invokeEdgeOpenAiChat();
      } else if (preferredProvider === 'gemini') {
        result = await invokeEdgeGeminiChat();
      } else if (hasGemini) {
        try {
          result = await invokeEdgeGeminiChat();
        } catch (err) {
          if (hasOpenAi) result = await invokeEdgeOpenAiChat();
          else throw err;
        }
      } else if (hasOpenAi) {
        result = await invokeEdgeOpenAiChat();
      } else {
        throw new Error('未检测到 GEMINI_API_KEY 或 OPENAI_API_KEY。');
      }

      return jsonResponse(result);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 助教对话失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // 2. AI Writing Evaluator (/api/writing/evaluate)
  if (pathname === '/api/writing/evaluate') {
    try {
      const essayText = typeof body.essayText === 'string' ? body.essayText.trim() : '';
      if (essayText.length < 15) {
        return jsonResponse({ error: '请先输入至少 15 个字符的英语作文后再提交 AI 批改。' }, 400);
      }
      const promptTitle = String(body.promptTitle ?? '初中英语写作').slice(0, 120);
      const instructionZh = String(body.instructionZh ?? '').slice(0, 300);
      const minWords = Number(body.minWords ?? 60);
      const preferredProvider = body.preferredProvider as ProviderChoice | undefined;

      const { data, providerLabel } = await callStructuredEdgeAi<Omit<WritingAiEvaluation, 'providerLabel'>>(env, {
        systemInstruction:
          'You are a senior Chinese Zhongkao (中考) English writing examiner. Give accurate, constructive feedback in Chinese while keeping English corrections idiomatic.',
        prompt: `Grade this Chinese junior high school essay (15-point rubric).\nTitle: ${promptTitle}\nRequirements: ${instructionZh}\nMin words: ${minWords}\nEssay:\n"""\n${essayText.slice(0, 3500)}\n"""`,
        preferredProvider,
        jsonShapeHint: JSON.stringify({
          predictedScore: 12.5,
          maxScore: 15,
          gradeBand: '二档良好 (10-12.5分)',
          subScores: { content: 3.5, grammar: 3, vocabulary: 3, coherence: 3 },
          grammarFixes: [{ original: 'string', corrected: 'string', reasonZh: 'string' }],
          wordUpgrades: [{ basic: 'string', upgraded: 'string', usageZh: 'string' }],
          coherenceFixes: [{ original: 'string', revised: 'string', reasonZh: 'string' }],
          revisedEssay: 'string',
          summaryZh: 'string',
        }),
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
        summaryZh: String(data.summaryZh || '已完成作文综合批改。'),
        providerLabel,
      };
      return jsonResponse(result);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 作文批改失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // 3. AI Speaking Evaluator (/api/speaking/evaluate)
  if (pathname === '/api/speaking/evaluate') {
    try {
      const targetText = typeof body.targetText === 'string' ? body.targetText.trim() : '';
      const spokenText = typeof body.spokenText === 'string' ? body.spokenText.trim() : '';
      const scenarioTitle = String(body.scenarioTitle ?? '口语对话训练').slice(0, 100);
      if (!targetText || !spokenText) {
        return jsonResponse({ error: '缺少标准文本或识别到的朗读文本。' }, 400);
      }

      const { data, providerLabel } = await callStructuredEdgeAi<Omit<SpeakingAiEvaluation, 'providerLabel'>>(env, {
        systemInstruction:
          'You are an encouraging Chinese junior high school English pronunciation coach.',
        prompt: `Scenario: ${scenarioTitle}\nTarget Sentence: "${targetText}"\nRecognized Transcript: "${spokenText}"`,
        jsonShapeHint: JSON.stringify({
          score: 88,
          accuracyPct: 90,
          fluencyNote: 'string',
          intonationNote: 'string',
          improvementTips: ['string'],
        }),
      });

      const result: SpeakingAiEvaluation = {
        score: Math.max(0, Math.min(100, Math.round(Number(data.score) || 0))),
        accuracyPct: Math.max(0, Math.min(100, Math.round(Number(data.accuracyPct) || 0))),
        fluencyNote: String(data.fluencyNote || '整体语流较清晰。'),
        intonationNote: String(data.intonationNote || '注意句尾升降调。'),
        improvementTips: Array.isArray(data.improvementTips) ? data.improvementTips.slice(0, 4) : [],
        providerLabel,
      };
      return jsonResponse(result);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 口语评估失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // 3b. AI Sentence & Paragraph Speech Assessment (/api/speaking/ai-assess)
  if (pathname === '/api/speaking/ai-assess') {
    try {
      const targetText =
        typeof body.targetText === 'string' ? body.targetText.trim().slice(0, 2500) : '';
      const rawSpokenText =
        typeof body.spokenText === 'string' ? body.spokenText.trim().slice(0, 2500) : '';
      const rawAudioBase64 =
        typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawAudioMimeType =
        typeof body.audioMimeType === 'string' ? body.audioMimeType.trim() : 'audio/webm';
      const scenarioTitle = String(body.scenarioTitle ?? '英语句段朗读评测').slice(0, 120);
      const preferredProvider = body.preferredProvider as ProviderChoice | undefined;

      if (!targetText) {
        return jsonResponse({ error: '缺少标准朗读文本，请先选择或输入需要跟读的句子或段落。' }, 400);
      }

      const targetSentences = splitEnglishSentences(targetText);
      const mode =
        body.mode === 'paragraph' || (body.mode !== 'sentence' && targetSentences.length > 1)
          ? 'paragraph'
          : 'sentence';

      let recognizedText = rawSpokenText;
      let recognitionSource = rawSpokenText ? 'Web Speech 实时识别文本' : '';

      if (rawAudioBase64) {
        const cleanBase64 = rawAudioBase64.replace(/^data:audio\/[a-zA-Z0-9.+-]+;base64,/, '');
        if (!cleanBase64 || cleanBase64.length > 12 * 1024 * 1024) {
          return jsonResponse({ error: '音频数据为空或体积过大，请缩短单次录音时长（建议 60 秒以内）。' }, 400);
        }
        const safeMimeType = /^audio\/[a-zA-Z0-9.+-]+$/.test(rawAudioMimeType.split(';')[0])
          ? rawAudioMimeType.split(';')[0]
          : 'audio/webm';
        const geminiKey = normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY);
        if (geminiKey) {
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent?key=${encodeURIComponent(geminiKey)}`;
            const tResp = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'User-Agent': 'aistudio-build' },
              body: JSON.stringify({
                contents: [
                  {
                    role: 'user',
                    parts: [
                      { inlineData: { mimeType: safeMimeType, data: cleanBase64 } },
                      {
                        text: [
                          'Transcribe the Chinese middle-school student reading English aloud verbatim.',
                          'Preserve actual spoken words faithfully without silently fixing mispronounced words.',
                          `Reference context: "${targetText.slice(0, 400)}"`,
                          'Return ONLY the plain English transcript text.',
                        ].join('\n'),
                      },
                    ],
                  },
                ],
              }),
            });
            if (tResp.ok) {
              const tJson = (await tResp.json()) as {
                candidates?: { content?: { parts?: { text?: string }[] } }[];
              };
              const transcribed =
                tJson.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
              if (transcribed) {
                recognizedText = transcribed;
                recognitionSource = 'Gemini 3.5 Transcribe 语音识别';
              }
            }
          } catch {
            if (!recognizedText) throw new Error('语音转写失败，请重试或改用文字输入。');
          }
        } else if (!recognizedText) {
          return jsonResponse(
            {
              error:
                '录音音频转写需要有效的 GEMINI_API_KEY。请在 Cloudflare Pages 变量中配置密钥，或使用浏览器实时语音识别后再评测。',
            },
            401,
          );
        }
      }

      if (!recognizedText) {
        return jsonResponse(
          { error: '未能识别到有效英文朗读文本，请靠近麦克风清晰朗读后重试，或先输入文本进行比对纠错。' },
          400,
        );
      }

      const numberedSentences = targetSentences.map((s, idx) => `${idx + 1}. ${s}`).join('\n');
      const { data, providerLabel } = await callStructuredEdgeAi<Record<string, unknown>>(env, {
        preferredProvider,
        systemInstruction:
          'You are a senior Chinese Zhongkao English speaking examiner and phonetics coach. Diagnose pronunciation errors accurately at word and sentence levels, give IPA references, and write encouraging Chinese feedback.',
        prompt: [
          `Assess a Chinese junior high student's English reading (${mode === 'paragraph' ? 'Paragraph' : 'Sentence'}) on a 100-point scale.`,
          `Title: ${scenarioTitle}`,
          `Target:\n"""\n${targetText}\n"""`,
          numberedSentences ? `Target Sentences:\n${numberedSentences}` : '',
          `Recognized Transcript (${recognitionSource}):\n"""\n${recognizedText}\n"""`,
        ]
          .filter(Boolean)
          .join('\n'),
        jsonShapeHint: JSON.stringify({
          overallScore: 88,
          gradeLevel: '良好',
          dimensions: { accuracy: 88, fluency: 87, integrity: 90, intonation: 86 },
          wordCorrections: [
            {
              targetWord: 'string',
              spokenWord: 'string',
              status: 'mispronounced',
              ipa: '/.../',
              issueZh: 'string',
              tipZh: 'string',
            },
          ],
          sentenceFeedback: [{ sentenceEn: 'string', score: 88, correctionZh: 'string' }],
          fluencyNoteZh: 'string',
          intonationNoteZh: 'string',
          summaryZh: 'string',
          actionableTips: ['string'],
        }),
      });

      const report = normalizeAiSpeechAssessmentResponse({
        raw: data,
        targetText,
        recognizedText,
        scope: mode,
        providerLabel,
        recognitionSource: recognitionSource || 'AI 语音评测',
      });
      return jsonResponse(report);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 语音识别与纠错打分失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // 3c. Gemini Open-Ended Roleplay Conversation + Real-Time Streaming Error Correction (SSE)
  if (pathname === '/api/speaking/roleplay/stream') {
    const encoder = new TextEncoder();
    const scenarioTitle = String(body.scenarioTitle ?? '英语自由角色扮演').trim().slice(0, 100);
    const scenarioTitleEn = String(body.scenarioTitleEn ?? 'Free Speaking Roleplay').trim().slice(0, 120);
    const aiRoleName = String(body.aiRoleName ?? 'Speaking Partner').trim().slice(0, 80);
    const aiRoleDesc = String(body.aiRoleDesc ?? 'Friendly English speaking coach').trim().slice(0, 320);
    const userRoleName = String(body.userRoleName ?? 'Student').trim().slice(0, 60);
    const targetExpressions = Array.isArray(body.targetExpressions)
      ? body.targetExpressions.map((x: unknown) => String(x ?? '').trim()).filter(Boolean).slice(0, 8)
      : [];
    const rawHistory = Array.isArray(body.history)
      ? (body.history as RoleplayHistoryTurn[])
          .slice(-12)
          .map((h) => ({
            role: h?.role === 'user' ? ('user' as const) : ('ai' as const),
            textEn: String(h?.textEn ?? '').trim().slice(0, 600),
          }))
          .filter((h) => Boolean(h.textEn))
      : [];
    const mode: 'full' | 'evaluate_only' = body.mode === 'evaluate_only' ? 'evaluate_only' : 'full';
    const preferredProvider = body.preferredProvider as ProviderChoice | undefined;
    let userText = typeof body.userText === 'string' ? body.userText.trim().slice(0, 1200) : '';
    const rawAudioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const rawAudioMimeType = typeof body.audioMimeType === 'string' ? body.audioMimeType.trim() : 'audio/webm';

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const sendSse = (event: string, payload: unknown) => {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`));
        };

        try {
          const geminiKey =
            normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY);
          const openAiKey = normalizeEnvSecret(env.OPENAI_API_KEY);

          if (rawAudioBase64 && !userText) {
            const cleanBase64 = rawAudioBase64.replace(/^data:audio\/[a-zA-Z0-9.+-]+;base64,/, '');
            if (!cleanBase64 || cleanBase64.length > 12 * 1024 * 1024) {
              sendSse('error', { status: 400, message: '录音音频为空或体积过大，请控制在 60 秒以内。' });
              controller.close();
              return;
            }
            if (!geminiKey) {
              sendSse('error', {
                status: 401,
                message: '语音转写需要有效的 GEMINI_API_KEY，请在 Cloudflare Pages 变量中配置密钥或改用浏览器语音听写/文字输入。',
              });
              controller.close();
              return;
            }
            const safeMimeType = /^audio\/[a-zA-Z0-9.+-]+$/.test(rawAudioMimeType.split(';')[0])
              ? rawAudioMimeType.split(';')[0]
              : 'audio/webm';

            sendSse('eval_stage', {
              stage: 'transcribing',
              message: 'Gemini 3.5 Transcribe 正在识别你的英语语音...',
            });
            const tUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent?key=${encodeURIComponent(geminiKey)}`;
            const tResp = await fetch(tUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'User-Agent': 'aistudio-build' },
              body: JSON.stringify({
                contents: [
                  {
                    role: 'user',
                    parts: [
                      { inlineData: { mimeType: safeMimeType, data: cleanBase64 } },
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
                ],
              }),
            });
            if (!tResp.ok) {
              const errBody = await tResp.text().catch(() => '');
              throw new Error(`语音转写接口返回 HTTP ${tResp.status}: ${redactSecretLikeTokens(errBody).slice(0, 180)}`);
            }
            const tJson = (await tResp.json()) as {
              candidates?: { content?: { parts?: { text?: string }[] } }[];
            };
            userText =
              tJson.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
            if (!userText) {
              sendSse('error', {
                status: 400,
                message: '未能识别到清晰英文语音，请靠近麦克风重新录制，或直接在下方输入英文对话。',
              });
              controller.close();
              return;
            }
            sendSse('transcript', { text: userText, source: 'gemini_transcribe' });
          }

          if (!userText) {
            sendSse('error', { status: 400, message: '请先说话录音或输入一句英文对话内容。' });
            controller.close();
            return;
          }

          const useGemini =
            preferredProvider === 'gemini' ||
            (preferredProvider !== 'openai' && Boolean(geminiKey));

          if (!useGemini && !openAiKey) {
            sendSse('error', {
              status: 401,
              message: '未检测到有效的 GEMINI_API_KEY 或 OPENAI_API_KEY，请在 Cloudflare Pages 变量中配置。',
            });
            controller.close();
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
            'Evaluate the Chinese junior high school student\'s latest English utterance inside an open-ended spoken roleplay.',
            `Scenario: ${scenarioTitleEn} (${scenarioTitle})`,
            `Partner Role: ${aiRoleName}`,
            historyTranscript ? `Previous Dialogue:\n${historyTranscript}` : '',
            `Student's Utterance to Evaluate:\n"${userText}"`,
            'Grade fairly for CEFR A2-B1 across 4 dimensions (0-100): grammar, vocabulary, fluency, relevance, plus overallScore.',
            'Include correctedSentence, nativeUpgradeEn, issues (0-5 items), praiseZh, nextHintEn, nextHintZh.',
          ]
            .filter(Boolean)
            .join('\n');

          const runEval = async () => {
            const evalResult = await callStructuredEdgeAi<Record<string, unknown>>(env, {
              preferredProvider,
              systemInstruction:
                'You are an expert Chinese Zhongkao English speaking coach and real-time error-correction tutor. Identify grammar, tense, article, preposition, or Chinglish expression errors accurately with crisp Chinese explanations.',
              prompt: evalPrompt,
              jsonShapeHint: JSON.stringify({
                overallScore: 86,
                dimensions: { grammar: 84, vocabulary: 86, fluency: 88, relevance: 90 },
                correctedSentence: 'string',
                nativeUpgradeEn: 'string',
                issues: [
                  {
                    original: 'string',
                    corrected: 'string',
                    category: 'grammar',
                    explanationZh: 'string',
                  },
                ],
                praiseZh: 'string',
                nextHintEn: 'string',
                nextHintZh: 'string',
              }),
            });
            const normalized = normalizeRoleplayEvaluation(
              evalResult.data,
              userText,
              evalResult.providerLabel,
            );
            sendSse('eval_done', normalized);
          };

          const runReply = async () => {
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
              const streamUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:streamGenerateContent?alt=sse&key=${encodeURIComponent(geminiKey)}`;
              const gResp = await fetch(streamUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'User-Agent': 'aistudio-build' },
                body: JSON.stringify({
                  systemInstruction: { parts: [{ text: partnerSystemPrompt }] },
                  contents: [
                    ...rawHistory.map((h) => ({
                      role: h.role === 'user' ? 'user' : 'model',
                      parts: [{ text: h.textEn }],
                    })),
                    { role: 'user', parts: [{ text: userText }] },
                  ],
                  generationConfig: {
                    thinkingConfig: { thinkingLevel: 'LOW' },
                  },
                }),
              });

              if (!gResp.ok || !gResp.body) {
                const errText = await gResp.text().catch(() => '');
                throw new Error(`Gemini 对话流返回 HTTP ${gResp.status}: ${redactSecretLikeTokens(errText).slice(0, 180)}`);
              }

              const reader = gResp.body.getReader();
              const decoder = new TextDecoder('utf-8');
              let sseBuf = '';
              let fullRaw = '';
              let sentEnLen = 0;

              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                sseBuf += decoder.decode(value, { stream: true });
                const lines = sseBuf.split(/\r?\n/);
                sseBuf = lines.pop() ?? '';
                for (const line of lines) {
                  if (!line.startsWith('data:')) continue;
                  const jsonStr = line.slice(5).trim();
                  if (!jsonStr || jsonStr === '[DONE]') continue;
                  try {
                    const chunkObj = JSON.parse(jsonStr) as {
                      candidates?: { content?: { parts?: { text?: string }[] } }[];
                    };
                    const piece =
                      chunkObj.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
                    if (!piece) continue;
                    fullRaw += piece;
                    const currentEn = extractStreamingEnglishReply(fullRaw);
                    if (currentEn.length > sentEnLen) {
                      const delta = currentEn.slice(sentEnLen);
                      sentEnLen = currentEn.length;
                      sendSse('reply_delta', { delta });
                    }
                  } catch {
                    // ignore partial sse JSON
                  }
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

            const fallbackReply = await callStructuredEdgeAi<{ textEn: string; textZh: string }>(env, {
              preferredProvider: 'openai',
              systemInstruction: partnerSystemPrompt,
              prompt: [
                historyTranscript ? `Conversation so far:\n${historyTranscript}` : '',
                `Student just said: "${userText}"`,
                'Return strict JSON with textEn (2-3 sentences) and textZh.',
              ]
                .filter(Boolean)
                .join('\n'),
              jsonShapeHint: JSON.stringify({ textEn: 'string', textZh: 'string' }),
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

          await Promise.all([runReply(), runEval()]);
          sendSse('done', { ok: true });
          controller.close();
        } catch (err: unknown) {
          const { status, message } = formatAiError(err, 'Gemini 语音角色扮演流式评测失败');
          sendSse('error', { status, message });
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  }

  // 3d. Gemini Text-to-Speech (/api/speaking/tts)
  if (pathname === '/api/speaking/tts') {
    try {
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '';
      const voiceRaw = String(body.voiceName ?? 'Zephyr').trim();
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

      if (!text) {
        return jsonResponse({ error: '缺少需要合成语音的英文文本。' }, 400);
      }

      const geminiKey = normalizeEnvSecret(env.GEMINI_API_KEY) || normalizeEnvSecret(env.API_KEY);
      if (!geminiKey) {
        return jsonResponse(
          { error: 'Gemini 语音合成需要有效的 GEMINI_API_KEY，请在 Cloudflare Pages 变量中配置密钥。' },
          401,
        );
      }

      const ttsUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const ttsResp = await fetch(ttsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'aistudio-build' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
      });

      if (!ttsResp.ok) {
        const errBody = await ttsResp.text().catch(() => '');
        throw new Error(`Gemini TTS 返回 HTTP ${ttsResp.status}: ${redactSecretLikeTokens(errBody).slice(0, 180)}`);
      }
      const ttsJson = (await ttsResp.json()) as {
        candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[];
      };
      const audioBase64 = ttsJson.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? '';
      if (!audioBase64) {
        return jsonResponse({ error: 'Gemini TTS 未返回有效音频数据。' }, 502);
      }
      return jsonResponse({ audioBase64, mimeType: 'audio/wav', voiceName });
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'Gemini 语音合成失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // 4. AI 7-Day Study Plan (/api/study/plan)
  if (pathname === '/api/study/plan') {
    try {
      const currentBookTitle = String(body.currentBookTitle ?? '七年级上册').slice(0, 80);
      const dailyGoalMinutes = Math.max(15, Math.min(180, Number(body.dailyGoalMinutes ?? 30)));
      const incompleteUnits = Array.isArray(body.incompleteUnits)
        ? body.incompleteUnits.map((u: unknown) => String(u)).slice(0, 8)
        : [];
      const weakWords = Array.isArray(body.weakWords)
        ? body.weakWords.map((w: unknown) => String(w)).slice(0, 12)
        : [];
      const weakKnowledge = Array.isArray(body.weakKnowledge)
        ? body.weakKnowledge.map((k: unknown) => String(k)).slice(0, 8)
        : [];

      const today = new Date();
      const dateKeys: string[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
        dateKeys.push(
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        );
      }

      const { data, providerLabel } = await callStructuredEdgeAi<{
        summaryZh: string;
        days: AiStudyPlanResponse['days'];
      }>(env, {
        systemInstruction: 'You are an experienced Chinese middle-school English study planner.',
        prompt: `Create a 7-day study plan for ${currentBookTitle}, ~${dailyGoalMinutes}m/day.\nDates: ${dateKeys.join(', ')}\nIncomplete units: ${incompleteUnits.join('; ')}\nWeak words: ${weakWords.join(', ')}\nWeak knowledge: ${weakKnowledge.join('; ')}`,
        jsonShapeHint: JSON.stringify({
          summaryZh: 'string',
          days: [
            {
              dayLabel: '第 1 天',
              dateKey: dateKeys[0],
              focusTitle: 'string',
              targetSection: 'curriculum',
              estimatedMinutes: dailyGoalMinutes,
              tasks: ['string'],
              tipZh: 'string',
            },
          ],
        }),
      });

      const normalizedDays = (Array.isArray(data.days) ? data.days : []).slice(0, 7).map((d, idx) => ({
        dayLabel: String(d.dayLabel || `第 ${idx + 1} 天`),
        dateKey: dateKeys[idx] || String(d.dateKey || ''),
        focusTitle: String(d.focusTitle || '综合提升'),
        targetSection: sanitizeNavSection(d.targetSection, 'curriculum'),
        estimatedMinutes: Math.max(10, Math.min(120, Math.round(Number(d.estimatedMinutes) || dailyGoalMinutes))),
        tasks: Array.isArray(d.tasks) ? d.tasks.map((t) => String(t)).slice(0, 4) : [],
        tipZh: String(d.tipZh || '保持专注。'),
      }));

      return jsonResponse({
        generatedAt: new Date().toISOString(),
        summaryZh: String(data.summaryZh || '已生成未来 7 天专项提升计划。'),
        providerLabel,
        days: normalizedDays,
      } satisfies AiStudyPlanResponse);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 生成学习计划失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // 5. AI Review Wizard (/api/study/review-guide)
  if (pathname === '/api/study/review-guide') {
    try {
      const mistakesSummary = Array.isArray(body.mistakesSummary)
        ? body.mistakesSummary.map((m: unknown) => String(m)).slice(0, 10)
        : [];
      const weakWords = Array.isArray(body.weakWords)
        ? body.weakWords.map((w: unknown) => String(w)).slice(0, 12)
        : [];
      const dueVocabCount = Number(body.dueVocabCount ?? 0);
      const incompleteUnitTitle = String(body.incompleteUnitTitle ?? '当前教材单元').slice(0, 100);

      const { data, providerLabel } = await callStructuredEdgeAi<{
        diagnosisZh: string;
        items: AiReviewGuideResponse['items'];
      }>(env, {
        systemInstruction: 'You are an intelligent middle-school English review advisor.',
        prompt: `Mistakes: ${mistakesSummary.join('; ')}\nDue vocab: ${dueVocabCount}\nWeak words: ${weakWords.join(', ')}\nIncomplete unit: ${incompleteUnitTitle}`,
        jsonShapeHint: JSON.stringify({
          diagnosisZh: 'string',
          items: [
            {
              priority: 'P1',
              timeSlot: '今日优先',
              title: 'string',
              reasonZh: 'string',
              targetSection: 'mistakes',
              actionLabel: '去攻克错题',
            },
          ],
        }),
      });

      const items = (Array.isArray(data.items) ? data.items : []).slice(0, 5).map((item, idx) => {
        const rawP = String(item.priority || '').toUpperCase();
        const priority: 'P1' | 'P2' | 'P3' =
          rawP === 'P1' || rawP === 'P2' || rawP === 'P3' ? rawP : idx === 0 ? 'P1' : idx === 1 ? 'P2' : 'P3';
        return {
          priority,
          timeSlot: String(item.timeSlot || '今日优先'),
          title: String(item.title || '针对性薄弱项复习'),
          reasonZh: String(item.reasonZh || '结合近期错题优先安排。'),
          targetSection: sanitizeNavSection(item.targetSection, 'mistakes'),
          actionLabel: String(item.actionLabel || '立即前往').slice(0, 12),
        };
      });

      return jsonResponse({
        generatedAt: new Date().toISOString(),
        diagnosisZh: String(data.diagnosisZh || '已生成今日复习优先级。'),
        providerLabel,
        items,
      } satisfies AiReviewGuideResponse);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 复习向导生成失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // 6. AI Reading Generator (/api/reading/generate)
  if (pathname === '/api/reading/generate') {
    try {
      const rawLexile = Number(body.targetLexile ?? 700);
      const targetLexile = Number.isFinite(rawLexile)
        ? Math.min(950, Math.max(550, Math.round(rawLexile)))
        : 700;
      const topicHint = typeof body.topicHint === 'string' ? body.topicHint.trim().slice(0, 120) : '';

      interface RawArticle {
        titleEn: string;
        titleZh: string;
        lexile?: string;
        keyPhrases?: string[];
        sentences: {
          en: string;
          zh: string;
          structureLabel?: string;
          grammarNote?: string;
          keyWords?: { word: string; meaning: string }[];
        }[];
        questions: {
          prompt: string;
          options: string[];
          correctAnswer: string;
          explanationZh: string;
          knowledgeLabel?: string;
        }[];
      }

      const { data: parsed } = await callStructuredEdgeAi<{ articles?: RawArticle[] }>(env, {
        systemInstruction:
          'You are an experienced Chinese Zhongkao English curriculum designer. Output strictly valid JSON.',
        prompt: `Generate 3 popular-science reading passages at ~${targetLexile}L Lexile${topicHint ? ` focused on "${topicHint}"` : ''}. Each passage needs 7-9 sentences with en, zh, structureLabel, grammarNote, keyWords, plus 5 multiple-choice questions with 4 options and Chinese explanation.`,
        jsonShapeHint: JSON.stringify({
          articles: [
            {
              titleEn: 'string',
              titleZh: 'string',
              lexile: '~700L',
              keyPhrases: ['phrase — 释义'],
              sentences: [
                {
                  en: 'string',
                  zh: 'string',
                  structureLabel: 'string',
                  grammarNote: 'string',
                  keyWords: [{ word: 'string', meaning: 'string' }],
                },
              ],
              questions: [
                {
                  prompt: 'string',
                  options: ['A', 'B', 'C', 'D'],
                  correctAnswer: 'A',
                  explanationZh: 'string',
                  knowledgeLabel: 'string',
                },
              ],
            },
          ],
        }),
      });

      const batchStamp = Date.now().toString(36);
      const readings: ReadingArticle[] = [];
      const questions: QuizQuestion[] = [];

      (parsed.articles ?? []).slice(0, 3).forEach((item, idx) => {
        const articleId = `ai-rd-${batchStamp}-${idx + 1}`;
        const sentences = (item.sentences ?? [])
          .filter((s) => s && typeof s.en === 'string' && s.en.trim())
          .map((s, sIdx) => ({
            id: `${articleId}-s${sIdx + 1}`,
            en: s.en.trim(),
            zh: (s.zh || '').trim(),
            keyWords: Array.isArray(s.keyWords) ? s.keyWords.slice(0, 4) : [],
            grammarNote: (s.grammarNote || '注意主干结构。').trim(),
            structureLabel: (s.structureLabel || `第 ${sIdx + 1} 句`).trim(),
          }));

        const questionIds: string[] = [];
        (item.questions ?? []).slice(0, 5).forEach((q, qIdx) => {
          if (!q || !Array.isArray(q.options) || q.options.length < 2) return;
          const cleanOptions = q.options.map((o) => String(o).trim()).filter(Boolean);
          let matchedAnswer = String(q.correctAnswer ?? '').trim();
          if (!cleanOptions.includes(matchedAnswer)) {
            matchedAnswer = cleanOptions[0];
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
            prompt: String(q.prompt || '').trim(),
            options: cleanOptions,
            correctAnswer: matchedAnswer,
            explanationZh: String(q.explanationZh || '').trim(),
            points: 10,
            source: 'AI生成',
          });
        });

        if (sentences.length > 0) {
          readings.push({
            id: articleId,
            title: `${(item.titleEn || 'Science').trim()}（${(item.titleZh || '科普短文').trim()}）`,
            genre: '科普文章',
            level: '中考专项',
            lexile: item.lexile?.trim() || `~${targetLexile}L`,
            source: 'AI生成',
            sentences,
            keyPhrases: Array.isArray(item.keyPhrases) ? item.keyPhrases.slice(0, 8) : [],
            questionIds,
          });
        }
      });

      return jsonResponse({ targetLexile, readings, questions });
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 生成阅读短文失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // ---------------------------------------------------------------------------
  // 8. POST /api/mistakes/explain — AI 错题智能深度解析与同类题举一反三
  // ---------------------------------------------------------------------------
  if (pathname === '/api/mistakes/explain' && request.method === 'POST') {
    try {
      const reqBody = body as {
        prompt?: string;
        options?: string[];
        lastUserAnswer?: string;
        correctAnswer?: string;
        knowledgeLabel?: string;
        explanationZh?: string;
        tags?: string[];
        preferredProvider?: ProviderChoice;
      };

      const cleanPrompt = String(reqBody.prompt ?? '').trim();
      if (!cleanPrompt) {
        return jsonResponse({ error: '缺少错题题干（prompt）参数。' }, 400);
      }

      const cleanKnowledge = String(reqBody.knowledgeLabel ?? '核心考点').trim();
      const cleanUserAns = String(reqBody.lastUserAnswer ?? '未作答').trim();
      const cleanCorrectAns = String(reqBody.correctAnswer ?? '').trim();
      const cleanOrigExp = String(reqBody.explanationZh ?? '').trim();
      const cleanOptions = Array.isArray(reqBody.options)
        ? reqBody.options.map((o) => String(o).trim()).filter(Boolean)
        : [];
      const cleanTags = Array.isArray(reqBody.tags)
        ? reqBody.tags.map((t) => String(t).trim()).filter(Boolean)
        : [];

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

      const { data: parsed, providerLabel } = await callStructuredEdgeAi<RawMistakeExplain>(env, {
        preferredProvider: reqBody.preferredProvider,
        systemInstruction:
          '你是一位经验丰富的中国初中英语与中考命题名师。请针对学生的错题进行“考点深度剖析、错误原因诊断、解题口诀归纳”，并命制2道高质量的同类考点举一反三单选题（4个选项）。所有解析使用清晰易懂的中文。',
        prompt: `请对以下初中英语错题进行深度解析与同类题归纳：
【题干】${cleanPrompt}
${cleanOptions.length > 0 ? `【选项】${cleanOptions.join(' | ')}\n` : ''}【考点标签】${[cleanKnowledge, ...cleanTags].join(' / ')}
【学生上次错选/误答】${cleanUserAns}
【正确答案】${cleanCorrectAns}
${cleanOrigExp ? `【基础解析参考】${cleanOrigExp}` : ''}`,
        jsonShapeHint: JSON.stringify({
          corePointZh: '考点深度剖析...',
          errorReasonZh: '错误原因诊断...',
          ruleSummaryZh: '解题口诀与归纳...',
          similarQuestions: [
            {
              prompt: '英文题干 ____ ...',
              options: ['选项A', '选项B', '选项C', '选项D'],
              correctAnswer: '选项A',
              explanationZh: '中文解析...',
            },
          ],
        }),
      });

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

      return jsonResponse(payload);
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 错题智能解析失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // POST /api/zhongkao150/translate
  if (pathname === '/api/zhongkao150/translate' && request.method === 'POST') {
    try {
      const reqBody = body as {
        passageId?: string;
        title?: string;
        passageType?: string;
        paragraphs?: unknown[];
        preferredProvider?: ProviderChoice;
      };

      const cleanId = String(reqBody.passageId ?? '').trim().slice(0, 80);
      const cleanTitle = String(reqBody.title ?? '').trim().slice(0, 140);
      const cleanType = String(reqBody.passageType ?? '').trim().slice(0, 40);
      const cleanParagraphs = Array.isArray(reqBody.paragraphs)
        ? reqBody.paragraphs
            .slice(0, 40)
            .map((p) => String(p ?? '').trim().slice(0, 1800))
            .filter(Boolean)
        : [];

      if (cleanParagraphs.length === 0) {
        return jsonResponse({ error: '请提供需要翻译的英文语篇段落。' }, 400);
      }

      const numberedInput = cleanParagraphs
        .map((text, idx) => `[段落 ${idx + 1}]\n${text}`)
        .join('\n\n');

      const { data: parsed, providerLabel } = await callStructuredEdgeAi<{
        translations?: string[];
      }>(env, {
        preferredProvider: reqBody.preferredProvider,
        systemInstruction:
          '你是一位资深中国初中英语与中考教研翻译专家。请将输入的英文中考语篇逐段准确翻译为通顺、自然、忠实原文的简体中文参考译文。严格要求：1) 返回的 translations 数组长度和顺序必须与输入段落完全一一对应；2) 若英文段落中含有编号填空标记（如 ___1___、___1___(spend)、s___2___），请在中文译文的对应语义位置保留“(1) ____”样式的空位标记，切勿直接填入或泄露答案词；3) 不要添加额外解释或段落编号前缀。',
        prompt: `题型：${cleanType || '中考阅读/完形语篇'}\n标题：${cleanTitle || cleanId}\n共 ${cleanParagraphs.length} 段，请逐段输出中文参考译文：\n\n${numberedInput}`,
        jsonShapeHint: JSON.stringify({
          translations: cleanParagraphs.map((_, idx) => `第${idx + 1}段中文参考译文`),
        }),
      });

      const rawList = Array.isArray(parsed?.translations)
        ? parsed.translations.map((item) => String(item ?? '').trim())
        : [];

      if (rawList.length === 0 || rawList.every((t) => !t)) {
        return jsonResponse({ error: '参考译文生成为空，请稍后重试。' }, 502);
      }

      const aligned = cleanParagraphs.map((_, idx) => rawList[idx] ?? '');
      return jsonResponse({
        passageId: cleanId,
        translations: aligned,
        providerLabel,
        cached: false,
      });
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, '生成参考译文失败');
      return jsonResponse({ error: message }, status);
    }
  }

  // POST /api/reading/translate (ReadingView useTranslation paragraph-by-paragraph Gemini translation)
  if (pathname === '/api/reading/translate' && request.method === 'POST') {
    try {
      const reqBody = body as {
        articleId?: string;
        title?: string;
        paragraphs?: unknown[];
        preferredProvider?: ProviderChoice;
      };

      const cleanArticleId = String(reqBody.articleId ?? '').trim().slice(0, 80);
      const cleanTitle = String(reqBody.title ?? '').trim().slice(0, 160);
      const normalizedParagraphs: Array<{ id: string; text: string }> = Array.isArray(
        reqBody.paragraphs,
      )
        ? reqBody.paragraphs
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
        return jsonResponse({ error: '未能检测到可翻译的英文段落，请先选择阅读文章。' }, 400);
      }

      const numberedInput = normalizedParagraphs
        .map((p, idx) => `[段落 ${idx + 1}]\n${p.text}`)
        .join('\n\n');

      const { data: parsed, providerLabel } = await callStructuredEdgeAi<{
        translations?: string[];
      }>(env, {
        preferredProvider: reqBody.preferredProvider,
        systemInstruction:
          '你是一位资深中国初中英语与中考阅读精讲专家。请将输入的英文阅读段落逐段准确翻译为自然流畅、忠实原意、符合中学生阅读习惯的简体中文参考译文。严格要求：1) 返回的 translations 数组长度和顺序必须与输入段落完全一一对应；2) 不要输出段落编号前缀、英文原文或额外说明。',
        prompt: `文章标题：${cleanTitle || cleanArticleId || '初中英语阅读短文'}\n共 ${normalizedParagraphs.length} 个英文段落，请逐段输出中文参考译文：\n\n${numberedInput}`,
        jsonShapeHint: JSON.stringify({
          translations: normalizedParagraphs.map((_, idx) => `第${idx + 1}段中文参考译文`),
        }),
      });

      const rawList = Array.isArray(parsed?.translations)
        ? parsed.translations.map((item) => String(item ?? '').trim())
        : [];

      if (rawList.length === 0 || rawList.every((t) => !t)) {
        return jsonResponse({ error: 'AI 逐段译文生成为空，请稍后重试。' }, 502);
      }

      const aligned = normalizedParagraphs.map((p, idx) => ({
        id: p.id,
        textZh: rawList[idx] ?? '',
      }));

      return jsonResponse({
        articleId: cleanArticleId,
        translations: aligned,
        providerLabel,
      });
    } catch (err: unknown) {
      const { status, message } = formatAiError(err, 'AI 逐段精译暂不可用');
      return jsonResponse({ error: message }, status);
    }
  }

  return jsonResponse({ error: `Unknown API route: ${pathname}` }, 404);
};
