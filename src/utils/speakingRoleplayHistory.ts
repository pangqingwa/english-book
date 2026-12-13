import type {
  RoleplayMessage,
  RoleplayScenarioPreset,
  RoleplayVoiceName,
} from './speakingRoleplay';

export const ROLEPLAY_HISTORY_STORAGE_KEY = 'emb_speaking_roleplay_history_v1';
export const MAX_ROLEPLAY_HISTORY_RECORDS = 40;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RoleplaySessionRecord {
  id: string;
  scenarioId: string;
  scenarioTitle: string;
  scenarioTitleEn: string;
  aiRoleName: string;
  aiRoleDesc: string;
  userRoleName: string;
  goalZh: string;
  sourceLabel: string;
  targetExpressions: string[];
  voiceName: RoleplayVoiceName;
  modeLabel: string;
  createdAt: number;
  updatedAt: number;
  turnCount: number;
  issueCount: number;
  averageScore: number | null;
  messages: RoleplayMessage[];
}

export function getScopedRoleplayHistoryKey(studentId?: string): string {
  if (!studentId || studentId === 'stu_guest_default') {
    return ROLEPLAY_HISTORY_STORAGE_KEY;
  }
  const safeId = String(studentId).replace(/[^A-Za-z0-9_-]/g, '_');
  return `${ROLEPLAY_HISTORY_STORAGE_KEY}__${safeId}`;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function sanitizeRoleplayMessagesForStorage(
  messages: RoleplayMessage[],
): RoleplayMessage[] {
  return messages
    .filter((m) => Boolean(m.textEn.trim()))
    .map((m) => ({
      id: m.id,
      role: m.role,
      textEn: m.textEn.trim(),
      textZh: m.textZh?.trim() || undefined,
      transcriptSource: m.transcriptSource,
      evaluation: m.evaluation,
      timestamp: m.timestamp,
    }));
}

export function computeRoleplaySessionStats(messages: RoleplayMessage[]): {
  turnCount: number;
  issueCount: number;
  averageScore: number | null;
  modeLabel: string;
} {
  const userMsgs = messages.filter((m) => m.role === 'user' && Boolean(m.textEn.trim()));
  const evaluatedScores = userMsgs
    .map((m) => m.evaluation?.overallScore)
    .filter((score): score is number => typeof score === 'number' && Number.isFinite(score));

  const issueCount = userMsgs.reduce(
    (sum, m) => sum + (m.evaluation?.issues?.length ?? 0),
    0,
  );

  const averageScore =
    evaluatedScores.length > 0
      ? Math.round(evaluatedScores.reduce((a, b) => a + b, 0) / evaluatedScores.length)
      : null;

  const hasLive = userMsgs.some((m) => m.transcriptSource === 'gemini_live');
  const hasTurnVoice = userMsgs.some(
    (m) => m.transcriptSource === 'gemini_transcribe' || m.transcriptSource === 'web_speech',
  );
  const modeLabel =
    hasLive && hasTurnVoice
      ? 'Live + 语音混合对话'
      : hasLive
        ? 'Gemini Live 实时语音'
        : hasTurnVoice
          ? '语音互动角色扮演'
          : '文字/语音角色扮演';

  return {
    turnCount: userMsgs.length,
    issueCount,
    averageScore,
    modeLabel,
  };
}

export function buildRoleplaySessionRecord(params: {
  sessionId: string;
  scenario: RoleplayScenarioPreset;
  voiceName: RoleplayVoiceName;
  messages: RoleplayMessage[];
  createdAt?: number;
  now?: number;
}): RoleplaySessionRecord | null {
  const cleaned = sanitizeRoleplayMessagesForStorage(params.messages);
  const stats = computeRoleplaySessionStats(cleaned);
  if (stats.turnCount === 0) {
    return null;
  }

  const now = params.now ?? Date.now();
  return {
    id: params.sessionId,
    scenarioId: params.scenario.id,
    scenarioTitle: params.scenario.title,
    scenarioTitleEn: params.scenario.titleEn,
    aiRoleName: params.scenario.aiRoleName,
    aiRoleDesc: params.scenario.aiRoleDesc,
    userRoleName: params.scenario.userRoleName,
    goalZh: params.scenario.goalZh,
    sourceLabel: params.scenario.sourceLabel,
    targetExpressions: [...params.scenario.targetExpressions],
    voiceName: params.voiceName,
    modeLabel: stats.modeLabel,
    createdAt: params.createdAt ?? now,
    updatedAt: now,
    turnCount: stats.turnCount,
    issueCount: stats.issueCount,
    averageScore: stats.averageScore,
    messages: cleaned,
  };
}

export function buildScenarioPresetFromHistoryRecord(
  record: RoleplaySessionRecord,
): RoleplayScenarioPreset {
  const firstAi = record.messages.find((m) => m.role === 'ai');
  return {
    id: record.scenarioId,
    title: record.scenarioTitle,
    titleEn: record.scenarioTitleEn,
    aiRoleName: record.aiRoleName,
    aiRoleDesc:
      record.aiRoleDesc || `Play ${record.aiRoleName} in ${record.scenarioTitleEn}.`,
    userRoleName: record.userRoleName || 'Student',
    goalZh: record.goalZh || record.scenarioTitle,
    openingLineEn:
      firstAi?.textEn ?? `Hello! Let's continue talking about ${record.scenarioTitleEn}.`,
    openingLineZh:
      firstAi?.textZh ?? `你好！我们继续围绕「${record.scenarioTitle}」练习英文对话。`,
    targetExpressions: record.targetExpressions ?? [],
    starterPromptsEn: [],
    sourceLabel: record.sourceLabel || '历史复盘情景',
  };
}

export function loadRoleplayHistorySync(
  studentId?: string,
  storage?: StorageLike | null,
): RoleplaySessionRecord[] {
  const ls = resolveStorage(storage);
  if (!ls) return [];
  try {
    const raw = ls.getItem(getScopedRoleplayHistoryKey(studentId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RoleplaySessionRecord =>
          Boolean(item && typeof item === 'object' && typeof item.id === 'string' && Array.isArray(item.messages)),
      )
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .slice(0, MAX_ROLEPLAY_HISTORY_RECORDS);
  } catch {
    return [];
  }
}

export function saveRoleplayHistorySync(
  records: RoleplaySessionRecord[],
  studentId?: string,
  storage?: StorageLike | null,
): RoleplaySessionRecord[] {
  const sorted = [...records]
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, MAX_ROLEPLAY_HISTORY_RECORDS);

  const ls = resolveStorage(storage);
  if (!ls) return sorted;

  const key = getScopedRoleplayHistoryKey(studentId);
  let trimmed = [...sorted];
  while (trimmed.length >= 0) {
    try {
      ls.setItem(key, JSON.stringify(trimmed));
      return trimmed;
    } catch {
      if (trimmed.length <= 1) {
        return sorted;
      }
      trimmed = trimmed.slice(0, -1);
    }
  }
  return sorted;
}

export function upsertRoleplaySessionRecord(
  record: RoleplaySessionRecord,
  studentId?: string,
  storage?: StorageLike | null,
): RoleplaySessionRecord[] {
  const existing = loadRoleplayHistorySync(studentId, storage);
  const prev = existing.find((item) => item.id === record.id);
  const nextRecord: RoleplaySessionRecord = {
    ...record,
    createdAt: prev?.createdAt ?? record.createdAt,
  };
  const nextList = [nextRecord, ...existing.filter((item) => item.id !== record.id)];
  return saveRoleplayHistorySync(nextList, studentId, storage);
}

export function deleteRoleplayHistoryRecord(
  recordId: string,
  studentId?: string,
  storage?: StorageLike | null,
): RoleplaySessionRecord[] {
  const existing = loadRoleplayHistorySync(studentId, storage);
  const nextList = existing.filter((item) => item.id !== recordId);
  return saveRoleplayHistorySync(nextList, studentId, storage);
}

export function clearRoleplayHistorySync(
  studentId?: string,
  storage?: StorageLike | null,
): RoleplaySessionRecord[] {
  return saveRoleplayHistorySync([], studentId, storage);
}

export function formatRoleplayTimestamp(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export function buildRoleplayExportFilename(
  record: Pick<RoleplaySessionRecord, 'scenarioTitle' | 'updatedAt'>,
  ext: 'md' | 'json',
): string {
  const datePart = formatRoleplayTimestamp(record.updatedAt).slice(0, 10);
  const safeTitle = record.scenarioTitle
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return `口语角色扮演复盘-${safeTitle || 'dialogue'}-${datePart}.${ext}`;
}

export function formatRoleplaySessionAsMarkdown(record: RoleplaySessionRecord): string {
  const lines: string[] = [
    `# 口语角色扮演复盘笔记：${record.scenarioTitle}`,
    '',
    `- **英文主题**：${record.scenarioTitleEn}`,
    `- **对话角色**：AI 扮演 ${record.aiRoleName} · 学生扮演 ${record.userRoleName}`,
    `- **交互模式**：${record.modeLabel}（AI 音色：${record.voiceName}）`,
    `- **练习时间**：${formatRoleplayTimestamp(record.updatedAt)}`,
    `- **完成轮次**：${record.turnCount} 轮表达 · 累计纠错 ${record.issueCount} 处 · 平均得分 ${
      record.averageScore !== null ? `${record.averageScore} / 100` : '待评测'
    }`,
    '',
    '## 一、完整对话实录与逐轮诊断',
    '',
  ];

  let userTurnIndex = 0;
  for (const msg of record.messages) {
    if (msg.role === 'ai') {
      lines.push(`### [AI · ${record.aiRoleName}] (${msg.timestamp})`);
      lines.push(`> ${msg.textEn}`);
      if (msg.textZh) {
        lines.push(`> 译文：${msg.textZh}`);
      }
      lines.push('');
      continue;
    }

    userTurnIndex += 1;
    lines.push(`### [第 ${userTurnIndex} 轮 · ${record.userRoleName}] (${msg.timestamp})`);
    lines.push(`- **学生原句**：${msg.textEn}`);

    if (msg.evaluation) {
      const ev = msg.evaluation;
      lines.push(
        `- **综合得分**：${ev.overallScore} / 100（语法 ${ev.dimensions.grammar} · 用词 ${ev.dimensions.vocabulary} · 流畅 ${ev.dimensions.fluency} · 切题 ${ev.dimensions.relevance}）`,
      );
      lines.push(`- **教师鼓励**：${ev.praiseZh}`);
      lines.push(`- **纠错参考表达**：${ev.correctedSentence}`);
      lines.push(`- **中考高分升级句式**：${ev.nativeUpgradeEn}`);
      if (ev.issues.length > 0) {
        lines.push('- **逐项纠错明细**：');
        ev.issues.forEach((issue, idx) => {
          const orig = issue.original ? `\`${issue.original}\` -> ` : '';
          lines.push(`  ${idx + 1}. ${orig}\`${issue.corrected}\`：${issue.explanationZh}`);
        });
      } else {
        lines.push('- **逐项纠错明细**：本轮表达语法准确、句式自然，无明显扣分点。');
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

export function formatRoleplaySessionAsJson(record: RoleplaySessionRecord): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      type: 'speaking_roleplay_session_v1',
      session: record,
    },
    null,
    2,
  );
}
