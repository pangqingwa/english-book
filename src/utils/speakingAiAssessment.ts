import type {
  CurriculumUnit,
  SpeechAiCorrectionReport,
  SpeechPracticeScope,
  SpeechSentenceDiagnostic,
  SpeechWordCorrection,
  TextbookVolume,
} from '../types/learning';

export interface SpeechPracticeMaterial {
  id: string;
  scope: SpeechPracticeScope;
  title: string;
  textEn: string;
  textZh: string;
  focusHintZh: string;
  source: string;
  sentenceCount: number;
}

export const CURATED_SENTENCE_PRACTICES: SpeechPracticeMaterial[] = [
  {
    id: 'sent-nice-to-meet',
    scope: 'sentence',
    title: '自我介绍与礼貌寒暄',
    textEn: 'Nice to meet you! My name is Li Ming and I am in Class Two.',
    textZh: '很高兴认识你！我叫李明，在二班。',
    focusHintZh: '注意 Nice to 中的清辅音连读，以及 Class Two 的长元音 /ɑː/。',
    source: '中考口语基础句',
    sentenceCount: 2,
  },
  {
    id: 'sent-think-useful',
    scope: 'sentence',
    title: '咬舌音 /θ/ 与元音饱满度',
    textEn: 'I think English is really useful and interesting for everyone.',
    textZh: '我认为英语对每个人来说既实用又有趣。',
    focusHintZh: '重点攻克 think 中的清齿擦音 /θ/，避免误读成 /s/；interesting 读三音节 /ˈɪntrəstɪŋ/。',
    source: '高频易错音专项',
    sentenceCount: 1,
  },
  {
    id: 'sent-library-linking',
    scope: 'sentence',
    title: '意群停顿与辅元连读',
    textEn: 'The library is across from the dining hall on the left.',
    textZh: '图书馆就在左边餐厅的对面。',
    focusHintZh: '注意 library is across 的连续辅元连读，在 dining hall 后略作意群停顿。',
    source: '语流连读专项',
    sentenceCount: 1,
  },
  {
    id: 'sent-tea-or-coffee',
    scope: 'sentence',
    title: '选择疑问句前升后降语调',
    textEn: 'Would you like to drink tea or coffee after dinner?',
    textZh: '晚饭后你想喝茶还是喝咖啡？',
    focusHintZh: '注意 Would you 的同化音 /wʊdʒu/，以及 tea ↗（升调）or coffee ↘（降调）。',
    source: '语调曲线专项',
    sentenceCount: 1,
  },
  {
    id: 'sent-past-ed-ending',
    scope: 'sentence',
    title: '过去式 -ed 词尾清浊收音',
    textEn: 'Yesterday we visited the science museum and watched an amazing film.',
    textZh: '昨天我们参观了科学博物馆，并看了一部精彩的电影。',
    focusHintZh: 'visited 词尾读 /ɪd/，watched 词尾读清辅音 /t/，注意不要漏读或乱加重音。',
    source: '动词时态词尾专项',
    sentenceCount: 1,
  },
  {
    id: 'sent-zhongkao-plan',
    scope: 'sentence',
    title: '中考口语表达：高效复习计划',
    textEn: 'If we practice speaking for fifteen minutes every day, our pronunciation will improve quickly.',
    textZh: '如果我们每天坚持口语练习十五分钟，发音就会很快进步。',
    focusHintZh: '长难句注意从句结尾 minutes 处做意群小停顿，实词 practice、improve 适度重读。',
    source: '中考情景问答高频句',
    sentenceCount: 1,
  },
];

export const CURATED_PARAGRAPH_PRACTICES: SpeechPracticeMaterial[] = [
  {
    id: 'para-reading-habit',
    scope: 'paragraph',
    title: '中考朗读段落 1 · 每日阅读习惯',
    textEn:
      'Reading English aloud every morning helps us build confidence. When we read a short story, we should pay attention to word stress and sentence rhythm. Even ten minutes of practice a day can make a big difference in our speaking.',
    textZh:
      '每天早晨大声朗读英语有助于建立自信。朗读短文时，我们应当关注单词重音和句子节奏。哪怕每天只练习十分钟，也能让我们的口语水平产生很大提升。',
    focusHintZh: '段落朗读重点：注意 aloud/build 尾辅音清晰收音，在逗号和句号处保持 0.4–0.6 秒自然换气停顿。',
    source: '中考人机对话模考段',
    sentenceCount: 3,
  },
  {
    id: 'para-green-school',
    scope: 'paragraph',
    title: '中考朗读段落 2 · 绿色环保校园',
    textEn:
      'Our school is trying to become a greener place for everyone. Students turn off the lights when they leave the classroom, and many of us ride bikes instead of taking cars. Small actions in daily life can protect our earth together.',
    textZh:
      '我们学校正努力为每个人打造更加环保的校园。同学们离开教室时会随手关灯，许多同学也选择骑自行车而不是坐汽车。日常生活中的点滴行动能共同守护我们的地球。',
    focusHintZh: '注意 turn off、many of us、instead of 的自然连读，以及 protect、earth 中的 /r/ 与 /θ/ 音位准确度。',
    source: '中考热点话题短文',
    sentenceCount: 3,
  },
  {
    id: 'para-weekend-volunteering',
    scope: 'paragraph',
    title: '中考朗读段落 3 · 周末志愿服务',
    textEn:
      'Last Saturday morning, my classmates and I volunteered at the city library. We helped organize hundreds of books and guided young children to the reading corner. Although we felt a little tired, seeing their happy smiles made us proud.',
    textZh:
      '上周六上午，我和同学们去市图书馆做志愿服务。我们帮忙整理了数百本图书，还引导小朋友前往阅读角。虽然有点累，但看到他们开心的笑容让我们倍感自豪。',
    focusHintZh: '记叙文过去式段落：关注 volunteered、helped、guided 的不同 -ed 尾音，以及转折连词 Although 后的语调起伏。',
    source: '中考书面/口头转述范段',
    sentenceCount: 3,
  },
  {
    id: 'para-traditional-festival',
    scope: 'paragraph',
    title: '中考朗读段落 4 · 传统文化分享',
    textEn:
      'The Mid-Autumn Festival is one of the most important traditional festivals in China. Families usually get together to enjoy a big dinner and admire the bright full moon at night. Sharing mooncakes brings warmth, joy, and best wishes to people we love.',
    textZh:
      '中秋节是中国最重要的传统节日之一。家人们通常会团聚在一起共享丰盛晚餐，并在夜晚赏明亮的满月。分享月饼为我们挚爱的人带来温暖、喜悦与美好祝愿。',
    focusHintZh: '多音节文化词汇：重点准确读出 traditional、important、together 的重音位置，并列名词 warmth, joy, and best wishes 读出前升后降节奏。',
    source: '中国文化对外表达专练',
    sentenceCount: 3,
  },
];

export function splitEnglishSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const matches = normalized.match(/[^.!?]+(?:[.!?]+|$)/g);
  if (!matches) return [normalized];
  return matches.map((s) => s.trim()).filter(Boolean);
}

/**
 * Extracts textbook Section B multi-sentence reading paragraphs into paragraph speaking drills
 * so students can practice authentic unit texts with AI speech correction.
 */
export function extractSpeakingParagraphMaterials(
  units: CurriculumUnit[],
  books: TextbookVolume[],
): SpeechPracticeMaterial[] {
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const items: SpeechPracticeMaterial[] = [];

  for (const unit of units) {
    const reading = unit.sectionB.readingText;
    if (!reading || !Array.isArray(reading.paragraphs) || reading.paragraphs.length === 0) continue;

    // Pick a clean paragraph of moderate speaking length (20 to 95 words)
    const candidate = reading.paragraphs.find((p) => {
      const words = p.trim().split(/\s+/).filter(Boolean);
      return words.length >= 18 && words.length <= 95;
    });
    if (!candidate) continue;

    const cleanText = candidate.replace(/\s+/g, ' ').trim();
    const bookTitle = bookMap.get(unit.bookId)?.shortTitle ?? unit.bookId.toUpperCase();
    const sents = splitEnglishSentences(cleanText);
    if (sents.length < 2) continue;

    items.push({
      id: `tb-para-${unit.id}`,
      scope: 'paragraph',
      title: `${bookTitle} ${unit.unitNumber} · ${reading.title}`,
      textEn: cleanText,
      textZh: `选自教材《${bookTitle}》${unit.unitNumber}「${unit.title}」阅读原段，共 ${sents.length} 句。`,
      focusHintZh: `结合单元主题「${unit.themeZh}」，注意长句意群停顿与核心词汇重读。`,
      source: '教材原文段落',
      sentenceCount: sents.length,
    });

    if (items.length >= 12) break;
  }

  return items;
}

export function formatAudioRecordingClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeSpeechScoreGradeLabel(score: number): string {
  if (score >= 90) return '优秀 (A)';
  if (score >= 75) return '良好 (B)';
  if (score >= 60) return '合格 (C)';
  return '需加强 (D)';
}

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
}

function tokenizeWordsPreserveDisplay(text: string): { display: string; norm: string }[] {
  return text
    .trim()
    .split(/\s+/)
    .map((raw) => ({
      display: raw.replace(/^["'“‘(\[]+|["'”’.,!?;:)\]]+$/g, '') || raw,
      norm: normalizeToken(raw),
    }))
    .filter((item) => item.norm.length > 0);
}

function charLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - charLevenshtein(a, b) / maxLen;
}

export interface AlignedTokenPair {
  targetDisplay: string;
  targetNorm: string;
  spokenDisplay: string;
  spokenNorm: string;
  status: 'correct' | 'mispronounced' | 'omitted' | 'extra';
  similarity: number;
}

/**
 * Needleman-Wunsch sequence alignment between target words and spoken words
 * so omitted or extra words do not cascade into false mismatches across sentences/paragraphs.
 */
export function alignSpeechTokens(targetText: string, spokenText: string): AlignedTokenPair[] {
  const targets = tokenizeWordsPreserveDisplay(targetText);
  const spokens = tokenizeWordsPreserveDisplay(spokenText);

  const m = targets.length;
  const n = spokens.length;

  if (m === 0 && n === 0) return [];
  if (n === 0) {
    return targets.map((t) => ({
      targetDisplay: t.display,
      targetNorm: t.norm,
      spokenDisplay: '',
      spokenNorm: '',
      status: 'omitted',
      similarity: 0,
    }));
  }
  if (m === 0) {
    return spokens.map((s) => ({
      targetDisplay: '',
      targetNorm: '',
      spokenDisplay: s.display,
      spokenNorm: s.norm,
      status: 'extra',
      similarity: 0,
    }));
  }

  const gapPenalty = -1.1;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  const back: ('diag' | 'up' | 'left')[][] = Array.from({ length: m + 1 }, () =>
    new Array<'diag' | 'up' | 'left'>(n + 1).fill('diag'),
  );

  for (let i = 1; i <= m; i++) {
    dp[i][0] = i * gapPenalty;
    back[i][0] = 'up';
  }
  for (let j = 1; j <= n; j++) {
    dp[0][j] = j * gapPenalty;
    back[0][j] = 'left';
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const sim = tokenSimilarity(targets[i - 1].norm, spokens[j - 1].norm);
      const subScore = sim === 1 ? 2.2 : sim >= 0.55 ? 0.9 * sim : -1.0;
      const diagVal = dp[i - 1][j - 1] + subScore;
      const upVal = dp[i - 1][j] + gapPenalty;
      const leftVal = dp[i][j - 1] + gapPenalty;

      if (diagVal >= upVal && diagVal >= leftVal) {
        dp[i][j] = diagVal;
        back[i][j] = 'diag';
      } else if (upVal >= leftVal) {
        dp[i][j] = upVal;
        back[i][j] = 'up';
      } else {
        dp[i][j] = leftVal;
        back[i][j] = 'left';
      }
    }
  }

  const aligned: AlignedTokenPair[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    const dir = i > 0 && j > 0 ? back[i][j] : i > 0 ? 'up' : 'left';
    if (dir === 'diag') {
      const t = targets[i - 1];
      const s = spokens[j - 1];
      const sim = tokenSimilarity(t.norm, s.norm);
      aligned.push({
        targetDisplay: t.display,
        targetNorm: t.norm,
        spokenDisplay: s.display,
        spokenNorm: s.norm,
        status: sim === 1 ? 'correct' : 'mispronounced',
        similarity: sim,
      });
      i -= 1;
      j -= 1;
    } else if (dir === 'up') {
      const t = targets[i - 1];
      aligned.push({
        targetDisplay: t.display,
        targetNorm: t.norm,
        spokenDisplay: '',
        spokenNorm: '',
        status: 'omitted',
        similarity: 0,
      });
      i -= 1;
    } else {
      const s = spokens[j - 1];
      aligned.push({
        targetDisplay: '',
        targetNorm: '',
        spokenDisplay: s.display,
        spokenNorm: s.norm,
        status: 'extra',
        similarity: 0,
      });
      j -= 1;
    }
  }

  return aligned.reverse();
}

function diagnoseWordIssue(pair: AlignedTokenPair): { issueZh: string; tipZh: string } {
  if (pair.status === 'correct') {
    return {
      issueZh: '发音准确',
      tipZh: '读音清晰，继续保持。',
    };
  }
  if (pair.status === 'omitted') {
    return {
      issueZh: `漏读词汇 “${pair.targetDisplay}”`,
      tipZh: `朗读时容易吞音或跳过 “${pair.targetDisplay}”，建议放慢语速补全该词音节。`,
    };
  }
  if (pair.status === 'extra') {
    return {
      issueZh: `多读/插音 “${pair.spokenDisplay}”`,
      tipZh: `识别到多余词汇 “${pair.spokenDisplay}”，注意控制句内口语停顿与重复。`,
    };
  }
  return {
    issueZh: `发音偏差：识别为 “${pair.spokenDisplay}”（目标 “${pair.targetDisplay}”）`,
    tipZh: `注意 “${pair.targetDisplay}” 的元音饱满度与词尾辅音收音，对照示范音慢速跟读两遍。`,
  };
}

/**
 * Computes a complete deterministic sentence/paragraph pronunciation & error-correction report
 * using token sequence alignment and sentence-by-sentence diagnostics.
 */
export function buildLocalSpeechCorrectionReport(options: {
  targetText: string;
  spokenText: string;
  scope?: SpeechPracticeScope;
  recognitionSource?: string;
  providerLabel?: string;
}): SpeechAiCorrectionReport {
  const targetSentences = splitEnglishSentences(options.targetText);
  const scope: SpeechPracticeScope =
    options.scope ?? (targetSentences.length > 1 ? 'paragraph' : 'sentence');
  const recognitionSource = options.recognitionSource ?? '即时语音比对引擎';
  const providerLabel = options.providerLabel ?? '即时声学词序对齐评测';

  const aligned = alignSpeechTokens(options.targetText, options.spokenText);
  const targetAligned = aligned.filter((p) => p.status !== 'extra');
  const totalTarget = Math.max(1, targetAligned.length);
  const exactCount = targetAligned.filter((p) => p.status === 'correct').length;
  const misCount = targetAligned.filter((p) => p.status === 'mispronounced').length;
  const omittedCount = targetAligned.filter((p) => p.status === 'omitted').length;
  const extraCount = aligned.filter((p) => p.status === 'extra').length;

  const similaritySum = targetAligned.reduce(
    (sum, p) => sum + (p.status === 'correct' ? 1 : p.status === 'mispronounced' ? p.similarity * 0.72 : 0),
    0,
  );
  const hasSpoken = tokenizeWordsPreserveDisplay(options.spokenText).length > 0;

  const accuracy = hasSpoken
    ? Math.max(0, Math.min(100, Math.round((similaritySum / totalTarget) * 100)))
    : 0;
  const integrity = hasSpoken
    ? Math.max(
        0,
        Math.min(100, Math.round(((totalTarget - omittedCount) / totalTarget) * 100 - Math.min(15, extraCount * 4))),
      )
    : 0;
  const fluency = hasSpoken
    ? Math.max(
        0,
        Math.min(100, Math.round(accuracy * 0.55 + integrity * 0.45 - Math.min(14, extraCount * 5))),
      )
    : 0;
  const intonation = hasSpoken
    ? Math.max(0, Math.min(100, Math.round(accuracy * 0.65 + integrity * 0.35)))
    : 0;

  const overallScore = hasSpoken
    ? Math.max(
        0,
        Math.min(100, Math.round(accuracy * 0.42 + integrity * 0.25 + fluency * 0.2 + intonation * 0.13)),
      )
    : 0;

  const wordCorrections: SpeechWordCorrection[] = aligned.map((pair) => {
    const diag = diagnoseWordIssue(pair);
    return {
      targetWord: pair.targetDisplay || '-',
      spokenWord: pair.spokenDisplay || '(漏读)',
      status: pair.status,
      issueZh: diag.issueZh,
      tipZh: diag.tipZh,
    };
  });

  // Slice target aligned items back into per-sentence diagnostics
  const sentenceFeedback: SpeechSentenceDiagnostic[] = [];
  let cursor = 0;
  for (const sent of targetSentences) {
    const sentTokenCount = tokenizeWordsPreserveDisplay(sent).length;
    const slice = targetAligned.slice(cursor, cursor + sentTokenCount);
    cursor += sentTokenCount;

    const denom = Math.max(1, slice.length);
    const sentSim = slice.reduce(
      (s, p) => s + (p.status === 'correct' ? 1 : p.status === 'mispronounced' ? p.similarity * 0.72 : 0),
      0,
    );
    const sentScore = hasSpoken ? Math.max(0, Math.min(100, Math.round((sentSim / denom) * 100))) : 0;
    const issues = slice
      .filter((p) => p.status !== 'correct')
      .slice(0, 3)
      .map((p) => (p.status === 'omitted' ? `漏读 ${p.targetDisplay}` : `${p.targetDisplay}→${p.spokenDisplay}`));

    sentenceFeedback.push({
      sentenceEn: sent,
      score: sentScore,
      status: sentScore >= 85 ? 'good' : sentScore >= 65 ? 'fair' : 'needs_work',
      correctionZh:
        issues.length === 0
          ? '本句词汇识别完整准确，重音与句末收尾自然。'
          : `本句需重点纠正：${issues.join('、')}。`,
    });
  }

  const actionableTips: string[] = [];
  const misWords = targetAligned.filter((p) => p.status === 'mispronounced').map((p) => p.targetDisplay);
  const omitWords = targetAligned.filter((p) => p.status === 'omitted').map((p) => p.targetDisplay);

  if (misWords.length > 0) {
    actionableTips.push(`纠音重点词：${misWords.slice(0, 5).join(', ')} — 注意音节重读与元音/辅音清晰发音。`);
  }
  if (omitWords.length > 0) {
    actionableTips.push(`漏读提醒：${omitWords.slice(0, 5).join(', ')} — 建议慢速跟读 0.7x 补全弱读词或词尾。`);
  }
  if (extraCount > 0) {
    actionableTips.push(`检测到 ${extraCount} 处多余停顿插词，朗读段落时注意提前浏览意群，避免重复卡顿。`);
  }
  if (actionableTips.length === 0 && hasSpoken) {
    actionableTips.push('词汇准确度极高！可点击右上角“AI 智能语音识别纠错与打分”获取深度音素、连读与语调点评。');
  }

  const summaryZh = !hasSpoken
    ? '暂未检测到朗读文本，请录音识别或输入朗读结果后再评分。'
    : overallScore >= 90
      ? `整体表现优秀！共匹配 ${exactCount}/${totalTarget} 个单词，吐字清晰且段落连贯性强。`
      : overallScore >= 75
        ? `整体较流畅（匹配 ${exactCount}/${totalTarget} 词），存在 ${misCount} 处偏差与 ${omittedCount} 处漏读，按下方标黄/标红词纠正后即可冲刺 90+。`
        : `识别匹配 ${exactCount}/${totalTarget} 词，建议先用慢速示范分句跟读，重点纠正标红漏读与偏差词汇。`;

  return {
    mode: scope,
    recognizedText: options.spokenText.trim(),
    recognitionSource,
    overallScore,
    gradeLevel: computeSpeechScoreGradeLabel(overallScore),
    dimensions: {
      accuracy,
      fluency,
      integrity,
      intonation,
    },
    wordCorrections,
    sentenceFeedback,
    fluencyNoteZh:
      fluency >= 85
        ? '句间衔接平稳顺畅，无明显卡顿或重复插音。'
        : '部分短语之间略显断续，建议按意群切分后一口气连读。',
    intonationNoteZh:
      scope === 'paragraph'
        ? '段落朗读注意陈述句句尾自然降调、并列项前升后降，突出主干实词重音。'
        : '注意实词重读与功能词弱读对比，疑问句与陈述句尾音区分清晰。',
    summaryZh,
    actionableTips,
    providerLabel,
  };
}

function clampPct(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Merges and validates structured AI evaluation JSON against deterministic alignment bounds
 * so partial or out-of-range fields from LLM responses never break the scoring UI.
 */
export function normalizeAiSpeechAssessmentResponse(options: {
  raw: Record<string, unknown>;
  targetText: string;
  recognizedText: string;
  scope: SpeechPracticeScope;
  providerLabel: string;
  recognitionSource: string;
}): SpeechAiCorrectionReport {
  const baseline = buildLocalSpeechCorrectionReport({
    targetText: options.targetText,
    spokenText: options.recognizedText,
    scope: options.scope,
    recognitionSource: options.recognitionSource,
    providerLabel: options.providerLabel,
  });

  const rawDims = (options.raw.dimensions ?? {}) as Record<string, unknown>;
  const accuracy = clampPct(rawDims.accuracy, baseline.dimensions.accuracy);
  const fluency = clampPct(rawDims.fluency, baseline.dimensions.fluency);
  const integrity = clampPct(rawDims.integrity, baseline.dimensions.integrity);
  const intonation = clampPct(rawDims.intonation, baseline.dimensions.intonation);

  const computedFallbackOverall = Math.round(
    accuracy * 0.42 + integrity * 0.25 + fluency * 0.2 + intonation * 0.13,
  );
  const overallScore = clampPct(options.raw.overallScore, computedFallbackOverall);

  const rawWordFixes = Array.isArray(options.raw.wordCorrections)
    ? (options.raw.wordCorrections as Record<string, unknown>[])
    : [];

  // Enrich deterministic word corrections with AI IPA & Chinese phonetic tips when matched
  const aiTipMap = new Map<string, { ipa?: string; issueZh?: string; tipZh?: string; status?: string }>();
  for (const item of rawWordFixes) {
    const key = normalizeToken(String(item.targetWord ?? ''));
    if (!key) continue;
    aiTipMap.set(key, {
      ipa: typeof item.ipa === 'string' && item.ipa.trim() ? item.ipa.trim() : undefined,
      issueZh: typeof item.issueZh === 'string' && item.issueZh.trim() ? item.issueZh.trim() : undefined,
      tipZh: typeof item.tipZh === 'string' && item.tipZh.trim() ? item.tipZh.trim() : undefined,
      status: typeof item.status === 'string' ? item.status : undefined,
    });
  }

  const wordCorrections: SpeechWordCorrection[] = baseline.wordCorrections.map((wc) => {
    const key = normalizeToken(wc.targetWord);
    const aiMatch = key ? aiTipMap.get(key) : undefined;
    if (!aiMatch) return wc;
    return {
      ...wc,
      ipa: aiMatch.ipa ?? wc.ipa,
      issueZh: wc.status !== 'correct' && aiMatch.issueZh ? aiMatch.issueZh : wc.issueZh,
      tipZh: aiMatch.tipZh ?? wc.tipZh,
    };
  });

  const rawSentList = Array.isArray(options.raw.sentenceFeedback)
    ? (options.raw.sentenceFeedback as Record<string, unknown>[])
    : [];

  const sentenceFeedback: SpeechSentenceDiagnostic[] = baseline.sentenceFeedback.map((sf, idx) => {
    const aiSent = rawSentList[idx];
    if (!aiSent) return sf;
    const score = clampPct(aiSent.score, sf.score);
    const correctionZh =
      typeof aiSent.correctionZh === 'string' && aiSent.correctionZh.trim()
        ? aiSent.correctionZh.trim()
        : sf.correctionZh;
    return {
      sentenceEn: sf.sentenceEn,
      score,
      status: score >= 85 ? 'good' : score >= 65 ? 'fair' : 'needs_work',
      correctionZh,
    };
  });

  const actionableTips = Array.isArray(options.raw.actionableTips)
    ? options.raw.actionableTips
        .map((t) => String(t ?? '').trim())
        .filter(Boolean)
        .slice(0, 5)
    : baseline.actionableTips;

  return {
    mode: options.scope,
    recognizedText: options.recognizedText.trim(),
    recognitionSource: options.recognitionSource,
    overallScore,
    gradeLevel:
      typeof options.raw.gradeLevel === 'string' && options.raw.gradeLevel.trim()
        ? options.raw.gradeLevel.trim()
        : computeSpeechScoreGradeLabel(overallScore),
    dimensions: {
      accuracy,
      fluency,
      integrity,
      intonation,
    },
    wordCorrections,
    sentenceFeedback,
    fluencyNoteZh:
      typeof options.raw.fluencyNoteZh === 'string' && options.raw.fluencyNoteZh.trim()
        ? options.raw.fluencyNoteZh.trim()
        : baseline.fluencyNoteZh,
    intonationNoteZh:
      typeof options.raw.intonationNoteZh === 'string' && options.raw.intonationNoteZh.trim()
        ? options.raw.intonationNoteZh.trim()
        : baseline.intonationNoteZh,
    summaryZh:
      typeof options.raw.summaryZh === 'string' && options.raw.summaryZh.trim()
        ? options.raw.summaryZh.trim()
        : baseline.summaryZh,
    actionableTips: actionableTips.length > 0 ? actionableTips : baseline.actionableTips,
    providerLabel: options.providerLabel,
  };
}
