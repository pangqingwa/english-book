import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Compass,
  Lightbulb,
  Network,
  Play,
  X,
} from 'lucide-react';
import type {
  CurriculumUnit,
  GrammarPoint,
  NavSectionId,
  QuizQuestion,
  TextbookVolume,
  UnitProgressState,
  VocabProgressRecord,
} from '../types/learning';
import {
  MASTERY_STATUS_META,
  type KnowledgeMasteryRecord,
  type KnowledgePointDescriptor,
} from '../engine/knowledgeMastery';
import {
  buildKnowledgeBubbleDataset,
  KNOWLEDGE_DOMAIN_VISUALS,
  matchKnowledgePointFromBundle,
  type BubbleScopeMode,
  type KnowledgeBubbleNode,
  type KnowledgeBundleLike,
} from '../utils/knowledgeBubbleData';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';
import type { QuizLaunchPreset } from './UnifiedQuizView';

interface KnowledgeBubbleMapD3Props {
  catalog: KnowledgePointDescriptor[];
  /** 现有教材与考点 bundle 数据结构，供点击未掌握气泡时按 knowledgeId 匹配核心教材单元与语法考点 */
  bundle?: KnowledgeBundleLike;
  books?: TextbookVolume[];
  units?: CurriculumUnit[];
  grammar?: GrammarPoint[];
  questions?: QuizQuestion[];
  knowledgeMastery: Record<string, KnowledgeMasteryRecord>;
  vocabProgress?: Record<string, VocabProgressRecord>;
  unitProgress?: Record<string, UnitProgressState>;
  onNavigateModule?: (section: NavSectionId) => void;
  onOpenUnit?: (unitId: string) => void;
  onLaunchAdaptiveQuiz?: (preset: QuizLaunchPreset) => void;
}

interface PackHierarchyDatum {
  id: string;
  packValue?: number;
  node?: KnowledgeBubbleNode;
  children?: PackHierarchyDatum[];
}

const VIEWBOX_WIDTH = 760;
const VIEWBOX_HEIGHT = 380;

const DARK_DOMAIN_BUBBLE_PALETTES: Record<
  string,
  { fill: string; fillHover: string; stroke: string; textColor: string }
> = {
  grammar: { fill: '#172A4A', fillHover: '#1E3A63', stroke: '#60A5FA', textColor: '#DBEAFE' },
  vocabulary: { fill: '#12382C', fillHover: '#184B3B', stroke: '#34D399', textColor: '#D1FAE5' },
  reading: { fill: '#222452', fillHover: '#2D306B', stroke: '#818CF8', textColor: '#E0E7FF' },
  listening: { fill: '#133247', fillHover: '#1A435E', stroke: '#38BDF8', textColor: '#E0F2FE' },
  pronunciation: { fill: '#3A2B14', fillHover: '#4C391B', stroke: '#FBBF24', textColor: '#FEF3C7' },
  writing: { fill: '#31204A', fillHover: '#422B63', stroke: '#C084FC', textColor: '#F3E8FF' },
};

function getBubbleColors(
  node: KnowledgeBubbleNode,
  isNight = false,
): {
  fill: string;
  fillHover: string;
  stroke: string;
  textColor: string;
  isDashed: boolean;
} {
  if (node.status === 'not_mastered') {
    if (isNight) {
      return {
        fill: '#3B1A22',
        fillHover: '#4E222D',
        stroke: '#F87171',
        textColor: '#FECACA',
        isDashed: true,
      };
    }
    return {
      fill: '#FEE2E2',
      fillHover: '#FECACA',
      stroke: '#DC2626',
      textColor: '#7F1D1D',
      isDashed: true,
    };
  }
  if (isNight) {
    const mapped = DARK_DOMAIN_BUBBLE_PALETTES[node.domain];
    if (mapped) {
      return { ...mapped, isDashed: false };
    }
  }
  return {
    fill: node.fill,
    fillHover: node.fillHover,
    stroke: node.stroke,
    textColor: node.textColor,
    isDashed: false,
  };
}

/**
 * 按气泡半径将中英文混合知识点名称安全切分为 1–2 行，避免英文单词被从中间生硬截断或文字溢出圆形边界
 */
function formatBubbleLines(label: string, radius: number): string[] {
  const clean = label.trim();
  if (radius < 22) return [];
  const maxUnitsPerLine = Math.max(4, Math.floor((radius * 1.48) / 10.5));

  const measureUnits = (str: string) => {
    let units = 0;
    for (const ch of str) {
      units += ch.charCodeAt(0) > 127 ? 1 : 0.56;
    }
    return units;
  };

  if (measureUnits(clean) <= maxUnitsPerLine) {
    return [clean];
  }

  // 将文本拆分为英文单词 / 单个中文字符 / 空白符，优先在词边界换行
  const tokens = clean.match(/[A-Za-z0-9]+|[\u4e00-\u9fa5]|[^\sA-Za-z0-9\u4e00-\u9fa5]|\s+/g) ?? [
    clean,
  ];
  const lines: string[] = [];
  let current = '';

  for (const tok of tokens) {
    if (lines.length === 2) break;
    const candidate = current ? current + tok : tok.trimStart();
    if (measureUnits(candidate) <= maxUnitsPerLine) {
      current = candidate;
    } else if (current.length > 0) {
      lines.push(current.trimEnd());
      current = tok.trimStart();
      // 若单个超长英文词超过单行容量，安全截断
      if (measureUnits(current) > maxUnitsPerLine) {
        let sliced = '';
        for (const ch of current) {
          if (measureUnits(sliced + ch) > maxUnitsPerLine - 1) break;
          sliced += ch;
        }
        current = sliced;
      }
    } else {
      let sliced = '';
      for (const ch of tok) {
        if (measureUnits(sliced + ch) > maxUnitsPerLine - 1) break;
        sliced += ch;
      }
      current = sliced;
    }
  }

  if (lines.length < 2 && current.trim()) {
    lines.push(current.trim());
  }

  const maxLines = radius >= 38 ? 2 : 1;
  const result = lines.slice(0, maxLines);
  const renderedText = result.join('').replace(/\s+/g, '');
  const originalCompact = clean.replace(/\s+/g, '');
  if (renderedText.length < originalCompact.length && result.length > 0) {
    const lastIdx = result.length - 1;
    const last = result[lastIdx];
    result[lastIdx] = last.length > 1 ? `${last.slice(0, -1)}…` : '…';
  }
  return result;
}

export const KnowledgeBubbleMapD3: React.FC<KnowledgeBubbleMapD3Props> = ({
  catalog,
  bundle,
  books = [],
  units = [],
  grammar = [],
  questions = [],
  knowledgeMastery,
  vocabProgress,
  unitProgress,
  onNavigateModule,
  onOpenUnit,
  onLaunchAdaptiveQuiz,
}) => {
  const themeMode = useDocumentThemeMode();
  const chartPalette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [scope, setScope] = useState<BubbleScopeMode>('mastered');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [activeNode, setActiveNode] = useState<KnowledgeBubbleNode | null>(null);
  const [unmasteredModalNode, setUnmasteredModalNode] = useState<KnowledgeBubbleNode | null>(null);

  const onNavigateModuleRef = useRef(onNavigateModule);
  const onOpenUnitRef = useRef(onOpenUnit);
  onNavigateModuleRef.current = onNavigateModule;
  onOpenUnitRef.current = onOpenUnit;

  const effectiveBundle = useMemo<KnowledgeBundleLike>(
    () =>
      bundle ?? {
        books,
        units,
        grammar,
        questions,
      },
    [bundle, books, units, grammar, questions],
  );

  const dataset = useMemo(
    () =>
      buildKnowledgeBubbleDataset({
        knowledgeMastery,
        catalog,
        vocabProgress,
        unitProgress,
        scope,
        domainFilter,
      }),
    [knowledgeMastery, catalog, vocabProgress, unitProgress, scope, domainFilter],
  );

  const unmasteredModalDetail = useMemo(() => {
    if (!unmasteredModalNode) return null;
    return matchKnowledgePointFromBundle(
      unmasteredModalNode.id,
      effectiveBundle,
      unmasteredModalNode,
    );
  }, [unmasteredModalNode, effectiveBundle]);

  // ESC 关闭未掌握知识点详情弹窗
  useEffect(() => {
    if (!unmasteredModalNode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUnmasteredModalNode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [unmasteredModalNode]);

  // 若切换筛选后当前 domainFilter 下无节点，自动回到全部领域
  useEffect(() => {
    if (
      domainFilter !== 'all' &&
      !dataset.availableDomains.some((d) => d.domain === domainFilter)
    ) {
      setDomainFilter('all');
    }
  }, [domainFilter, dataset.availableDomains]);

  useEffect(() => {
    setActiveNode((prev) => {
      if (prev && dataset.nodes.some((n) => n.id === prev.id)) {
        return dataset.nodes.find((n) => n.id === prev.id) ?? null;
      }
      return dataset.nodes[0] ?? null;
    });
  }, [dataset.nodes]);

  const navigateToPracticeModule = (node: KnowledgeBubbleNode) => {
    if (node.targetSection === 'curriculum' && node.unitId && onOpenUnitRef.current) {
      onOpenUnitRef.current(node.unitId);
      return;
    }
    onNavigateModuleRef.current?.(node.targetSection);
  };

  const handleBubbleActivate = (node: KnowledgeBubbleNode) => {
    // 未掌握气泡：打开重点教材单元与考点说明弹窗（弹窗内可直接跳转练习或进入重点教材单元）
    if (node.status === 'not_mastered') {
      setActiveNode(node);
      setUnmasteredModalNode(node);
      return;
    }
    navigateToPracticeModule(node);
  };

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    if (dataset.nodes.length === 0) {
      return;
    }

    svg
      .attr('viewBox', `0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`)
      .attr('role', 'img')
      .attr(
        'aria-label',
        '知识点掌握图谱气泡图，气泡大小代表熟练度，点击气泡可跳转练习或查看未掌握考点说明',
      );

    // Subtle background dot-grid pattern for spatial clarity
    const defs = svg.append('defs');
    const pattern = defs
      .append('pattern')
      .attr('id', 'kp-bubble-dot-grid')
      .attr('width', 24)
      .attr('height', 24)
      .attr('patternUnits', 'userSpaceOnUse');
    pattern
      .append('circle')
      .attr('cx', 12)
      .attr('cy', 12)
      .attr('r', 1)
      .attr('fill', chartPalette.gridStroke);

    svg
      .append('rect')
      .attr('width', VIEWBOX_WIDTH)
      .attr('height', VIEWBOX_HEIGHT)
      .attr('fill', 'url(#kp-bubble-dot-grid)');

    const rootDatum: PackHierarchyDatum = {
      id: 'root',
      children: dataset.nodes.map((node) => ({
        id: node.id,
        packValue: node.packValue,
        node,
      })),
    };

    const hierarchy = d3
      .hierarchy<PackHierarchyDatum>(rootDatum)
      .sum((d) => d.packValue ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    // 当只有少量气泡（1~2个）时收紧容器尺寸，避免单个气泡撑满整个画布
    const nodeCount = dataset.nodes.length;
    const packWidth = nodeCount <= 2 ? Math.min(340, VIEWBOX_WIDTH) : VIEWBOX_WIDTH - 24;
    const packHeight = nodeCount <= 2 ? Math.min(280, VIEWBOX_HEIGHT) : VIEWBOX_HEIGHT - 24;
    const offsetX = (VIEWBOX_WIDTH - packWidth) / 2;
    const offsetY = (VIEWBOX_HEIGHT - packHeight) / 2;

    const packLayout = d3.pack<PackHierarchyDatum>().size([packWidth, packHeight]).padding(10);
    const leaves = packLayout(hierarchy).leaves();

    const stage = svg
      .append('g')
      .attr('transform', `translate(${offsetX}, ${offsetY})`);

    const bubbleGroups = stage
      .selectAll<SVGGElement, d3.HierarchyCircularNode<PackHierarchyDatum>>('g.kp-bubble-node')
      .data(leaves, (d) => d.data.id)
      .join('g')
      .attr('class', 'kp-bubble-node')
      .attr('transform', (d) => `translate(${d.x.toFixed(1)}, ${d.y.toFixed(1)})`)
      .attr('role', 'button')
      .attr('tabindex', 0)
      .attr('data-testid', (d) => `knowledge-bubble-${d.data.id}`)
      .attr('data-status', (d) => d.data.node?.status ?? 'mastered')
      .attr('data-proficiency', (d) => String(d.data.node?.proficiency ?? 0))
      .attr('data-radius', (d) => d.r.toFixed(1))
      .attr('data-target-section', (d) => d.data.node?.targetSection ?? 'quiz')
      .attr('aria-label', (d) => {
        const n = d.data.node!;
        const statusZh = MASTERY_STATUS_META[n.status].labelZh;
        return n.status === 'not_mastered'
          ? `未掌握知识点 ${n.label}，所属领域 ${n.domainLabelZh}，熟练度 ${n.proficiency}%，点击查看重点教材单元与考点说明`
          : `知识点 ${n.label}，状态 ${statusZh}，所属领域 ${n.domainLabelZh}，熟练度 ${n.proficiency}%，点击前往${n.targetModuleLabelZh}`;
      })
      .style('cursor', 'pointer')
      .style('outline', 'none');

    // Outer circle
    bubbleGroups
      .append('circle')
      .attr('class', 'kp-bubble-circle')
      .attr('r', 0)
      .attr('fill', (d) => getBubbleColors(d.data.node!, chartPalette.isNight).fill)
      .attr('stroke', (d) => getBubbleColors(d.data.node!, chartPalette.isNight).stroke)
      .attr('stroke-width', 1.75)
      .attr('stroke-dasharray', (d) =>
        getBubbleColors(d.data.node!, chartPalette.isNight).isDashed ? '5,3' : null,
      )
      .transition()
      .duration(220)
      .ease(d3.easeCubicOut)
      .attr('r', (d) => Math.max(18, d.r));

    // Inner proficiency arc ring
    bubbleGroups.each(function (d) {
      const n = d.data.node!;
      const palette = getBubbleColors(n, chartPalette.isNight);
      const r = Math.max(18, d.r);
      if (r < 26) return;
      const arcGen = d3
        .arc<unknown>()
        .innerRadius(r - 4.5)
        .outerRadius(r - 2)
        .startAngle(0)
        .endAngle((Math.min(100, n.proficiency) / 100) * Math.PI * 2)
        .cornerRadius(2);

      d3.select(this)
        .append('path')
        .attr('d', arcGen({}) ?? '')
        .attr('fill', palette.stroke)
        .attr('opacity', 0.55)
        .style('pointer-events', 'none');
    });

    // Label & proficiency typography inside each bubble
    bubbleGroups.each(function (d) {
      const n = d.data.node!;
      const palette = getBubbleColors(n, chartPalette.isNight);
      const r = Math.max(18, d.r);
      const group = d3.select(this);
      const lines = formatBubbleLines(n.label, r);

      const titleFontSize = r >= 58 ? 13 : r >= 42 ? 11.5 : 10;
      const scoreFontSize = r >= 52 ? 12 : r >= 34 ? 10.5 : 9.5;
      const isNotMastered = n.status === 'not_mastered';

      if (lines.length > 0) {
        const lineHeight = titleFontSize + 3;
        const startY =
          lines.length === 2
            ? -lineHeight * (isNotMastered && r >= 46 ? 0.72 : 0.55)
            : -Math.max(4, scoreFontSize * (isNotMastered && r >= 40 ? 0.85 : 0.45));

        const textEl = group
          .append('text')
          .attr('text-anchor', 'middle')
          .attr('fill', palette.textColor)
          .attr('font-size', `${titleFontSize}px`)
          .attr('font-weight', 600)
          .style('pointer-events', 'none')
          .style('user-select', 'none');

        lines.forEach((line, idx) => {
          textEl
            .append('tspan')
            .attr('x', 0)
            .attr('y', startY + idx * lineHeight)
            .text(line);
        });

        const scoreY = startY + lines.length * lineHeight + 2;
        group
          .append('text')
          .attr('text-anchor', 'middle')
          .attr('y', scoreY)
          .attr('fill', palette.stroke)
          .attr('font-size', `${scoreFontSize}px`)
          .attr('font-weight', 700)
          .style('font-variant-numeric', 'tabular-nums')
          .style('pointer-events', 'none')
          .style('user-select', 'none')
          .text(isNotMastered ? `未掌握 · ${n.proficiency}%` : `${n.proficiency}%`);
      } else {
        group
          .append('text')
          .attr('text-anchor', 'middle')
          .attr('dy', '0.35em')
          .attr('fill', palette.textColor)
          .attr('font-size', '9.5px')
          .attr('font-weight', 700)
          .style('font-variant-numeric', 'tabular-nums')
          .style('pointer-events', 'none')
          .style('user-select', 'none')
          .text(`${n.proficiency}%`);
      }
    });

    // Interactions: hover highlight, keyboard focus, click-to-navigate / open modal
    bubbleGroups
      .on('mouseenter', function (_event, d) {
        const n = d.data.node!;
        const palette = getBubbleColors(n, chartPalette.isNight);
        setActiveNode(n);
        d3.select(this)
          .raise()
          .select('circle.kp-bubble-circle')
          .transition()
          .duration(140)
          .attr('fill', palette.fillHover)
          .attr('stroke-width', 2.75);
      })
      .on('mouseleave', function (_event, d) {
        const n = d.data.node!;
        const palette = getBubbleColors(n, chartPalette.isNight);
        d3.select(this)
          .select('circle.kp-bubble-circle')
          .transition()
          .duration(140)
          .attr('fill', palette.fill)
          .attr('stroke-width', 1.75);
      })
      .on('focus', function (_event, d) {
        const n = d.data.node!;
        const palette = getBubbleColors(n, chartPalette.isNight);
        setActiveNode(n);
        d3.select(this)
          .raise()
          .select('circle.kp-bubble-circle')
          .attr('fill', palette.fillHover)
          .attr('stroke-width', 2.75);
      })
      .on('blur', function (_event, d) {
        const n = d.data.node!;
        const palette = getBubbleColors(n, chartPalette.isNight);
        d3.select(this)
          .select('circle.kp-bubble-circle')
          .attr('fill', palette.fill)
          .attr('stroke-width', 1.75);
      })
      .on('click', (_event, d) => {
        if (d.data.node) handleBubbleActivate(d.data.node);
      })
      .on('keydown', (event: KeyboardEvent, d) => {
        if ((event.key === 'Enter' || event.key === ' ') && d.data.node) {
          event.preventDefault();
          handleBubbleActivate(d.data.node);
        }
      });
  }, [dataset.nodes, chartPalette]);

  const hasEvaluatedButNoMastered =
    scope === 'mastered' &&
    dataset.masteredTotalCount === 0 &&
    dataset.evaluatedTotalCount > 0;

  return (
    <section
      data-testid="knowledge-bubble-map-d3"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Network className="w-5 h-5 text-blue-600 shrink-0" />
            <h3 className="font-display text-base font-bold text-slate-900">
              知识点掌握图谱（D3 熟练度气泡图）
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>气泡大小代表熟练度</span>
            <span aria-hidden="true">·</span>
            <span>点击已掌握气泡直达练习，点击未掌握气泡查看重点教材单元与考点说明</span>
            {dataset.nodes.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-700 font-medium">
                  已展示 {dataset.nodes.length} 项（平均熟练度 {dataset.averageProficiency}%）
                </span>
              </>
            )}
          </div>
        </div>

        {/* Scope Segmented Control */}
        <div
          role="group"
          aria-label="筛选图谱知识点范围"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs"
        >
          <button
            type="button"
            data-testid="bubble-scope-mastered"
            onClick={() => setScope('mastered')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
              scope === 'mastered'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            已掌握知识点 ({dataset.masteredTotalCount})
          </button>
          <button
            type="button"
            data-testid="bubble-scope-all"
            onClick={() => setScope('all_evaluated')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
              scope === 'all_evaluated'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            全部已评测 ({dataset.evaluatedTotalCount})
          </button>
        </div>
      </div>

      {/* Domain Filter Bar & Size Legend */}
      {dataset.availableDomains.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDomainFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                domainFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              全部领域
            </button>
            {dataset.availableDomains.map((dom) => {
              const visual = KNOWLEDGE_DOMAIN_VISUALS[dom.domain];
              const isSelected = domainFilter === dom.domain;
              return (
                <button
                  key={dom.domain}
                  type="button"
                  onClick={() => setDomainFilter(dom.domain)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                    style={{
                      backgroundColor: visual?.stroke ?? '#475569',
                    }}
                  />
                  <span>
                    {dom.labelZh} ({dom.count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-slate-500 whitespace-nowrap shrink-0">
            {scope === 'all_evaluated' && (
              <span className="inline-flex items-center gap-1.5 text-red-700">
                <span className="w-3 h-3 rounded-full border border-dashed border-red-600 bg-red-100 inline-block" />
                <span>红色虚线 = 未掌握（点击看考点弹窗）</span>
              </span>
            )}
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full border border-slate-400 bg-slate-100 inline-block" />
                <span className="w-3.5 h-3.5 rounded-full border border-slate-400 bg-slate-100 inline-block" />
                <span className="w-4.5 h-4.5 rounded-full border border-slate-400 bg-slate-100 inline-block" />
              </span>
              <span>气泡越大，熟练度越高</span>
            </span>
          </div>
        </div>
      )}

      {/* Main Bubble Canvas or Empty State */}
      {dataset.nodes.length === 0 ? (
        <div
          data-testid="knowledge-bubble-empty-state"
          className="rounded-xl bg-slate-50 border border-dashed border-slate-200 py-10 px-6 text-center space-y-3"
        >
          <Compass className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-800">
            {hasEvaluatedButNoMastered
              ? '暂未有达到「已掌握」标准的知识点'
              : '尚未点亮已掌握的知识点气泡'}
          </div>
          <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
            {hasEvaluatedButNoMastered
              ? `当前已有 ${dataset.evaluatedTotalCount} 个知识点正在巩固中，可点击右上角切换查看「全部已评测」，点击未掌握气泡可查看重点教材单元与考点说明。`
              : '完成语法随堂练、单词复习、单元检测，或在下方知识点列表中将熟悉考点标记为「已掌握」后，系统将通过 D3 自动生成熟练度气泡图谱。'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {hasEvaluatedButNoMastered && (
              <button
                type="button"
                onClick={() => setScope('all_evaluated')}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                查看全部已评测气泡 ({dataset.evaluatedTotalCount})
              </button>
            )}
            {onNavigateModule && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateModule('grammar')}
                  className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  前往语法学习中心
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateModule('quiz')}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  前往练习与测试中心
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="w-full rounded-xl border border-slate-200/90 bg-slate-50/40 overflow-hidden">
            <svg
              ref={svgRef}
              data-testid="knowledge-bubble-svg"
              className="w-full h-[340px] sm:h-[380px] block"
            />
          </div>

          {/* Active Bubble Detail Inspector & Direct Action Bar */}
          {activeNode && (
            <div
              data-testid="knowledge-bubble-inspector"
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: getBubbleColors(activeNode).stroke,
                    }}
                  />
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {activeNode.label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
                  <span>{activeNode.domainLabelZh}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      activeNode.status === 'not_mastered'
                        ? 'text-red-700 font-semibold'
                        : 'text-slate-700'
                    }
                  >
                    {MASTERY_STATUS_META[activeNode.status].labelZh}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-900 font-semibold">
                    熟练度 {activeNode.proficiency}%
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>保持率 {activeNode.retentionPct}%</span>
                  <span aria-hidden="true">·</span>
                  <span>练习 {activeNode.attemptCount} 次</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeNode.status === 'not_mastered' && (
                  <button
                    type="button"
                    data-testid="knowledge-bubble-open-detail-btn"
                    onClick={() => setUnmasteredModalNode(activeNode)}
                    className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>查看重点教材与考点</span>
                  </button>
                )}
                {(onNavigateModule || onOpenUnit) && (
                  <button
                    type="button"
                    data-testid="knowledge-bubble-jump-btn"
                    onClick={() => navigateToPracticeModule(activeNode)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <span>前往{activeNode.targetModuleLabelZh}练习</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Unmastered Knowledge Point Detail Modal (Key Textbook Units + Exam Point Explanation) */}
      {unmasteredModalDetail && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setUnmasteredModalNode(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unmastered-kp-modal-title"
            data-testid="unmastered-knowledge-modal"
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>未掌握考点诊断</span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-600">{unmasteredModalDetail.node.domainLabelZh}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    当前熟练度 {unmasteredModalDetail.node.proficiency}% / 保持率{' '}
                    {unmasteredModalDetail.node.retentionPct}%
                  </span>
                </div>
                <h4
                  id="unmastered-kp-modal-title"
                  className="font-display text-lg font-bold text-slate-900"
                >
                  {unmasteredModalDetail.node.label}
                </h4>
              </div>

              <button
                type="button"
                aria-label="关闭未掌握考点弹窗"
                data-testid="unmastered-modal-close-btn"
                onClick={() => setUnmasteredModalNode(null)}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-6 overflow-y-auto space-y-6">
              {/* Section 1: Core Textbook Unit Links */}
              <div className="space-y-3" data-testid="unmastered-modal-textbook-units">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>核心教材单元链接</span>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    ID: {unmasteredModalDetail.knowledgeId}
                  </span>
                </div>

                {unmasteredModalDetail.relatedUnits.length > 0 ? (
                  <div className="space-y-2.5">
                    {unmasteredModalDetail.relatedUnits.map((unit) => (
                      <div
                        key={unit.unitId}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-semibold text-slate-800">{unit.bookTitle}</span>
                            <span aria-hidden="true">·</span>
                            <span>{unit.unitNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>第 {unit.page} 页</span>
                            {unit.isDirectMatch && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-blue-700 font-medium">核心对应单元</span>
                              </>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-slate-900">
                            《{unit.title}》— {unit.themeZh}
                          </div>
                          <div className="text-xs text-slate-600 leading-relaxed">
                            单元重点：{unit.keyFocus}
                          </div>
                        </div>

                        {onOpenUnit && (
                          <button
                            type="button"
                            data-testid={`unmastered-modal-open-unit-${unit.unitId}`}
                            onClick={() => {
                              setUnmasteredModalNode(null);
                              onOpenUnit(unit.unitId);
                            }}
                            className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <span>直达教材单元</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                    该知识点属于跨册综合考点，建议直接前往对应专项模块强化训练。
                  </div>
                )}
              </div>

              {/* Section 2: Matched Grammar Exam Points from bundle */}
              {unmasteredModalDetail.matchedGrammarPoints.length > 0 && (
                <div className="space-y-3" data-testid="unmastered-modal-grammar-points">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Lightbulb className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>关联语法考点（教材知识库匹配）</span>
                    </div>
                    {onNavigateModule && (
                      <button
                        type="button"
                        onClick={() => {
                          setUnmasteredModalNode(null);
                          onNavigateModule('grammar');
                        }}
                        className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                      >
                        <span>前往语法中心精学</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {unmasteredModalDetail.matchedGrammarPoints.map((gp) => (
                      <div
                        key={gp.id}
                        className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-slate-900 text-sm">{gp.title}</span>
                          <span aria-hidden="true">·</span>
                          <span>{gp.category}</span>
                          {gp.isDirectMatch && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-blue-700 font-medium">精准命中考点</span>
                            </>
                          )}
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          {gp.plainExplanation}
                        </p>
                        {gp.structures.length > 0 && (
                          <div className="text-xs text-slate-600 space-y-1 pt-1">
                            {gp.structures.map((st, idx) => (
                              <div key={idx} className="font-mono text-[11px] text-slate-700 bg-slate-50 rounded px-2.5 py-1">
                                {st}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section 3: Exam Point Summary & Study Advice */}
              <div className="space-y-3" data-testid="unmastered-modal-exam-explanation">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Lightbulb className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>考点摘要与攻克建议</span>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {!unmasteredModalDetail.matchedGrammarPoints.some(
                    (gp) => gp.plainExplanation === unmasteredModalDetail.summaryZh,
                  ) && <p className="text-slate-900">{unmasteredModalDetail.summaryZh}</p>}

                  {unmasteredModalDetail.keyPoints.length > 0 && (
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-5">
                      {unmasteredModalDetail.keyPoints.map((kp, i) => (
                        <li key={i}>{kp}</li>
                      ))}
                    </ul>
                  )}

                  {unmasteredModalDetail.commonMistake && (
                    <div className="rounded-lg bg-red-50/70 border border-red-200/80 p-3 text-xs space-y-1">
                      <div className="font-semibold text-red-900">高频易错提醒</div>
                      <div className="text-red-800">
                        易错写法：<span className="line-through">{unmasteredModalDetail.commonMistake.wrong}</span>
                      </div>
                      <div className="text-emerald-800">
                        正确表达：<strong>{unmasteredModalDetail.commonMistake.right}</strong>
                      </div>
                      <div className="text-slate-600">
                        原因解析：{unmasteredModalDetail.commonMistake.reason}
                      </div>
                    </div>
                  )}

                  {unmasteredModalDetail.memoryTip && (
                    <div className="rounded-lg bg-blue-50/70 border border-blue-200/80 p-3 text-xs text-blue-950">
                      <strong>记忆口诀：</strong>
                      {unmasteredModalDetail.memoryTip}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
                    <strong className="text-slate-800">攻克建议：</strong>
                    {unmasteredModalDetail.studyAdviceZh}
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setUnmasteredModalNode(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
              >
                稍后再看
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {onLaunchAdaptiveQuiz && unmasteredModalDetail.relatedQuestionIds.length > 0 && (
                  <button
                    type="button"
                    data-testid="unmastered-modal-targeted-quiz-btn"
                    onClick={() => {
                      const detail = unmasteredModalDetail;
                      setUnmasteredModalNode(null);
                      onLaunchAdaptiveQuiz({
                        mode: 'topic',
                        title: `薄弱考点突破：${detail.node.label}`,
                        questionIds: detail.relatedQuestionIds,
                      });
                    }}
                    className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>专项刷题 ({unmasteredModalDetail.relatedQuestionIds.length} 题)</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="unmastered-modal-go-practice-btn"
                  onClick={() => {
                    const targetNode = unmasteredModalDetail.node;
                    setUnmasteredModalNode(null);
                    navigateToPracticeModule(targetNode);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>前往{unmasteredModalDetail.node.targetModuleLabelZh}练习</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
