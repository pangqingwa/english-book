import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Mic, TrendingUp } from 'lucide-react';
import type { PronunciationScoreRecord } from '../types/learning';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface PronunciationTrendD3Props {
  scores: PronunciationScoreRecord[];
}

export const PronunciationTrendD3: React.FC<PronunciationTrendD3Props> = ({ scores }) => {
  const themeMode = useDocumentThemeMode();
  const chartPalette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [filter, setFilter] = useState<'all' | 'phoneme' | 'sentence'>('all');
  const [selectedRecord, setSelectedRecord] = useState<PronunciationScoreRecord | null>(null);

  const filtered = useMemo(() => {
    const list =
      filter === 'all'
        ? scores
        : filter === 'phoneme'
          ? scores.filter((s) => s.targetType === 'phoneme')
          : scores.filter((s) => s.targetType === 'sentence' || s.targetType === 'paragraph');
    return [...list].sort((a, b) => a.timestamp - b.timestamp).slice(-20);
  }, [scores, filter]);

  const stats = useMemo(() => {
    if (filtered.length === 0) return { avg: 0, latest: 0, delta: 0 };
    const avg = Math.round(filtered.reduce((acc, s) => acc + s.score, 0) / filtered.length);
    const latest = filtered[filtered.length - 1].score;
    const first = filtered[0].score;
    return { avg, latest, delta: latest - first };
  }, [filtered]);

  useEffect(() => {
    setSelectedRecord(filtered.length > 0 ? filtered[filtered.length - 1] : null);
  }, [filtered]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const width = 660;
    const height = 220;
    const margin = { top: 20, right: 24, bottom: 38, left: 42 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    if (filtered.length === 0) {
      return;
    }

    const xScale = d3
      .scalePoint<string>()
      .domain(filtered.map((_, idx) => String(idx)))
      .range([0, innerW])
      .padding(0.25);

    const yScale = d3.scaleLinear().domain([0, 100]).range([innerH, 0]);

    // Horizontal gridlines
    g.append('g')
      .selectAll('line')
      .data([25, 50, 75, 100])
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', chartPalette.gridStroke)
      .attr('stroke-dasharray', '3,3');

    // Gradient area under curve
    const defs = svg.append('defs');
    const grad = defs
      .append('linearGradient')
      .attr('id', 'pron-trend-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    grad.append('stop').attr('offset', '0%').attr('stop-color', '#4F46E5').attr('stop-opacity', 0.28);
    grad.append('stop').attr('offset', '100%').attr('stop-color', '#4F46E5').attr('stop-opacity', 0.02);

    const areaGen = d3
      .area<PronunciationScoreRecord>()
      .x((_, i) => xScale(String(i)) ?? 0)
      .y0(innerH)
      .y1((d) => yScale(d.score))
      .curve(d3.curveMonotoneX);

    const lineGen = d3
      .line<PronunciationScoreRecord>()
      .x((_, i) => xScale(String(i)) ?? 0)
      .y((d) => yScale(d.score))
      .curve(d3.curveMonotoneX);

    g.append('path').datum(filtered).attr('fill', 'url(#pron-trend-grad)').attr('d', areaGen);

    g.append('path')
      .datum(filtered)
      .attr('fill', 'none')
      .attr('stroke', '#4F46E5')
      .attr('stroke-width', 2.5)
      .attr('d', lineGen);

    // Axes
    const yAxis = d3.axisLeft(yScale).ticks(4).tickFormat((d) => `${d}分`);
    g.append('g')
      .call(yAxis)
      .call((sel) => sel.select('.domain').attr('stroke', chartPalette.axisStroke))
      .selectAll('text')
      .attr('fill', chartPalette.tickFill)
      .attr('font-size', '11px');

    const xAxis = d3.axisBottom(xScale).tickFormat((d) => {
      const rec = filtered[Number(d)];
      if (!rec) return '';
      const label = rec.targetLabel.length > 9 ? `${rec.targetLabel.slice(0, 8)}…` : rec.targetLabel;
      return label;
    });
    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(xAxis)
      .call((sel) => sel.select('.domain').attr('stroke', chartPalette.axisStroke))
      .selectAll('text')
      .attr('fill', chartPalette.tickFill)
      .attr('font-size', '10px');

    // Interactive Data Points
    g.selectAll('circle')
      .data(filtered)
      .join('circle')
      .attr('cx', (_, i) => xScale(String(i)) ?? 0)
      .attr('cy', (d) => yScale(d.score))
      .attr('r', 5.5)
      .attr('fill', (d) => (d.targetType === 'phoneme' ? '#2563EB' : '#059669'))
      .attr('stroke', chartPalette.dotStroke)
      .attr('stroke-width', 2)
      .style('cursor', 'pointer')
      .on('mouseenter', (_ev, d) => setSelectedRecord(d))
      .on('click', (_ev, d) => setSelectedRecord(d));
  }, [filtered, chartPalette]);

  return (
    <div
      data-testid="pronunciation-trend-d3"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-indigo-600" />
            <span>口语与音标发音准确度趋势分析（D3 可视化）</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            追踪音标跟读与口语句型识别的百分制准确度变化曲线，点击数据点查看详情
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'all' as const, label: '全部记录' },
            { id: 'phoneme' as const, label: '音标 Phoneme' },
            { id: 'sentence' as const, label: '句子与段落朗读' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200 space-y-2">
          <Mic className="w-7 h-7 text-slate-400 mx-auto" />
          <div className="text-sm font-medium text-slate-700">暂无口语或音标发音评测记录</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            前往“语音中心”或“口语训练中心”使用实时语音识别完成发音评测后，这里将自动生成 D3 发音准确度进步曲线。
          </p>
        </div>
      ) : (
        <>
          {/* Summary KPI Row */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">平均准确度</div>
              <div className="text-xl font-bold text-indigo-700 mt-0.5">{stats.avg} 分</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">最近一次得分</div>
              <div className="text-xl font-bold text-slate-900 mt-0.5">{stats.latest} 分</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">区间进步幅度</div>
              <div
                className={`text-xl font-bold mt-0.5 ${
                  stats.delta >= 0 ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {stats.delta >= 0 ? `+${stats.delta}` : stats.delta} 分
              </div>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg ref={svgRef} className="w-full h-56 block" />
          </div>

          {selectedRecord && (
            <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-indigo-900">
                  [{selectedRecord.targetType === 'phoneme'
                    ? '音标'
                    : selectedRecord.targetType === 'paragraph'
                      ? '口语段落'
                      : '口语句型'}] {selectedRecord.targetLabel}
                </span>
                <span className="text-slate-600 ml-2">识别结果：“{selectedRecord.spokenText}”</span>
                <div className="text-slate-600 mt-0.5">{selectedRecord.feedbackZh}</div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-sm font-bold text-indigo-700">{selectedRecord.score} 分</span>
                <div className="text-[11px] text-slate-500">{selectedRecord.dateKey}</div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
