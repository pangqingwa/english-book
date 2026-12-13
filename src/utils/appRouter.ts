import type { BookId, NavSectionId } from '../types/learning';

export type RouteDomain = 'overview' | 'learning' | 'review' | 'mistakes' | 'user_system';

export interface AppRouteDefinition {
  id: NavSectionId;
  path: string;
  label: string;
  domain: RouteDomain;
  description: string;
}

export interface ParsedAppRoute {
  section: NavSectionId;
  bookId?: BookId;
  unitId?: string;
}

export const VALID_BOOK_IDS: readonly BookId[] = ['7a', '7b', '8a', '8b', '9a', '9b'];

export const APP_ROUTES: readonly AppRouteDefinition[] = [
  {
    id: 'dashboard',
    path: '#/dashboard',
    label: '首页概览',
    domain: 'overview',
    description: '学习进度总览、今日任务与核心模块快捷入口',
  },
  {
    id: 'curriculum',
    path: '#/curriculum',
    label: '教材同步学习',
    domain: 'learning',
    description: '人教版初中英语分册单元导学、对话原文与听力文本',
  },
  {
    id: 'vocabulary',
    path: '#/vocabulary',
    label: '单词学习中心',
    domain: 'learning',
    description: '卡片翻面背诵、盲听拼写自测、词根词缀构词闯关',
  },
  {
    id: 'grammar',
    path: '#/grammar',
    label: '语法学习中心',
    domain: 'learning',
    description: '核心语法规则精讲、典型例句与中考考点辨析',
  },
  {
    id: 'pronunciation',
    path: '#/pronunciation',
    label: '发音与语音训练',
    domain: 'learning',
    description: '国际音标跟读、自然拼读规律与语音评测',
  },
  {
    id: 'listening',
    path: '#/listening',
    label: '听力训练中心',
    domain: 'learning',
    description: '基础听力理解练习、语速调节与中考全真模拟听力',
  },
  {
    id: 'speaking',
    path: '#/speaking',
    label: '口语训练中心',
    domain: 'learning',
    description: '情景对话朗读、智能跟读评测与交际表达',
  },
  {
    id: 'reading',
    path: '#/reading',
    label: '阅读理解中心',
    domain: 'learning',
    description: '分级阅读文章、生词即点即收与阅读理解答题',
  },
  {
    id: 'writing',
    path: '#/writing',
    label: '英语写作中心',
    domain: 'learning',
    description: '中考高频话题范文、结构支架与智能写作润色',
  },
  {
    id: 'quiz',
    path: '#/quiz',
    label: '练习与测试中心',
    domain: 'review',
    description: '分题型专项训练、选择题即时批改与组卷自测',
  },
  {
    id: 'zhongkao',
    path: '#/zhongkao',
    label: '中考专项复习',
    domain: 'review',
    description: '中考高频考点梳理、专题突破与总复习规划',
  },
  {
    id: 'report',
    path: '#/report',
    label: '我的学习报告',
    domain: 'review',
    description: '知识点掌握热力图、学习时长与正确率分析',
  },
  {
    id: 'mistakes',
    path: '#/mistakes',
    label: '错题本',
    domain: 'mistakes',
    description: '自动收录错题、错因归类与错题重做闭环复习',
  },
  {
    id: 'ai_tutor',
    path: '#/ai_tutor',
    label: 'AI 英语助教',
    domain: 'user_system',
    description: '知识点答疑、个性化学习路径建议与专项辅导',
  },
  {
    id: 'architecture',
    path: '#/architecture',
    label: '系统架构与核心引擎',
    domain: 'user_system',
    description: '模块解耦架构概览、教材数据扩展接口与引擎自检',
  },
  {
    id: 'settings',
    path: '#/settings',
    label: '系统设置',
    domain: 'user_system',
    description: '学习偏好设置、音效动画开关、数据导入导出与账号配置',
  },
];

const ROUTE_SECTION_SET = new Set<NavSectionId>(APP_ROUTES.map((r) => r.id));

const ROUTE_ALIAS_MAP: Record<string, NavSectionId> = {
  home: 'dashboard',
  overview: 'dashboard',
  account: 'settings',
  user: 'settings',
  profile: 'settings',
  review: 'zhongkao',
  flashcards: 'vocabulary',
  vocab: 'vocabulary',
  practice: 'quiz',
  exam: 'quiz',
  mistake: 'mistakes',
  wrongbook: 'mistakes',
};

export function isValidNavSection(value: string): value is NavSectionId {
  return ROUTE_SECTION_SET.has(value as NavSectionId);
}

export function isValidBookId(value: string | null | undefined): value is BookId {
  if (!value) return false;
  return VALID_BOOK_IDS.includes(value as BookId);
}

export function getRouteDefinition(section: NavSectionId): AppRouteDefinition {
  return APP_ROUTES.find((r) => r.id === section) ?? APP_ROUTES[0];
}

export function getRoutesByDomain(domain: RouteDomain): AppRouteDefinition[] {
  return APP_ROUTES.filter((r) => r.domain === domain);
}

export function parseRouteFromHash(hash: string): ParsedAppRoute {
  const trimmed = (hash ?? '').trim();
  if (!trimmed || trimmed === '#' || trimmed === '#/') {
    return { section: 'dashboard' };
  }

  const withoutHash = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  const [rawPath, rawQuery = ''] = withoutHash.split('?');
  const normalizedSegment = rawPath
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .split('/')[0]
    ?.toLowerCase() ?? '';

  let section: NavSectionId = 'dashboard';
  if (isValidNavSection(normalizedSegment)) {
    section = normalizedSegment;
  } else if (normalizedSegment && ROUTE_ALIAS_MAP[normalizedSegment]) {
    section = ROUTE_ALIAS_MAP[normalizedSegment];
  }

  const result: ParsedAppRoute = { section };
  if (rawQuery) {
    const params = new URLSearchParams(rawQuery);
    const rawBook = params.get('book')?.trim().toLowerCase();
    if (isValidBookId(rawBook)) {
      result.bookId = rawBook;
    }
    const rawUnit = params.get('unit')?.trim();
    if (rawUnit) {
      result.unitId = rawUnit;
    }
  }

  return result;
}

export function buildHashFromRoute(
  section: NavSectionId,
  params?: { bookId?: BookId; unitId?: string | null },
): string {
  const safeSection = isValidNavSection(section) ? section : 'dashboard';
  const search = new URLSearchParams();
  if (params?.bookId && isValidBookId(params.bookId)) {
    search.set('book', params.bookId);
  }
  if (params?.unitId && params.unitId.trim()) {
    search.set('unit', params.unitId.trim());
  }
  const queryStr = search.toString();
  return queryStr ? `#/${safeSection}?${queryStr}` : `#/${safeSection}`;
}
