import type { VocabularyWord } from '../types/learning';

export type MorphemeRole = 'prefix' | 'root' | 'suffix' | 'stem';

export type MorphologyStrategy =
  | 'affix_root'
  | 'compound'
  | 'family_association'
  | 'phonetic_visual';

export type MnemonicVisualMotif =
  | 'negation_flip'
  | 'repeat_cycle'
  | 'inward_focus'
  | 'outward_spread'
  | 'connect_bridge'
  | 'combine_parts'
  | 'build_action'
  | 'sound_wave';

export interface MorphemeSegment {
  part: string;
  role: MorphemeRole;
  roleLabel: string;
  meaningZh: string;
  peerExamples: string[];
}

export interface VocabMorphologyAnalysis {
  headword: string;
  strategy: MorphologyStrategy;
  strategyLabel: string;
  segments: MorphemeSegment[];
  mnemonicEquation: string;
  mnemonicHook: string;
  visualSceneTitle: string;
  visualMotif: MnemonicVisualMotif;
  soundCue?: string;
}

interface AffixRule {
  affix: string;
  meaningZh: string;
  peerExamples: string[];
  motif?: MnemonicVisualMotif;
  minRestLength?: number;
}

interface RootRule {
  root: string;
  meaningZh: string;
  peerExamples: string[];
}

const PREFIX_RULES: AffixRule[] = [
  { affix: 'inter', meaningZh: '在……之间；相互', peerExamples: ['international', 'internet', 'interview'], motif: 'connect_bridge', minRestLength: 4 },
  { affix: 'trans', meaningZh: '跨越；转移', peerExamples: ['translate', 'transport', 'transform'], motif: 'outward_spread', minRestLength: 4 },
  { affix: 'super', meaningZh: '超级；在……之上', peerExamples: ['supermarket', 'superhero', 'superstar'], motif: 'outward_spread', minRestLength: 4 },
  { affix: 'under', meaningZh: '在……下；不足', peerExamples: ['understand', 'underground', 'underline'], motif: 'inward_focus', minRestLength: 4 },
  { affix: 'multi', meaningZh: '多；多种', peerExamples: ['multimedia', 'multiple', 'multicultural'], motif: 'combine_parts', minRestLength: 4 },
  { affix: 'intro', meaningZh: '向内；进入', peerExamples: ['introduce', 'introduction'], motif: 'inward_focus', minRestLength: 3 },
  { affix: 'tele', meaningZh: '远距离；电传', peerExamples: ['telephone', 'television', 'telescope'], motif: 'outward_spread', minRestLength: 4 },
  { affix: 'over', meaningZh: '超过；在……上方', peerExamples: ['overcome', 'overweight', 'oversleep'], motif: 'outward_spread', minRestLength: 4 },
  { affix: 'anti', meaningZh: '反对；抵抗', peerExamples: ['antivirus', 'antibiotic'], motif: 'negation_flip', minRestLength: 4 },
  { affix: 'auto', meaningZh: '自己；自动', peerExamples: ['automatic', 'autograph'], motif: 'repeat_cycle', minRestLength: 4 },
  { affix: 'micro', meaningZh: '微；极小', peerExamples: ['microwave', 'microscope'], motif: 'inward_focus', minRestLength: 4 },
  { affix: 'fore', meaningZh: '在前面；预先', peerExamples: ['forecast', 'forehead', 'forever'], motif: 'outward_spread', minRestLength: 4 },
  { affix: 'semi', meaningZh: '半；部分', peerExamples: ['semicircle', 'semifinal'], motif: 'combine_parts', minRestLength: 4 },
  { affix: 'dis', meaningZh: '否定；分开；相反', peerExamples: ['disagree', 'discover', 'dislike'], motif: 'negation_flip', minRestLength: 4 },
  { affix: 'mis', meaningZh: '错误地；坏', peerExamples: ['mistake', 'misunderstand', 'mislead'], motif: 'negation_flip', minRestLength: 4 },
  { affix: 'pre', meaningZh: '提前；在……之前', peerExamples: ['prepare', 'preview', 'predict'], motif: 'outward_spread', minRestLength: 4 },
  { affix: 'pro', meaningZh: '向前；支持', peerExamples: ['progress', 'project', 'protect'], motif: 'outward_spread', minRestLength: 4 },
  { affix: 'con', meaningZh: '共同；一起；加强', peerExamples: ['conversation', 'connect', 'consider'], motif: 'connect_bridge', minRestLength: 4 },
  { affix: 'com', meaningZh: '共同；一起', peerExamples: ['communicate', 'compare', 'complete'], motif: 'connect_bridge', minRestLength: 4 },
  { affix: 'col', meaningZh: '共同；聚集', peerExamples: ['collect', 'college', 'collocation'], motif: 'connect_bridge', minRestLength: 4 },
  { affix: 'sub', meaningZh: '在……下；次级', peerExamples: ['subway', 'subject', 'subtitle'], motif: 'inward_focus', minRestLength: 4 },
  { affix: 'bio', meaningZh: '生命；生物', peerExamples: ['biology', 'biography'], motif: 'build_action', minRestLength: 4 },
  { affix: 'geo', meaningZh: '地球；地理', peerExamples: ['geography', 'geometry'], motif: 'build_action', minRestLength: 4 },
  { affix: 'uni', meaningZh: '单一；统一', peerExamples: ['university', 'uniform', 'united'], motif: 'combine_parts', minRestLength: 4 },
  { affix: 'un', meaningZh: '不；非；解除', peerExamples: ['unhappy', 'unusual', 'unlock'], motif: 'negation_flip', minRestLength: 4 },
  { affix: 'in', meaningZh: '向内；或表否定', peerExamples: ['include', 'increase', 'independent'], motif: 'inward_focus', minRestLength: 4 },
  { affix: 'im', meaningZh: '不；非；或向内', peerExamples: ['impossible', 'impolite', 'improve'], motif: 'negation_flip', minRestLength: 4 },
  { affix: 'ir', meaningZh: '不；非（接r前）', peerExamples: ['irregular', 'irresponsible'], motif: 'negation_flip', minRestLength: 4 },
  { affix: 'il', meaningZh: '不；非（接l前）', peerExamples: ['illegal', 'illogical'], motif: 'negation_flip', minRestLength: 4 },
  { affix: 're', meaningZh: '再次；回；重新', peerExamples: ['review', 'recycle', 'remember'], motif: 'repeat_cycle', minRestLength: 4 },
  { affix: 'en', meaningZh: '使处于；放进……中', peerExamples: ['encourage', 'enjoy', 'environment'], motif: 'inward_focus', minRestLength: 4 },
  { affix: 'em', meaningZh: '使……；进入', peerExamples: ['employ', 'empower', 'embarrass'], motif: 'inward_focus', minRestLength: 4 },
  { affix: 'ex', meaningZh: '向外；前任', peerExamples: ['express', 'exchange', 'exit'], motif: 'outward_spread', minRestLength: 4 },
  { affix: 'de', meaningZh: '向下；离开；去除', peerExamples: ['decide', 'develop', 'describe'], motif: 'negation_flip', minRestLength: 4 },
  { affix: 'bi', meaningZh: '二；双', peerExamples: ['bicycle', 'bilingual'], motif: 'combine_parts', minRestLength: 4 },
];

const SUFFIX_RULES: AffixRule[] = [
  { affix: 'ation', meaningZh: '名词后缀：行为、过程或结果', peerExamples: ['conversation', 'information', 'education'], minRestLength: 3 },
  { affix: 'ition', meaningZh: '名词后缀：状态或动作结果', peerExamples: ['competition', 'tradition', 'condition'], minRestLength: 3 },
  { affix: 'ical', meaningZh: '形容词后缀：……性质的', peerExamples: ['historical', 'musical', 'practical'], minRestLength: 3 },
  { affix: 'tion', meaningZh: '名词后缀：动作、状态或事物', peerExamples: ['invention', 'suggestion', 'collection'], minRestLength: 3 },
  { affix: 'sion', meaningZh: '名词后缀：动作或抽象概念', peerExamples: ['decision', 'discussion', 'expression'], minRestLength: 3 },
  { affix: 'ment', meaningZh: '名词后缀：行为、结果或场所', peerExamples: ['environment', 'development', 'achievement'], minRestLength: 3 },
  { affix: 'ness', meaningZh: '名词后缀：性质、状态', peerExamples: ['happiness', 'kindness', 'illness'], minRestLength: 3 },
  { affix: 'ship', meaningZh: '名词后缀：关系、身份或技能', peerExamples: ['friendship', 'relationship', 'leadership'], minRestLength: 3 },
  { affix: 'hood', meaningZh: '名词后缀：时期、身份', peerExamples: ['childhood', 'neighborhood'], minRestLength: 3 },
  { affix: 'able', meaningZh: '形容词后缀：能……的；可……的', peerExamples: ['comfortable', 'valuable', 'believable'], minRestLength: 3 },
  { affix: 'ible', meaningZh: '形容词后缀：可……的', peerExamples: ['possible', 'terrible', 'responsible'], minRestLength: 3 },
  { affix: 'less', meaningZh: '形容词后缀：没有……的；无……的', peerExamples: ['careless', 'helpless', 'homeless'], minRestLength: 3 },
  { affix: 'ious', meaningZh: '形容词后缀：充满……的', peerExamples: ['various', 'curious', 'serious'], minRestLength: 3 },
  { affix: 'ence', meaningZh: '名词后缀：性质、行为或状态', peerExamples: ['difference', 'silence', 'experience'], minRestLength: 3 },
  { affix: 'ance', meaningZh: '名词后缀：状态或行为', peerExamples: ['importance', 'performance', 'appearance'], minRestLength: 3 },
  { affix: 'ward', meaningZh: '副/形容词后缀：朝向……', peerExamples: ['forward', 'backward', 'toward'], minRestLength: 3 },
  { affix: 'iary', meaningZh: '名词/形容词后缀：与……有关的场所或书籍', peerExamples: ['dictionary', 'library', 'diary'], minRestLength: 4 },
  { affix: 'ory', meaningZh: '名词/形容词后缀：场所或事物', peerExamples: ['factory', 'memory', 'history'], minRestLength: 4 },
  { affix: 'ary', meaningZh: '名词/形容词后缀：集合或性质', peerExamples: ['dictionary', 'necessary', 'primary'], minRestLength: 4 },
  { affix: 'ful', meaningZh: '形容词后缀：充满……的；有……的', peerExamples: ['wonderful', 'careful', 'helpful'], minRestLength: 3 },
  { affix: 'ous', meaningZh: '形容词后缀：具有……特征的', peerExamples: ['dangerous', 'famous', 'nervous'], minRestLength: 3 },
  { affix: 'ive', meaningZh: '形容词后缀：有……倾向的', peerExamples: ['active', 'creative', 'expensive'], minRestLength: 3 },
  { affix: 'ize', meaningZh: '动词后缀：使……化', peerExamples: ['realize', 'organize', 'memorize'], minRestLength: 3 },
  { affix: 'ise', meaningZh: '动词后缀：使……化', peerExamples: ['exercise', 'advise', 'practise'], minRestLength: 3 },
  { affix: 'ify', meaningZh: '动词后缀：使成为；使……', peerExamples: ['satisfy', 'simplify', 'beautify'], minRestLength: 3 },
  { affix: 'ity', meaningZh: '名词后缀：抽象性质或能力', peerExamples: ['ability', 'activity', 'university'], minRestLength: 3 },
  { affix: 'ist', meaningZh: '名词后缀：……专家/从事者', peerExamples: ['scientist', 'artist', 'tourist'], minRestLength: 3 },
  { affix: 'ian', meaningZh: '名词后缀：……人/专家', peerExamples: ['musician', 'magician', 'librarian'], minRestLength: 3 },
  { affix: 'ing', meaningZh: '名词/形容词后缀：活动或正在……的', peerExamples: ['building', 'meaning', 'interesting'], minRestLength: 4 },
  { affix: 'age', meaningZh: '名词后缀：状态、集合或场所', peerExamples: ['language', 'village', 'passage'], minRestLength: 4 },
  { affix: 'er', meaningZh: '名词后缀：做……的人或物', peerExamples: ['teacher', 'speaker', 'computer'], minRestLength: 4 },
  { affix: 'or', meaningZh: '名词后缀：……者/器具', peerExamples: ['actor', 'visitor', 'inventor'], minRestLength: 4 },
  { affix: 'al', meaningZh: '形容词/名词后缀：……的；过程', peerExamples: ['traditional', 'natural', 'personal'], minRestLength: 4 },
  { affix: 'ic', meaningZh: '形容词后缀：与……相关的', peerExamples: ['scientific', 'energetic', 'historic'], minRestLength: 4 },
  { affix: 'ly', meaningZh: '副词/形容词后缀：……地；像……的', peerExamples: ['quickly', 'friendly', 'carefully'], minRestLength: 4 },
  { affix: 'en', meaningZh: '动词/形容词后缀：使变得；……制的', peerExamples: ['wooden', 'golden', 'widen'], minRestLength: 4 },
  { affix: 'ty', meaningZh: '名词后缀：状态或性质', peerExamples: ['safety', 'honesty', 'difficulty'], minRestLength: 4 },
  { affix: 'y', meaningZh: '形容词后缀：充满……的', peerExamples: ['healthy', 'rainy', 'sunny'], minRestLength: 4 },
];

const ADJECTIVE_Y_STEMS = new Set([
  'health', 'luck', 'rain', 'wind', 'cloud', 'snow', 'sleep', 'funn', 'sunn',
  'nois', 'dirt', 'salt', 'eas', 'guilt', 'wealth', 'thirst', 'hungr', 'angr', 'shin',
]);

const NON_SUFFIX_LY_WORDS = new Set([
  'family', 'early', 'only', 'reply', 'supply', 'apply', 'rely', 'july', 'belly', 'silly', 'ugly', 'holy', 'daily',
]);

const NON_SUFFIX_ER_WORDS = new Set([
  'better', 'letter', 'matter', 'water', 'winter', 'summer', 'sister', 'mother', 'father',
  'brother', 'dinner', 'butter', 'silver', 'number', 'member', 'answer', 'center', 'corner',
  'danger', 'finger', 'flower', 'paper', 'river', 'shower', 'soccer', 'tiger', 'tower', 'other',
  'another', 'under', 'after', 'never', 'ever', 'over', 'either', 'neither', 'whether', 'together', 'remember',
]);

const ROOT_RULES: RootRule[] = [
  { root: 'viron', meaningZh: '环绕；圈（周围）', peerExamples: ['environment', 'environmental'] },
  { root: 'vers', meaningZh: '转；改变方向', peerExamples: ['conversation', 'university', 'diverse'] },
  { root: 'vert', meaningZh: '转；转换', peerExamples: ['advertise', 'convert'] },
  { root: 'duc', meaningZh: '引导；带领', peerExamples: ['introduce', 'educate', 'produce'] },
  { root: 'duct', meaningZh: '引导；传导', peerExamples: ['introduction', 'product', 'conduct'] },
  { root: 'port', meaningZh: '拿；搬运；港口', peerExamples: ['important', 'airport', 'transport'] },
  { root: 'spect', meaningZh: '看；观察', peerExamples: ['respect', 'expect', 'inspect'] },
  { root: 'struct', meaningZh: '建造；结构', peerExamples: ['instruction', 'construct', 'structure'] },
  { root: 'vis', meaningZh: '看；视觉', peerExamples: ['visit', 'television', 'advice'] },
  { root: 'vid', meaningZh: '看；看见', peerExamples: ['video', 'provide', 'divide'] },
  { root: 'scrib', meaningZh: '写；记录', peerExamples: ['describe', 'prescribe'] },
  { root: 'script', meaningZh: '写下的文字', peerExamples: ['description', 'script'] },
  { root: 'dict', meaningZh: '说；断言', peerExamples: ['dictionary', 'predict', 'dictation'] },
  { root: 'phon', meaningZh: '声音', peerExamples: ['telephone', 'phonics', 'microphone'] },
  { root: 'graph', meaningZh: '写；画；图', peerExamples: ['geography', 'paragraph', 'photograph'] },
  { root: 'gram', meaningZh: '写；文字；图', peerExamples: ['grammar', 'program', 'diagram'] },
  { root: 'tract', meaningZh: '拉；吸引', peerExamples: ['attract', 'practice', 'contract'] },
  { root: 'press', meaningZh: '压；挤；表达', peerExamples: ['express', 'impression', 'pressure'] },
  { root: 'miss', meaningZh: '送；放出', peerExamples: ['mission', 'promise', 'dismiss'] },
  { root: 'mit', meaningZh: '送；发出', peerExamples: ['submit', 'permit', 'admit'] },
  { root: 'form', meaningZh: '形状；形成', peerExamples: ['information', 'uniform', 'perform'] },
  { root: 'vent', meaningZh: '来；出现', peerExamples: ['invent', 'event', 'prevent'] },
  { root: 'tain', meaningZh: '握；保持', peerExamples: ['contain', 'certain', 'maintain'] },
  { root: 'serv', meaningZh: '保持；服务', peerExamples: ['serve', 'service', 'preserve'] },
  { root: 'sist', meaningZh: '站立；坚持', peerExamples: ['assist', 'insist', 'consist'] },
  { root: 'pos', meaningZh: '放；放置', peerExamples: ['possible', 'position', 'purpose'] },
  { root: 'pon', meaningZh: '放；摆', peerExamples: ['component', 'postpone'] },
  { root: 'ject', meaningZh: '投；掷', peerExamples: ['subject', 'project', 'object'] },
  { root: 'fact', meaningZh: '做；制作', peerExamples: ['factory', 'satisfaction'] },
  { root: 'fect', meaningZh: '做；产生效果', peerExamples: ['perfect', 'effect', 'affect'] },
  { root: 'cept', meaningZh: '拿；抓；接受', peerExamples: ['accept', 'except', 'concept'] },
  { root: 'grad', meaningZh: '步；级别', peerExamples: ['grade', 'graduate', 'gradually'] },
  { root: 'gress', meaningZh: '走；前进', peerExamples: ['progress', 'congress'] },
  { root: 'mov', meaningZh: '移动', peerExamples: ['move', 'movie', 'remove'] },
  { root: 'mot', meaningZh: '动；推动', peerExamples: ['emotion', 'promote', 'motor'] },
  { root: 'fer', meaningZh: '带；拿', peerExamples: ['different', 'offer', 'prefer'] },
  { root: 'act', meaningZh: '做；行动', peerExamples: ['action', 'active', 'activity'] },
  { root: 'soci', meaningZh: '同伴；社会', peerExamples: ['social', 'society'] },
  { root: 'mem', meaningZh: '记忆', peerExamples: ['memory', 'remember', 'memorize'] },
  { root: 'nat', meaningZh: '出生；自然', peerExamples: ['nature', 'national', 'international'] },
  { root: 'sign', meaningZh: '记号；标志', peerExamples: ['design', 'sign', 'signal'] },
  { root: 'cycl', meaningZh: '圆环；周期', peerExamples: ['bicycle', 'recycle', 'cycle'] },
  { root: 'cour', meaningZh: '心；勇气；跑', peerExamples: ['courage', 'encourage', 'course'] },
  { root: 'fortun', meaningZh: '运气；财富', peerExamples: ['fortune', 'unfortunate'] },
  { root: 'comfort', meaningZh: '安慰；舒适', peerExamples: ['comfort', 'comfortable', 'uncomfortable'] },
  { root: 'friend', meaningZh: '朋友', peerExamples: ['friend', 'friendly', 'friendship'] },
  { root: 'health', meaningZh: '健康', peerExamples: ['health', 'healthy', 'unhealthy'] },
  { root: 'danger', meaningZh: '危险', peerExamples: ['danger', 'dangerous', 'endanger'] },
  { root: 'tradit', meaningZh: '传递；传统', peerExamples: ['tradition', 'traditional'] },
  { root: 'commun', meaningZh: '公共；交流', peerExamples: ['communicate', 'communication', 'community'] },
  { root: 'educat', meaningZh: '引导出来（教育）', peerExamples: ['educate', 'education', 'educational'] },
  { root: 'depend', meaningZh: '悬挂；依靠', peerExamples: ['depend', 'independent', 'independence'] },
  { root: 'achiev', meaningZh: '达到顶点；完成', peerExamples: ['achieve', 'achievement'] },
  { root: 'pronounc', meaningZh: '公开宣告；发音', peerExamples: ['pronounce', 'pronunciation'] },
  { root: 'develop', meaningZh: '展开；发展', peerExamples: ['develop', 'development', 'developer'] },
  { root: 'believ', meaningZh: '相信', peerExamples: ['believe', 'believable', 'unbelievable'] },
  { root: 'care', meaningZh: '关心；照料', peerExamples: ['careful', 'careless', 'carefully'] },
  { root: 'happy', meaningZh: '快乐', peerExamples: ['happy', 'unhappy', 'happiness'] },
  { root: 'use', meaningZh: '使用', peerExamples: ['useful', 'useless', 'reuse'] },
  { root: 'help', meaningZh: '帮助', peerExamples: ['helpful', 'helpless'] },
  { root: 'wonder', meaningZh: '惊奇；奇迹', peerExamples: ['wonderful', 'wonder'] },
  { root: 'create', meaningZh: '创造', peerExamples: ['create', 'creative', 'creation'] },
  { root: 'safe', meaningZh: '安全', peerExamples: ['safe', 'safety', 'safely'] },
  { root: 'build', meaningZh: '建造', peerExamples: ['build', 'building', 'builder'] },
  { root: 'reason', meaningZh: '理由；道理', peerExamples: ['reason', 'reasonable', 'unreasonable'] },
];

const COMPOUND_BASE_PARTS: Record<string, string> = {
  school: '学校',
  bag: '包；袋',
  play: '玩耍；运动',
  ground: '场地；地面',
  class: '班级；课堂',
  room: '房间；室',
  home: '家；家庭',
  work: '工作；作业',
  news: '新闻；消息',
  paper: '纸；报纸',
  every: '每一个',
  one: '一；人',
  body: '身体；人',
  thing: '事物',
  where: '哪里',
  some: '某些',
  any: '任何',
  no: '没有',
  sun: '太阳；阳光',
  shine: '照耀',
  light: '光；灯',
  glasses: '眼镜',
  foot: '脚；足',
  ball: '球',
  basket: '篮筐',
  base: '垒；基础',
  bed: '床',
  time: '时间',
  break: '打破；休息',
  fast: '快；开斋进食',
  tooth: '牙齿',
  brush: '刷子',
  book: '书',
  shop: '商店',
  store: '商店',
  air: '空气；空中',
  port: '港口；口岸',
  rail: '铁轨',
  way: '道路',
  week: '星期',
  end: '末尾',
  day: '天；白昼',
  birth: '出生',
  black: '黑；黑色',
  board: '板',
  note: '笔记',
  water: '水',
  melon: '瓜',
  straw: '稻草',
  berry: '莓果',
  pan: '平底锅',
  cake: '蛋糕',
  cup: '杯子',
  rain: '雨',
  coat: '外套',
  bow: '弓；弧',
  snow: '雪',
  man: '人',
  post: '邮递',
  card: '卡片',
  office: '办公室',
  key: '按键；钥匙',
  grand: '宏大；隔代',
  father: '父亲',
  mother: '母亲',
  parent: '父母',
  child: '孩子',
  ren: '们',
  girl: '女孩',
  boy: '男孩',
  friend: '朋友',
  out: '外面',
  side: '边；侧',
  in: '里面',
  up: '向上',
  stairs: '楼梯',
  down: '向下',
  under: '在……下',
  stand: '站立',
  over: '越过',
  come: '来',
  back: '背部；返回',
  pack: '背包',
  head: '头',
  ache: '疼痛',
  ear: '耳朵',
  phone: '声音；电话',
  ice: '冰',
  cream: '奶油',
  fire: '火',
  works: '制品',
  fighter: '战士',
  police: '警察',
  moon: '月亮',
  star: '星星',
  tea: '茶',
  spoon: '勺子',
  table: '桌子',
  tennis: '网球',
  arm: '手臂',
  chair: '椅子',
  bath: '洗澡',
  living: '起居；生活',
  dining: '用餐',
  wait: '等待',
  er: '人',
  hand: '手',
  writing: '书写',
  sight: '风景；视力',
  seeing: '观看',
  gentle: '温和有礼的',
  woman: '女性',
  house: '房屋',
  wife: '妻子',
  loud: '大声的',
  speaker: '说话者；扬声器',
  soft: '柔软的',
  ware: '器具；软件件',
  hard: '硬的',
  web: '网',
  site: '站点',
  pass: '通过；通行',
  word: '字词',
  life: '生命；生活',
  style: '风格',
  flash: '闪光',
  desk: '书桌',
  mate: '伙伴',
  roommate: '室友',
  door: '门',
  bell: '铃',
  gold: '金',
  fish: '鱼',
  butter: '黄油',
  fly: '飞；虫',
  dragon: '龙',
  suit: '套装；西装',
  case: '箱子；盒子',
};

interface CuratedMorphologyEntry {
  strategy: MorphologyStrategy;
  segments: MorphemeSegment[];
  mnemonicEquation: string;
  mnemonicHook: string;
  visualSceneTitle: string;
  visualMotif: MnemonicVisualMotif;
  soundCue?: string;
}

const CURATED_WORD_MORPHOLOGY: Record<string, CuratedMorphologyEntry> = {
  environment: {
    strategy: 'affix_root',
    segments: [
      { part: 'en-', role: 'prefix', roleLabel: '前缀', meaningZh: '使处于……之中', peerExamples: ['encourage', 'enjoy'] },
      { part: 'viron', role: 'root', roleLabel: '词根', meaningZh: '环绕；圈（周围）', peerExamples: ['environmental'] },
      { part: '-ment', role: 'suffix', roleLabel: '名词后缀', meaningZh: '状态、事物或环境', peerExamples: ['development', 'achievement'] },
    ],
    mnemonicEquation: 'en-(处于之中) + viron(环绕) + -ment(名词) → 环绕在周围的一切 = 环境',
    mnemonicHook: '想象自己站在地球中心，四周画一个大圈（viron）把你环绕起来（en-），这个圈内的空气、森林与家园就是 environment（环境）。',
    visualSceneTitle: '环绕圈层联想图解',
    visualMotif: 'inward_focus',
    soundCue: '音节划分：en · vi · ron · ment，重音在第二音节 /vaɪ/',
  },
  environmental: {
    strategy: 'affix_root',
    segments: [
      { part: 'en-', role: 'prefix', roleLabel: '前缀', meaningZh: '使处于……中', peerExamples: ['environment', 'encourage'] },
      { part: 'viron', role: 'root', roleLabel: '词根', meaningZh: '环绕；圈', peerExamples: ['environment'] },
      { part: '-ment', role: 'suffix', roleLabel: '名词后缀', meaningZh: '形成名词', peerExamples: ['government'] },
      { part: '-al', role: 'suffix', roleLabel: '形容词后缀', meaningZh: '……的；相关的', peerExamples: ['traditional', 'natural'] },
    ],
    mnemonicEquation: 'environment(环境) + -al(……的) → 环境的；自然环境的',
    mnemonicHook: '先记住名词 environment（环境），末尾加上常见形容词后缀 -al，瞬间升级为形容词“环境的”，如 environmental protection（环境保护）。',
    visualSceneTitle: '词性派生拓展链',
    visualMotif: 'build_action',
  },
  conversation: {
    strategy: 'affix_root',
    segments: [
      { part: 'con-', role: 'prefix', roleLabel: '前缀', meaningZh: '共同；一起', peerExamples: ['connect', 'consider'] },
      { part: 'vers', role: 'root', roleLabel: '词根', meaningZh: '转；轮流切换', peerExamples: ['university', 'diverse'] },
      { part: '-ation', role: 'suffix', roleLabel: '名词后缀', meaningZh: '行为或过程', peerExamples: ['information', 'education'] },
    ],
    mnemonicEquation: 'con-(一起) + vers(转) + -ation(行为) → 一起轮流转着说话 = 谈话；交谈',
    mnemonicHook: '两个人面对面一起（con-）你一句、我一句把话题来回“转动”（vers），就构成了一场愉快的 conversation（交谈）。',
    visualSceneTitle: '双向轮转对话图解',
    visualMotif: 'connect_bridge',
    soundCue: '音节划分：con · ver · sa · tion（字母组合 -tion 读 /ʃn/）',
  },
  introduce: {
    strategy: 'affix_root',
    segments: [
      { part: 'intro-', role: 'prefix', roleLabel: '前缀', meaningZh: '向内；进入里面', peerExamples: ['introduction'] },
      { part: 'duc(e)', role: 'root', roleLabel: '词根', meaningZh: '引导；带领', peerExamples: ['educate', 'produce'] },
    ],
    mnemonicEquation: 'intro-(向里面) + duc(引导) → 把人领进门里互相认识 = 介绍；引见',
    mnemonicHook: '新同学来到教室门口，老师走过去把他“往里面（intro-）引导（duc）”，向全班同学隆重介绍（introduce）。',
    visualSceneTitle: '向内引导图解',
    visualMotif: 'inward_focus',
  },
  international: {
    strategy: 'affix_root',
    segments: [
      { part: 'inter-', role: 'prefix', roleLabel: '前缀', meaningZh: '在……之间；相互', peerExamples: ['internet', 'interview'] },
      { part: 'nat(ion)', role: 'root', roleLabel: '词根', meaningZh: '出生；国家', peerExamples: ['national', 'nature'] },
      { part: '-al', role: 'suffix', roleLabel: '形容词后缀', meaningZh: '……的', peerExamples: ['traditional', 'personal'] },
    ],
    mnemonicEquation: 'inter-(相互之间) + nation(国家) + -al(……的) → 国与国之间的 = 国际的',
    mnemonicHook: '在各个国家（nation）之间（inter-）搭建交流的桥梁，就是 international（国际的）。',
    visualSceneTitle: '跨国互联桥梁图解',
    visualMotif: 'connect_bridge',
  },
  achieve: {
    strategy: 'affix_root',
    segments: [
      { part: 'a(d)-', role: 'prefix', roleLabel: '前缀', meaningZh: '朝向；到达', peerExamples: ['arrive', 'accept'] },
      { part: 'chiev(e)', role: 'root', roleLabel: '词根', meaningZh: '首领；顶点（同 chief）', peerExamples: ['achievement', 'chief'] },
    ],
    mnemonicEquation: 'a-(到达) + chiev(顶点/chief) → 一步步攀登到达顶峰 = 达到；实现',
    mnemonicHook: '注意 chiev 和“首领/最高点 chief”同源！朝着山顶最高处（chief）迈进并最终站上顶峰，就是 achieve（实现梦想）。',
    visualSceneTitle: '登顶实现目标图解',
    visualMotif: 'outward_spread',
    soundCue: '拼写口诀：i 在 e 前 /iː/（a-ch-ie-ve）',
  },
  pronunciation: {
    strategy: 'affix_root',
    segments: [
      { part: 'pro-', role: 'prefix', roleLabel: '前缀', meaningZh: '向前；公开向外', peerExamples: ['progress', 'project'] },
      { part: 'nunci', role: 'root', roleLabel: '词根', meaningZh: '报告；发声宣告', peerExamples: ['announce', 'pronounce'] },
      { part: '-ation', role: 'suffix', roleLabel: '名词后缀', meaningZh: '动作或方式', peerExamples: ['information', 'conversation'] },
    ],
    mnemonicEquation: 'pro-(向外) + nunci(发声) + -ation(方式) → 把声音清晰发出来 = 发音；读法',
    mnemonicHook: '对比动词 pronounce（有 o）与名词 pronunciation（拼写变 nun，去掉了 o），记住“名词念得干脆短促，不要圆圆的 o”。',
    visualSceneTitle: '发声向外传播图解',
    visualMotif: 'sound_wave',
  },
  communicate: {
    strategy: 'affix_root',
    segments: [
      { part: 'com-', role: 'prefix', roleLabel: '前缀', meaningZh: '共同；一起', peerExamples: ['compare', 'complete'] },
      { part: 'mun', role: 'root', roleLabel: '词根', meaningZh: '公共；共享（同 common）', peerExamples: ['community', 'communication'] },
      { part: '-icate', role: 'suffix', roleLabel: '动词后缀', meaningZh: '使发生；做……动作', peerExamples: ['educate', 'indicate'] },
    ],
    mnemonicEquation: 'com-(共同) + mun(共享) + -icate(做) → 让双方信息共通共享 = 交流；沟通',
    mnemonicHook: '把 com-（一起）和“社区 community / 共同 common”联系起来：大家把心意放到公共桥梁上共享，就是 communicate（沟通）。',
    visualSceneTitle: '信息共享互联图解',
    visualMotif: 'connect_bridge',
  },
  independent: {
    strategy: 'affix_root',
    segments: [
      { part: 'in-', role: 'prefix', roleLabel: '否定前缀', meaningZh: '不；无需', peerExamples: ['incorrect', 'inexpensive'] },
      { part: 'de-', role: 'prefix', roleLabel: '前缀', meaningZh: '向下；从……上', peerExamples: ['depend', 'decide'] },
      { part: 'pend', role: 'root', roleLabel: '词根', meaningZh: '悬挂；依靠', peerExamples: ['depend', 'independence'] },
      { part: '-ent', role: 'suffix', roleLabel: '形容词后缀', meaningZh: '……的', peerExamples: ['different', 'confident'] },
    ],
    mnemonicEquation: 'in-(不) + depend(依赖/挂靠) + -ent(……的) → 不再挂靠他人 = 独立的；自主的',
    mnemonicHook: 'pend 像钟摆“挂”在别人身上（depend 依靠）；前面加否定前缀 in-，剪断绳索自己站立，就是 independent（独立的）！',
    visualSceneTitle: '剪断依附独立图解',
    visualMotif: 'negation_flip',
  },
  recycle: {
    strategy: 'affix_root',
    segments: [
      { part: 're-', role: 'prefix', roleLabel: '前缀', meaningZh: '再次；重新', peerExamples: ['review', 'reuse', 'return'] },
      { part: 'cycl(e)', role: 'root', roleLabel: '词根', meaningZh: '圆圈；轮子；循环', peerExamples: ['bicycle', 'cycle'] },
    ],
    mnemonicEquation: 're-(再次) + cycle(圆圈循环) → 让旧物品再次进入圆圈使用 = 回收利用',
    mnemonicHook: '自行车 bicycle 是两个（bi-）轮子（cycle）；而 recycle 是让塑料瓶、纸张再次（re-）回到循环圈里（cycle）变废为宝。',
    visualSceneTitle: '循环再生闭环图解',
    visualMotif: 'repeat_cycle',
  },
  understand: {
    strategy: 'compound',
    segments: [
      { part: 'under-', role: 'prefix', roleLabel: '前缀', meaningZh: '在……下方；深入底层', peerExamples: ['underground', 'underline'] },
      { part: 'stand', role: 'root', roleLabel: '词根', meaningZh: '站立；立足', peerExamples: ['standing', 'standard'] },
    ],
    mnemonicEquation: 'under-(在下面) + stand(站立) → 站在问题的底层看透全貌 = 理解；明白',
    mnemonicHook: '遇到难题别只看表面，试着“站在问题下面（under-stand）”从根基往上仰望，一下子就豁然开朗、理解透彻啦！',
    visualSceneTitle: '站在底层看清全貌',
    visualMotif: 'inward_focus',
  },
  greet: {
    strategy: 'phonetic_visual',
    segments: [
      { part: 'gr', role: 'stem', roleLabel: '首辅音连缀', meaningZh: '张口打招呼的声势', peerExamples: ['greeting', 'great'] },
      { part: 'eet', role: 'stem', roleLabel: '长元音韵脚 /iːt/', meaningZh: '同 meet（见面）韵脚', peerExamples: ['meet', 'sweet'] },
    ],
    mnemonicEquation: 'great(棒) 的开头 gr + meet(见面) 的韵脚 eet → 见面热忱问候 = greet',
    mnemonicHook: '联想双胞胎词 meet（见面）：在街上见到（meet）好朋友，微笑着说“Great!”热情打招呼，就是 greet！',
    visualSceneTitle: '音韵形义双联图解',
    visualMotif: 'sound_wave',
    soundCue: '字母组合 ee 发长元音 /iː/，与 meet 押韵',
  },
  tidy: {
    strategy: 'phonetic_visual',
    segments: [
      { part: 'ti', role: 'stem', roleLabel: '开音节 /taɪ/', meaningZh: '谐音“太”整齐', peerExamples: ['time', 'tie'] },
      { part: '-dy', role: 'stem', roleLabel: '形容词常见尾音', meaningZh: '整洁状态（反义 untidy）', peerExamples: ['untidy', 'study'] },
    ],
    mnemonicEquation: 'ti(太) + dy(的) → 书桌收拾得“太整洁的” · 加前缀 un- 变成 untidy（凌乱的）',
    mnemonicHook: '把桌面整理得“太（ti）干净整洁啦（tidy）！”如果前面加上否定前缀 un-，立刻变成反义词 untidy（凌乱不整洁）。',
    visualSceneTitle: '正反前缀对比图解',
    visualMotif: 'negation_flip',
    soundCue: '开音节 i 读字母本音 /aɪ/，词尾 y 读 /i/',
  },
};

function sanitizeHeadword(rawWord: string): string {
  return rawWord
    .trim()
    .toLowerCase()
    .replace(/['’]s$/i, '')
    .replace(/[^a-z\s-]/g, '')
    .trim();
}

function tryDecomposeCompound(word: string): MorphemeSegment[] | null {
  if (word.includes('-')) {
    const hyphenParts = word.split('-').filter((p) => p.length >= 2);
    if (hyphenParts.length >= 2) {
      return hyphenParts.map((part) => ({
        part,
        role: 'root' as const,
        roleLabel: '复合词元',
        meaningZh: COMPOUND_BASE_PARTS[part] ?? `核心词素「${part}」`,
        peerExamples: [],
      }));
    }
  }

  if (word.length < 6 || word.includes(' ')) return null;
  for (let split = 3; split <= word.length - 3; split++) {
    const left = word.slice(0, split);
    const right = word.slice(split);
    const leftMeaning = COMPOUND_BASE_PARTS[left];
    const rightMeaning = COMPOUND_BASE_PARTS[right];
    if (leftMeaning && rightMeaning) {
      return [
        {
          part: left,
          role: 'root',
          roleLabel: '合成前词',
          meaningZh: leftMeaning,
          peerExamples: [],
        },
        {
          part: right,
          role: 'root',
          roleLabel: '合成后词',
          meaningZh: rightMeaning,
          peerExamples: [],
        },
      ];
    }
  }
  return null;
}

const NON_PREFIX_RE_STEMS = ['reason', 'read', 'real', 'ready', 'rest', 'reach'];

function findMatchingPrefix(word: string): AffixRule | null {
  for (const rule of PREFIX_RULES) {
    if (rule.affix === 're' && NON_PREFIX_RE_STEMS.some((stem) => word.startsWith(stem))) {
      continue;
    }
    if (word.startsWith(rule.affix)) {
      const restLen = word.length - rule.affix.length;
      if (restLen >= (rule.minRestLength ?? 3)) {
        return rule;
      }
    }
  }
  return null;
}

function findMatchingSuffix(stem: string): AffixRule | null {
  for (const rule of SUFFIX_RULES) {
    if (stem.endsWith(rule.affix)) {
      const rest = stem.slice(0, stem.length - rule.affix.length);
      if (rule.affix === 'y' && !ADJECTIVE_Y_STEMS.has(rest)) {
        continue;
      }
      if (rule.affix === 'ly' && NON_SUFFIX_LY_WORDS.has(stem)) {
        continue;
      }
      if (rule.affix === 'er' && NON_SUFFIX_ER_WORDS.has(stem)) {
        continue;
      }
      if (rest.length >= (rule.minRestLength ?? 3)) {
        return rule;
      }
    }
  }
  return null;
}

function findMatchingRoot(stem: string): RootRule | null {
  for (const rule of ROOT_RULES) {
    if (stem.includes(rule.root)) {
      return rule;
    }
  }
  return null;
}

function splitSyllabicChunks(word: string): string[] {
  const clean = word.toLowerCase();
  if (clean.length <= 4) {
    const vowelIdx = clean.search(/[aeiouy]/);
    if (vowelIdx > 0 && vowelIdx < clean.length) {
      return [clean.slice(0, vowelIdx), clean.slice(vowelIdx)];
    }
    return [clean];
  }

  const chunks = clean.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy](?![aeiouy]))?/gi);
  if (!chunks || chunks.length <= 1) {
    const mid = Math.ceil(clean.length / 2);
    return [clean.slice(0, mid), clean.slice(mid)];
  }
  return chunks.slice(0, 4);
}

function inferMotifFromWord(
  prefix: AffixRule | null,
  word: string,
  meaningZh: string,
): MnemonicVisualMotif {
  if (prefix?.motif) return prefix.motif;
  if (/不|非|无|否|缺|反/.test(meaningZh)) return 'negation_flip';
  if (/再|重|回|循环|复/.test(meaningZh)) return 'repeat_cycle';
  if (/说|叫|唱|读|声|听|言|问/.test(meaningZh) || word.includes('ee') || word.includes('oo')) {
    return 'sound_wave';
  }
  return 'combine_parts';
}

export function analyzeVocabularyMorphology(wordObj: VocabularyWord): VocabMorphologyAnalysis {
  const cleanHead = sanitizeHeadword(wordObj.word);
  const firstMeaning = wordObj.meaningZh.split(/[；;，,]/)[0]?.trim() || wordObj.meaningZh;

  // 1. Multi-word phrase handling: analyze the longest informative content token
  if (cleanHead.includes(' ')) {
    const tokens = cleanHead
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !['a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'up', 'for'].includes(t));
    const segments: MorphemeSegment[] = (tokens.length > 0 ? tokens : cleanHead.split(/\s+/)).map(
      (token, idx) => ({
        part: token,
        role: idx === 0 ? 'root' : 'stem',
        roleLabel: idx === 0 ? '核心词' : '搭配词',
        meaningZh: COMPOUND_BASE_PARTS[token] ?? (idx === 0 ? '核心动作/概念' : '方向/语境补足'),
        peerExamples: [],
      }),
    );

    return {
      headword: wordObj.word,
      strategy: 'family_association',
      strategyLabel: '短语结构拆解',
      segments,
      mnemonicEquation: `${segments.map((s) => s.part).join(' + ')} → 整体意象「${firstMeaning}」`,
      mnemonicHook: `把短语拆成「${segments.map((s) => s.part).join('」与「')}」的动作画面，结合例句语境整体记忆「${firstMeaning}」，比死记单个词更不容易忘。`,
      visualSceneTitle: '短语搭档组合图解',
      visualMotif: 'connect_bridge',
    };
  }

  // 2. Curated exact word analysis for rich textbook/exam vocabulary
  const curated = CURATED_WORD_MORPHOLOGY[cleanHead];
  if (curated) {
    return {
      headword: wordObj.word,
      strategy: curated.strategy,
      strategyLabel:
        curated.strategy === 'affix_root'
          ? '词根词缀拆解'
          : curated.strategy === 'compound'
            ? '合成词拆解'
            : curated.strategy === 'family_association'
              ? '词族关联记忆'
              : '音形意联想记忆',
      segments: curated.segments,
      mnemonicEquation: curated.mnemonicEquation,
      mnemonicHook: curated.mnemonicHook,
      visualSceneTitle: curated.visualSceneTitle,
      visualMotif: curated.visualMotif,
      soundCue: curated.soundCue,
    };
  }

  // 3. Compound word decomposition (e.g. schoolbag = school + bag)
  const compoundParts = tryDecomposeCompound(cleanHead);
  if (compoundParts) {
    const eqLeft = compoundParts.map((p) => `${p.part}(${p.meaningZh})`).join(' + ');
    return {
      headword: wordObj.word,
      strategy: 'compound',
      strategyLabel: '合成词拆解',
      segments: compoundParts,
      mnemonicEquation: `${eqLeft} → ${firstMeaning}`,
      mnemonicHook: `这是一个标准合成词：把「${compoundParts[0].part}（${compoundParts[0].meaningZh}）」和「${compoundParts[1].part}（${compoundParts[1].meaningZh}）」拼在一起，画面感立刻指向「${firstMeaning}」。`,
      visualSceneTitle: '双词拼合构词图解',
      visualMotif: 'combine_parts',
    };
  }

  // 4. Prefix + Root + Suffix structural parsing
  const matchedPrefix = findMatchingPrefix(cleanHead);
  let middle = matchedPrefix ? cleanHead.slice(matchedPrefix.affix.length) : cleanHead;
  const matchedSuffix = findMatchingSuffix(middle);
  if (matchedSuffix) {
    middle = middle.slice(0, middle.length - matchedSuffix.affix.length);
  }

  // Avoid trivial false splits where both prefix and suffix are missing
  if (matchedPrefix || matchedSuffix) {
    const matchedRoot = findMatchingRoot(middle);
    const segments: MorphemeSegment[] = [];

    if (matchedPrefix) {
      segments.push({
        part: `${matchedPrefix.affix}-`,
        role: 'prefix',
        roleLabel: '前缀',
        meaningZh: matchedPrefix.meaningZh,
        peerExamples: matchedPrefix.peerExamples.filter((ex) => ex !== cleanHead),
      });
    }

    segments.push({
      part: middle,
      role: 'root',
      roleLabel: matchedRoot ? '核心词根' : '核心词干',
      meaningZh: matchedRoot ? matchedRoot.meaningZh : `基础词干（指向「${firstMeaning}」）`,
      peerExamples: matchedRoot
        ? matchedRoot.peerExamples.filter((ex) => ex !== cleanHead)
        : (wordObj.derivatives ?? []).slice(0, 2),
    });

    if (matchedSuffix) {
      segments.push({
        part: `-${matchedSuffix.affix}`,
        role: 'suffix',
        roleLabel: '后缀',
        meaningZh: matchedSuffix.meaningZh,
        peerExamples: matchedSuffix.peerExamples.filter((ex) => ex !== cleanHead),
      });
    }

    const eqParts = segments.map((s) => `${s.part}(${s.meaningZh.split('：').pop()?.split('；')[0] ?? s.meaningZh})`);
    const motif = inferMotifFromWord(matchedPrefix, cleanHead, wordObj.meaningZh);

    const hintPieces: string[] = [];
    if (matchedPrefix) {
      hintPieces.push(`前缀 ${matchedPrefix.affix}- 表示“${matchedPrefix.meaningZh}”`);
    }
    if (matchedRoot) {
      hintPieces.push(`词根 ${matchedRoot.root} 带有“${matchedRoot.meaningZh}”的含义`);
    } else {
      hintPieces.push(`保留核心词干 ${middle}`);
    }
    if (matchedSuffix) {
      hintPieces.push(`后缀 -${matchedSuffix.affix} 标明词性（${matchedSuffix.meaningZh}）`);
    }

    return {
      headword: wordObj.word,
      strategy: 'affix_root',
      strategyLabel: '词根词缀拆解',
      segments,
      mnemonicEquation: `${eqParts.join(' + ')} → ${firstMeaning}`,
      mnemonicHook: `${hintPieces.join('，')}；三块积木按顺序组合，即可快速锁定「${wordObj.pos} ${firstMeaning}」。`,
      visualSceneTitle:
        matchedPrefix && matchedSuffix
          ? '前缀 + 词根 + 后缀三段构词图'
          : matchedPrefix
            ? '前缀方向变换构词图'
            : '词干派生后缀构词图',
      visualMotif: motif,
    };
  }

  // 5. Fallback for core simple / monosyllabic words: Syllable chunks + Derivatives/Antonyms/Topic memory hook
  const chunks = splitSyllabicChunks(cleanHead);
  const segments: MorphemeSegment[] = chunks.map((chunk, idx) => ({
    part: chunk,
    role: idx === 0 ? 'root' : 'stem',
    roleLabel: chunks.length > 1 ? `音节模块 ${idx + 1}` : '基础核心词',
    meaningZh:
      idx === 0
        ? `核心音形锚点「${chunk}」`
        : idx === chunks.length - 1
          ? `尾音模块「${chunk}」`
          : `过渡音节「${chunk}」`,
    peerExamples: idx === 0 ? (wordObj.derivatives ?? wordObj.forms ?? []).slice(0, 2) : [],
  }));

  const relatedHint =
    wordObj.derivatives && wordObj.derivatives.length > 0
      ? `同根派生词：${wordObj.derivatives.slice(0, 2).join('、')}`
      : wordObj.antonyms && wordObj.antonyms.length > 0
        ? `可与反义词「${wordObj.antonyms[0]}」成对记忆`
        : wordObj.synonyms && wordObj.synonyms.length > 0
          ? `可与近义词「${wordObj.synonyms[0]}」对比记忆`
          : `结合「${wordObj.topic}」主题场景和音标 ${wordObj.ipa || cleanHead} 拼读记忆`;

  const hasFamilyLinks = Boolean(
    (wordObj.derivatives && wordObj.derivatives.length > 0) ||
      (wordObj.antonyms && wordObj.antonyms.length > 0) ||
      (wordObj.synonyms && wordObj.synonyms.length > 0),
  );

  return {
    headword: wordObj.word,
    strategy: hasFamilyLinks ? 'family_association' : 'phonetic_visual',
    strategyLabel: hasFamilyLinks ? '音节拆解 · 词族关联' : '音节拆解 · 场景联想',
    segments,
    mnemonicEquation: `${chunks.join(' · ')} (${wordObj.ipa || wordObj.pos}) → ${firstMeaning}`,
    mnemonicHook: `该词为核心基础词干，建议按「${chunks.join(' · ')}」分音节跟读定形；${relatedHint}，强化「${firstMeaning}」记忆链接。`,
    visualSceneTitle: '音节拼读与语义关联图解',
    visualMotif: inferMotifFromWord(null, cleanHead, wordObj.meaningZh),
    soundCue: wordObj.ipa ? `分节拼读：${chunks.join(' · ')}（${wordObj.ipa}）` : undefined,
  };
}

export interface MorphemeSpeechTarget {
  spokenText: string;
  ipaHint?: string;
  rateMultiplier: number;
}

const MORPHEME_SPEECH_MAP: Record<string, { spokenText: string; ipaHint?: string }> = {
  // Prefixes
  un: { spokenText: 'un', ipaHint: '/ʌn/' },
  dis: { spokenText: 'dis', ipaHint: '/dɪs/' },
  mis: { spokenText: 'miss', ipaHint: '/mɪs/' },
  re: { spokenText: 'ree', ipaHint: '/riː/' },
  pre: { spokenText: 'pree', ipaHint: '/priː/' },
  pro: { spokenText: 'pro', ipaHint: '/prəʊ/' },
  inter: { spokenText: 'inter', ipaHint: '/ˈɪntə/' },
  trans: { spokenText: 'trans', ipaHint: '/trænz/' },
  super: { spokenText: 'super', ipaHint: '/ˈsuːpə/' },
  under: { spokenText: 'under', ipaHint: '/ˈʌndə/' },
  multi: { spokenText: 'multi', ipaHint: '/ˈmʌlti/' },
  intro: { spokenText: 'intro', ipaHint: '/ˈɪntrəʊ/' },
  tele: { spokenText: 'tele', ipaHint: '/ˈteli/' },
  over: { spokenText: 'over', ipaHint: '/ˈəʊvə/' },
  anti: { spokenText: 'anti', ipaHint: '/ˈænti/' },
  auto: { spokenText: 'auto', ipaHint: '/ˈɔːtəʊ/' },
  micro: { spokenText: 'micro', ipaHint: '/ˈmaɪkrəʊ/' },
  fore: { spokenText: 'four', ipaHint: '/fɔː/' },
  semi: { spokenText: 'semi', ipaHint: '/ˈsemi/' },
  con: { spokenText: 'con', ipaHint: '/kɒn/' },
  com: { spokenText: 'com', ipaHint: '/kɒm/' },
  col: { spokenText: 'col', ipaHint: '/kɒl/' },
  sub: { spokenText: 'sub', ipaHint: '/sʌb/' },
  bio: { spokenText: 'bio', ipaHint: '/ˈbaɪəʊ/' },
  geo: { spokenText: 'geo', ipaHint: '/ˈdʒiːəʊ/' },
  uni: { spokenText: 'uni', ipaHint: '/ˈjuːni/' },
  in: { spokenText: 'in', ipaHint: '/ɪn/' },
  im: { spokenText: 'im', ipaHint: '/ɪm/' },
  ir: { spokenText: 'ear', ipaHint: '/ɪr/' },
  il: { spokenText: 'ill', ipaHint: '/ɪl/' },
  en: { spokenText: 'en', ipaHint: '/ɪn/' },
  em: { spokenText: 'em', ipaHint: '/ɪm/' },
  ex: { spokenText: 'ex', ipaHint: '/eks/' },
  de: { spokenText: 'dee', ipaHint: '/diː/' },
  bi: { spokenText: 'by', ipaHint: '/baɪ/' },
  // Suffixes
  ation: { spokenText: 'ayshun', ipaHint: '/ˈeɪʃn/' },
  ition: { spokenText: 'ishun', ipaHint: '/ˈɪʃn/' },
  tion: { spokenText: 'shun', ipaHint: '/ʃn/' },
  sion: { spokenText: 'zhun', ipaHint: '/ʒn/' },
  ment: { spokenText: 'ment', ipaHint: '/mənt/' },
  ness: { spokenText: 'ness', ipaHint: '/nəs/' },
  ship: { spokenText: 'ship', ipaHint: '/ʃɪp/' },
  hood: { spokenText: 'hood', ipaHint: '/hʊd/' },
  able: { spokenText: 'able', ipaHint: '/əbl/' },
  ible: { spokenText: 'ible', ipaHint: '/əbl/' },
  less: { spokenText: 'less', ipaHint: '/ləs/' },
  ful: { spokenText: 'full', ipaHint: '/fʊl/' },
  ous: { spokenText: 'us', ipaHint: '/əs/' },
  ious: { spokenText: 'eeus', ipaHint: '/iəs/' },
  ive: { spokenText: 'iv', ipaHint: '/ɪv/' },
  ize: { spokenText: 'eyes', ipaHint: '/aɪz/' },
  ise: { spokenText: 'eyes', ipaHint: '/aɪz/' },
  ify: { spokenText: 'ify', ipaHint: '/ɪfaɪ/' },
  ity: { spokenText: 'ity', ipaHint: '/ɪti/' },
  ist: { spokenText: 'ist', ipaHint: '/ɪst/' },
  ian: { spokenText: 'ian', ipaHint: '/iən/' },
  ing: { spokenText: 'ing', ipaHint: '/ɪŋ/' },
  age: { spokenText: 'idge', ipaHint: '/ɪdʒ/' },
  er: { spokenText: 'er', ipaHint: '/ə/' },
  or: { spokenText: 'or', ipaHint: '/ə/' },
  al: { spokenText: 'al', ipaHint: '/əl/' },
  ical: { spokenText: 'ikal', ipaHint: '/ɪkl/' },
  ic: { spokenText: 'ick', ipaHint: '/ɪk/' },
  ly: { spokenText: 'lee', ipaHint: '/li/' },
  ary: { spokenText: 'airy', ipaHint: '/əri/' },
  ory: { spokenText: 'ory', ipaHint: '/əri/' },
  iary: { spokenText: 'iary', ipaHint: '/iəri/' },
  ence: { spokenText: 'ence', ipaHint: '/əns/' },
  ance: { spokenText: 'ance', ipaHint: '/əns/' },
  ward: { spokenText: 'word', ipaHint: '/wəd/' },
  ty: { spokenText: 'tee', ipaHint: '/ti/' },
  y: { spokenText: 'ee', ipaHint: '/i/' },
  // Bound roots
  viron: { spokenText: 'viron', ipaHint: '/ˈvaɪrən/' },
  vers: { spokenText: 'verse', ipaHint: '/vɜːs/' },
  vert: { spokenText: 'vert', ipaHint: '/vɜːt/' },
  duc: { spokenText: 'duke', ipaHint: '/djuːk/' },
  duct: { spokenText: 'duct', ipaHint: '/dʌkt/' },
  spect: { spokenText: 'spect', ipaHint: '/spekt/' },
  struct: { spokenText: 'struct', ipaHint: '/strʌkt/' },
  vis: { spokenText: 'viz', ipaHint: '/vɪz/' },
  scrib: { spokenText: 'scribe', ipaHint: '/skraɪb/' },
  dict: { spokenText: 'dict', ipaHint: '/dɪkt/' },
  phon: { spokenText: 'fone', ipaHint: '/fəʊn/' },
  graph: { spokenText: 'graf', ipaHint: '/ɡrɑːf/' },
  tract: { spokenText: 'tract', ipaHint: '/trækt/' },
  tain: { spokenText: 'tain', ipaHint: '/teɪn/' },
  serv: { spokenText: 'serve', ipaHint: '/sɜːv/' },
  pos: { spokenText: 'poze', ipaHint: '/pəʊz/' },
  cept: { spokenText: 'sept', ipaHint: '/sept/' },
  mov: { spokenText: 'moov', ipaHint: '/muːv/' },
  mot: { spokenText: 'mote', ipaHint: '/məʊt/' },
  fer: { spokenText: 'fur', ipaHint: '/fɜː/' },
  soci: { spokenText: 'soash', ipaHint: '/səʊʃ/' },
  cycl: { spokenText: 'cycle', ipaHint: '/ˈsaɪkl/' },
  cour: { spokenText: 'cur', ipaHint: '/kʌr/' },
  fortun: { spokenText: 'fortune', ipaHint: '/ˈfɔːtʃən/' },
  tradit: { spokenText: 'tradish', ipaHint: '/trəˈdɪʃ/' },
  commun: { spokenText: 'commune', ipaHint: '/kəˈmjuːn/' },
  educat: { spokenText: 'educate', ipaHint: '/ˈedʒʊkeɪt/' },
  achiev: { spokenText: 'achieve', ipaHint: '/əˈtʃiːv/' },
  pronounc: { spokenText: 'pronounce', ipaHint: '/prəˈnaʊns/' },
  believ: { spokenText: 'believe', ipaHint: '/bɪˈliːv/' },
};

export function resolveMorphemeSpeechTarget(
  part: string,
  role?: MorphemeRole,
): MorphemeSpeechTarget {
  const cleaned = part
    .trim()
    .toLowerCase()
    .replace(/^-+|-+$/g, '')
    .replace(/[()]/g, '');

  const mapped = MORPHEME_SPEECH_MAP[cleaned];
  if (mapped) {
    return {
      spokenText: mapped.spokenText,
      ipaHint: mapped.ipaHint,
      rateMultiplier: role === 'root' || role === 'stem' ? 0.9 : 0.85,
    };
  }

  return {
    spokenText: cleaned || part.trim(),
    rateMultiplier: role === 'root' || role === 'stem' ? 0.92 : 0.85,
  };
}

