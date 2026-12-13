import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDashed,
  GitBranch,
  GraduationCap,
} from 'lucide-react';
import type {
  BookId,
  CurriculumUnit,
  GrammarPoint,
  MistakeRecord,
  TextbookVolume,
  UnitProgressState,
  VocabProgressRecord,
  VocabularyWord,
} from '../types/learning';
import type { KnowledgeMasteryRecord, KnowledgeMasteryStatus } from '../engine/knowledgeMastery';
import {
  buildKnowledgeNavigationTree,
  PRIORITY_META,
  type KnowledgePriorityTier,
  type KnowledgeTreeBranch,
  type KnowledgeTreeLeafNode,
} from '../utils/knowledgeTreeBuilder';

interface KnowledgeTreeNavCardProps {
  books: TextbookVolume[];
  units: CurriculumUnit[];
  grammar: GrammarPoint[];
  vocabulary: VocabularyWord[];
  unitProgress: Record<string, UnitProgressState>;
  vocabProgress: Record<string, VocabProgressRecord>;
  completedGrammarIds: string[];
  mistakes: MistakeRecord[];
  knowledgeMastery?: Record<string, KnowledgeMasteryRecord>;
  currentBookId?: BookId;
  onOpenGrammar: (grammarId: string) => void;
  onOpenUnit: (unitId: string) => void;
}

type TreeFilterMode = 'all' | 'urgent' | 'grammar' | 'units';

const KTREE_EXPANDED_STORAGE_KEY = 'emb_knowledge_tree_expanded_v1';

function loadInitialCardExpanded(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const saved = window.localStorage.getItem(KTREE_EXPANDED_STORAGE_KEY);
    if (saved === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function renderStatusIcon(status: KnowledgeMasteryStatus) {
  if (status === 'mastered') {
    return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />;
  }
  if (status === 'not_mastered') {
    return <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />;
  }
  if (status === 'vague') {
    return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />;
  }
  return <CircleDashed className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />;
}

function statusLabelZh(status: KnowledgeMasteryStatus): string {
  switch (status) {
    case 'mastered':
      return '已掌握';
    case 'vague':
      return '模糊待巩固';
    case 'not_mastered':
      return '未掌握';
    default:
      return '待学习';
  }
}

export const KnowledgeTreeNavCard: React.FC<KnowledgeTreeNavCardProps> = ({
  books,
  units,
  grammar,
  vocabulary,
  unitProgress,
  vocabProgress,
  completedGrammarIds,
  mistakes,
  knowledgeMastery,
  currentBookId,
  onOpenGrammar,
  onOpenUnit,
}) => {
  const tree = useMemo(
    () =>
      buildKnowledgeNavigationTree({
        books,
        units,
        grammar,
        vocabulary,
        unitProgress,
        vocabProgress,
        completedGrammarIds,
        mistakes,
        knowledgeMastery,
        currentBookId,
      }),
    [
      books,
      units,
      grammar,
      vocabulary,
      unitProgress,
      vocabProgress,
      completedGrammarIds,
      mistakes,
      knowledgeMastery,
      currentBookId,
    ],
  );

  const [isCardExpanded, setIsCardExpanded] = useState<boolean>(() =>
    loadInitialCardExpanded(),
  );
  const [filterMode, setFilterMode] = useState<TreeFilterMode>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    () => tree.branches[0]?.id ?? '',
  );
  const [expandedGroups, setExpandedGroups] = useState<{ grammar: boolean; units: boolean }>({
    grammar: true,
    units: true,
  });

  const handleToggleCardExpanded = () => {
    setIsCardExpanded((prev) => {
      const next = !prev;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(KTREE_EXPANDED_STORAGE_KEY, String(next));
        }
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const visibleBranches = useMemo<KnowledgeTreeBranch[]>(() => {
    return tree.branches
      .filter((branch) => {
        if (filterMode === 'grammar') return branch.branchType === 'grammar_category';
        if (filterMode === 'units') return branch.branchType === 'textbook_book';
        return true;
      })
      .map((branch) => {
        if (filterMode !== 'urgent') return branch;
        return {
          ...branch,
          nodes: branch.nodes.filter(
            (n) => n.priorityTier === 'P0' || n.priorityTier === 'P1',
          ),
        };
      })
      .filter((branch) => (filterMode === 'urgent' ? branch.nodes.length > 0 : true));
  }, [tree.branches, filterMode]);

  const activeBranch = useMemo(() => {
    return (
      visibleBranches.find((b) => b.id === selectedBranchId) ?? visibleBranches[0] ?? null
    );
  }, [visibleBranches, selectedBranchId]);

  const grammarBranches = visibleBranches.filter((b) => b.branchType === 'grammar_category');
  const unitBranches = visibleBranches.filter((b) => b.branchType === 'textbook_book');

  const anyGroupExpanded =
    (grammarBranches.length > 0 && expandedGroups.grammar) ||
    (unitBranches.length > 0 && expandedGroups.units);

  const handleToggleAllGroups = () => {
    const next = !anyGroupExpanded;
    setExpandedGroups({ grammar: next, units: next });
  };

  const handleOpenNode = (node: KnowledgeTreeLeafNode) => {
    if (node.targetType === 'grammar' && node.grammarId) {
      onOpenGrammar(node.grammarId);
    } else if (node.targetType === 'unit' && node.unitId) {
      onOpenUnit(node.unitId);
    }
  };

  return (
    <section
      data-testid="knowledge-tree-nav-card"
      aria-label="知识点掌握度可视化导航栏"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      {/* Header & Priority Overview */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-slate-900">
              知识点掌握度知识树导航
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            按语法体系与六册教材单元构建知识树，实时标注学习优先级（P0–P3），点击任意节点直达对应语法精讲或单元课文
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
          <span className="text-slate-600">
            总掌握率{' '}
            <strong className="font-mono text-slate-900">
              {tree.masteredNodes}/{tree.totalNodes} ({tree.overallMasteryPct}%)
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">
            |
          </span>
          {(['P0', 'P1', 'P2', 'P3'] as KnowledgePriorityTier[]).map((tier) => (
            <span key={tier} className={`font-medium ${PRIORITY_META[tier].textClass}`}>
              {PRIORITY_META[tier].shortLabelZh} {tree.countsByPriority[tier]}
            </span>
          ))}
          <button
            type="button"
            data-testid="ktree-toggle-collapse-btn"
            aria-expanded={isCardExpanded}
            aria-controls="knowledge-tree-explorer-body"
            onClick={handleToggleCardExpanded}
            className="ml-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isCardExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>收起</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>展开</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isCardExpanded && (
        <div id="knowledge-tree-explorer-body" data-testid="ktree-body" className="space-y-5">

      {/* Filter Bar + Top Urgent Priority Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div
          role="tablist"
          aria-label="知识树筛选视图"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
        >
          {(
            [
              { id: 'all', label: '全部知识树' },
              { id: 'grammar', label: '语法体系分支' },
              { id: 'units', label: '同步单元分支' },
              {
                id: 'urgent',
                label: `高优待攻克 (${tree.countsByPriority.P0 + tree.countsByPriority.P1})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterMode === tab.id}
              data-testid={`ktree-filter-${tab.id}`}
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {tree.topPriorityNodes.length > 0 && (
          <div className="text-xs text-slate-500">
            点击下方树节点即可直接跳转对应语法或教材单元
          </div>
        )}
      </div>

      {/* Hierarchical Knowledge Tree Split Explorer */}
      {visibleBranches.length === 0 ? (
        <div
          data-testid="ktree-empty-urgent"
          className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600 space-y-2"
        >
          <div>当前没有处于 P0 / P1 高优先级的薄弱或逾期知识点，继续保持日常复习节奏！</div>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            查看全部知识树节点
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Zone: Knowledge Tree Trunk & First-Level Branches */}
          <div
            aria-label="知识树分支目录"
            className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 pb-2 border-b border-slate-200/80">
              <span>初中英语知识树主干</span>
              <div className="flex items-center gap-2">
                <span className="font-mono tabular-nums text-slate-500">
                  {visibleBranches.length} 条分支
                </span>
                <button
                  type="button"
                  data-testid="ktree-toggle-all-groups-btn"
                  onClick={handleToggleAllGroups}
                  className="text-[11px] font-medium text-blue-700 hover:text-blue-800 bg-white border border-slate-200 hover:border-blue-300 rounded px-2 py-0.5 cursor-pointer"
                >
                  {anyGroupExpanded ? '全部收起' : '全部展开'}
                </button>
              </div>
            </div>

            {/* Branch Group 1: Grammar Tree */}
            {grammarBranches.length > 0 && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  aria-expanded={expandedGroups.grammar}
                  onClick={() =>
                    setExpandedGroups((prev) => ({ ...prev, grammar: !prev.grammar }))
                  }
                  className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900 py-1 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    {expandedGroups.grammar ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <GraduationCap className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                    <span>语法体系树</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {grammarBranches.length} 枝
                  </span>
                </button>

                {expandedGroups.grammar && (
                  <div className="relative pl-4 space-y-1.5 before:content-[''] before:absolute before:left-1.5 before:top-1 before:bottom-1 before:w-px before:bg-slate-300">
                    {grammarBranches.map((branch) => {
                      const isSelected = activeBranch?.id === branch.id;
                      const prioMeta = PRIORITY_META[branch.highestPriority];
                      return (
                        <button
                          key={branch.id}
                          type="button"
                          data-testid={`ktree-branch-${branch.id}`}
                          onClick={() => setSelectedBranchId(branch.id)}
                          className={`relative w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2.5 before:h-px before:bg-slate-300 ${
                            isSelected
                              ? 'bg-white border-blue-500 text-slate-900 shadow-2xs'
                              : 'bg-white/80 border-slate-200/90 text-slate-700 hover:border-blue-300 hover:bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{branch.label}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              已掌握 {branch.masteredCount}/{branch.totalCount}（{branch.masteryRatePct}%）
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${prioMeta.textClass}`}
                          >
                            {branch.urgentCount > 0 ? `${prioMeta.shortLabelZh} · ${branch.urgentCount}项` : prioMeta.shortLabelZh}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Branch Group 2: Textbook Unit Tree */}
            {unitBranches.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  aria-expanded={expandedGroups.units}
                  onClick={() =>
                    setExpandedGroups((prev) => ({ ...prev, units: !prev.units }))
                  }
                  className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900 py-1 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    {expandedGroups.units ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <BookOpen className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>同步单元树（七上–九下）</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {unitBranches.length} 册
                  </span>
                </button>

                {expandedGroups.units && (
                  <div className="relative pl-4 space-y-1.5 before:content-[''] before:absolute before:left-1.5 before:top-1 before:bottom-1 before:w-px before:bg-slate-300">
                    {unitBranches.map((branch) => {
                      const isSelected = activeBranch?.id === branch.id;
                      const prioMeta = PRIORITY_META[branch.highestPriority];
                      return (
                        <button
                          key={branch.id}
                          type="button"
                          data-testid={`ktree-branch-${branch.id}`}
                          onClick={() => setSelectedBranchId(branch.id)}
                          className={`relative w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2.5 before:h-px before:bg-slate-300 ${
                            isSelected
                              ? 'bg-white border-blue-500 text-slate-900 shadow-2xs'
                              : 'bg-white/80 border-slate-200/90 text-slate-700 hover:border-blue-300 hover:bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{branch.label}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              已掌握 {branch.masteredCount}/{branch.totalCount}（{branch.masteryRatePct}%）
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${prioMeta.textClass}`}
                          >
                            {branch.urgentCount > 0 ? `${prioMeta.shortLabelZh} · ${branch.urgentCount}项` : prioMeta.shortLabelZh}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Zone: Leaf Nodes of Selected Tree Branch */}
          <div className="lg:col-span-7 space-y-3">
            {activeBranch && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{activeBranch.label}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">{activeBranch.descriptionZh}</p>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-600">
                    节点掌握 {activeBranch.masteredCount}/{activeBranch.totalCount} · {activeBranch.masteryRatePct}%
                  </div>
                </div>

                {/* Branch Leaf Nodes with hairline tree connectors */}
                <div className="relative pl-4 space-y-2.5 max-h-[560px] overflow-y-auto pr-1 before:content-[''] before:absolute before:left-1.5 before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                  {activeBranch.nodes.map((node) => {
                    const prio = PRIORITY_META[node.priorityTier];
                    return (
                      <button
                        key={node.id}
                        type="button"
                        data-testid={node.id}
                        onClick={() => handleOpenNode(node)}
                        className="relative w-full text-left rounded-lg border border-slate-200 hover:border-blue-400 bg-white hover:bg-blue-50/40 px-3.5 py-2.5 transition-colors cursor-pointer flex items-center justify-between gap-3 before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2.5 before:h-px before:bg-slate-200 focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="mt-0.5">{renderStatusIcon(node.masteryStatus)}</div>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                {node.label}
                              </span>
                              <span className={`text-[11px] font-semibold ${prio.textClass}`}>
                                {node.priorityLabelZh}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                              <span>{statusLabelZh(node.masteryStatus)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                掌握度 {node.masteryPct}%
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{node.actionHintZh}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0">
                          <span>
                            {node.targetType === 'grammar' ? '语法精讲' : '进入单元'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
        </div>
      )}
    </section>
  );
};
