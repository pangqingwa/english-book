import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseZhongkao150Markdown } from './zhongkao150Parser';

const MARKDOWN_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/2027____________150______b3268b13.md',
);

const rawMarkdown = fs.readFileSync(MARKDOWN_PATH, 'utf8');
const dataset = parseZhongkao150Markdown(rawMarkdown);

test('parses all 25 TEST sets and all 150 passages cleanly without duplicate TEST numbers', () => {
  assert.equal(dataset.stats.totalTests, 25);
  assert.equal(dataset.stats.totalPassages, 150);
  assert.equal(dataset.stats.byType.cloze, 25);
  assert.equal(dataset.stats.byType.reading, 75);
  assert.equal(dataset.stats.byType.task_reading, 25);
  assert.equal(dataset.stats.byType.short_fill, 25);

  // Verify sequential TEST 1..25 (confirming TEST 9 OCR typo "## TEST 6" was corrected)
  const testNumbers = dataset.tests.map((t) => t.testNumber);
  assert.deepEqual(
    testNumbers,
    Array.from({ length: 25 }, (_, i) => i + 1),
  );

  // Every TEST has slots A..F
  for (const t of dataset.tests) {
    assert.deepEqual(
      t.passages.map((p) => p.slot),
      ['A', 'B', 'C', 'D', 'E', 'F'],
      `TEST ${t.testNumber} should have slots A-F`,
    );
  }
});

test('attaches TOC Chinese titles and metadata across parts', () => {
  const t1a = dataset.passages.find((p) => p.id === 'zk150-t1-a');
  assert.ok(t1a);
  assert.equal(t1a.topicZh, '75岁老人跳伞庆祝生日');
  assert.equal(t1a.partId, 'basic');
  assert.equal(t1a.wordCount, 234);
  assert.equal(t1a.suggestedMinutes, 7);
  assert.equal(t1a.answerPageRef, 'P193');
  assert.ok(t1a.vocabNotes.length >= 3);

  const t1b = dataset.passages.find((p) => p.id === 'zk150-t1-b');
  assert.ok(t1b);
  assert.equal(t1b.topicZh, '婴儿按摩课程');
  assert.ok(t1b.sentenceNotes.length >= 1);

  const t9a = dataset.passages.find((p) => p.id === 'zk150-t9-a');
  assert.ok(t9a);
  assert.equal(t9a.partId, 'intermediate');
  assert.ok(t9a.paragraphs.join(' ').includes('ENJOY'));
});

test('handles OCR edge cases cleanly (TEST 11 Q, TEST 15 B, TEST 18 C, TEST 24 A, TEST 25 circled)', () => {
  // TEST 11 C (OCR "Q 阅读理解")
  const t11c = dataset.passages.find((p) => p.id === 'zk150-t11-c');
  assert.ok(t11c);
  assert.equal(t11c.type, 'reading');
  assert.ok(t11c.questions.length >= 3);

  // TEST 15 B (repeated "**1.** A. ...")
  const t15b = dataset.passages.find((p) => p.id === 'zk150-t15-b');
  assert.ok(t15b);
  assert.equal(t15b.questions.length, 4);
  for (const q of t15b.questions) {
    assert.equal(q.options.length, 4, `TEST 15 B Q${q.number} should have 4 options`);
  }

  // TEST 18 C (missing letter "### 阅读理解")
  const t18c = dataset.passages.find((p) => p.id === 'zk150-t18-c');
  assert.ok(t18c);
  assert.equal(t18c.type, 'reading');
  assert.ok(t18c.questions.length >= 3);

  // TEST 24 A (3-option cloze, 10 blanks, examOrigin)
  const t24a = dataset.passages.find((p) => p.id === 'zk150-t24-a');
  assert.ok(t24a);
  assert.equal(t24a.questions.length, 10);
  assert.equal(t24a.questions[0].options.length, 3);
  assert.ok(t24a.examOrigin?.includes('长沙'));

  // TEST 25 F (circled letters earlier in TEST 25)
  const t25f = dataset.passages.find((p) => p.id === 'zk150-t25-f');
  assert.ok(t25f);
  assert.equal(t25f.type, 'short_fill');
  assert.equal(t25f.questions.length, 10);
});

test('every single passage has non-empty content and valid questions/blanks', () => {
  const failures: string[] = [];
  for (const p of dataset.passages) {
    if (p.blocks.length === 0) {
      failures.push(`${p.id}: empty blocks`);
    }
    if (p.questions.length === 0) {
      failures.push(`${p.id}: 0 questions`);
    }
    if (p.type === 'cloze') {
      if (p.questions.length < 10) {
        failures.push(`${p.id}: cloze has only ${p.questions.length} blanks`);
      }
      for (const q of p.questions) {
        if (q.options.length < 3) {
          failures.push(`${p.id} Q${q.number}: cloze has only ${q.options.length} options`);
        }
      }
    }
    if (p.type === 'reading') {
      for (const q of p.questions) {
        if (q.options.length < 3) {
          failures.push(`${p.id} Q${q.number}: reading has only ${q.options.length} options`);
        }
      }
    }
    if (p.type === 'short_fill' && p.questions.length < 8) {
      failures.push(`${p.id}: short_fill has only ${p.questions.length} blanks`);
    }
  }
  assert.deepEqual(failures, []);
});
