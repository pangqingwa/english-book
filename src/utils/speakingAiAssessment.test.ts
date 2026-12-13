import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignSpeechTokens,
  buildLocalSpeechCorrectionReport,
  CURATED_PARAGRAPH_PRACTICES,
  CURATED_SENTENCE_PRACTICES,
  extractSpeakingParagraphMaterials,
  formatAudioRecordingClock,
  normalizeAiSpeechAssessmentResponse,
  splitEnglishSentences,
} from './speakingAiAssessment';
import { getBaseBundle } from './curriculumData';

test('curated sentences and paragraphs cover multi-sentence paragraph drills plus textbook extracts', () => {
  assert.ok(CURATED_SENTENCE_PRACTICES.length >= 5);
  assert.ok(CURATED_PARAGRAPH_PRACTICES.length >= 3);
  for (const p of CURATED_PARAGRAPH_PRACTICES) {
    assert.equal(p.scope, 'paragraph');
    assert.ok(splitEnglishSentences(p.textEn).length >= 3);
  }

  const bundle = getBaseBundle();
  const textbookParas = extractSpeakingParagraphMaterials(bundle.units, bundle.books);
  assert.ok(textbookParas.length > 0);
  assert.equal(textbookParas[0].scope, 'paragraph');
  assert.ok(textbookParas[0].sentenceCount >= 2);
});

test('alignSpeechTokens handles omissions and mispronunciations without cascading false mismatches', () => {
  const target = 'Reading English aloud every morning helps us build confidence.';
  const spoken = 'Reading English every morning help us build confident';
  const aligned = alignSpeechTokens(target, spoken);

  const aloudEntry = aligned.find((a) => a.targetNorm === 'aloud');
  assert.equal(aloudEntry?.status, 'omitted');

  const helpsEntry = aligned.find((a) => a.targetNorm === 'helps');
  assert.equal(helpsEntry?.status, 'mispronounced');
  assert.equal(helpsEntry?.spokenNorm, 'help');

  // Subsequent tokens after the omission must still re-align as 'correct'
  const everyEntry = aligned.find((a) => a.targetNorm === 'every');
  const buildEntry = aligned.find((a) => a.targetNorm === 'build');
  assert.equal(everyEntry?.status, 'correct');
  assert.equal(buildEntry?.status, 'correct');
});

test('buildLocalSpeechCorrectionReport computes 100-point dimensions and per-sentence paragraph feedback', () => {
  const paragraph =
    'Reading English aloud every morning helps us build confidence. Even ten minutes a day makes a big difference.';
  const perfect = buildLocalSpeechCorrectionReport({
    targetText: paragraph,
    spokenText: paragraph,
    scope: 'paragraph',
  });
  assert.equal(perfect.overallScore, 100);
  assert.equal(perfect.gradeLevel, '优秀 (A)');
  assert.equal(perfect.sentenceFeedback.length, 2);
  assert.equal(perfect.sentenceFeedback[0].score, 100);
  assert.equal(perfect.sentenceFeedback[1].score, 100);

  const partial = buildLocalSpeechCorrectionReport({
    targetText: paragraph,
    spokenText: 'Reading English every morning help us build confidence.',
    scope: 'paragraph',
  });
  assert.ok(partial.overallScore < 80 && partial.overallScore > 20);
  assert.ok(partial.dimensions.integrity < 100);
  assert.ok(partial.sentenceFeedback[0].score >= 70);
  assert.equal(partial.sentenceFeedback[1].score, 0);
  assert.ok(partial.actionableTips.length >= 1);
});

test('normalizeAiSpeechAssessmentResponse clamps out-of-range scores and merges IPA correction tips', () => {
  const normalized = normalizeAiSpeechAssessmentResponse({
    raw: {
      overallScore: 112,
      dimensions: { accuracy: 91, fluency: -5, integrity: 88, intonation: 84 },
      wordCorrections: [
        {
          targetWord: 'think',
          spokenWord: 'sink',
          status: 'mispronounced',
          ipa: '/θɪŋk/',
          issueZh: '清齿擦音 /θ/ 误发成 /s/',
          tipZh: '舌尖轻触上下齿背送气，切勿发成 /s/。',
        },
      ],
      sentenceFeedback: [
        {
          sentenceEn: 'I think English is useful.',
          score: 86,
          correctionZh: '注意 think 的咬舌音 /θ/。',
        },
      ],
      fluencyNoteZh: '节奏流畅',
      intonationNoteZh: '重音位置恰当',
      summaryZh: '总体表现良好',
      actionableTips: ['单独练习 think /θ/ 与 sink /s/ 对比'],
    },
    targetText: 'I think English is useful.',
    recognizedText: 'I sink English is useful.',
    scope: 'sentence',
    providerLabel: 'Gemini AI 引擎',
    recognitionSource: 'Gemini 3.5 Transcribe 语音识别',
  });

  assert.equal(normalized.overallScore, 100);
  assert.equal(normalized.dimensions.fluency, 0);
  assert.equal(normalized.dimensions.accuracy, 91);
  const thinkFix = normalized.wordCorrections.find((w) => w.targetWord.toLowerCase() === 'think');
  assert.equal(thinkFix?.ipa, '/θɪŋk/');
  assert.equal(thinkFix?.status, 'mispronounced');
  assert.ok(thinkFix?.issueZh.includes('/θ/'));
  assert.equal(normalized.sentenceFeedback[0].score, 86);
  assert.equal(formatAudioRecordingClock(75), '01:15');
});
