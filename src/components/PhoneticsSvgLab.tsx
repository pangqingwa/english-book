import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, StepForward, Volume2 } from 'lucide-react';
import type { PhonemeItem } from '../types/learning';
import { speakEnglishText } from '../utils/audioSpeech';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface PhoneticsSvgLabProps {
  phoneme: PhonemeItem;
  ttsRate: number;
}

export const PhoneticsSvgLab: React.FC<PhoneticsSvgLabProps> = ({ phoneme, ttsRate }) => {
  const themeMode = useDocumentThemeMode();
  const palette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);

  const steps = [
    `第 1 步（准备口型与发音部位）：${phoneme.placeOfArticulation}，${
      phoneme.lipShape === 'rounded'
        ? '双唇收圆前突'
        : phoneme.lipShape === 'spread'
          ? '嘴角向两侧微微拉开'
          : '双唇自然放松'
    }。`,
    `第 2 步（舌位与声带状态）：${phoneme.methodZh}`,
    `第 3 步（气流呼出）：${phoneme.airflowNote}（${phoneme.voiced ? '声带振动：手摸喉部有震感' : '清音：声带不振动，只有气流'}）`,
  ];

  useEffect(() => {
    setStep(0);
    setPlaying(false);
  }, [phoneme.id]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setStep((s) => {
        if (s >= steps.length - 1) {
          setPlaying(false);
          return s;
        }
        return s + 1;
      });
    }, 1500);
    return () => window.clearInterval(id);
  }, [playing, steps.length]);

  // Compute SVG tongue curve coordinates based on phoneme articulation
  const tongueY =
    phoneme.tongueHeight === 'high' ? 88 : phoneme.tongueHeight === 'low' ? 132 : 110;
  const tongueX =
    phoneme.tongueFrontness === 'front' ? 145 : phoneme.tongueFrontness === 'back' ? 235 : 190;
  const jawDrop = (phoneme.jawOpenness ?? 2) * 5;

  const placeHighlight = (() => {
    const p = phoneme.placeOfArticulation;
    if (p.includes('双唇')) return { cx: 88, cy: 112 + jawDrop * 0.4, label: '双唇阻气/圆唇' };
    if (p.includes('唇齿')) return { cx: 96, cy: 108, label: '上齿轻触下唇' };
    if (p.includes('齿间')) return { cx: 105, cy: 106, label: '舌尖置于上下齿间' };
    if (p.includes('齿龈后')) return { cx: 145, cy: 78, label: '舌叶靠近硬腭前' };
    if (p.includes('齿龈')) return { cx: 126, cy: 84, label: '舌尖抵/近上齿龈' };
    if (p.includes('硬腭')) return { cx: 175, cy: 70, label: '舌前部抬向硬腭' };
    if (p.includes('软腭')) return { cx: 235, cy: 76, label: '舌后部抵向软腭' };
    if (p.includes('声门')) return { cx: 270, cy: 162, label: '气流经声门呼出' };
    return { cx: tongueX, cy: tongueY - 12, label: phoneme.placeOfArticulation };
  })();

  const speakDemoWord = () => {
    const sample = phoneme.sampleWords[0]?.word ?? phoneme.symbol;
    speakEnglishText(sample, ttsRate);
  };

  return (
    <div className="border border-slate-200 rounded-xl bg-slate-50 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500">SVG 口腔剖面与舌位/声带发音动画</div>
          <div className="text-sm font-semibold text-slate-900">
            音标 <span className="font-mono text-blue-700">{phoneme.symbol}</span> · {phoneme.placeOfArticulation}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!playing && step >= steps.length - 1) setStep(0);
              setPlaying((p) => !p);
            }}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? '暂停' : '演示'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStep((s) => (s + 1) % steps.length);
            }}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg flex items-center gap-1"
          >
            <StepForward className="w-3.5 h-3.5" />
            <span>分步 ({step + 1}/{steps.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setStep(0);
              setPlaying(true);
            }}
            aria-label="重播发音动画"
            className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={speakDemoWord}
            className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg flex items-center gap-1"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>示范词读音</span>
          </button>
        </div>
      </div>

      {/* SVG Oral Cavity Cross Section */}
      <div className="bg-white border border-slate-200 rounded-lg p-3">
        <svg
          viewBox="0 0 420 210"
          className="w-full h-auto max-h-56"
          role="img"
          aria-label={`${phoneme.symbol} 口腔舌位与声带示意图`}
        >
          {/* Head & Nasal/Oral Profile Outline */}
          <path
            d="M 80 88 C 80 42, 160 28, 235 34 C 295 40, 320 82, 315 190 L 245 190 L 245 152 C 215 155, 160 154, 110 142"
            fill={palette.svgBoxBg}
            stroke={palette.axisStroke}
            strokeWidth="2"
          />

          {/* Hard & Soft Palate */}
          <path
            d="M 105 90 Q 155 58, 230 68 Q 258 74, 265 98"
            fill="none"
            stroke={palette.tickFill}
            strokeWidth="3"
          />
          {/* Upper Teeth */}
          <rect x="97" y="90" width="9" height="14" rx="2" fill={palette.cardBg} stroke={palette.tickFill} strokeWidth="1.5" />
          {/* Lower Teeth & Jaw (moves with jawOpenness) */}
          <rect
            x="99"
            y={114 + jawDrop}
            width="9"
            height="12"
            rx="2"
            fill={palette.cardBg}
            stroke={palette.tickFill}
            strokeWidth="1.5"
            style={{ transition: 'all 0.35s ease' }}
          />

          {/* Upper & Lower Lips */}
          <circle
            cx={phoneme.lipShape === 'rounded' ? 82 : 88}
            cy="95"
            r="6"
            fill="#FCA5A5"
            stroke="#DC2626"
            strokeWidth="1.2"
          />
          <circle
            cx={phoneme.lipShape === 'rounded' ? 82 : 88}
            cy={118 + jawDrop}
            r="6"
            fill="#FCA5A5"
            stroke="#DC2626"
            strokeWidth="1.2"
            style={{ transition: 'all 0.35s ease' }}
          />

          {/* Tongue Body (dynamic curve) */}
          <path
            d={`M 110 ${126 + jawDrop * 0.5} Q ${tongueX} ${
              step >= 1 ? tongueY - 8 : 118
            }, 248 136 L 248 158 L 114 148 Z`}
            fill="#FDA4AF"
            stroke="#E11D48"
            strokeWidth="2"
            style={{ transition: 'all 0.45s ease' }}
          />

          {/* Articulation Focal Point */}
          <circle
            cx={placeHighlight.cx}
            cy={placeHighlight.cy}
            r={step >= 1 ? 10 : 6}
            fill="rgba(37, 99, 235, 0.18)"
            stroke="#2563EB"
            strokeWidth="2"
          />

          {/* Airflow Path (Step 2) */}
          {step >= 2 && (
            <g>
              {phoneme.category === '鼻音' ? (
                <path
                  d="M 265 140 Q 255 62, 120 62 L 60 62"
                  fill="none"
                  stroke="#0EA5E9"
                  strokeWidth="2.5"
                  strokeDasharray="5 4"
                />
              ) : (
                <path
                  d={`M 265 145 Q 230 105, 165 102 L 45 ${105 + jawDrop * 0.4}`}
                  fill="none"
                  stroke="#0EA5E9"
                  strokeWidth="2.5"
                  strokeDasharray="5 4"
                />
              )}
              <text x="20" y="96" fontSize="11" fill="#0284C7" fontWeight="600">
                {phoneme.category === '鼻音' ? '鼻腔气流' : '口腔气流'}
              </text>
            </g>
          )}

          {/* Vocal Cords Indicator */}
          <g transform="translate(260, 165)">
            <rect
              x="0"
              y="0"
              width="38"
              height="20"
              rx="4"
              fill={phoneme.voiced ? palette.svgEmeraldFill : palette.svgBoxBg}
              stroke={phoneme.voiced ? palette.svgEmeraldStroke : palette.axisStroke}
            />
            {phoneme.voiced ? (
              <path
                d="M 5 10 Q 10 3, 15 10 T 25 10 T 33 10"
                fill="none"
                stroke={palette.svgEmeraldStroke}
                strokeWidth="2"
              />
            ) : (
              <line x1="6" y1="10" x2="32" y2="10" stroke={palette.tickFill} strokeWidth="2" />
            )}
          </g>

          {/* Right Legend Labels */}
          <g transform="translate(328, 30)">
            <text x="0" y="14" fontSize="12" fill={palette.strongTickFill} fontWeight="700">
              {phoneme.symbol} 发音要点
            </text>
            <text x="0" y="38" fontSize="11" fill={palette.tickFill}>
              部位：{placeHighlight.label}
            </text>
            <text x="0" y="58" fontSize="11" fill={palette.tickFill}>
              口型：
              {phoneme.lipShape === 'rounded'
                ? '圆唇前突'
                : phoneme.lipShape === 'spread'
                  ? '扁平展唇'
                  : '自然微开'}
            </text>
            <text x="0" y="78" fontSize="11" fill={phoneme.voiced ? palette.svgEmeraldText : palette.tickFill} fontWeight="600">
              声带：{phoneme.voiced ? '浊音（振动）' : '清音（不振动）'}
            </text>
            <text x="0" y="98" fontSize="11" fill={palette.svgBlueText}>
              通道：{phoneme.category === '鼻音' ? '鼻腔共鸣' : '口腔通道'}
            </text>
          </g>
        </svg>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 text-sm text-slate-800">
        {steps[step]}
      </div>
    </div>
  );
};
