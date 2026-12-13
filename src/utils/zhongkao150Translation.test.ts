import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseZhongkao150Markdown } from './zhongkao150Parser.ts';
import {
  alignParagraphTranslations,
  extractPassageParagraphTexts,
  formatTranslationToggleLabel,
  hasSavedPassageTranslation,
  hydrateAllCachedPassageTranslationsAsync,
  isValidTranslationList,
  loadAllCachedPassageTranslationsSync,
  loadCachedPassageTranslation,
  saveCachedPassageTranslation,
  saveCachedPassageTranslationAsync,
  type StorageLike,
} from './zhongkao150Translation.ts';

const QUESTIONS_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/2027____________150______b3268b13.md',
);

function createMockStorage(maxBytes?: number): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      if (typeof maxBytes === 'number' && value.length > maxBytes) {
        throw new Error('QuotaExceededError');
      }
      map.set(key, value);
    },
  };
}

describe('zhongkao150Translation helpers', () => {
  const dataset = parseZhongkao150Markdown(fs.readFileSync(QUESTIONS_PATH, 'utf8'));

  it('extracts ordered non-empty paragraph texts for every passage type', () => {
    const cloze = dataset.passages.find((p) => p.id === 'zk150-t1-a')!;
    const reading = dataset.passages.find((p) => p.id === 'zk150-t1-c')!;
    const taskReading = dataset.passages.find((p) => p.id === 'zk150-t1-e')!;
    const shortFill = dataset.passages.find((p) => p.id === 'zk150-t1-f')!;

    for (const passage of [cloze, reading, taskReading, shortFill]) {
      const paras = extractPassageParagraphTexts(passage);
      assert.ok(paras.length >= 1, `Expected paragraphs for ${passage.id}`);
      assert.ok(paras.every((t) => t.length > 0));
    }
  });

  it('aligns raw translations to exact paragraph count cleanly', () => {
    const paras = ['Para 1.', 'Para 2.', 'Para 3.'];
    assert.deepEqual(alignParagraphTranslations(paras, ['第一段。', ' 第二段。 ']), [
      '第一段。',
      '第二段。',
      '',
    ]);
    assert.deepEqual(
      alignParagraphTranslations(paras, ['第一段。', '第二段。', '第三段。', '多余段']),
      ['第一段。', '第二段。', '第三段。'],
    );
  });

  it('formats toggle button labels consistently for hidden, shown, and loading states', () => {
    assert.equal(formatTranslationToggleLabel(false, false), '查看参考译文');
    assert.equal(formatTranslationToggleLabel(true, false), '隐藏参考译文');
    assert.equal(formatTranslationToggleLabel(false, true), '正在生成译文...');
    assert.equal(formatTranslationToggleLabel(true, true), '正在生成译文...');
  });

  it('persists and hydrates translations across all 150 passages without evicting past 60', async () => {
    const storage = createMockStorage();

    for (let i = 1; i <= 150; i++) {
      const id = `zk150-p-${i}`;
      await saveCachedPassageTranslationAsync(id, [`第 ${i} 篇第一段译文`, `第 ${i} 篇第二段译文`], storage);
    }

    const hydratedSync = loadAllCachedPassageTranslationsSync(storage);
    const hydratedAsync = await hydrateAllCachedPassageTranslationsAsync(storage);

    assert.equal(Object.keys(hydratedSync).length, 150);
    assert.equal(Object.keys(hydratedAsync).length, 150);
    assert.deepEqual(loadCachedPassageTranslation('zk150-p-1', 2, storage), [
      '第 1 篇第一段译文',
      '第 1 篇第二段译文',
    ]);
    assert.deepEqual(loadCachedPassageTranslation('zk150-p-150', 2, storage), [
      '第 150 篇第一段译文',
      '第 150 篇第二段译文',
    ]);
  });

  it('validates paragraph counts, empty arrays, and handles quota overflow gracefully', () => {
    assert.equal(isValidTranslationList(['第一段'], 1), true);
    assert.equal(isValidTranslationList(['第一段'], 2), false);
    assert.equal(isValidTranslationList(['   ', ''], 2), false);
    assert.equal(hasSavedPassageTranslation(['第一段']), true);
    assert.equal(hasSavedPassageTranslation([]), false);

    const tightStorage = createMockStorage(350);
    for (let i = 1; i <= 10; i++) {
      saveCachedPassageTranslation(`zk150-q-${i}`, [`第${i}篇完整中文译文内容测试`], tightStorage);
    }

    const latest = loadCachedPassageTranslation('zk150-q-10', 1, tightStorage);
    assert.deepEqual(latest, ['第10篇完整中文译文内容测试']);
  });
});
