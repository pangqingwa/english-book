import type { CurriculumUnit, SpeakingScenario, TextbookVolume } from '../types/learning';

/**
 * Extracts authentic textbook unit conversations (Section A dialogues & key listening scripts)
 * into interactive role-play SpeakingScenario cards so students can practice directly from textbooks.
 */
export function extractTextbookSpeakingScenarios(
  units: CurriculumUnit[],
  books: TextbookVolume[],
): SpeakingScenario[] {
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const derived: SpeakingScenario[] = [];

  for (const unit of units) {
    const book = bookMap.get(unit.bookId);
    const shortBook = book?.shortTitle ?? unit.bookId.toUpperCase();

    const candidateBlocks = [
      ...(unit.sectionA.dialogues ?? []),
      ...(unit.listeningScripts ?? []).slice(0, 1),
    ];

    // Pick the richest multi-speaker conversation block per unit (at least 4 lines)
    const bestBlock = candidateBlocks.find((block) => {
      if (!block.lines || block.lines.length < 4) return false;
      const speakers = new Set(
        block.lines
          .map((l) => l.speaker.trim())
          .filter((sp) => sp.length > 0 && sp.toLowerCase() !== 'narrator'),
      );
      return speakers.size >= 2;
    });

    if (!bestBlock) continue;

    // Assign alternating A/B roles consistently by speaker name
    const speakerRoleMap = new Map<string, 'A' | 'B'>();
    let nextRole: 'A' | 'B' = 'A';

    const dialogueLines = bestBlock.lines
      .filter((l) => l.text.trim().length > 0)
      .slice(0, 10)
      .map((line) => {
        const speakerName = line.speaker.trim() || (nextRole === 'A' ? 'Speaker A' : 'Speaker B');
        let role = speakerRoleMap.get(speakerName);
        if (!role) {
          role = nextRole;
          speakerRoleMap.set(speakerName, role);
          nextRole = nextRole === 'A' ? 'B' : 'A';
        }
        return {
          role,
          name: speakerName,
          en: line.text.trim(),
          zh: `教材原句（${shortBook} ${unit.unitNumber} · ${bestBlock.label}）`,
        };
      });

    if (dialogueLines.length < 4) continue;

    const usefulExpressions = (unit.sectionB.keySentences ?? [])
      .slice(0, 4)
      .map((sent) => ({
        en: sent,
        zh: `${unit.themeZh}核心表达`,
      }));

    if (usefulExpressions.length < 2) {
      dialogueLines.slice(0, 3).forEach((l) => {
        usefulExpressions.push({
          en: l.en,
          zh: `${shortBook} ${unit.unitNumber} 课文实用句型`,
        });
      });
    }

    derived.push({
      id: `tb-spk-${unit.id}`,
      title: `${shortBook} ${unit.unitNumber} · ${unit.themeZh}`,
      titleEn: `${unit.title} (${bestBlock.label})`,
      bookId: unit.bookId,
      unitId: unit.id,
      descriptionZh: `同步自《${book?.title ?? shortBook}》${unit.unitNumber}「${unit.title}」课文对话，支持切换 A/B 角色进行跟读与情景演练。`,
      usefulExpressions: usefulExpressions.slice(0, 4),
      dialogue: dialogueLines,
      keyWords: (unit.sectionB.vocabularyFocus ?? []).slice(0, 5),
      source: '教材原文',
    });
  }

  return derived;
}
