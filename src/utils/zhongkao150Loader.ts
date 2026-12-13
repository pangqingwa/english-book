import {
  parseZhongkao150Markdown,
  ZHONGKAO_150_ASSET_URL,
  type Zhongkao150Dataset,
} from './zhongkao150Parser';
import {
  parseZhongkao150AnswersMarkdown,
  ZHONGKAO_150_ANSWER_ASSET_URL,
  type Zhongkao150PassageAnswerKey,
} from './zhongkao150AnswerParser';

export interface LoadedZhongkao150Bundle {
  dataset: Zhongkao150Dataset;
  answerKeys: Record<string, Zhongkao150PassageAnswerKey>;
}

let cachedBundle: LoadedZhongkao150Bundle | null = null;
let pendingBundlePromise: Promise<LoadedZhongkao150Bundle> | null = null;

export function isValidZhongkaoMarkdownPayload(text: string): boolean {
  const trimmed = text.trimStart();
  if (!trimmed) return false;
  if (/^<!doctype\s+html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
    return false;
  }
  return trimmed.length > 200;
}

async function fetchMarkdownFallback(url: string, label: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`无法加载${label}（HTTP ${res.status}）`);
  }
  const text = await res.text();
  if (!isValidZhongkaoMarkdownPayload(text)) {
    throw new Error(`${label}路径未命中静态资源（返回了网页 HTML），请检查部署产物是否完整`);
  }
  return text;
}

export async function loadZhongkao150MarkdownSources(): Promise<[string, string]> {
  try {
    const [questionMod, answerMod] = await Promise.all([
      import('../data/zhongkao150/questions.md?raw'),
      import('../data/zhongkao150/answers.md?raw'),
    ]);
    const questionMd = typeof questionMod.default === 'string' ? questionMod.default : '';
    const answerMd = typeof answerMod.default === 'string' ? answerMod.default : '';
    if (isValidZhongkaoMarkdownPayload(questionMd) && isValidZhongkaoMarkdownPayload(answerMd)) {
      return [questionMd, answerMd];
    }
  } catch {
    // Fall through to static asset fetch fallback
  }

  return Promise.all([
    fetchMarkdownFallback(ZHONGKAO_150_ASSET_URL, '试题文件'),
    fetchMarkdownFallback(ZHONGKAO_150_ANSWER_ASSET_URL, '答案解析文件'),
  ]);
}

export function getCachedZhongkao150Bundle(): LoadedZhongkao150Bundle | null {
  return cachedBundle;
}

export function clearCachedZhongkao150Bundle(): void {
  cachedBundle = null;
}

export async function loadZhongkao150Bundle(): Promise<LoadedZhongkao150Bundle> {
  if (cachedBundle) return cachedBundle;
  if (!pendingBundlePromise) {
    pendingBundlePromise = loadZhongkao150MarkdownSources()
      .then(([questionMd, answerMd]) => {
        const dataset = parseZhongkao150Markdown(questionMd);
        if (dataset.passages.length === 0) {
          throw new Error('题库解析结果为空，请确认 2027 中考 150 篇题库数据已正确打包');
        }
        const answerKeys = parseZhongkao150AnswersMarkdown(answerMd, dataset.passages);
        const bundle: LoadedZhongkao150Bundle = { dataset, answerKeys };
        cachedBundle = bundle;
        return bundle;
      })
      .finally(() => {
        pendingBundlePromise = null;
      });
  }
  return pendingBundlePromise;
}
