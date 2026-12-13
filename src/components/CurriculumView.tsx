import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  Layers,
  Save,
  Volume2,
} from 'lucide-react';
import type {
  BookId,
  CurriculumUnit,
  GrammarPoint,
  NavSectionId,
  QuizQuestion,
  TextbookVolume,
  UnitProgressState,
  UnitStatus,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning';
import { computeBookCompletionStats } from '../utils/curriculumData';
import { speakEnglishText } from '../utils/audioSpeech';
import { UnitQuickDictationCard } from './UnitQuickDictationCard';

interface CurriculumViewProps {
  books: TextbookVolume[];
  units: CurriculumUnit[];
  vocabulary: VocabularyWord[];
  grammar: GrammarPoint[];
  questions: QuizQuestion[];
  selectedBookId: BookId;
  selectedUnitId: string | null;
  unitProgress: Record<string, UnitProgressState>;
  vocabProgress?: Record<string, VocabProgressRecord>;
  ttsRate: number;
  soundEffectsEnabled?: boolean;
  onSelectBook: (bookId: BookId) => void;
  onSelectUnit: (unitId: string | null) => void;
  onUpdateUnitProgress: (unitId: string, patch: Partial<UnitProgressState>) => void;
  onRecordVocabReview?: (wordId: string, isCorrect: boolean) => void;
  onStartUnitQuiz: (unitId: string) => void;
  onNavigateModule: (section: NavSectionId) => void;
}

const STATUS_LABELS: Record<UnitStatus, string> = {
  not_started: '未开始',
  in_progress: '学习中',
  completed: '已完成',
  needs_review: '需要复习',
};

export const CurriculumView: React.FC<CurriculumViewProps> = ({
  books,
  units,
  vocabulary,
  grammar,
  questions,
  selectedBookId,
  selectedUnitId,
  unitProgress,
  vocabProgress = {},
  ttsRate,
  soundEffectsEnabled = true,
  onSelectBook,
  onSelectUnit,
  onUpdateUnitProgress,
  onRecordVocabReview,
  onStartUnitQuiz,
  onNavigateModule,
}) => {
  const activeBook = books.find((b) => b.id === selectedBookId) ?? books[0];
  const bookUnits = units.filter((u) => u.bookId === activeBook.id);
  const starterUnits = bookUnits.filter((u) => u.isStarter);
  const formalUnits = bookUnits.filter((u) => !u.isStarter);

  const activeUnit = selectedUnitId ? units.find((u) => u.id === selectedUnitId) ?? null : null;

  const [noteDraft, setNoteDraft] = useState<string>('');
  const [noteSavedMsg, setNoteSavedMsg] = useState<string>('');
  const [showIrregularVerbs, setShowIrregularVerbs] = useState(false);
  const [verbSearch, setVerbSearch] = useState('');
  const [selectedDramaId, setSelectedDramaId] = useState<string | null>(null);
  const [selectedReadingPlusUnitId, setSelectedReadingPlusUnitId] = useState<string | null>(null);
  const [selectedListeningUnitId, setSelectedListeningUnitId] = useState<string | null>(null);
  const [quickDictationExpanded, setQuickDictationExpanded] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );

  React.useEffect(() => {
    setSelectedDramaId(null);
    setSelectedReadingPlusUnitId(null);
    setSelectedListeningUnitId(null);
  }, [activeBook.id]);

  React.useEffect(() => {
    if (activeUnit) {
      setNoteDraft(unitProgress[activeUnit.id]?.projectNote ?? '');
      setNoteSavedMsg('');
    }
  }, [activeUnit?.id]);

  if (activeUnit) {
    const progress = unitProgress[activeUnit.id] ?? {
      unitId: activeUnit.id,
      status: 'not_started' as UnitStatus,
      completedTasks: [],
      projectNote: '',
      updatedAt: Date.now(),
    };

    const unitWords = vocabulary.filter((w) => w.unitId === activeUnit.id);
    const unitGrammar = grammar.filter((g) => g.unitId === activeUnit.id);
    const unitQuestions = questions.filter((q) => q.unitId === activeUnit.id);

    const toggleTask = (taskKey: string) => {
      const exists = progress.completedTasks.includes(taskKey);
      const nextTasks = exists
        ? progress.completedTasks.filter((t) => t !== taskKey)
        : [...progress.completedTasks, taskKey];
      const nextStatus: UnitStatus =
        nextTasks.length >= 4
          ? 'completed'
          : nextTasks.length > 0 && progress.status === 'not_started'
            ? 'in_progress'
            : progress.status;
      onUpdateUnitProgress(activeUnit.id, {
        completedTasks: nextTasks,
        status: nextStatus,
      });
    };

    const handleSaveProjectNote = () => {
      onUpdateUnitProgress(activeUnit.id, {
        projectNote: noteDraft,
        completedTasks: progress.completedTasks.includes('project')
          ? progress.completedTasks
          : [...progress.completedTasks, 'project'],
        status: progress.status === 'not_started' ? 'in_progress' : progress.status,
      });
      setNoteSavedMsg('项目笔记已保存至本地记录');
    };

    const taskCheckboxes = [
      { key: 'intro', label: '完成单元导入与目标阅读' },
      { key: 'sectionA', label: '完成 Section A 听说与语音训练' },
      { key: 'sectionB', label: '完成 Section B 阅读与语法理解' },
      { key: 'project', label: '完成 Project 实践任务' },
      { key: 'review', label: '完成单元检测' },
    ];

    return (
      <div className="space-y-6 pb-20">
        {/* Top Back + Unit Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onSelectUnit(null)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>返回{activeBook.shortTitle}目录</span>
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                <span>{activeBook.title}</span>
                <span aria-hidden="true">·</span>
                <span>{activeUnit.unitNumber}</span>
                <span aria-hidden="true">·</span>
                <span>p. {activeUnit.sourcePage ?? activeUnit.page}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeUnit.contentStatus === 'pilot_ready'
                    ? '示范单元已上线'
                    : activeUnit.contentStatus === 'imported'
                      ? '教材正文已导入'
                      : '目录结构已就绪（正文待导入）'}
                </span>
                {activeUnit.verificationStatus === '待核对' && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                    待核对
                  </span>
                )}
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900 truncate">
                {activeUnit.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-slate-500">学习状态</span>
            <select
              aria-label="更新单元学习状态"
              value={progress.status}
              onChange={(e) =>
                onUpdateUnitProgress(activeUnit.id, { status: e.target.value as UnitStatus })
              }
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm bg-white text-slate-900"
            >
              {(Object.keys(STATUS_LABELS) as UnitStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Part 1: Unit Introduction */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              第一部分：单元导入
            </h3>
            <span className="text-xs text-slate-500">来源：{activeUnit.source}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3.5">
              <div>
                <div className="text-xs text-slate-500">单元主题</div>
                <div className="text-base font-medium text-slate-900 mt-1">{activeUnit.themeZh}</div>
              </div>
              {activeUnit.bigQuestion && (
                <div>
                  <div className="text-xs text-slate-500">核心探究问题 (Big Question)</div>
                  <div className="text-base font-medium text-blue-700 mt-1 flex items-center gap-2">
                    <span>{activeUnit.bigQuestion}</span>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(activeUnit.bigQuestion!, ttsRate)}
                      aria-label="朗读核心问题"
                      className="p-1 text-slate-500 hover:text-blue-600 rounded"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
              <div>
                <div className="text-xs text-slate-500 mb-1.5">本单元学习目标</div>
                <ul className="space-y-1.5 text-base text-slate-700 leading-relaxed list-disc pl-5">
                  {activeUnit.objectives.map((obj, idx) => (
                    <li key={idx}>{obj}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
              <div className="text-sm font-medium text-slate-700 mb-3">本单元学习任务清单</div>
              <div className="space-y-2.5">
                {taskCheckboxes.map((item) => {
                  const checked = progress.completedTasks.includes(item.key);
                  return (
                    <label key={item.key} className="flex items-center gap-2.5 text-base cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTask(item.key)}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600"
                      />
                      <span className={checked ? 'text-slate-400 line-through' : 'text-slate-800'}>
                        {item.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Part 2: Section A */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                第二部分：Section A
              </h3>
              <p className="text-base text-blue-700 mt-0.5">{activeUnit.sectionA.guidingQuestion}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateModule('listening')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                去听力中心
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('pronunciation')}
                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
              >
                去语音实验室
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-base leading-relaxed">
            <div className="border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 mb-1.5">Listening 听力栏目</div>
              <div className="text-slate-800">{activeUnit.sectionA.listening}</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 mb-1.5">Speaking 口语栏目</div>
              <div className="text-slate-800">{activeUnit.sectionA.speaking}</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 mb-1.5">Pronunciation 语音知识</div>
              {activeUnit.sectionA.pronunciation ? (
                <ul className="space-y-1 text-slate-800 font-mono text-sm">
                  {activeUnit.sectionA.pronunciation.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              ) : (
                <div className="text-sm text-slate-500">
                  原目录未单设 Pronunciation 栏目（可前往语音中心进行综合复习）
                </div>
              )}
            </div>
          </div>

          {/* Section A Dialogues */}
          {activeUnit.sectionA.dialogues && activeUnit.sectionA.dialogues.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="text-sm font-medium text-slate-600">Section A 教材对话原文</div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {activeUnit.sectionA.dialogues.map((dlg, dIdx) => (
                  <div key={dIdx} className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                        <span>{dlg.label}{dlg.title ? ` · ${dlg.title}` : ''}</span>
                        {dlg.page && <span className="font-mono text-xs text-slate-500">p.{dlg.page}</span>}
                        {dlg.verificationStatus === '待核对' && (
                          <span className="px-1.5 py-0.5 text-xs rounded bg-amber-50 border border-amber-200 text-amber-800">
                            待核对
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => speakEnglishText(dlg.lines.map((l) => l.text).join(' '), ttsRate)}
                        aria-label={`朗读对话 ${dlg.label}`}
                        className="p-1 text-slate-500 hover:text-blue-600 rounded"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="space-y-2 text-base leading-7">
                      {dlg.lines.map((line, lIdx) => (
                        <div key={lIdx} className="flex items-start justify-between gap-2">
                          <div className="text-slate-800">
                            {line.speaker && (
                              <span className="font-semibold text-blue-700 mr-1.5">{line.speaker}:</span>
                            )}
                            <span>{line.text}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakEnglishText(line.text, ttsRate)}
                            aria-label={`朗读第 ${lIdx + 1} 句`}
                            className="p-1 text-slate-400 hover:text-blue-600 shrink-0 mt-0.5"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pronunciation Table */}
          {activeUnit.sectionA.pronunciationTable && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Pronunciation 教材语音栏
                  {activeUnit.sectionA.pronunciationTable.title ? ` · ${activeUnit.sectionA.pronunciationTable.title}` : ''}
                </span>
                <div className="flex items-center gap-2">
                  {activeUnit.sectionA.pronunciationTable.page && (
                    <span className="font-mono text-slate-500">p.{activeUnit.sectionA.pronunciationTable.page}</span>
                  )}
                  {activeUnit.sectionA.pronunciationTable.verificationStatus === '待核对' && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">待核对</span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-sm">
                {activeUnit.sectionA.pronunciationTable.items.map((item, idx) => (
                  <div key={idx} className="bg-white border border-slate-200 rounded p-3">
                    <div className="font-mono font-semibold text-blue-700">{item.label}</div>
                    <div className="text-slate-700 mt-1.5 flex flex-wrap gap-2">
                      {item.examples.map((ex, eIdx) => (
                        <button
                          key={eIdx}
                          type="button"
                          onClick={() => speakEnglishText(ex.replace(/[/[\]()]/g, ''), ttsRate)}
                          className="hover:text-blue-600 underline decoration-dotted"
                        >
                          {ex}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Grammar Focus */}
          {activeUnit.sectionA.grammarFocus && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-800">
                  Grammar Focus · {activeUnit.sectionA.grammarFocus.title}
                </span>
                <div className="flex items-center gap-2">
                  {activeUnit.sectionA.grammarFocus.page && (
                    <span className="font-mono text-xs text-slate-500">p.{activeUnit.sectionA.grammarFocus.page}</span>
                  )}
                  {activeUnit.sectionA.grammarFocus.verificationStatus === '待核对' && (
                    <span className="px-1.5 py-0.5 text-xs rounded bg-amber-50 border border-amber-200 text-amber-800">待核对</span>
                  )}
                </div>
              </div>
              <ul className="space-y-2 text-base leading-relaxed text-slate-800">
                {activeUnit.sectionA.grammarFocus.items.map((gItem, idx) => (
                  <li key={idx} className="bg-white border border-slate-200 rounded px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span>{gItem}</span>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(gItem, ttsRate)}
                      aria-label={`朗读语法例句 ${idx + 1}`}
                      className="p-1 text-slate-400 hover:text-blue-600 shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
              {activeUnit.sectionA.grammarFocus.notes && activeUnit.sectionA.grammarFocus.notes.length > 0 && (
                <div className="text-sm text-slate-600 pt-1 space-y-1 leading-relaxed">
                  {activeUnit.sectionA.grammarFocus.notes.map((n, idx) => (
                    <div key={idx}>{n}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Unit Vocabulary Preview */}
          <div className="pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <span className="text-base font-medium text-slate-800">
                本单元关联词库 ({unitWords.length} 词)
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  data-testid="unit-vocab-quick-dictation-trigger"
                  onClick={() => setQuickDictationExpanded((prev) => !prev)}
                  className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{quickDictationExpanded ? '隐藏闪卡快测' : '打开闪卡快测'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateModule('vocabulary')}
                  className="text-sm font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                >
                  进入单词学习中心
                </button>
              </div>
            </div>
            {unitWords.length === 0 ? (
              <div className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-4">
                该单元暂无对应词汇条目（部分单元或词汇表如尚未收录将保留此提示）。
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto pr-1">
                {unitWords.map((w) => (
                  <div
                    key={w.id}
                    className="border border-slate-200 rounded-lg p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-base font-semibold text-slate-900">{w.word}</span>
                        <span className="text-sm font-mono text-slate-500">{w.ipa}</span>
                        {w.verificationStatus === '待核对' && (
                          <span className="text-[11px] px-1 rounded bg-amber-50 text-amber-700 border border-amber-200">
                            待核对
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-slate-700 truncate mt-0.5">
                        {w.pos} {w.meaningZh}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(w.word, ttsRate)}
                      aria-label={`朗读单词 ${w.word}`}
                      className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Part 3: Section B */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                第三部分：Section B
              </h3>
              <p className="text-base text-blue-700 mt-0.5">{activeUnit.sectionB.guidingQuestion}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateModule('reading')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                去阅读中心
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('grammar')}
                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
              >
                去语法中心
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-base leading-relaxed">
            <div className="border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 mb-1.5">Reading 阅读主题</div>
              <div className="text-slate-800">{activeUnit.sectionB.reading}</div>
            </div>
            <div className="border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 mb-1.5">Writing 写作任务</div>
              <div className="text-slate-800">{activeUnit.sectionB.writing}</div>
            </div>
          </div>

          {activeUnit.sectionB.keySentences && activeUnit.sectionB.keySentences.length > 0 && (
            <div>
              <div className="text-sm font-medium text-slate-600 mb-2">目录核心句型 (Key Sentences)</div>
              <ul className="space-y-2">
                {activeUnit.sectionB.keySentences.map((sent, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-base leading-relaxed text-slate-800"
                  >
                    <span>{sent}</span>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(sent, ttsRate)}
                      aria-label={`朗读例句 ${sent}`}
                      className="p-1.5 text-slate-500 hover:text-blue-600 rounded shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activeUnit.sectionB.readingText && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <span>{activeUnit.sectionB.readingText.label}</span>
                    {activeUnit.sectionB.readingText.page && (
                      <span className="font-mono">p.{activeUnit.sectionB.readingText.page}</span>
                    )}
                    {activeUnit.sectionB.readingText.verificationStatus === '待核对' && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
                        待核对
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-base text-slate-900 mt-1">
                    {activeUnit.sectionB.readingText.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    speakEnglishText(activeUnit.sectionB.readingText!.paragraphs.join(' '), ttsRate)
                  }
                  aria-label="朗读 Section B 阅读原文"
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:bg-blue-50 rounded-lg flex items-center gap-1.5 shrink-0"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>朗读全文</span>
                </button>
              </div>
              <div className="space-y-3 text-base text-slate-800 leading-7">
                {activeUnit.sectionB.readingText.paragraphs.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>
            </div>
          )}

          {activeUnit.sectionB.vocabularyExercises && activeUnit.sectionB.vocabularyExercises.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5">
              <div className="text-sm font-medium text-slate-700">Vocabulary in Use 词汇运用栏</div>
              <ul className="space-y-1.5 text-base leading-relaxed text-slate-800 list-disc pl-5">
                {activeUnit.sectionB.vocabularyExercises.map((ex, idx) => (
                  <li key={idx}>{ex}</li>
                ))}
              </ul>
            </div>
          )}

          {(activeUnit.sectionB.grammar || activeUnit.sectionA.grammar || unitGrammar.length > 0) && (
            <div>
              <div className="text-sm font-medium text-slate-600 mb-2">本单元语法要点</div>
              <div className="flex flex-wrap gap-2">
                {(activeUnit.sectionB.grammar ?? activeUnit.sectionA.grammar ?? []).map((gName, idx) => (
                  <span key={idx} className="text-base text-slate-800">
                    {idx > 0 ? '· ' : ''}
                    {gName}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Reading Plus & Listening Scripts */}
        {(activeUnit.readingPlus || (activeUnit.listeningScripts && activeUnit.listeningScripts.length > 0)) && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              教材拓展阅读 (Reading Plus) 与听力原文 (Listening Scripts)
            </h3>

            {activeUnit.readingPlus && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 flex items-center gap-2">
                      <span>{activeUnit.readingPlus.label}</span>
                      {activeUnit.readingPlus.page && (
                        <span className="font-mono">p.{activeUnit.readingPlus.page}</span>
                      )}
                      {activeUnit.readingPlus.verificationStatus === '待核对' && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
                          待核对
                        </span>
                      )}
                    </div>
                    <div className="font-semibold text-base text-slate-900 mt-1">
                      {activeUnit.readingPlus.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      speakEnglishText(activeUnit.readingPlus!.paragraphs.join(' '), ttsRate)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:bg-blue-50 rounded-lg flex items-center gap-1.5 shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>朗读</span>
                  </button>
                </div>
                <div className="space-y-3 text-base text-slate-800 leading-7">
                  {activeUnit.readingPlus.paragraphs.map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
              </div>
            )}

            {activeUnit.listeningScripts && activeUnit.listeningScripts.length > 0 && (
              <div className="space-y-3">
                <div className="text-sm font-medium text-slate-700">
                  Listening Scripts 听力原文（{activeUnit.listeningScripts.length} 段）
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {activeUnit.listeningScripts.map((scr, sIdx) => (
                    <div key={sIdx} className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                          <span>{scr.label}{scr.title ? ` · ${scr.title}` : ''}</span>
                          {scr.page && <span className="font-mono text-xs text-slate-500">p.{scr.page}</span>}
                          {scr.verificationStatus === '待核对' && (
                            <span className="px-1.5 py-0.5 text-xs rounded bg-amber-50 border border-amber-200 text-amber-800">
                              待核对
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => speakEnglishText(scr.lines.map((l) => l.text).join(' '), ttsRate)}
                          aria-label={`朗读听力原文 ${scr.label}`}
                          className="p-1 text-slate-500 hover:text-blue-600 rounded"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="space-y-2 text-base leading-7 text-slate-800">
                        {scr.lines.map((l, lIdx) => (
                          <div key={lIdx}>
                            {l.speaker && (
                              <span className="font-semibold text-blue-700 mr-1.5">{l.speaker}:</span>
                            )}
                            <span>{l.text}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Part 4: Project */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-slate-900">
            第四部分：Project — {activeUnit.project}
          </h3>
          <ol className="list-decimal pl-5 space-y-1.5 text-base leading-relaxed text-slate-700">
            {activeUnit.projectSteps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>

          <div className="space-y-2">
            <label htmlFor="unit-project-note" className="block text-sm font-medium text-slate-600">
              我的项目完成区（可记录英文草稿、单词或任务总结）
            </label>
            <textarea
              id="unit-project-note"
              rows={4}
              value={noteDraft}
              onChange={(e) => {
                setNoteDraft(e.target.value);
                setNoteSavedMsg('');
              }}
              placeholder="在此输入你的 Project 英文草稿或学习笔记..."
              className="w-full border border-slate-200 rounded-lg p-3.5 text-base leading-relaxed text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-emerald-700">{noteSavedMsg}</span>
              <button
                type="button"
                onClick={handleSaveProjectNote}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Save className="w-4 h-4" />
                <span>保存项目笔记</span>
              </button>
            </div>
          </div>
        </section>

        {/* Part 5: Unit Review */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              第五部分：单元检测与复习
            </h3>
            <p className="text-base text-slate-600 mt-1">
              {unitQuestions.length > 0
                ? `本单元已关联 ${unitQuestions.length} 道随堂检测题（系统原创同步题），提交后自动判分并同步错题本。`
                : '该单元暂无专属测验题，你可先前往综合练习中心进行题库训练，或通过 JSON 导入单元题库。'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              unitQuestions.length > 0 ? onStartUnitQuiz(activeUnit.id) : onNavigateModule('quiz')
            }
            className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>{unitQuestions.length > 0 ? '开始本单元检测' : '前往练习中心'}</span>
          </button>
        </section>

        <UnitQuickDictationCard
          unitId={activeUnit.id}
          unitNumber={activeUnit.unitNumber}
          unitTitle={activeUnit.title}
          unitWords={unitWords}
          vocabProgress={vocabProgress}
          ttsRate={ttsRate}
          soundEffectsEnabled={soundEffectsEnabled}
          isExpanded={quickDictationExpanded}
          onToggleExpanded={setQuickDictationExpanded}
          onRecordVocabReview={onRecordVocabReview}
          onOpenVocabularyCenter={() => onNavigateModule('vocabulary')}
        />
      </div>
    );
  }

  // Book Directory View
  const bookStats = computeBookCompletionStats(activeBook.id, units, unitProgress);

  return (
    <div className="space-y-6">
      {/* Book Selector Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="选择教材册别">
          {books.map((book) => {
            const active = book.id === activeBook.id;
            return (
              <button
                key={book.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectBook(book.id)}
                className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {book.title}
              </button>
            );
          })}
        </div>

        <div className="text-xs text-slate-600 tabular-nums">
          已完成 {bookStats.completed} / {bookStats.total} 单元 ({bookStats.percent}%)
        </div>
      </div>

      {/* Starter Units (if 7A) */}
      {starterUnits.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Starter Unit（衔接预备单元）
            </h2>
            <span className="text-xs text-slate-500">七年级上册独立保留栏目</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {starterUnits.map((unit) => {
              const st = unitProgress[unit.id]?.status ?? 'not_started';
              return (
                <div
                  key={unit.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="text-xs text-slate-500 flex items-center justify-between">
                      <span>{unit.unitNumber} · p. {unit.page}</span>
                      <span>{STATUS_LABELS[st]}</span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-slate-900 mt-1">
                      {unit.title}
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">{unit.themeZh}</p>
                    <div className="mt-3 text-sm text-slate-600 space-y-1.5 leading-relaxed">
                      <div>语音：{unit.sectionA.pronunciation?.join(' · ')}</div>
                      <div>Project：{unit.project}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectUnit(unit.id)}
                    className="w-full py-2.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors"
                  >
                    进入单元学习
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Formal Units */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {activeBook.title} 正式单元目录
          </h2>
          <span className="text-xs text-slate-500">
            {activeBook.hasUnitPronunciation
              ? '本册单元含独立 Pronunciation 栏目'
              : '本册原目录未单设 Pronunciation 栏目'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {formalUnits.map((unit) => {
            const st = unitProgress[unit.id]?.status ?? 'not_started';
            return (
              <div
                key={unit.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-sm text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <span>
                        {unit.unitNumber} · p. {unit.sourcePage ?? unit.page} ·{' '}
                        {unit.contentStatus === 'pilot_ready'
                          ? '首批示范单元'
                          : unit.contentStatus === 'imported'
                            ? '正文已导入'
                            : '待导入正文'}
                      </span>
                      {unit.verificationStatus === '待核对' && (
                        <span className="px-1.5 py-0.5 text-xs rounded bg-amber-50 border border-amber-200 text-amber-800">
                          待核对
                        </span>
                      )}
                    </span>
                    <span
                      className={`font-medium ${
                        st === 'completed'
                          ? 'text-emerald-700'
                          : st === 'in_progress'
                            ? 'text-blue-700'
                            : st === 'needs_review'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                      }`}
                    >
                      {st === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />}
                      {STATUS_LABELS[st]}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-xl font-bold text-slate-900">{unit.title}</h3>
                    {unit.bigQuestion && (
                      <p className="text-sm font-medium text-blue-700 mt-1">{unit.bigQuestion}</p>
                    )}
                  </div>

                  <div className="text-sm text-slate-700 space-y-1.5 pt-1 leading-relaxed">
                    <div>
                      <span className="font-medium text-slate-900">Section A：</span>
                      {unit.sectionA.listening}
                      {unit.sectionA.pronunciation && ` · 语音: ${unit.sectionA.pronunciation.join(', ')}`}
                    </div>
                    <div>
                      <span className="font-medium text-slate-900">Section B：</span>
                      {unit.sectionB.reading}
                      {unit.sectionB.grammar && ` · 语法: ${unit.sectionB.grammar.join(', ')}`}
                    </div>
                    <div>
                      <span className="font-medium text-slate-900">Project：</span>
                      {unit.project}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`open-unit-btn-${unit.id}`}
                  onClick={() => onSelectUnit(unit.id)}
                  className="w-full py-2.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>{unit.contentStatus === 'pending_import' ? '打开单元模板' : '进入单元学习'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Volume-Specific Appendices */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              {activeBook.title} 附录及补充内容索引
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              严格按原教材目录页码与栏目名称建立，不同册别附录结构独立保留
            </p>
          </div>
          <FileText className="w-5 h-5 text-slate-400" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {activeBook.appendices.map((app) => {
            const isRP = app.title === 'Reading Plus';
            const isLS = app.title === 'Listening Scripts';
            const isInteractive = isRP || isLS;
            if (isInteractive) {
              const firstRPUnit = bookUnits.find((u) => u.readingPlus);
              const firstLSUnit = bookUnits.find((u) => (u.listeningScripts?.length ?? 0) > 0);
              const isOpen = isRP ? Boolean(selectedReadingPlusUnitId) : Boolean(selectedListeningUnitId);
              return (
                <button
                  key={app.title}
                  type="button"
                  onClick={() => {
                    if (isRP && firstRPUnit) {
                      setSelectedReadingPlusUnitId((prev) => (prev ? null : firstRPUnit.id));
                    } else if (isLS && firstLSUnit) {
                      setSelectedListeningUnitId((prev) => (prev ? null : firstLSUnit.id));
                    }
                  }}
                  className={`text-left border rounded-lg p-3.5 transition-colors ${
                    isOpen
                      ? 'border-blue-300 bg-blue-50/70'
                      : 'border-slate-200 bg-slate-50 hover:border-blue-300 hover:bg-blue-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="text-blue-700 font-medium">已导入原文 · 点击阅读</span>
                    <span className="font-mono tabular-nums">p. {app.page}</span>
                  </div>
                  <div className="font-medium text-sm text-slate-900 mt-1">{app.title}</div>
                  <div className="text-xs text-slate-600 mt-1">{app.description}</div>
                </button>
              );
            }
            return (
              <div key={app.title} className="border border-slate-200 rounded-lg p-3.5 bg-slate-50">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>附录栏目</span>
                  <span className="font-mono tabular-nums">p. {app.page}</span>
                </div>
                <div className="font-medium text-sm text-slate-900 mt-1">{app.title}</div>
                <div className="text-xs text-slate-600 mt-1">{app.description}</div>
              </div>
            );
          })}
        </div>

        {/* Reading Plus Full Appendix Viewer */}
        {(() => {
          const rpUnits = bookUnits.filter((u) => u.readingPlus && u.readingPlus.paragraphs.length > 0);
          if (rpUnits.length === 0) return null;
          const activeRPUnit = rpUnits.find((u) => u.id === selectedReadingPlusUnitId) ?? null;
          return (
            <div
              data-testid="appendix-reading-plus-panel"
              className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Reading Plus 教材拓展阅读原文（共 {rpUnits.length} 篇）
                  </div>
                  <div className="text-xs text-slate-500">
                    点击下方单元标题即可直接阅读本册全部 Reading Plus 教材原文并朗读
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedReadingPlusUnitId((prev) => (prev ? null : rpUnits[0].id))
                  }
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:bg-blue-50 rounded-lg flex items-center gap-1"
                >
                  <span>{activeRPUnit ? '收起 Reading Plus' : '展开全部 Reading Plus 原文'}</span>
                  {activeRPUnit ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {rpUnits.map((u) => {
                  const open = selectedReadingPlusUnitId === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setSelectedReadingPlusUnitId(open ? null : u.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        open
                          ? 'bg-blue-50 text-blue-700 border-blue-300'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {u.unitNumber}: {u.readingPlus?.title}
                    </button>
                  );
                })}
              </div>

              {activeRPUnit?.readingPlus && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 max-h-[420px] overflow-y-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="text-xs text-slate-500">
                        {activeRPUnit.unitNumber} · Reading Plus
                        {activeRPUnit.readingPlus.page ? ` · p. ${activeRPUnit.readingPlus.page}` : ''}
                      </div>
                      <h4 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                        {activeRPUnit.readingPlus.title}
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          speakEnglishText(activeRPUnit.readingPlus!.paragraphs.join(' '), ttsRate)
                        }
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg flex items-center gap-1"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>朗读全文</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectUnit(activeRPUnit.id)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        进入单元
                      </button>
                    </div>
                  </div>
                  <div className="space-y-3 text-base leading-7 text-slate-800">
                    {activeRPUnit.readingPlus.paragraphs.map((para, pIdx) => (
                      <p key={pIdx}>{para}</p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Listening Scripts Full Appendix Viewer */}
        {(() => {
          const lsUnits = bookUnits.filter(
            (u) => u.listeningScripts && u.listeningScripts.length > 0,
          );
          if (lsUnits.length === 0) return null;
          const totalBlocks = lsUnits.reduce(
            (sum, u) => sum + (u.listeningScripts?.length ?? 0),
            0,
          );
          const activeLSUnit = lsUnits.find((u) => u.id === selectedListeningUnitId) ?? null;
          return (
            <div
              data-testid="appendix-listening-scripts-panel"
              className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Listening Scripts 单元听力录音原文（共 {lsUnits.length} 个单元 · {totalBlocks} 段）
                  </div>
                  <div className="text-xs text-slate-500">
                    点击下方单元即可查看对应 Section A / B 听力录音文本并逐句播放语音
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedListeningUnitId((prev) => (prev ? null : lsUnits[0].id))
                  }
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:bg-blue-50 rounded-lg flex items-center gap-1"
                >
                  <span>{activeLSUnit ? '收起听力原文' : '展开全部听力录音原文'}</span>
                  {activeLSUnit ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {lsUnits.map((u) => {
                  const open = selectedListeningUnitId === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setSelectedListeningUnitId(open ? null : u.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        open
                          ? 'bg-blue-50 text-blue-700 border-blue-300'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {u.unitNumber} ({u.listeningScripts?.length ?? 0} 段)
                    </button>
                  );
                })}
              </div>

              {activeLSUnit?.listeningScripts && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-h-[420px] overflow-y-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="text-xs text-slate-500">
                        {activeLSUnit.unitNumber} · Listening Scripts
                      </div>
                      <h4 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                        {activeLSUnit.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectUnit(activeLSUnit.id)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      进入单元
                    </button>
                  </div>

                  <div className="space-y-4">
                    {activeLSUnit.listeningScripts.map((script, sIdx) => (
                      <div
                        key={sIdx}
                        className="border border-slate-100 bg-slate-50/60 rounded-lg p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-blue-700">
                            {script.label}
                            {script.title ? ` · ${script.title}` : ''}
                            {script.page ? ` (p.${script.page})` : ''}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              speakEnglishText(
                                script.lines.map((l) => l.text).join(' '),
                                ttsRate,
                              )
                            }
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:bg-blue-50 rounded-md flex items-center gap-1"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>朗读本段</span>
                          </button>
                        </div>
                        <div className="space-y-1.5 text-base leading-7 text-slate-800">
                          {script.lines.map((line, lIdx) => (
                            <div key={lIdx} className="flex items-start justify-between gap-2">
                              <div>
                                {line.speaker && (
                                  <span className="font-semibold text-slate-900 mr-1.5">
                                    {line.speaker}:
                                  </span>
                                )}
                                <span>{line.text}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => speakEnglishText(line.text, ttsRate)}
                                aria-label={`朗读第 ${lIdx + 1} 句`}
                                className="p-1 text-slate-400 hover:text-blue-600 shrink-0 mt-0.5"
                              >
                                <Volume2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Irregular Verbs Viewer */}
        {activeBook.irregularVerbs && activeBook.irregularVerbs.length > 0 && (
          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Irregular Verbs 不规则动词表（{activeBook.irregularVerbs.length} 组）
                </div>
                <div className="text-xs text-slate-500">按原教材附录收录：原形 · 过去式 · 过去分词</div>
              </div>
              <button
                type="button"
                onClick={() => setShowIrregularVerbs((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:bg-blue-50 rounded-lg flex items-center gap-1"
              >
                <span>{showIrregularVerbs ? '收起词表' : '展开不规则动词表'}</span>
                {showIrregularVerbs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
            {showIrregularVerbs && (
              <div className="space-y-3">
                <input
                  type="search"
                  aria-label="筛选不规则动词"
                  value={verbSearch}
                  onChange={(e) => setVerbSearch(e.target.value)}
                  placeholder="搜索动词原形或过去式..."
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white w-full sm:w-64"
                />
                <div className="max-h-72 overflow-y-auto bg-white border border-slate-200 rounded-lg">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-100 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Verb 原形</th>
                        <th className="py-2 px-3">Past Tense 过去式</th>
                        <th className="py-2 px-3">Past Participle 过去分词</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {activeBook.irregularVerbs
                        .filter((iv) => {
                          const q = verbSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            iv.base.toLowerCase().includes(q) ||
                            iv.past.toLowerCase().includes(q) ||
                            iv.pastParticiple.toLowerCase().includes(q)
                          );
                        })
                        .map((iv, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="py-2 px-3 text-slate-900 font-semibold">{iv.base}</td>
                            <td className="py-2 px-3 text-slate-700">{iv.past}</td>
                            <td className="py-2 px-3 text-slate-700">{iv.pastParticiple}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 9B Drama Appendix Viewer */}
        {activeBook.dramas && activeBook.dramas.length > 0 && (
          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  *Drama 教材戏剧剧本（九年级下册专属栏目）
                </div>
                <div className="text-xs text-slate-500">点击下方剧目可阅读分幕剧本并朗读对白</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeBook.dramas.map((dr) => {
                  const open = selectedDramaId === dr.id;
                  return (
                    <button
                      key={dr.id}
                      type="button"
                      onClick={() => setSelectedDramaId(open ? null : dr.id)}
                      className={`px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
                        open
                          ? 'bg-blue-50 text-blue-700 border-blue-300'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {dr.title} (p.{dr.page})
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedDramaId && (() => {
              const dr = activeBook.dramas.find((d) => d.id === selectedDramaId);
              if (!dr) return null;
              return (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 max-h-96 overflow-y-auto">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <h4 className="font-display text-lg font-bold text-slate-900">{dr.title}</h4>
                      {dr.intro && <p className="text-sm text-slate-600 mt-1">{dr.intro}</p>}
                    </div>
                    {dr.verificationStatus === '待核对' && (
                      <span className="px-2 py-0.5 text-xs rounded bg-amber-50 border border-amber-200 text-amber-800 shrink-0">
                        待核对
                      </span>
                    )}
                  </div>
                  {dr.scenes.map((sc, sIdx) => (
                    <div key={sIdx} className="space-y-2">
                      <div className="text-sm font-semibold text-blue-700">{sc.sceneTitle}</div>
                      <div className="space-y-2 text-base leading-7 text-slate-800">
                        {sc.lines.map((l, lIdx) => (
                          <div key={lIdx} className="flex items-start justify-between gap-2">
                            <div>
                              {l.speaker && <span className="font-semibold text-slate-900 mr-1.5">{l.speaker}:</span>}
                              <span>{l.text}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => speakEnglishText(l.text, ttsRate)}
                              aria-label={`朗读剧本台词 ${lIdx + 1}`}
                              className="p-1 text-slate-400 hover:text-blue-600 shrink-0 mt-0.5"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}
      </section>
    </div>
  );
};
