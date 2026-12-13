import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import type { VocabProgressRecord } from '../types/learning';
import {
  buildLast7DaysVocabMasteryTrend,
  type DailyVocabMasteryPoint,
} from '../utils/vocabMemoryCurve';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface VocabMemoryCurveD3Props {
  vocabProgress: Record<string, VocabProgressRecord>;
}

type CurveMetricMode = 'both' | 'mastered' | 'daily';

export const VocabMemoryCurveD3: React.FC<VocabMemoryCurveD3Props> = ({ vocabProgress }) => {
  const themeMode = useDocumentThemeMode();
  const chartPalette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [metricMode, setMetricMode] = useState<CurveMetricMode>('both');
  const [collapsed, setCollapsed] = useState(false);

  const trend = useMemo(
    () => buildLast7DaysVocabMasteryTrend(vocabProgress),
    [vocabProgress],
  );

  const [selectedDateKey, setSelectedDateKey] = useState<string>(
    trend.points[trend.points.length - 1]?.dateKey ?? '',
  );

  const selectedPoint: DailyVocabMasteryPoint = useMemo(() => {
    return (
      trend.points.find((p) => p.dateKey === selectedDateKey) ??
      trend.points[trend.points.length - 1]
    );
  }, [trend.points, selectedDateKey]);

  useEffect(() => {
    if (collapsed) return;
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const width = 820;
    const height = 205;
    const margin = { top: 24, right: 28, bottom: 38, left: 46 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    svg.attr('viewBox', `0 0 ${width} ${height}`);

    const defs = svg.append('defs');

    const masteredGrad = defs
      .append('linearGradient')
      .attr('id', 'vocab-mastered-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    masteredGrad.append('stop').attr('offset', '0%').attr('stop-color', '#059669').attr('stop-opacity', 0.24);
    masteredGrad.append('stop').attr('offset', '100%').attr('stop-color', '#059669').attr('stop-opacity', 0.02);

    const learnedGrad = defs
      .append('linearGradient')
      .attr('id', 'vocab-learned-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    learnedGrad.append('stop').attr('offset', '0%').attr('stop-color', '#2563EB').attr('stop-opacity', 0.16);
    learnedGrad.append('stop').attr('offset', '100%').attr('stop-color', '#2563EB').attr('stop-opacity', 0.01);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const points = trend.points;
    const xScale = d3
      .scalePoint<string>()
      .domain(points.map((p) => p.dateKey))
      .range([0, innerW])
      .padding(0.25);

    const rawMax =
      metricMode === 'mastered'
        ? d3.max(points, (d) => d.cumulativeMastered) ?? 0
        : metricMode === 'daily'
          ? d3.max(points, (d) => Math.max(d.newMastered, d.newLearned)) ?? 0
          : d3.max(points, (d) => Math.max(d.cumulativeMastered, d.cumulativeLearned)) ?? 0;

    // Choose clean integer upper bound so axis ticks are always whole numbers
    const yMax = rawMax <= 4 ? 4 : Math.ceil((rawMax * 1.2) / 2) * 2;
    const yScale = d3.scaleLinear().domain([0, yMax]).range([innerH, 0]);
    const tickCount = Math.min(4, yMax);
    const yTicks = yScale.ticks(tickCount).filter((v) => Number.isInteger(v));

    // Horizontal dashed gridlines
    g.append('g')
      .selectAll('line')
      .data(yTicks)
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', chartPalette.gridStroke)
      .attr('stroke-dasharray', (d) => (d === 0 ? 'none' : '3,3'));

    // Selected day vertical guide line
    const activeX = xScale(selectedPoint.dateKey);
    if (activeX !== undefined) {
      g.append('line')
        .attr('x1', activeX)
        .attr('x2', activeX)
        .attr('y1', 0)
        .attr('y2', innerH)
        .attr('stroke', chartPalette.axisStroke)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '4,3');
    }

    // Y Axis
    const yAxis = d3
      .axisLeft(yScale)
      .tickValues(yTicks)
      .tickFormat((d) => `${d}词`);
    g.append('g')
      .call(yAxis)
      .call((sel) => sel.select('.domain').attr('stroke', chartPalette.axisStroke))
      .call((sel) => sel.selectAll('.tick line').attr('stroke', chartPalette.axisStroke))
      .selectAll('text')
      .attr('fill', chartPalette.tickFill)
      .attr('font-size', '11px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');

    // X Axis
    const xAxis = d3.axisBottom(xScale).tickFormat((key) => {
      const p = points.find((item) => item.dateKey === key);
      if (!p) return key;
      return p.isToday ? `${p.label} (今日)` : `${p.label} ${p.shortLabel}`;
    });
    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(xAxis)
      .call((sel) => sel.select('.domain').attr('stroke', chartPalette.axisStroke))
      .call((sel) => sel.selectAll('.tick line').attr('stroke', chartPalette.axisStroke))
      .selectAll('text')
      .attr('fill', (key) => (key === selectedPoint.dateKey ? chartPalette.strongTickFill : chartPalette.tickFill))
      .attr('font-weight', (key) => (key === selectedPoint.dateKey ? '600' : '400'))
      .attr('font-size', '11px');

    const getPrimaryVal = (d: DailyVocabMasteryPoint) =>
      metricMode === 'daily' ? d.newMastered : d.cumulativeMastered;

    const getSecondaryVal = (d: DailyVocabMasteryPoint) =>
      metricMode === 'daily' ? d.newLearned : d.cumulativeLearned;

    // Secondary series: Learned / Consolidating (Lv.1+) in both / daily modes
    if (metricMode === 'both' || metricMode === 'daily') {
      const secondaryArea = d3
        .area<DailyVocabMasteryPoint>()
        .x((d) => xScale(d.dateKey) ?? 0)
        .y0(innerH)
        .y1((d) => yScale(getSecondaryVal(d)))
        .curve(d3.curveMonotoneX);

      const secondaryLine = d3
        .line<DailyVocabMasteryPoint>()
        .x((d) => xScale(d.dateKey) ?? 0)
        .y((d) => yScale(getSecondaryVal(d)))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(points)
        .attr('fill', 'url(#vocab-learned-area-grad)')
        .attr('d', secondaryArea);

      g.append('path')
        .datum(points)
        .attr('data-series', 'learned')
        .attr('fill', 'none')
        .attr('stroke', '#2563EB')
        .attr('stroke-width', 2)
        .attr('stroke-dasharray', metricMode === 'both' ? '5,4' : 'none')
        .attr('d', secondaryLine);

      g.selectAll('circle.learned-dot')
        .data(points)
        .join('circle')
        .attr('class', 'learned-dot')
        .attr('cx', (d) => xScale(d.dateKey) ?? 0)
        .attr('cy', (d) => yScale(getSecondaryVal(d)))
        .attr('r', (d) => (d.dateKey === selectedPoint.dateKey ? 5.5 : 4))
        .attr('fill', '#2563EB')
        .attr('stroke', chartPalette.dotStroke)
        .attr('stroke-width', 2)
        .style('cursor', 'pointer')
        .on('mouseenter', (_ev, d) => setSelectedDateKey(d.dateKey))
        .on('click', (_ev, d) => setSelectedDateKey(d.dateKey));
    }

    // Primary series: Mastered Words (Lv.4+)
    const primaryArea = d3
      .area<DailyVocabMasteryPoint>()
      .x((d) => xScale(d.dateKey) ?? 0)
      .y0(innerH)
      .y1((d) => yScale(getPrimaryVal(d)))
      .curve(d3.curveMonotoneX);

    const primaryLine = d3
      .line<DailyVocabMasteryPoint>()
      .x((d) => xScale(d.dateKey) ?? 0)
      .y((d) => yScale(getPrimaryVal(d)))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(points)
      .attr('fill', 'url(#vocab-mastered-area-grad)')
      .attr('d', primaryArea);

    g.append('path')
      .datum(points)
      .attr('data-series', 'mastered')
      .attr('fill', 'none')
      .attr('stroke', '#059669')
      .attr('stroke-width', 2.75)
      .attr('d', primaryLine);

    // Primary interactive nodes
    g.selectAll('circle.mastered-dot')
      .data(points)
      .join('circle')
      .attr('class', 'mastered-dot')
      .attr('data-date', (d) => d.dateKey)
      .attr('cx', (d) => xScale(d.dateKey) ?? 0)
      .attr('cy', (d) => yScale(getPrimaryVal(d)))
      .attr('r', (d) => (d.dateKey === selectedPoint.dateKey ? 6.5 : 4.5))
      .attr('fill', '#059669')
      .attr('stroke', chartPalette.dotStroke)
      .attr('stroke-width', 2)
      .style('cursor', 'pointer')
      .on('mouseenter', (_ev, d) => setSelectedDateKey(d.dateKey))
      .on('click', (_ev, d) => setSelectedDateKey(d.dateKey));

    // Value labels above points (show non-zero or selected day to keep chart airy)
    g.selectAll('text.value-label')
      .data(points)
      .join('text')
      .attr('class', 'value-label')
      .attr('x', (d) => xScale(d.dateKey) ?? 0)
      .attr('y', (d) => {
        const topVal =
          metricMode === 'mastered'
            ? getPrimaryVal(d)
            : Math.max(getPrimaryVal(d), getSecondaryVal(d));
        return Math.max(10, yScale(topVal) - 10);
      })
      .attr('text-anchor', 'middle')
      .attr('font-size', '11px')
      .attr('font-weight', (d) => (d.dateKey === selectedPoint.dateKey ? '700' : '500'))
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .attr('fill', (d) => (d.dateKey === selectedPoint.dateKey ? chartPalette.strongTickFill : chartPalette.tickFill))
      .text((d) => {
        const pVal = getPrimaryVal(d);
        const sVal = getSecondaryVal(d);
        if (metricMode === 'mastered') {
          return pVal > 0 || d.dateKey === selectedPoint.dateKey ? `${pVal}` : '';
        }
        if (d.dateKey === selectedPoint.dateKey) {
          return sVal !== pVal ? `${pVal}/${sVal}` : `${pVal}`;
        }
        const top = Math.max(pVal, sVal);
        return top > 0 ? `${top}` : '';
      });

    // Wide invisible hit targets for easy day clicking/hovering
    const step = innerW / Math.max(1, points.length - 1);
    g.selectAll('rect.day-hitbox')
      .data(points)
      .join('rect')
      .attr('class', 'day-hitbox')
      .attr('data-hitbox-date', (d) => d.dateKey)
      .attr('x', (d) => Math.max(0, (xScale(d.dateKey) ?? 0) - step / 2.2))
      .attr('y', 0)
      .attr('width', step / 1.1)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'pointer')
      .on('mouseenter', (_ev, d) => setSelectedDateKey(d.dateKey))
      .on('click', (_ev, d) => setSelectedDateKey(d.dateKey));
  }, [trend.points, metricMode, selectedPoint.dateKey, collapsed, chartPalette]);

  return (
    <section
      aria-label="记忆曲线趋势图"
      data-testid="vocab-memory-curve-d3"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              记忆曲线趋势图（过去 7 天单词掌握变化）
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>
              当前已掌握 (Lv.4+)：
              <strong
                data-testid="vocab-curve-mastered-count"
                className="font-mono tabular-nums text-emerald-700 ml-0.5"
              >
                {trend.summary.currentMastered} 词
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              7 日新增掌握：
              <strong
                data-testid="vocab-curve-week-gain"
                className="font-mono tabular-nums text-slate-900 ml-0.5"
              >
                +{trend.summary.weekMasteredGain} 词
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              累计已记忆 (Lv.1+)：
              <strong
                data-testid="vocab-curve-learned-count"
                className="font-mono tabular-nums text-blue-700 ml-0.5"
              >
                {trend.summary.currentLearned} 词
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              近 7 天活跃：
              <strong className="font-mono tabular-nums text-slate-900 ml-0.5">
                {trend.summary.activeDays}/7 天
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!collapsed && (
            <div
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              role="group"
              aria-label="记忆曲线展示模式"
            >
              {[
                { id: 'both' as const, label: '双线对比' },
                { id: 'mastered' as const, label: '已掌握曲线' },
                { id: 'daily' as const, label: '每日新增' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`vocab-curve-mode-${tab.id}`}
                  onClick={() => setMetricMode(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    metricMode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            data-testid="vocab-curve-toggle"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((c) => !c)}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>{collapsed ? '展开曲线' : '收起曲线'}</span>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Legend + Guidance */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-4 h-0.5 bg-emerald-600 inline-block" aria-hidden="true" />
                <span>
                  {metricMode === 'daily' ? '当日新掌握 (Lv.4+)' : '累计已掌握 (Lv.4+)'}
                </span>
              </span>
              {(metricMode === 'both' || metricMode === 'daily') && (
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span
                    className={`w-4 h-0.5 inline-block ${
                      metricMode === 'both'
                        ? 'border-t-2 border-dashed border-blue-600'
                        : 'bg-blue-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {metricMode === 'daily' ? '当日新巩固 (Lv.1+)' : '累计已记忆 (Lv.1+)'}
                  </span>
                </span>
              )}
            </div>

            {trend.summary.currentLearned === 0 && (
              <span className="text-slate-400">
                完成上方词卡复习或点击“已掌握 (+1级)”，曲线将实时反映 7 天词汇增长
              </span>
            )}
          </div>

          {/* D3 Responsive SVG Line Chart */}
          <div className="w-full overflow-x-auto">
            <svg
              ref={svgRef}
              role="img"
              aria-label="过去七天单词掌握数量变化折线图"
              data-testid="vocab-curve-svg"
              className="w-full min-w-[540px] h-52 block"
            />
          </div>

          {/* Selected Day Breakdown Bar */}
          {selectedPoint && (
            <div
              data-testid="vocab-curve-selected-day"
              className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong className="text-slate-900 font-medium">
                  {selectedPoint.dateKey}（{selectedPoint.shortLabel}）
                </strong>
                <span aria-hidden="true">·</span>
                <span>
                  累计已掌握：
                  <strong className="font-mono tabular-nums text-emerald-700">
                    {selectedPoint.cumulativeMastered} 词
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  当日新掌握：
                  <strong className="font-mono tabular-nums text-slate-900">
                    +{selectedPoint.newMastered} 词
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  累计已记忆：
                  <strong className="font-mono tabular-nums text-blue-700">
                    {selectedPoint.cumulativeLearned} 词
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  当日复习：
                  <strong className="font-mono tabular-nums text-slate-900">
                    {selectedPoint.reviewedCount} 词
                  </strong>
                </span>
              </div>

              <span className="text-slate-400">悬停或点击折线节点切换日期明细</span>
            </div>
          )}
        </>
      )}
    </section>
  );
};
