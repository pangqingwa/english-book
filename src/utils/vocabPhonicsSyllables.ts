export type SyllableStressLevel = 'primary' | 'secondary' | 'unstressed';

export interface IpaSyllableSegment {
  index: number;
  ipaChunk: string;
  cleanChunk: string;
  stress: SyllableStressLevel;
  spellingChunk?: string;
}

export interface PhonicsHintItem {
  id: string;
  pattern: string;
  soundIpa: string;
  categoryLabel: string;
  ruleZh: string;
  matchedText: string;
  startIndex: number;
  endIndex: number;
  clueOnlyZh: string;
}

export interface WordPhonicsHighlightRun {
  text: string;
  hint: PhonicsHintItem | null;
}

export interface WordPhonicsAnalysis {
  word: string;
  ipa: string;
  syllables: IpaSyllableSegment[];
  syllableCount: number;
  primaryStressIndex: number;
  spellingChunks: string[];
  phonicsHints: PhonicsHintItem[];
  highlightRuns: WordPhonicsHighlightRun[];
  summaryLineZh: string;
}

const IPA_VOWELS_MULTI = [
  'aɪə',
  'aʊə',
  'eɪə',
  'əʊə',
  'ɔɪə',
  'eɪ',
  'aɪ',
  'ɔɪ',
  'əʊ',
  'oʊ',
  'aʊ',
  'ɪə',
  'eə',
  'ʊə',
  'iː',
  'ɑː',
  'ɔː',
  'uː',
  'ɜː',
  'ɜːr',
  'ɑːr',
  'ɔːr',
  'ər',
];

const IPA_VOWELS_SINGLE = new Set([
  'ɪ',
  'e',
  'æ',
  'ʌ',
  'ɒ',
  'ʊ',
  'ə',
  'i',
  'u',
  'ɛ',
  'ɔ',
  'ɑ',
  'ɝ',
  'ɚ',
  'a',
  'o',
]);

const IPA_ONSET_CLUSTERS = new Set([
  'str',
  'spr',
  'skr',
  'spl',
  'skw',
  'tʃ',
  'dʒ',
  'tr',
  'dr',
  'ts',
  'dz',
  'θr',
  'ʃr',
  'pl',
  'bl',
  'kl',
  'ɡl',
  'fl',
  'sl',
  'pr',
  'br',
  'kr',
  'ɡr',
  'fr',
  'st',
  'sp',
  'sk',
  'sm',
  'sn',
  'sw',
  'tw',
  'dw',
  'kw',
  'kj',
  'bj',
  'pj',
  'fj',
  'vj',
  'mj',
  'nj',
  'dj',
  'tj',
  'sj',
  'hj',
]);

const IPA_DIGRAPH_CONSONANTS = ['tʃ', 'dʒ', 'ʃ', 'ʒ', 'θ', 'ð', 'ŋ'];

interface IpaToken {
  text: string;
  isVowel: boolean;
}

function tokenizeIpaChunk(raw: string): IpaToken[] {
  const tokens: IpaToken[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '(' || ch === ')' || ch === 'ː' || ch === '̩' || ch === '̯') {
      // Attach modifier/optional r cleanly to previous token if present
      if (ch === '(' && raw.slice(i, i + 3) === '(r)') {
        tokens.push({ text: '(r)', isVowel: false });
        i += 3;
        continue;
      }
      if (tokens.length > 0 && (ch === 'ː' || ch === '̩' || ch === '̯')) {
        tokens[tokens.length - 1].text += ch;
      }
      i += 1;
      continue;
    }

    let matched = false;
    for (const multi of IPA_VOWELS_MULTI) {
      if (raw.startsWith(multi, i)) {
        tokens.push({ text: multi, isVowel: true });
        i += multi.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    if (IPA_VOWELS_SINGLE.has(ch)) {
      tokens.push({ text: ch, isVowel: true });
      i += 1;
      continue;
    }

    for (const cons of IPA_DIGRAPH_CONSONANTS) {
      if (raw.startsWith(cons, i)) {
        tokens.push({ text: cons, isVowel: false });
        i += cons.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    tokens.push({ text: ch, isVowel: false });
    i += 1;
  }
  return tokens;
}

function splitIpaTokensIntoSyllables(tokens: IpaToken[]): string[] {
  const vowelIndices: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].isVowel) vowelIndices.push(i);
  }

  // Handle syllabic consonant endings like -ʃn, -ʒn, -pl, -bl, -kl, -tl, -dl, -sn, -zn
  if (vowelIndices.length === 0) {
    return tokens.length > 0 ? [tokens.map((t) => t.text).join('')] : [];
  }

  const slices: string[] = [];
  let start = 0;

  for (let vIdx = 0; vIdx < vowelIndices.length - 1; vIdx++) {
    const curVowel = vowelIndices[vIdx];
    const nextVowel = vowelIndices[vIdx + 1];
    const clusterStart = curVowel + 1;
    const clusterEnd = nextVowel; // exclusive
    const clusterLen = clusterEnd - clusterStart;

    let splitAt = clusterEnd;
    if (clusterLen === 1) {
      splitAt = clusterStart;
    } else if (clusterLen >= 2) {
      // Maximal onset: keep valid 2-3 token onset cluster with next syllable
      const lastThree = clusterLen >= 3 ? tokens.slice(clusterEnd - 3, clusterEnd).map((t) => t.text).join('') : '';
      const lastTwo = tokens.slice(clusterEnd - 2, clusterEnd).map((t) => t.text).join('');
      if (lastThree && IPA_ONSET_CLUSTERS.has(lastThree)) {
        splitAt = clusterEnd - 3;
      } else if (IPA_ONSET_CLUSTERS.has(lastTwo)) {
        splitAt = clusterEnd - 2;
      } else {
        splitAt = clusterEnd - 1;
      }
    }

    slices.push(tokens.slice(start, splitAt).map((t) => t.text).join(''));
    start = splitAt;
  }

  const tail = tokens.slice(start);
  const tailText = tail.map((t) => t.text).join('');

  // Check if the trailing consonant group ends in a syllabic consonant (e.g. /ˈkɒnvəˈseɪʃn/ -> seɪ · ʃn, /ˈbjuːtɪfl/ -> bjuː · tɪ · fl)
  const lastVowelInTail = tail.map((t) => t.isVowel).lastIndexOf(true);
  if (lastVowelInTail !== -1 && tail.length - lastVowelInTail - 1 >= 2) {
    const afterVowel = tail.slice(lastVowelInTail + 1).map((t) => t.text);
    const tailConsText = afterVowel.join('');
    if (/^(ʃn|ʒn|tʃn|dʒn|sn|zn|tn|dn|pl|bl|kl|ɡl|fl|vl|tl|dl|sl)$/.test(tailConsText)) {
      const headPart = tail.slice(0, lastVowelInTail + 1).map((t) => t.text).join('');
      slices.push(headPart);
      slices.push(tailConsText);
      return slices.filter(Boolean);
    }
  }

  if (tailText) slices.push(tailText);
  return slices.filter(Boolean);
}

/**
 * Splits English spelling into syllable-like chunks for visual alignment with IPA.
 */
export function splitEnglishWordSyllables(word: string, targetCountHint?: number): string[] {
  const clean = word.toLowerCase().replace(/[^a-z'-]/g, '').trim();
  if (!clean) return [];
  if (clean.includes('-')) {
    return clean.split('-').filter(Boolean);
  }
  if (clean.length <= 3) return [clean];

  // Try to align smoothly by vowel nuclei
  const isVowelChar = (ch: string) => /[aeiouy]/i.test(ch);
  const nuclei: { start: number; end: number }[] = [];
  let i = 0;
  while (i < clean.length) {
    if (isVowelChar(clean[i])) {
      const start = i;
      while (i < clean.length && isVowelChar(clean[i])) i += 1;
      nuclei.push({ start, end: i });
    } else {
      i += 1;
    }
  }

  // Trailing silent -e doesn't form its own spoken syllable unless preceded by -le (table, apple)
  if (
    nuclei.length > 1 &&
    clean.endsWith('e') &&
    !/[^aeiouy]le$/i.test(clean) &&
    !clean.endsWith('ee') &&
    nuclei[nuclei.length - 1].start === clean.length - 1
  ) {
    nuclei.pop();
  }

  if (nuclei.length <= 1) return [clean];

  const chunks: string[] = [];
  let prev = 0;
  const ONSETS_EN = new Set([
    'ch', 'sh', 'th', 'ph', 'wh', 'tr', 'dr', 'st', 'sp', 'sk', 'sm', 'sn', 'sw',
    'pl', 'bl', 'cl', 'gl', 'fl', 'pr', 'br', 'cr', 'gr', 'fr', 'str', 'spr', 'scr',
    'ti', 'si', 'ci',
  ]);

  for (let n = 0; n < nuclei.length - 1; n++) {
    const gapStart = nuclei[n].end;
    const gapEnd = nuclei[n + 1].start;
    const gap = clean.slice(gapStart, gapEnd);

    // Keep common digraphs / silent-e consonant-le attached sensibly
    let cut = gapEnd;
    if (gap.length === 0) {
      cut = gapStart;
    } else if (gap.length === 1) {
      cut = gapStart;
    } else if (gap.length >= 2) {
      const tail2 = gap.slice(-2);
      const tail3 = gap.length >= 3 ? gap.slice(-3) : '';
      if (tail3 && ONSETS_EN.has(tail3)) {
        cut = gapEnd - 3;
      } else if (ONSETS_EN.has(tail2)) {
        cut = gapEnd - 2;
      } else {
        cut = gapEnd - 1;
      }
    }

    if (cut > prev) {
      chunks.push(clean.slice(prev, cut));
      prev = cut;
    }
  }
  if (prev < clean.length) {
    chunks.push(clean.slice(prev));
  }

  // Handle common suffix -tion / -sion split if merged with preceding vowel
  const normalized: string[] = [];
  for (const ch of chunks) {
    const match = ch.match(/^(.+?)(tion|sion|ture|sure)$/i);
    if (match && match[1].length >= 2 && targetCountHint && chunks.length < targetCountHint) {
      normalized.push(match[1], match[2]);
    } else {
      normalized.push(ch);
    }
  }

  return normalized.filter(Boolean);
}

/**
 * Splits an IPA transcription (e.g. "/ˌɪntrəˈdjuːs/") into ordered syllable segments
 * preserving primary (ˈ) and secondary (ˌ) stress classifications.
 */
export function splitIpaSyllables(ipaRaw: string, word = ''): IpaSyllableSegment[] {
  const cleanedOuter = (ipaRaw ?? '')
    .trim()
    .replace(/^[/[]+/, '')
    .replace(/[/\]]+$/, '')
    .split(/[,;]/)[0]
    ?.trim() ?? '';

  if (!cleanedOuter) return [];

  // Split by explicit spaces first (multi-word phrases)
  const wordParts = cleanedOuter.split(/\s+/).filter(Boolean);
  const rawSegments: Array<{ text: string; stress: SyllableStressLevel }> = [];

  for (const part of wordParts) {
    // Split on explicit dots or stress markers while capturing the marker
    const regex = /([ˈˌ.]?)([^ˈˌ.]+)/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(part)) !== null) {
      const marker = m[1];
      const body = m[2];
      const tokens = tokenizeIpaChunk(body);
      const subSylls = splitIpaTokensIntoSyllables(tokens);
      subSylls.forEach((sub, idx) => {
        const stress: SyllableStressLevel =
          idx === 0
            ? marker === 'ˈ'
              ? 'primary'
              : marker === 'ˌ'
                ? 'secondary'
                : 'unstressed'
            : 'unstressed';
        const prefix = idx === 0 && (marker === 'ˈ' || marker === 'ˌ') ? marker : '';
        rawSegments.push({
          text: `${prefix}${sub}`,
          stress,
        });
      });
    }
  }

  // If monosyllabic word had no ˈ marker, treat its single syllable as primary
  const hasPrimary = rawSegments.some((s) => s.stress === 'primary');
  if (!hasPrimary && rawSegments.length === 1) {
    rawSegments[0].stress = 'primary';
  }

  const spellingChunks = word
    ? splitEnglishWordSyllables(word, rawSegments.length)
    : [];

  return rawSegments.map((seg, index) => ({
    index,
    ipaChunk: seg.text,
    cleanChunk: seg.text.replace(/[ˈˌ]/g, ''),
    stress: seg.stress,
    spellingChunk:
      spellingChunks.length === rawSegments.length ? spellingChunks[index] : undefined,
  }));
}

interface PhonicsRuleDef {
  id: string;
  regex: RegExp;
  pattern: string;
  categoryLabel: string;
  resolveSound: (ipa: string, matchedText?: string) => { soundIpa: string; ruleZh: string; clueOnlyZh: string };
}

const PHONICS_RULES: PhonicsRuleDef[] = [
  {
    id: 'suffix-tion',
    regex: /tion\b/i,
    pattern: '-tion',
    categoryLabel: '高频后缀',
    resolveSound: () => ({
      soundIpa: '/ʃn/',
      ruleZh: '后缀 -tion 常整体读作 /ʃn/（名词后缀，重音通常在前一音节）。',
      clueOnlyZh: '词尾含常见名词后缀读 /ʃn/（重音常落在其前一音节）',
    }),
  },
  {
    id: 'suffix-sion',
    regex: /sion\b/i,
    pattern: '-sion',
    categoryLabel: '高频后缀',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('ʒ') ? '/ʒn/' : '/ʃn/',
      ruleZh: '后缀 -sion 在元音后常浊化为 /ʒn/，在辅音后常读 /ʃn/。',
      clueOnlyZh: '词尾含读音为 /ʒn/ 或 /ʃn/ 的名词后缀',
    }),
  },
  {
    id: 'suffix-ture',
    regex: /ture\b/i,
    pattern: '-ture',
    categoryLabel: '高频后缀',
    resolveSound: () => ({
      soundIpa: '/tʃə(r)/',
      ruleZh: '字母组合 -ture 在词尾弱读为 /tʃə(r)/（如 picture, nature）。',
      clueOnlyZh: '词尾含固定读作 /tʃə(r)/ 的 4 字母组合',
    }),
  },
  {
    id: 'suffix-ful',
    regex: /ful\b/i,
    pattern: '-ful',
    categoryLabel: '高频后缀',
    resolveSound: () => ({
      soundIpa: '/fl/',
      ruleZh: '形容词后缀 -ful 弱读为 /fl/，注意拼写只有一个 l。',
      clueOnlyZh: '词尾含形容词后缀 /fl/（单 l 收尾）',
    }),
  },
  {
    id: 'magic-u-e',
    regex: /u[bcdfghjklmnpqrstvwxyz]e\b/i,
    pattern: 'u_e',
    categoryLabel: '相对开音节',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('juː') ? '/juː/' : ipa.includes('uː') ? '/uː/' : '/juː/',
      ruleZh: 'u + 辅音 + 不发音 e 构成开音节，u 常读字母本音 /juː/ 或长音 /uː/。',
      clueOnlyZh: '结尾包含「元音 u + 辅音 + 不发音 e」开音节结构',
    }),
  },
  {
    id: 'magic-a-e',
    regex: /a[bcdfghjklmnpqrstvwxyz]e\b/i,
    pattern: 'a_e',
    categoryLabel: '相对开音节',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('eɪ') ? '/eɪ/' : '/ɪ/',
      ruleZh: ipa.includes('eɪ')
        ? 'a + 辅音 + 不发音 e 构成开音节，a 读字母本音 /eɪ/（如 name, make）。'
        : 'a_e 在非重读尾音节常弱化为短音 /ɪ/ 或 /ə/，词尾 e 仍不发音。',
      clueOnlyZh: '结尾包含「a + 辅音 + 不发音 e」结构',
    }),
  },
  {
    id: 'magic-i-e',
    regex: /i[bcdfghjklmnpqrstvwxyz]e\b/i,
    pattern: 'i_e',
    categoryLabel: '相对开音节',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('aɪ') ? '/aɪ/' : '/ɪ/',
      ruleZh: ipa.includes('aɪ')
        ? 'i + 辅音 + 不发音 e 构成开音节，i 读字母本音 /aɪ/（如 like, profile）。'
        : 'i_e 在部分高频词中读短音 /ɪ/（如 live, favourite），词尾 e 不发音。',
      clueOnlyZh: '结尾包含「i + 辅音 + 不发音 e」结构',
    }),
  },
  {
    id: 'magic-o-e',
    regex: /o[bcdfghjklmnpqrstvwxyz]e\b/i,
    pattern: 'o_e',
    categoryLabel: '相对开音节',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('əʊ') || ipa.includes('oʊ') ? '/əʊ/' : '/ʌ/',
      ruleZh:
        ipa.includes('əʊ') || ipa.includes('oʊ')
          ? 'o + 辅音 + 不发音 e 构成开音节，o 常读字母本音 /əʊ/（如 home, note）。'
          : '少数词如 love/come 中 o_e 读短音 /ʌ/，词尾 e 不发音。',
      clueOnlyZh: '结尾包含「o + 辅音 + 不发音 e」结构',
    }),
  },
  {
    id: 'soft-c',
    regex: /c(?=[eiy])/i,
    pattern: 'c(+e/i/y)',
    categoryLabel: '软音规律',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('ʃ') ? '/ʃ/' : '/s/',
      ruleZh: '字母 c 在 e、i、y 前通常发软音 /s/（如 introduce, nice, city），不再发 /k/。',
      clueOnlyZh: '字母 c 后接 e/i/y 时发 /s/ 音（注意区别于 s）',
    }),
  },
  {
    id: 'vowel-ee',
    regex: /ee/i,
    pattern: 'ee',
    categoryLabel: '元音组合',
    resolveSound: () => ({
      soundIpa: '/iː/',
      ruleZh: '双元音字母 ee 读音非常稳定，几乎固定发长元音 /iː/（如 meet, green）。',
      clueOnlyZh: '包含双写元音字母组合发长音 /iː/',
    }),
  },
  {
    id: 'vowel-ea',
    regex: /ea/i,
    pattern: 'ea',
    categoryLabel: '元音组合',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('eɪ') ? '/eɪ/' : ipa.includes('iː') ? '/iː/' : '/e/',
      ruleZh: ipa.includes('eɪ')
        ? 'ea 在少数词（如 great, break）中读 /eɪ/，需特别强化拼写记忆。'
        : ipa.includes('iː')
          ? 'ea 最常见发长元音 /iː/（如 eat, speak, teacher）。'
          : 'ea 在本词中读短元音 /e/（如 head, bread, weather），注意拼写为 ea。',
      clueOnlyZh: `包含双字母元音组合发 ${ipa.includes('eɪ') ? '/eɪ/' : ipa.includes('iː') ? '/iː/' : '/e/'}`,
    }),
  },
  {
    id: 'vowel-oo',
    regex: /oo/i,
    pattern: 'oo',
    categoryLabel: '元音组合',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('ʊ') ? '/ʊ/' : ipa.includes('ʌ') ? '/ʌ/' : '/uː/',
      ruleZh: ipa.includes('ʊ')
        ? 'oo 在 k/d 等辅音前常读短元音 /ʊ/（如 book, good, look）。'
        : 'oo 多数情况下发长元音 /uː/（如 school, food, room）。',
      clueOnlyZh: `包含双写元音组合发 ${ipa.includes('ʊ') ? '/ʊ/' : '/uː/'}`,
    }),
  },
  {
    id: 'vowel-ou',
    regex: /ou/i,
    pattern: 'ou',
    categoryLabel: '元音组合',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('aʊ') ? '/aʊ/' : ipa.includes('ʌ') ? '/ʌ/' : '/ə/',
      ruleZh: ipa.includes('aʊ')
        ? 'ou 在重读音节最常发双元音 /aʊ/（如 house, about, sound）。'
        : ipa.includes('ʌ')
          ? 'ou 在本词读短元音 /ʌ/（如 country, young, enough）。'
          : 'ou 在非重读音节常弱化为 /ə/（如 colour, famous）。',
      clueOnlyZh: `包含元音组合发 ${ipa.includes('aʊ') ? '/aʊ/' : ipa.includes('ʌ') ? '/ʌ/' : '/ə/'}`,
    }),
  },
  {
    id: 'vowel-ow',
    regex: /ow/i,
    pattern: 'ow',
    categoryLabel: '元音组合',
    resolveSound: (ipa) => ({
      soundIpa: ipa.includes('əʊ') || ipa.includes('oʊ') ? '/əʊ/' : '/aʊ/',
      ruleZh:
        ipa.includes('əʊ') || ipa.includes('oʊ')
          ? 'ow 在本词中发 /əʊ/（如 know, yellow, window）。'
          : 'ow 在本词中发 /aʊ/（如 now, how, brown）。',
      clueOnlyZh: `包含字母组合发 ${ipa.includes('əʊ') || ipa.includes('oʊ') ? '/əʊ/' : '/aʊ/'}`,
    }),
  },
  {
    id: 'vowel-ai-ay',
    regex: /a[iy]/i,
    pattern: 'ai / ay',
    categoryLabel: '元音组合',
    resolveSound: () => ({
      soundIpa: '/eɪ/',
      ruleZh: 'ai 常出现在词中、ay 常出现在词尾，重读时多发双元音 /eɪ/（如 rain, play）。',
      clueOnlyZh: '包含发 /eɪ/ 的字母组合（词中常用 ai，词尾常用 ay）',
    }),
  },
  {
    id: 'vowel-oi-oy',
    regex: /o[iy]/i,
    pattern: 'oi / oy',
    categoryLabel: '元音组合',
    resolveSound: () => ({
      soundIpa: '/ɔɪ/',
      ruleZh: 'oi 多位于词中、oy 多位于词尾，稳定发双元音 /ɔɪ/（如 join, enjoy, boy）。',
      clueOnlyZh: '包含发 /ɔɪ/ 的双元音组合（词中常用 oi，词尾常用 oy）',
    }),
  },
  {
    id: 'r-controlled',
    regex: /(?:ar|or|er|ir|ur)/i,
    pattern: 'R-音节',
    categoryLabel: 'R 控元音',
    resolveSound: (ipa) => {
      const sound = ipa.includes('ɑː')
        ? '/ɑː/'
        : ipa.includes('ɔː')
          ? '/ɔː/'
          : ipa.includes('ɜː')
            ? '/ɜː/'
            : '/ə(r)/';
      return {
        soundIpa: sound,
        ruleZh: `元音字母 + r 构成 R 音节：重读时 ar→/ɑː/、or→/ɔː/、er/ir/ur→/ɜː/，非重读词尾常弱读为 /ə(r)/。`,
        clueOnlyZh: `含「元音 + r」R控音节，对应读音 ${sound}`,
      };
    },
  },
  {
    id: 'digraph-ch-sh-th-ph-ng-qu',
    regex: /(?:ch|sh|th|ph|wh|ng|qu)/i,
    pattern: '辅音组合',
    categoryLabel: '辅音组合',
    resolveSound: (ipa, matchedText = '') => {
      const lower = matchedText.toLowerCase();
      let soundIpa = '/ʃ/';
      let ruleZh = '双辅音固定搭配成整体音素。';
      if (lower === 'ch') {
        soundIpa = ipa.includes('tʃ') ? '/tʃ/' : ipa.includes('k') ? '/k/' : '/ʃ/';
        ruleZh =
          soundIpa === '/k/'
            ? 'ch 在少数外来词/学科词（如 school, chemistry）中读 /k/，通常多读 /tʃ/。'
            : '字母组合 ch 最常发清破擦音 /tʃ/（如 teacher, chair）。';
      } else if (lower === 'sh') {
        soundIpa = '/ʃ/';
        ruleZh = '字母组合 sh 稳定发清擦音 /ʃ/（如 she, English）。';
      } else if (lower === 'th') {
        soundIpa = ipa.includes('ð') ? '/ð/' : '/θ/';
        ruleZh =
          soundIpa === '/ð/'
            ? 'th 在本词中发浊齿擦音 /ð/（舌尖轻触上下齿背，声带振动）。'
            : 'th 在本词中发清齿擦音 /θ/（舌尖轻触上下齿背，轻吐气不振动）。';
      } else if (lower === 'ph') {
        soundIpa = '/f/';
        ruleZh = '字母组合 ph 常发清唇齿擦音 /f/（如 phone, photo）。';
      } else if (lower === 'wh') {
        soundIpa = ipa.includes('h') && !ipa.includes('w') ? '/h/' : '/w/';
        ruleZh =
          soundIpa === '/h/'
            ? 'wh 在字母 o 前常发 /h/（如 who, whose），其余多发 /w/。'
            : 'wh 通常发 /w/（如 what, where, white）。';
      } else if (lower === 'ng') {
        soundIpa = ipa.includes('ŋɡ') ? '/ŋɡ/' : '/ŋ/';
        ruleZh = '字母组合 ng 在词尾常发后鼻音 /ŋ/（如 morning, English 中读 /ŋɡ/）。';
      } else if (lower === 'qu') {
        soundIpa = '/kw/';
        ruleZh = '字母 q 后通常紧跟 u，组合 qu 固定发 /kw/（如 question, quiet）。';
      }
      return {
        soundIpa,
        ruleZh,
        clueOnlyZh: `含双辅音组合对应 ${soundIpa} 音素`,
      };
    },
  },
];

/**
 * Detects up to 3 non-overlapping phonics rules in a word, aligned against its IPA.
 */
export function detectWordPhonicsHints(word: string, ipa = ''): PhonicsHintItem[] {
  const clean = word.trim();
  if (!clean) return [];

  const candidates: PhonicsHintItem[] = [];
  const occupied: Array<{ start: number; end: number }> = [];

  for (const rule of PHONICS_RULES) {
    const match = rule.regex.exec(clean);
    if (!match || match.index === undefined) continue;

    const start = match.index;
    const matchedText = match[0];
    const end = start + matchedText.length;

    const overlaps = occupied.some((span) => start < span.end && end > span.start);
    if (overlaps) continue;

    const soundInfo = rule.resolveSound(ipa, matchedText);
    candidates.push({
      id: `${rule.id}-${start}`,
      pattern: rule.pattern === '辅音组合' || rule.pattern === 'R-音节' ? matchedText.toLowerCase() : rule.pattern,
      soundIpa: soundInfo.soundIpa,
      categoryLabel: rule.categoryLabel,
      ruleZh: soundInfo.ruleZh,
      matchedText,
      startIndex: start,
      endIndex: end,
      clueOnlyZh: soundInfo.clueOnlyZh,
    });
    occupied.push({ start, end });

    if (candidates.length >= 3) break;
  }

  return candidates.sort((a, b) => a.startIndex - b.startIndex);
}

/**
 * Splits a word into contiguous runs so matched phonics graphemes can be highlighted inline.
 */
export function buildWordPhonicsHighlightRuns(
  word: string,
  hints: readonly PhonicsHintItem[],
): WordPhonicsHighlightRun[] {
  if (!word) return [];
  if (hints.length === 0) return [{ text: word, hint: null }];

  const sorted = [...hints].sort((a, b) => a.startIndex - b.startIndex);
  const runs: WordPhonicsHighlightRun[] = [];
  let cursor = 0;

  for (const hint of sorted) {
    if (hint.startIndex < cursor || hint.endIndex > word.length) continue;
    if (hint.startIndex > cursor) {
      runs.push({ text: word.slice(cursor, hint.startIndex), hint: null });
    }
    runs.push({ text: word.slice(hint.startIndex, hint.endIndex), hint });
    cursor = hint.endIndex;
  }

  if (cursor < word.length) {
    runs.push({ text: word.slice(cursor), hint: null });
  }

  return runs;
}

export function analyzeWordPhonicsAndSyllables(
  word: string,
  ipa = '',
): WordPhonicsAnalysis {
  const syllables = splitIpaSyllables(ipa, word);
  const spellingChunks = splitEnglishWordSyllables(word, syllables.length || undefined);
  const phonicsHints = detectWordPhonicsHints(word, ipa);
  const highlightRuns = buildWordPhonicsHighlightRuns(word, phonicsHints);
  const primaryIdx = Math.max(
    0,
    syllables.findIndex((s) => s.stress === 'primary'),
  );
  const syllableCount = Math.max(syllables.length, spellingChunks.length, 1);

  const stressDesc =
    syllableCount <= 1
      ? '单音节词（整体重读）'
      : `共 ${syllableCount} 个音节，主重音在第 ${primaryIdx + 1} 音节`;

  return {
    word,
    ipa,
    syllables,
    syllableCount,
    primaryStressIndex: primaryIdx,
    spellingChunks,
    phonicsHints,
    highlightRuns,
    summaryLineZh: stressDesc,
  };
}
