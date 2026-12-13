import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Filter,
  Layers,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  CorePracticeEngine,
  EXERCISE_DIFFICULTY_LABELS,
  InMemoryQuestionBankProvider,
  type ClozeExercise,
  type ExerciseAnswerValue,
  type ExerciseDifficulty,
  type ExerciseGradeResult,
  type ExerciseKind,
  type FillBlankExercise,
  type IQuestionBankProvider,
  type MultipleChoiceExercise,
  type PracticeExercise,
  type PracticeSessionGradeReport,
  type SingleChoiceExercise,
} from '../core';
import { ContextContent } from './ContextContent';

export type CustomExerciseRenderer = (props: {
  exercise: PracticeExercise;
  answer: ExerciseAnswerValue | undefined;
  onChange: (value: ExerciseAnswerValue) => void;
  grade?: ExerciseGradeResult;
  disabled: boolean;
}) => React.ReactNode;

interface CorePracticeEngineRendererProps {
  /** 可选外部注入的题库提供者（默认使用轻量通用示例题库，不含具体六册教材数据） */
  provider?: IQuestionBankProvider;
  /** 可选外部注入的引擎实例 */
  engine?: CorePracticeEngine;
  /** 可选自定义题型渲染扩展映射（与 engine.registerQuestionHandler 配合使用） */
  customRenderers?: Record<string, CustomExerciseRenderer>;
  studentId?: string;
  ttsRate?: number;
  onBack?: () => void;
  onSessionSubmitted?: (report: PracticeSessionGradeReport) => void;
}

/** 轻量通用示范题库（仅用于验证单选、多选、填空、完形填空交互，不耦合任何教材数据） */
const GENERIC_DEMO_EXERCISES: PracticeExercise[] = [
  {
    id: 'demo-sc-01',
    kind: 'single_choice',
    moduleId: 'grammar',
    difficulty: 'basic',
    points: 10,
    knowledgeId: 'kp_present_perfect',
    knowledgeLabel: '现在完成时与延续性动词',
    tags: ['语法', '时态'],
    context: {
      scenarioTitle: '校园借阅与学习用品对话情境',
      contextBackground:
        '两位同学正在教室里交流一本英汉词典的使用时间。注意问句中的 How long 与答句中的时间段提示。',
    },
    prompt: '— How long have you ____ this English dictionary?\n— For about two years.',
    options: [
      { key: 'A', label: 'bought' },
      { key: 'B', label: 'kept' },
      { key: 'C', label: 'borrowed' },
      { key: 'D', label: 'lent' },
    ],
    correctOptionKey: 'B',
    explanationZh:
      '由 How long 与答句 For about two years 可知需用延续性动词。buy/borrow/lend 均为瞬间动词，keep 为延续性动词，故填 kept。',
    source: '引擎通用示例',
  },
  {
    id: 'demo-fb-01',
    kind: 'fill_blank',
    moduleId: 'grammar',
    difficulty: 'intermediate',
    points: 10,
    knowledgeId: 'kp_verb_tense_forms',
    knowledgeLabel: '动词时态与固定搭配填空',
    tags: ['语法', '词形填空'],
    context: {
      scenarioTitle: '课后图书馆阅读习惯描述',
      contextBackground:
        '描述 Lucy 放学后的日常习惯以及截至目前已经完成的阅读量，请注意前后两个分句各自的时间标志词。',
    },
    prompt: '根据句意与括号提示，在下列空格中填入恰当的英文形式：',
    sentenceTemplate:
      'Lucy usually {{1}} (go) to the school library after class, and she {{2}} (finish) reading three storybooks so far.',
    blanks: [
      {
        blankId: '1',
        hint: '提示: go (一般现在时第三人称单数)',
        acceptedAnswers: ['goes'],
      },
      {
        blankId: '2',
        hint: '提示: finish (so far 提示现在完成时)',
        acceptedAnswers: ['has finished', "'s finished"],
      },
    ],
    explanationZh:
      '第 1 空由 usually 与第三人称单数主语 Lucy 决定用 goes；第 2 空由标志词 so far 决定用现在完成时 has finished。',
    source: '引擎通用示例',
  },
  {
    id: 'demo-cloze-01',
    kind: 'cloze',
    moduleId: 'reading',
    difficulty: 'zhongkao',
    points: 20,
    knowledgeId: 'kp_cloze_context_logic',
    knowledgeLabel: '完形填空语篇逻辑与词汇辨析',
    tags: ['完形填空', '中考真题模型'],
    title: 'Small Habits Make a Big Difference',
    context: {
      scenarioTitle: '中考语篇完形背景：习惯养成记',
      contextBackground:
        '短文讲述了初中生 Lin Tao 通过每天晨听 15 分钟英语新闻与坚持生词本复盘，两个月内攻克听力难题的真实成长经历。请先通读全文把握情感转折再逐空作答。',
    },
    prompt: '阅读下面短文，点击文中编号空格，从每空 A/B/C/D 四个选项中选出最佳答案：',
    passageTemplate:
      'Learning English well is not a race; it is a daily journey. Last term, Lin Tao felt {{1}} because he could hardly understand listening passages. Instead of giving up, he decided to spend fifteen minutes {{2}} English news every morning. Whenever he met a new word, he wrote it down {{3}} a small notebook and reviewed it before bed. Two months later, he was surprised to find that he could follow his teacher much more {{4}} in class.',
    blanks: [
      {
        blankId: '1',
        index: 1,
        options: [
          { key: 'A', label: 'excited' },
          { key: 'B', label: 'worried' },
          { key: 'C', label: 'proud' },
          { key: 'D', label: 'relaxed' },
        ],
        correctOptionKey: 'B',
        explanationZh: '由后文“几乎听不懂听力材料”可知他当时感到“担忧的 (worried)”。',
      },
      {
        blankId: '2',
        index: 2,
        options: [
          { key: 'A', label: 'listening to' },
          { key: 'B', label: 'to listen' },
          { key: 'C', label: 'listen to' },
          { key: 'D', label: 'listened to' },
        ],
        correctOptionKey: 'A',
        explanationZh: '固定句型 spend + 时间 + (in) doing sth.，且 listen 后接宾语须加介词 to。',
      },
      {
        blankId: '3',
        index: 3,
        options: [
          { key: 'A', label: 'on' },
          { key: 'B', label: 'at' },
          { key: 'C', label: 'in' },
          { key: 'D', label: 'by' },
        ],
        correctOptionKey: 'C',
        explanationZh: '“记在笔记本里”习惯用介词 in (write it down in a notebook)。',
      },
      {
        blankId: '4',
        index: 4,
        options: [
          { key: 'A', label: 'easy' },
          { key: 'B', label: 'easily' },
          { key: 'C', label: 'easier' },
          { key: 'D', label: 'easiest' },
        ],
        correctOptionKey: 'B',
        explanationZh: '此处修饰动词 follow，应使用副词；前有 much more 构成比较级，故填原级副词 easily。',
      },
    ],
    explanationZh: '完形填空解题需兼顾上下文情感线索、固定搭配（spend time doing）与词性副词修饰关系。',
    source: '引擎通用示例',
  },
  {
    id: 'demo-mc-01',
    kind: 'multiple_choice',
    moduleId: 'vocabulary',
    difficulty: 'advanced',
    points: 10,
    knowledgeId: 'kp_conjunction_contrast',
    knowledgeLabel: '转折与让步逻辑连接词辨析',
    tags: ['词汇', '语法'],
    context: {
      scenarioTitle: '复句逻辑关系专项辨析',
      contextBackground:
        '在英文书面表达与阅读长难句中，需准确区分原因、条件与让步三类状语从句引导词，注意本题为多项选择。',
    },
    prompt: '【多选题】以下哪些英文连接词可以用于引导“让步状语从句”（表示“尽管/虽然”）？',
    options: [
      { key: 'A', label: 'although' },
      { key: 'B', label: 'because' },
      { key: 'C', label: 'even though' },
      { key: 'D', label: 'unless' },
    ],
    correctOptionKeys: ['A', 'C'],
    explanationZh: 'although 和 even though 均可引导让步状语从句；because 引导原因状语从句，unless 引导条件状语从句。',
    source: '引擎通用示例',
  },
];

function splitTemplateTokens(template: string): Array<{ type: 'text'; value: string } | { type: 'blank'; blankId: string }> {
  const parts: Array<{ type: 'text'; value: string } | { type: 'blank'; blankId: string }> = [];
  const regex = /\{\{([^}]+)\}\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(template)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', value: template.slice(lastIndex, match.index) });
    }
    parts.push({ type: 'blank', blankId: match[1].trim() });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < template.length) {
    parts.push({ type: 'text', value: template.slice(lastIndex) });
  }
  return parts;
}

const KIND_LABELS: Record<string, string> = {
  single_choice: '单选题',
  multiple_choice: '多选题',
  fill_blank: '填空题',
  cloze: '完形填空',
};

export const CorePracticeEngineRenderer: React.FC<CorePracticeEngineRendererProps> = ({
  provider,
  engine: externalEngine,
  customRenderers,
  studentId,
  ttsRate = 0.95,
  onBack,
  onSessionSubmitted,
}) => {
  const engine = useMemo(() => {
    if (externalEngine) return externalEngine;
    const defaultProvider =
      provider ??
      new InMemoryQuestionBankProvider({
        providerId: 'generic-demo-bank',
        providerName: '通用题型示范数据源',
        exercises: GENERIC_DEMO_EXERCISES,
      });
    return new CorePracticeEngine({ providers: [defaultProvider] });
  }, [externalEngine, provider]);

  const [difficultyFilter, setDifficultyFilter] = useState<'all' | ExerciseDifficulty>('all');
  const [kindFilter, setKindFilter] = useState<'all' | ExerciseKind>('all');
  const [exercises, setExercises] = useState<PracticeExercise[]>([]);
  const [sessionId, setSessionId] = useState<string>('');
  const [answers, setAnswers] = useState<Record<string, ExerciseAnswerValue>>({});
  const [activeClozeBlankByEx, setActiveClozeBlankByEx] = useState<Record<string, string>>({});
  const [report, setReport] = useState<PracticeSessionGradeReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const loadAndStartSession = async (
    nextDifficulty: 'all' | ExerciseDifficulty,
    nextKind: 'all' | ExerciseKind,
  ) => {
    setLoading(true);
    const list = await engine.loadExercises({
      difficulties: nextDifficulty === 'all' ? undefined : [nextDifficulty],
      kinds: nextKind === 'all' ? undefined : [nextKind],
    });
    const session = engine.createSession({
      title: '核心练习引擎综合训练',
      studentId,
      exercises: list,
    });
    const initialClozeFocus: Record<string, string> = {};
    for (const ex of list) {
      if (ex.kind === 'cloze' && 'blanks' in ex && ex.blanks.length > 0) {
        initialClozeFocus[ex.id] = ex.blanks[0].blankId;
      }
    }
    setExercises(list);
    setSessionId(session.sessionId);
    setAnswers({});
    setActiveClozeBlankByEx(initialClozeFocus);
    setReport(null);
    setLoading(false);
  };

  useEffect(() => {
    void loadAndStartSession(difficultyFilter, kindFilter);
  }, [engine, difficultyFilter, kindFilter]);

  const handleAnswerChange = (exerciseId: string, value: ExerciseAnswerValue) => {
    if (report || !sessionId) return;
    engine.submitAnswer(sessionId, exerciseId, value);
    setAnswers((prev) => ({ ...prev, [exerciseId]: value }));
  };

  const handleSubmitAll = async () => {
    if (!sessionId || report) return;
    const result = await engine.submitSession(sessionId);
    setReport(result);
    onSessionSubmitted?.(result);
  };

  const answeredCount = useMemo(
    () => exercises.filter((ex) => engine.isExerciseAnswered(ex, answers[ex.id])).length,
    [exercises, answers, engine],
  );

  const gradeByExerciseId = useMemo(() => {
    const map = new Map<string, ExerciseGradeResult>();
    if (report) {
      for (const item of report.items) {
        map.set(item.exercise.id, item.grade);
      }
    }
    return map;
  }, [report]);

  const renderSingleChoice = (ex: SingleChoiceExercise, grade?: ExerciseGradeResult) => {
    const selected = typeof answers[ex.id] === 'string' ? (answers[ex.id] as string) : '';
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label={ex.prompt}>
        {ex.options.map((opt) => {
          const isChosen = selected === opt.key;
          const isCorrectOpt = opt.key === ex.correctOptionKey;
          let style = 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50';
          if (grade) {
            if (isCorrectOpt) style = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-medium';
            else if (isChosen) style = 'border-red-400 bg-red-50 text-red-900';
          } else if (isChosen) {
            style = 'border-blue-600 bg-blue-50 text-blue-950 font-medium';
          }
          return (
            <button
              key={opt.key}
              type="button"
              disabled={Boolean(grade)}
              data-testid={`engine-sc-${ex.id}-${opt.key}`}
              onClick={() => handleAnswerChange(ex.id, opt.key)}
              className={`p-3 rounded-xl border text-left text-sm transition-colors flex items-center gap-2.5 ${style}`}
            >
              <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                {opt.key}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderMultipleChoice = (ex: MultipleChoiceExercise, grade?: ExerciseGradeResult) => {
    const selectedArr = Array.isArray(answers[ex.id]) ? (answers[ex.id] as string[]) : [];
    const toggleKey = (key: string) => {
      const next = selectedArr.includes(key)
        ? selectedArr.filter((k) => k !== key)
        : [...selectedArr, key];
      handleAnswerChange(ex.id, next);
    };

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {ex.options.map((opt) => {
          const isChosen = selectedArr.includes(opt.key);
          const isCorrectOpt = ex.correctOptionKeys.includes(opt.key);
          let style = 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50';
          if (grade) {
            if (isCorrectOpt) style = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-medium';
            else if (isChosen) style = 'border-red-400 bg-red-50 text-red-900';
          } else if (isChosen) {
            style = 'border-blue-600 bg-blue-50 text-blue-950 font-medium';
          }
          return (
            <button
              key={opt.key}
              type="button"
              disabled={Boolean(grade)}
              data-testid={`engine-mc-${ex.id}-${opt.key}`}
              onClick={() => toggleKey(opt.key)}
              className={`p-3 rounded-xl border text-left text-sm transition-colors flex items-center gap-2.5 ${style}`}
            >
              <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                {opt.key}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderFillBlank = (ex: FillBlankExercise, grade?: ExerciseGradeResult) => {
    const currentMap =
      answers[ex.id] && typeof answers[ex.id] === 'object' && !Array.isArray(answers[ex.id])
        ? (answers[ex.id] as Record<string, string>)
        : {};
    const tokens = splitTemplateTokens(ex.sentenceTemplate);

    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-base leading-loose text-slate-900">
          {tokens.map((tok, i) => {
            if (tok.type === 'text') {
              return <React.Fragment key={`fb-text-${i}`}>{tok.value}</React.Fragment>;
            }
            const subGrade = grade?.subResults?.find((s) => s.blankId === tok.blankId);
            const val = currentMap[tok.blankId] ?? '';
            const inputBorder = subGrade
              ? subGrade.isCorrect
                ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                : 'border-red-400 bg-red-50 text-red-900'
              : 'border-blue-300 bg-white focus:border-blue-600';

            return (
              <input
                key={`fb-blank-${tok.blankId}-${i}`}
                type="text"
                aria-label={`填空题第 ${tok.blankId} 空`}
                data-testid={`engine-fb-${ex.id}-${tok.blankId}`}
                disabled={Boolean(grade)}
                value={val}
                onChange={(e) =>
                  handleAnswerChange(ex.id, {
                    ...currentMap,
                    [tok.blankId]: e.target.value,
                  })
                }
                placeholder={`(${tok.blankId}) 输入英文...`}
                className={`inline-block mx-1.5 px-2.5 py-0.5 w-36 text-sm font-mono rounded-lg border focus:outline-none ${inputBorder}`}
              />
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2 text-xs text-slate-500">
          {ex.blanks.map((b, idx) => (
            <span
              key={b.blankId}
              className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-600"
            >
              空 ({idx + 1}) {b.hint || '请填写恰当词形'}
            </span>
          ))}
        </div>

        {grade?.subResults && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {grade.subResults.map((sub) => (
              <div
                key={sub.blankId}
                className={`p-2.5 rounded-lg border ${
                  sub.isCorrect
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <span className="font-semibold">{sub.label}：</span>
                你的填写 <span className="font-mono">{sub.userAnswer}</span> · 标准答案{' '}
                <strong className="font-mono">{sub.expectedAnswer}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderCloze = (ex: ClozeExercise, grade?: ExerciseGradeResult) => {
    const currentMap =
      answers[ex.id] && typeof answers[ex.id] === 'object' && !Array.isArray(answers[ex.id])
        ? (answers[ex.id] as Record<string, string>)
        : {};
    const activeBlankId = activeClozeBlankByEx[ex.id] || ex.blanks[0]?.blankId || '';
    const activeBlank = ex.blanks.find((b) => b.blankId === activeBlankId) ?? ex.blanks[0];
    const tokens = splitTemplateTokens(ex.passageTemplate);

    return (
      <div className="space-y-4">
        {ex.title && (
          <div className="text-sm font-semibold text-slate-900">
            短文标题：{ex.title}
          </div>
        )}

        {/* Passage with inline interactive blank buttons */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm sm:text-base leading-8 text-slate-900">
          {tokens.map((tok, i) => {
            if (tok.type === 'text') {
              return <React.Fragment key={`cloze-text-${i}`}>{tok.value}</React.Fragment>;
            }
            const blank = ex.blanks.find((b) => b.blankId === tok.blankId);
            if (!blank) return null;
            const chosenKey = currentMap[blank.blankId] ?? '';
            const chosenOpt = blank.options.find((o) => o.key === chosenKey);
            const subGrade = grade?.subResults?.find((s) => s.blankId === blank.blankId);
            const isActive = activeBlank?.blankId === blank.blankId;

            let chipClass = 'border-slate-300 bg-white text-slate-700 hover:border-blue-400';
            if (subGrade) {
              chipClass = subGrade.isCorrect
                ? 'border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold'
                : 'border-red-400 bg-red-50 text-red-900 font-semibold';
            } else if (isActive) {
              chipClass = 'border-blue-600 bg-blue-600 text-white font-semibold';
            } else if (chosenOpt) {
              chipClass = 'border-blue-300 bg-blue-50 text-blue-900 font-medium';
            }

            return (
              <button
                key={`cloze-blank-${blank.blankId}-${i}`}
                type="button"
                data-testid={`engine-cloze-slot-${ex.id}-${blank.blankId}`}
                onClick={() =>
                  setActiveClozeBlankByEx((prev) => ({ ...prev, [ex.id]: blank.blankId }))
                }
                className={`inline-flex items-center gap-1 mx-1 px-2.5 py-0.5 rounded-lg border text-xs sm:text-sm transition-colors align-baseline ${chipClass}`}
              >
                <span className="font-mono">({blank.index})</span>
                <span>{chosenOpt ? chosenOpt.label : '_____'}</span>
              </button>
            );
          })}
        </div>

        {/* Active Blank Options Panel */}
        {activeBlank && (
          <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold text-slate-800">
                正在作答第 ({activeBlank.index}) 空
              </span>
              <div className="flex items-center gap-1.5">
                {ex.blanks.map((b) => {
                  const filled = Boolean(currentMap[b.blankId]);
                  const active = b.blankId === activeBlank.blankId;
                  return (
                    <button
                      key={b.blankId}
                      type="button"
                      onClick={() =>
                        setActiveClozeBlankByEx((prev) => ({ ...prev, [ex.id]: b.blankId }))
                      }
                      className={`w-6 h-6 rounded text-xs font-mono border ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : filled
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      {b.index}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {activeBlank.options.map((opt) => {
                const chosen = currentMap[activeBlank.blankId] === opt.key;
                const isCorrectOpt = opt.key === activeBlank.correctOptionKey;
                let btnStyle = 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50';
                if (grade) {
                  if (isCorrectOpt) {
                    btnStyle = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-medium';
                  } else if (chosen) {
                    btnStyle = 'border-red-400 bg-red-50 text-red-900';
                  }
                } else if (chosen) {
                  btnStyle = 'border-blue-600 bg-blue-50 text-blue-950 font-medium';
                }

                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={Boolean(grade)}
                    data-testid={`engine-cloze-opt-${ex.id}-${activeBlank.blankId}-${opt.key}`}
                    onClick={() => {
                      const nextMap = { ...currentMap, [activeBlank.blankId]: opt.key };
                      handleAnswerChange(ex.id, nextMap);
                      // 自动跳转到下一个未填空格，提升完形填空作答流畅度
                      const nextBlank = ex.blanks.find(
                        (b) => b.index > activeBlank.index && !nextMap[b.blankId],
                      );
                      if (nextBlank) {
                        setActiveClozeBlankByEx((prev) => ({ ...prev, [ex.id]: nextBlank.blankId }));
                      }
                    }}
                    className={`p-2.5 rounded-lg border text-left text-xs sm:text-sm transition-colors flex items-center gap-2 ${btnStyle}`}
                  >
                    <span className="font-mono font-semibold text-slate-500">{opt.key}.</span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {grade?.subResults && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                {grade.subResults.map((sub) => (
                  <div
                    key={sub.blankId}
                    className={`p-2 rounded-lg flex flex-wrap items-center justify-between gap-2 ${
                      sub.isCorrect ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-900'
                    }`}
                  >
                    <div>
                      <strong className="font-mono">{sub.label}</strong> 你的选择：{sub.userAnswer}{' '}
                      · 正确答案：<strong>{sub.expectedAnswer}</strong>
                      {sub.explanationZh && (
                        <span className="text-slate-600 ml-2">（{sub.explanationZh}）</span>
                      )}
                    </div>
                    <span className="font-medium">{sub.isCorrect ? '正确' : '错误'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6" data-testid="core-practice-engine-view">
      {/* Header & Dynamic Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                可扩展核心练习引擎（单选 / 多选 / 填空 / 完形填空）
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              由解耦的 <code className="font-mono text-slate-800">CorePracticeEngine</code>{' '}
              驱动，支持从外部数据库按题型与难度动态注题、实时作答与自动按空判分。
            </p>
          </div>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回测验大厅</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 text-slate-500">
              <Filter className="w-3.5 h-3.5" />
              <span>动态筛选：</span>
            </span>
            <select
              aria-label="按难度筛选练习题"
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value as 'all' | ExerciseDifficulty)}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
            >
              <option value="all">全部难度</option>
              <option value="basic">基础巩固</option>
              <option value="intermediate">同步进阶</option>
              <option value="advanced">拔高拓展</option>
              <option value="zhongkao">中考冲刺</option>
            </select>

            <select
              aria-label="按题型筛选练习题"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as 'all' | ExerciseKind)}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
            >
              <option value="all">全部题型</option>
              {engine.listSupportedKinds().map((item) => (
                <option key={item.kind} value={item.kind}>
                  {item.labelZh}
                </option>
              ))}
            </select>
          </div>

          <div className="text-slate-600 font-mono tabular-nums">
            已作答 {answeredCount} / {exercises.length} 题
          </div>
        </div>
      </div>

      {/* Grading Summary Banner */}
      {report && (
        <div
          data-testid="core-engine-grade-report"
          className="bg-white border border-blue-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
              <Sparkles className="w-4 h-4" />
              <span>自动判分已完成</span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="font-display text-2xl font-bold font-mono tabular-nums text-blue-700">
                {report.earnedPoints} / {report.totalPoints} 分
              </span>
              <span className="text-sm text-slate-600 tabular-nums">
                全对 {report.correctQuestionCount} / {report.totalQuestionCount} 题 · 综合得分率{' '}
                {report.accuracyPct}%
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAndStartSession(difficultyFilter, kindFilter)}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>重新作答本组题目</span>
          </button>
        </div>
      )}

      {/* Exercise Cards */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          正在从题库提供者动态加载题目...
        </div>
      ) : exercises.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          当前难度与题型筛选条件下暂无题目，请切换筛选条件。
        </div>
      ) : (
        <div className="space-y-4">
          {exercises.map((ex, idx) => {
            const grade = gradeByExerciseId.get(ex.id);
            const customRenderer = customRenderers?.[ex.kind];

            return (
              <section
                key={ex.id}
                data-testid={`core-engine-card-${ex.id}`}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">Q{idx + 1}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                      {KIND_LABELS[ex.kind] ?? ex.kind}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {EXERCISE_DIFFICULTY_LABELS[ex.difficulty]}
                    </span>
                    <span>
                      {ex.knowledgeLabel} · {ex.points} 分
                    </span>
                  </div>

                  {grade && (
                    <span
                      data-testid={`core-engine-grade-badge-${ex.id}`}
                      className={`inline-flex items-center gap-1 font-semibold ${
                        grade.isCorrect
                          ? 'text-emerald-700'
                          : grade.scoreRatio > 0
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {grade.isCorrect ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      <span>
                        {grade.isCorrect
                          ? `回答正确 (+${grade.earnedPoints}分)`
                          : grade.scoreRatio > 0
                            ? `部分正确 (+${grade.earnedPoints}/${grade.maxPoints}分)`
                            : `回答有误 (0/${grade.maxPoints}分)`}
                      </span>
                    </span>
                  )}
                </div>

                {/* 展示题目题干前，统一通过 ContextContent 自动渲染阅读文本、听力脚本或情境背景 */}
                <ContextContent question={ex} ttsRate={ttsRate} />

                <div className="text-sm sm:text-base font-medium text-slate-900 whitespace-pre-line">
                  {ex.prompt}
                </div>

                {customRenderer
                  ? customRenderer({
                      exercise: ex,
                      answer: answers[ex.id],
                      onChange: (val) => handleAnswerChange(ex.id, val),
                      grade,
                      disabled: Boolean(grade),
                    })
                  : ex.kind === 'single_choice'
                    ? renderSingleChoice(ex as SingleChoiceExercise, grade)
                    : ex.kind === 'multiple_choice'
                      ? renderMultipleChoice(ex as MultipleChoiceExercise, grade)
                      : ex.kind === 'fill_blank'
                        ? renderFillBlank(ex as FillBlankExercise, grade)
                        : ex.kind === 'cloze'
                          ? renderCloze(ex as ClozeExercise, grade)
                          : (
                              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                                题型 "{ex.kind}" 尚未配置前端渲染器，请通过 customRenderers 扩展。
                              </div>
                            )}

                {grade && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1">
                    <div className="text-slate-700">
                      <strong className="text-slate-900">参考答案：</strong>
                      <span className="text-emerald-700 font-medium">
                        {grade.formattedCorrectAnswer}
                      </span>
                    </div>
                    <div className="text-slate-600 leading-relaxed">
                      <strong className="text-slate-800">解析：</strong>
                      {grade.explanationZh}
                    </div>
                  </div>
                )}
              </section>
            );
          })}

          {!report && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                data-testid="core-engine-submit-btn"
                onClick={() => void handleSubmitAll()}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors"
              >
                提交答卷并自动判分
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
