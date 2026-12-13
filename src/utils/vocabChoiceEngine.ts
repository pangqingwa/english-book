import type { VocabularyWord } from '../types/learning';

export type VocabChoiceMode = 'en_to_zh' | 'zh_to_en' | 'listen_pick';

export interface BuildVocabChoiceOptionsParams {
  targetWord: VocabularyWord;
  vocabulary: VocabularyWord[];
  mode?: VocabChoiceMode;
  optionCount?: number;
  recentWordIds?: string[];
  seed?: number;
}

/**
 * Cohesive semantic clusters for middle-school Chinese glosses so distractors
 * share a closely related meaning field rather than unrelated words.
 */
const SEMANTIC_DOMAINS: Array<{ id: string; keywords: string[] }> = [
  {
    id: 'communication',
    keywords: [
      '说', '谈', '聊', '问', '答', '告', '喊', '叫', '招呼', '问候', '介绍', '引见',
      '讨论', '表达', '解释', '说明', '交流', '交谈', '对话', '拼写', '朗读', '复述',
      '演讲', '通知', '建议', '提议', '劝', '道歉', '感谢', '邀请', '拒绝', '答应',
      '承诺', '同意', '反对', '争论', '沟通', '陈述', '描述', '回复', '提到', '推荐',
    ],
  },
  {
    id: 'emotion',
    keywords: [
      '喜', '爱', '乐', '开心', '高兴', '愉快', '悲', '伤心', '难过', '哭', '笑',
      '怕', '害怕', '恐惧', '惊', '惊讶', '吃惊', '怒', '生气', '担心', '担忧', '焦虑',
      '紧张', '兴奋', '激动', '满意', '满足', '骄傲', '自豪', '害羞', '尴尬', '孤独',
      '寂寞', '失望', '后悔', '希望', '期望', '期待', '盼望', '信任', '相信', '怀疑',
      '感动', '感激', '羡慕', '勇敢', '友好', '热情', '温柔', '耐心', '礼貌', '善良',
      '热爱', '激情', '兴趣', '爱好',
    ],
  },
  {
    id: 'stationery_study_items',
    keywords: [
      '书包', '铅笔', '钢笔', '圆珠笔', '橡皮', '尺子', '直尺', '笔记本', '练习本',
      '课本', '教材', '词典', '字典', '书架', '书柜', '课桌', '黑板', '白板', '粉笔',
      '文具', '铅笔盒', '地图', '试卷', '作业', '报告', '卡片', '日记', '信封', '明信片',
    ],
  },
  {
    id: 'school_learning',
    keywords: [
      '学习', '上课', '考试', '测验', '读书', '阅读', '写作', '练习', '复习', '预习',
      '记忆', '背诵', '成绩', '分数', '老师', '教师', '同学', '学生', '科目', '学科',
      '知识', '技能', '方法', '问题', '答案', '年级', '班级', '毕业', '数学', '语文',
      '英语', '历史', '地理', '生物', '物理', '化学', '美术', '音乐', '体育', '课程',
    ],
  },
  {
    id: 'family_relationships',
    keywords: [
      '父亲', '母亲', '爸爸', '妈妈', '父母', '哥哥', '弟弟', '姐姐', '妹妹', '兄弟',
      '姐妹', '叔叔', '伯伯', '姑姑', '阿姨', '舅舅', '祖父', '祖母', '爷爷', '奶奶',
      '亲戚', '家人', '家庭', '成员', '朋友', '伙伴', '同伴', '队友', '邻居', '客人',
      '主人', '友谊', '友情', '孩子', '儿童', '少年', '青年', '成人', '老人', '夫妻',
    ],
  },
  {
    id: 'occupations_roles',
    keywords: [
      '医生', '护士', '司机', '厨师', '农民', '工人', '科学家', '作家', '画家', '演员',
      '歌手', '记者', '警察', '军人', '校长', '经理', '老板', '英雄', '冠军', '教练',
      '向导', '导游', '面试官', '采访者', '发言者', '读者', '作者', '专家', '教授',
      '工程师', '程序员', '志愿者', '服务员', '宇航员', '飞行员', '艺术家', '音乐家',
    ],
  },
  {
    id: 'food_drink',
    keywords: [
      '吃', '喝', '餐', '饭', '菜', '水果', '蔬菜', '肉', '鱼', '蛋', '牛奶', '茶',
      '咖啡', '果汁', '汤', '面条', '面包', '蛋糕', '糖', '盐', '油', '甜', '酸', '苦',
      '辣', '咸', '香', '饿', '饱', '渴', '煮', '炒', '烤', '品尝', '菜单', '早餐',
      '午餐', '晚餐', '零食', '点心', '汉堡', '三明治', '饺子', '米饭', '沙拉', '蜂蜜',
    ],
  },
  {
    id: 'body_health',
    keywords: [
      '健康', '生病', '疾病', '痛', '疼', '药', '医治', '治疗', '发烧', '咳嗽', '感冒',
      '锻炼', '休息', '睡觉', '睡眠', '醒来', '呼吸', '身体', '心脏', '头', '眼', '耳',
      '鼻', '嘴', '手', '脚', '腿', '臂', '背', '胃', '牙', '血', '皮肤', '伤口',
    ],
  },
  {
    id: 'places_yards_buildings',
    keywords: [
      '院子', '庭院', '园圃', '花园', '果园', '公园', '农场', '牧场', '田野', '草坪',
      '广场', '校园', '学校', '教室', '图书馆', '博物馆', '影院', '剧院', '体育馆',
      '操场', '商店', '超市', '市场', '银行', '邮局', '医院', '宾馆', '酒店', '餐厅',
      '饭店', '机场', '车站', '港口', '城市', '城镇', '乡村', '村庄', '街道', '社区',
      '房间', '卧室', '客厅', '厨房', '浴室', '阳台', '走廊', '大厅', '楼房', '建筑',
    ],
  },
  {
    id: 'animals_plants',
    keywords: [
      '动物', '宠物', '鸟', '猫', '狗', '马', '牛', '羊', '猪', '鸡', '鸭', '鹅',
      '虎', '狮', '象', '熊', '猴', '兔', '蛇', '虫', '蜜蜂', '蝴蝶', '熊猫', '企鹅',
      '植物', '花', '草', '树', '木', '树叶', '树根', '种子', '森林', '竹子', '庄稼',
    ],
  },
  {
    id: 'weather_environment',
    keywords: [
      '风', '雨', '雪', '云', '雾', '雷', '阳光', '太阳', '月亮', '星星', '天空',
      '海洋', '大海', '河流', '湖泊', '山脉', '山谷', '岛屿', '沙漠', '地球', '自然',
      '环境', '环保', '气候', '天气', '温度', '污染', '保护', '节约', '回收', '能源',
      '资源', '生态', '季节', '春季', '夏季', '秋季', '冬季',
    ],
  },
  {
    id: 'travel_motion',
    keywords: [
      '走', '跑', '跳', '飞', '游', '骑', '驾', '乘', '坐', '汽车', '火车', '飞机',
      '地铁', '公交', '船', '自行车', '路', '街', '桥', '旅行', '旅游', '参观', '游览',
      '拜访', '到达', '抵达', '离开', '出发', '返回', '经过', '穿过', '方向', '位置',
      '距离', '路线', '航班', '车票', '行李', '护照', '风景', '名胜',
    ],
  },
  {
    id: 'home_furniture_clothes',
    keywords: [
      '门', '窗', '墙', '地板', '桌子', '椅子', '床', '沙发', '衣柜', '架子', '灯',
      '镜子', '时钟', '手表', '盒子', '箱子', '袋子', '瓶子', '杯子', '碗', '盘子',
      '衣服', '裤子', '裙子', '鞋子', '袜子', '帽子', '衬衫', '外套', '毛衣', '钥匙',
      '雨伞', '毛巾', '整洁', '干净', '整齐', '收拾', '整理', '打扫', '清洗', '家具',
    ],
  },
  {
    id: 'time_freq',
    keywords: [
      '早', '晚', '晨', '午', '夜', '今天', '明天', '昨天', '周', '月', '年', '日',
      '小时', '分钟', '秒', '世纪', '时代', '时期', '期间', '过去', '现在', '未来',
      '将来', '常常', '经常', '通常', '总是', '有时', '偶尔', '很少', '从不', '立刻',
      '马上', '立即', '突然', '忽然', '已经', '曾经', '仍然', '依然', '刚刚', '不久',
      '终于', '持续', '推迟', '提前', '准时', '按时', '迟到', '周末', '假期', '节日',
    ],
  },
  {
    id: 'action_transfer',
    keywords: [
      '做', '办', '拿', '取', '抓', '握', '提', '搬', '抬', '抱', '带', '给', '送',
      '递', '交', '收', '接', '买', '卖', '购买', '花费', '支付', '借', '还', '租',
      '交换', '放', '放置', '摆', '挂', '贴', '开', '关', '锁', '推', '拉', '按',
      '扔', '丢', '抛', '捡', '寻找', '发现', '建造', '修理', '制作', '创造', '发明',
      '设计', '生产', '准备', '完成', '结束', '开始', '继续', '停止', '保持', '维持',
      '改变', '提高', '提升', '改善', '解决', '处理', '参加', '加入',
    ],
  },
  {
    id: 'quality_state',
    keywords: [
      '大', '小', '长', '短', '高', '矮', '低', '宽', '窄', '厚', '薄', '深', '浅',
      '快', '慢', '急', '缓', '新', '旧', '古', '老', '好', '坏', '优', '差', '美',
      '漂亮', '英俊', '丑', '难', '易', '简单', '复杂', '困难', '容易', '重', '轻',
      '强', '弱', '硬', '软', '真', '假', '正确', '错误', '干', '湿', '冷', '热',
      '暖', '凉', '亮', '暗', '清', '脏', '乱', '静', '吵', '忙', '闲', '空', '满',
      '富', '穷', '贵', '便宜', '安全', '危险', '重要', '必要', '有用', '特别', '特殊',
      '普通', '常见', '著名', '流行', '整洁', '不整洁', '凌乱',
    ],
  },
  {
    id: 'tech_media_info',
    keywords: [
      '电脑', '计算机', '手机', '电话', '电视', '电影', '照片', '相机', '软件', '程序',
      '信息', '消息', '数据', '新闻', '简介', '资料', '档案', '介绍', '科学', '技术',
      '科技', '研究', '探索', '实验', '机器', '智能', '自动', '太空', '宇宙', '火箭',
      '卫星', '现代', '电子', '数字', '信号', '网络', '网站', '邮件', '视频', '屏幕',
    ],
  },
  {
    id: 'sports_arts_leisure',
    keywords: [
      '球', '足球', '篮球', '排球', '网球', '乒乓', '比赛', '竞赛', '运动', '游泳',
      '跑步', '滑冰', '滑雪', '爬山', '训练', '胜', '赢', '输', '得分', '记录', '歌',
      '唱', '舞', '跳', '画', '画画', '乐器', '钢琴', '吉他', '戏剧', '演出', '表演',
      '艺术', '展览', '文化', '传统', '习俗', '爱好', '兴趣', '收集', '摄影', '拍照',
      '演奏', '休闲', '娱乐', '游戏',
    ],
  },
  {
    id: 'quantity_math',
    keywords: [
      '数数', '计算', '统计', '测量', '数字', '数量', '增加', '增长', '减少', '降低',
      '倍', '百分比', '平均', '总计', '总共', '全部', '一半', '足够', '充分', '缺少',
      '缺乏', '超过', '至少', '至多', '大约', '大概', '几乎', '差不多', '比较', '比例',
    ],
  },
  {
    id: 'cognition_mind',
    keywords: [
      '想', '思考', '考虑', '以为', '认为', '觉得', '知道', '了解', '认识', '明白',
      '理解', '懂', '记得', '记住', '忘记', '遗忘', '回忆', '决定', '选择', '挑选',
      '计划', '打算', '安排', '猜测', '推测', '判断', '比较', '对比', '分析', '检查',
      '注意', '关注', '专注', '集中', '想象', '梦想', '愿望', '目标', '目的', '原因',
      '理由', '结果', '影响', '意义', '意思', '观点', '看法', '意见', '态度', '主意',
    ],
  },
];

const STOP_ZH_CHARS = new Set([
  '的', '地', '得', '了', '着', '过', '一', '不', '人', '之', '使', '用', '为', '在',
  '有', '和', '与', '及', '等', '或', '被', '把', '从', '向', '对', '于', '以', '可',
  '能', '会', '要', '去', '来', '上', '下', '中', '内', '外', '自', '己', '他', '她',
  '它', '你', '我', '们', '这', '那', '某', '个', '种', '事', '物', '样', '子', '儿',
  '包', '家', '大', '小', '多', '少', '好', '新', '老', '长',
]);

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function normalizePosTags(pos: string): string[] {
  const lower = (pos || '').toLowerCase();
  const tags = new Set<string>();
  if (/\bphr\.?|\bphrase/.test(lower)) tags.add('phr');
  if (/\binterj\.?/.test(lower)) tags.add('interj');
  if (/\bmodal\s*v\.?|\baux\.?\s*v\.?/.test(lower)) tags.add('modal_v');
  else if (/\bv\.?t\.?|\bv\.?i\.?|\bv\.|\bv\b/.test(lower)) tags.add('v');
  if (/\badj\.?/.test(lower)) tags.add('adj');
  if (/\badv\.?/.test(lower)) tags.add('adv');
  if (/\bprep\.?/.test(lower)) tags.add('prep');
  if (/\bconj\.?/.test(lower)) tags.add('conj');
  if (/\bpron\.?/.test(lower)) tags.add('pron');
  if (/\bnum\.?/.test(lower)) tags.add('num');
  if (/\bart\.?/.test(lower)) tags.add('art');
  if (/\bn\.|\bn\b/.test(lower)) tags.add('n');
  if (tags.size === 0 && lower.trim()) tags.add(lower.trim());
  return Array.from(tags);
}

export function normalizeMeaningForDedup(meaningZh: string): string {
  return (meaningZh || '')
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .replace(/\b(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|interj|phr)\.\s*/gi, '')
    .replace(/[；;，,、。！？!?\s/·…]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Formats a word's POS + Chinese gloss cleanly without duplicating embedded POS markers.
 */
export function formatChoiceMeaningLabel(word: Pick<VocabularyWord, 'pos' | 'meaningZh'>): string {
  const meaning = (word.meaningZh || '').trim();
  const pos = (word.pos || '').trim();
  if (!pos) return meaning;
  if (/^(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|interj|phr|modal\s*v)\./i.test(meaning)) {
    return meaning;
  }
  return `${pos} ${meaning}`;
}

function extractMeaningSegments(meaningZh: string): string[] {
  return (meaningZh || '')
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .replace(/\b(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|interj|phr)\.\s*/gi, '')
    .split(/[；;，,、/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function hasOverlappingCoreMeaning(a: string, b: string): boolean {
  const normA = normalizeMeaningForDedup(a);
  const normB = normalizeMeaningForDedup(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const segsA = extractMeaningSegments(a);
  const segsB = new Set(extractMeaningSegments(b));
  return segsA.some((seg) => seg.length >= 2 && segsB.has(seg));
}

function extractMeaningZhChars(meaningZh: string): Set<string> {
  const cleaned = (meaningZh || '').replace(/（[^）]*）|\([^)]*\)/g, '');
  const chars = new Set<string>();
  for (const ch of cleaned) {
    if (/[\u4e00-\u9fff]/.test(ch) && !STOP_ZH_CHARS.has(ch)) {
      chars.add(ch);
    }
  }
  return chars;
}

function detectSemanticDomains(meaningZh: string, topic?: string): Set<string> {
  const combined = `${meaningZh || ''} ${topic || ''}`;
  const matched = new Set<string>();
  for (const domain of SEMANTIC_DOMAINS) {
    for (const kw of domain.keywords) {
      if (combined.includes(kw)) {
        matched.add(domain.id);
        break;
      }
    }
  }
  return matched;
}

function computeEnglishSimilarity(a: string, b: string): number {
  const wa = a.trim().toLowerCase();
  const wb = b.trim().toLowerCase();
  if (!wa || !wb || wa === wb) return 0;

  let score = 0;
  if (wa[0] === wb[0]) score += 2;
  if (wa.length >= 3 && wb.length >= 3 && wa.slice(0, 2) === wb.slice(0, 2)) score += 3;
  if (wa.length >= 4 && wb.length >= 4 && wa.slice(-2) === wb.slice(-2)) score += 2;
  if (Math.abs(wa.length - wb.length) <= 1) score += 2;

  if (Math.abs(wa.length - wb.length) <= 2 && wa.length <= 16 && wb.length <= 16) {
    const prev = Array.from({ length: wb.length + 1 }, (_, i) => i);
    const curr = new Array<number>(wb.length + 1);
    for (let i = 1; i <= wa.length; i += 1) {
      curr[0] = i;
      for (let j = 1; j <= wb.length; j += 1) {
        const cost = wa[i - 1] === wb[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= wb.length; j += 1) prev[j] = curr[j];
    }
    const dist = prev[wb.length];
    if (dist <= 2) score += 6;
    else if (dist === 3) score += 3;
  }

  return score;
}

function isSpecificTopic(topic?: string): boolean {
  if (!topic) return false;
  const trimmed = topic.trim();
  if (!trimmed) return false;
  return !/^(starter\s+)?unit\s*\d+$/i.test(trimmed);
}

/**
 * Builds pedagogical multiple-choice options for vocabulary drills.
 * Prioritizes semantically close, same-POS, non-repeating distractors so users
 * genuinely distinguish subtle Chinese meanings instead of guessing repetitive options.
 */
export function buildVocabChoiceOptions(
  params: BuildVocabChoiceOptionsParams,
): VocabularyWord[] {
  const {
    targetWord,
    vocabulary,
    mode = 'en_to_zh',
    optionCount = 4,
    recentWordIds = [],
    seed = 0,
  } = params;

  if (!targetWord) return [];
  const neededDistractors = Math.max(0, optionCount - 1);
  if (neededDistractors === 0) return [targetWord];

  const targetNormWord = targetWord.word.trim().toLowerCase();
  const targetPosTags = normalizePosTags(targetWord.pos);
  const targetPrimaryPos = targetPosTags[0] ?? '';
  const targetDomains = detectSemanticDomains(targetWord.meaningZh, targetWord.topic);
  const targetZhChars = extractMeaningZhChars(targetWord.meaningZh);
  const targetMeaningLen = normalizeMeaningForDedup(targetWord.meaningZh).length;
  const recentSet = new Set(recentWordIds);

  const explicitRelated = new Set(
    [
      ...(targetWord.synonyms ?? []),
      ...(targetWord.antonyms ?? []),
      ...(targetWord.derivatives ?? []),
    ].map((w) => w.trim().toLowerCase()),
  );

  interface ScoredCandidate {
    word: VocabularyWord;
    score: number;
    tieBreak: number;
  }

  const scored: ScoredCandidate[] = [];

  for (const candidate of vocabulary) {
    if (candidate.id === targetWord.id) continue;
    const candNormWord = candidate.word.trim().toLowerCase();
    if (candNormWord === targetNormWord) continue;
    if (!candidate.meaningZh?.trim()) continue;
    if (hasOverlappingCoreMeaning(targetWord.meaningZh, candidate.meaningZh)) continue;

    let score = 0;

    // 1. Part-of-speech alignment (prevents guessing by POS label)
    const candPosTags = normalizePosTags(candidate.pos);
    const candPrimaryPos = candPosTags[0] ?? '';
    if (targetPrimaryPos && candPrimaryPos === targetPrimaryPos) {
      score += 24;
    } else if (targetPosTags.some((t) => candPosTags.includes(t))) {
      score += 14;
    } else {
      score -= 10;
    }

    // 2. Semantic domain closeness
    const candDomains = detectSemanticDomains(candidate.meaningZh, candidate.topic);
    let sharedDomainCount = 0;
    for (const d of candDomains) {
      if (targetDomains.has(d)) sharedDomainCount += 1;
    }
    if (sharedDomainCount >= 2) {
      score += 34;
    } else if (sharedDomainCount === 1) {
      score += 26;
    }

    // 3. Shared substantive Chinese morphemes (e.g., 谈话/对话, 整洁/整齐, 书包/书架)
    const candZhChars = extractMeaningZhChars(candidate.meaningZh);
    let sharedZhChars = 0;
    for (const ch of candZhChars) {
      if (targetZhChars.has(ch)) sharedZhChars += 1;
    }
    if (sharedZhChars >= 2) {
      score += 20;
    } else if (sharedZhChars === 1) {
      score += 12;
    }

    // 4. Explicit lexical relations (antonyms, derivatives, near-synonyms with distinct gloss)
    if (explicitRelated.has(candNormWord)) {
      score += 28;
    } else {
      const candRelated = [
        ...(candidate.synonyms ?? []),
        ...(candidate.antonyms ?? []),
        ...(candidate.derivatives ?? []),
      ];
      if (candRelated.some((w) => w.trim().toLowerCase() === targetNormWord)) {
        score += 24;
      }
    }

    // 5. Same thematic topic / textbook unit
    if (isSpecificTopic(targetWord.topic) && candidate.topic === targetWord.topic) {
      score += 16;
    } else if (candidate.unitId && candidate.unitId === targetWord.unitId) {
      score += 8;
    } else if (candidate.bookId === targetWord.bookId) {
      score += 2;
    }

    // 6. Similar Chinese gloss length (prevents length giveaway & long parenthetical notes)
    const candMeaningLen = normalizeMeaningForDedup(candidate.meaningZh).length;
    const lenDiff = Math.abs(targetMeaningLen - candMeaningLen);
    if (lenDiff <= 2) score += 6;
    else if (lenDiff <= 4) score += 3;
    else if (lenDiff >= 10) score -= 8;

    // Penalize overly verbose parenthetical explanations in choice buttons
    if (candidate.meaningZh.length > 22 && targetWord.meaningZh.length <= 12) {
      score -= 10;
    }

    // 7. English orthographic similarity
    const engSim = computeEnglishSimilarity(targetWord.word, candidate.word);
    score += mode === 'en_to_zh' ? Math.min(8, Math.round(engSim * 0.6)) : engSim * 2;

    // 8. Strong anti-repetition penalty for recently shown words/distractors
    if (recentSet.has(candidate.id)) {
      score -= 36;
    }

    // Controlled deterministic jitter among top-tier semantically close candidates
    const h = hashString(`${targetWord.id}:${candidate.id}:${seed}`);
    const jitter = (h % 650) / 100; // 0.00 .. 6.49

    scored.push({
      word: candidate,
      score: score + jitter,
      tieBreak: h,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.tieBreak - b.tieBreak;
  });

  const picked: VocabularyWord[] = [];
  const pickedNormMeanings = new Set<string>([normalizeMeaningForDedup(targetWord.meaningZh)]);
  const pickedWords = new Set<string>([targetNormWord]);

  for (const item of scored) {
    if (picked.length >= neededDistractors) break;
    const normMeaning = normalizeMeaningForDedup(item.word.meaningZh);
    const normWord = item.word.word.trim().toLowerCase();
    if (pickedNormMeanings.has(normMeaning) || pickedWords.has(normWord)) continue;
    if (picked.some((p) => hasOverlappingCoreMeaning(p.meaningZh, item.word.meaningZh))) continue;
    picked.push(item.word);
    pickedNormMeanings.add(normMeaning);
    pickedWords.add(normWord);
  }

  if (picked.length < neededDistractors) {
    for (const candidate of vocabulary) {
      if (picked.length >= neededDistractors) break;
      if (candidate.id === targetWord.id) continue;
      if (picked.some((p) => p.id === candidate.id)) continue;
      picked.push(candidate);
    }
  }

  // Deterministic Fisher-Yates shuffle
  const all = [targetWord, ...picked];
  let rng = hashString(`${targetWord.id}:shuffle:${seed}:${mode}`) || 1;
  for (let i = all.length - 1; i > 0; i -= 1) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const j = rng % (i + 1);
    const tmp = all[i];
    all[i] = all[j];
    all[j] = tmp;
  }

  return all;
}
