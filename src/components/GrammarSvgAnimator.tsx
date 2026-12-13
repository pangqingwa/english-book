import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import type { GrammarAnimationType } from '../types/learning';
import { getChartThemePalette, useDocumentThemeMode } from '../utils/theme';

interface GrammarSvgAnimatorProps {
  type: GrammarAnimationType;
  title: string;
}

const STEP_DESCRIPTIONS: Record<GrammarAnimationType, string[]> = {
  tense_timeline: [
    '第 1 步：确定时间轴上的过去 (Past)、现在 (Now) 与将来 (Future)。',
    '第 2 步：一般现在时不仅指“这一秒”，而是横跨过去、现在与将来的规律或客观事实。',
    '第 3 步：主语为第三人称单数时，谓语动词词尾加 -s/-es（如 She reads every day）。',
  ],
  present_continuous: [
    '第 1 步：锁定时间轴上的“此时此刻 (NOW)”焦点。',
    '第 2 步：组合结构：主语 + be 动词 (am/is/are) + 动词 -ing。',
    '第 3 步：动作正在进行中（如 They are playing basketball right now）。',
  ],
  passive_voice: [
    '第 1 步：观察主动语态：Someone (执行者) + builds (动作) + the house (承受者)。',
    '第 2 步：将动作承受者 "The house" 移动到句首作主语，成为焦点。',
    '第 3 步：谓语变为 be + 过去分词 "is built"，原执行者可用 by 引出或省略。',
  ],
  comparatives: [
    '第 1 步：基准高度 Tom = 160 cm，使用原级 tall。',
    '第 2 步：两人对比 Mike = 172 cm，使用比较级 taller than Tom。',
    '第 3 步：三人及以上范围对比 Alex = 182 cm，使用最高级 the tallest of the three。',
  ],
  object_clause: [
    '第 1 步：主句提出主干意思：Could you tell me ...',
    '第 2 步：选择恰当引导词：that / if / whether / where / what。',
    '第 3 步：将原问句调整为“主语 + 谓语”陈述语序：where the library is。',
  ],
  conditional: [
    '第 1 步：判断 If 条件分句：If it is sunny tomorrow（用一般现在时表将来）。',
    '第 2 步：检查条件分支是否成立（True / False）。',
    '第 3 步：触发主句结果发生：we will go for a picnic（主句使用 will + 动词原形）。',
  ],
};

export const GrammarSvgAnimator: React.FC<GrammarSvgAnimatorProps> = ({ type, title }) => {
  const themeMode = useDocumentThemeMode();
  const palette = useMemo(() => getChartThemePalette(themeMode), [themeMode]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);

  const steps = STEP_DESCRIPTIONS[type];

  useEffect(() => {
    setStep(0);
    setPlaying(false);
  }, [type]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStep((prev) => {
        if (prev >= steps.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1700);
    return () => window.clearInterval(timer);
  }, [playing, steps.length]);

  const handlePlayToggle = () => {
    if (!playing && step >= steps.length - 1) {
      setStep(0);
    }
    setPlaying((p) => !p);
  };

  const handleNextStep = () => {
    setPlaying(false);
    setStep((s) => (s + 1) % steps.length);
  };

  const handleReplay = () => {
    setStep(0);
    setPlaying(true);
  };

  return (
    <div className="border border-slate-200 rounded-xl bg-slate-50 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500">SVG 动态语法图解</div>
          <div className="text-sm font-semibold text-slate-900">{title}</div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePlayToggle}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? '暂停' : '播放'}</span>
          </button>
          <button
            type="button"
            onClick={handleNextStep}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg flex items-center gap-1"
          >
            <StepForward className="w-3.5 h-3.5" />
            <span>下一步 ({step + 1}/{steps.length})</span>
          </button>
          <button
            type="button"
            onClick={handleReplay}
            aria-label="重新播放动画"
            className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* SVG Canvas Stage */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 overflow-hidden">
        <svg
          viewBox="0 0 640 200"
          className="w-full h-auto max-h-56"
          role="img"
          aria-label={`${title} 语法演示动画`}
        >
          {type === 'tense_timeline' && (
            <g>
              <line x1="50" y1="115" x2="590" y2="115" stroke={palette.axisStroke} strokeWidth="3" />
              <polygon points="590,115 578,108 578,122" fill={palette.tickFill} />
              {[
                { x: 130, label: 'Past 过去' },
                { x: 320, label: 'Now 现在' },
                { x: 510, label: 'Future 将来' },
              ].map((pt) => (
                <g key={pt.label}>
                  <circle cx={pt.x} cy="115" r="7" fill={palette.tickFill} />
                  <text x={pt.x} y="145" textAnchor="middle" fontSize="13" fill={palette.strongTickFill} fontWeight="600">
                    {pt.label}
                  </text>
                </g>
              ))}
              {step >= 1 && (
                <g>
                  <rect x="95" y="55" width="450" height="36" rx="8" fill={palette.svgBlueFill} stroke={palette.svgBlueStroke} strokeWidth="2" />
                  <text x="320" y="78" textAnchor="middle" fontSize="14" fill={palette.svgBlueText} fontWeight="600">
                    习惯 · 规律 · 客观事实（跨越过去、现在与将来）
                  </text>
                </g>
              )}
              {step >= 2 && (
                <g>
                  <rect x="175" y="160" width="290" height="28" rx="6" fill={palette.svgEmeraldFill} stroke={palette.svgEmeraldStroke} />
                  <text x="320" y="179" textAnchor="middle" fontSize="13" fill={palette.svgEmeraldText} fontWeight="600">
                    She reads English every morning.
                  </text>
                </g>
              )}
            </g>
          )}

          {type === 'present_continuous' && (
            <g>
              <line x1="60" y1="130" x2="580" y2="130" stroke={palette.axisStroke} strokeWidth="3" />
              <circle cx="320" cy="130" r="10" fill={palette.svgBlueStroke} />
              <text x="320" y="158" textAnchor="middle" fontSize="13" fill={palette.svgBlueText} fontWeight="700">
                NOW 此时此刻
              </text>
              {step >= 1 && (
                <g>
                  <rect x="90" y="42" width="120" height="44" rx="8" fill={palette.svgBoxBg} stroke={palette.svgBoxBorder} />
                  <text x="150" y="69" textAnchor="middle" fontSize="14" fill={palette.strongTickFill} fontWeight="600">主语 They</text>
                  <text x="230" y="69" textAnchor="middle" fontSize="18" fill={palette.tickFill}>+</text>
                  <rect x="250" y="42" width="120" height="44" rx="8" fill={palette.svgBlueFill} stroke={palette.svgBlueStroke} strokeWidth="2" />
                  <text x="310" y="69" textAnchor="middle" fontSize="14" fill={palette.svgBlueText} fontWeight="700">be (are)</text>
                  <text x="390" y="69" textAnchor="middle" fontSize="18" fill={palette.tickFill}>+</text>
                  <rect x="410" y="42" width="140" height="44" rx="8" fill={palette.svgEmeraldFill} stroke={palette.svgEmeraldStroke} strokeWidth="2" />
                  <text x="480" y="69" textAnchor="middle" fontSize="14" fill={palette.svgEmeraldText} fontWeight="700">V-ing (playing)</text>
                </g>
              )}
              {step >= 2 && (
                <g>
                  <path d="M 270 112 Q 320 88 370 112" fill="none" stroke={palette.svgEmeraldStroke} strokeWidth="3" strokeDasharray="6 4" />
                  <text x="320" y="185" textAnchor="middle" fontSize="13" fill={palette.strongTickFill} fontWeight="600">
                    They are playing basketball right now.
                  </text>
                </g>
              )}
            </g>
          )}

          {type === 'passive_voice' && (
            <g>
              <text x="320" y="28" textAnchor="middle" fontSize="13" fill={palette.tickFill} fontWeight="600">
                {step === 0 ? '主动语态 (Active Voice)' : step === 1 ? '主宾位置互换...' : '被动语态 (Passive Voice)'}
              </text>
              {/* Box 1: Subject / Agent */}
              <rect
                x={step === 0 ? 60 : 410}
                y="65"
                width="160"
                height="48"
                rx="8"
                fill={palette.svgBoxBg}
                stroke={palette.svgBoxBorder}
                strokeWidth="1.5"
                style={{ transition: 'all 0.5s ease' }}
              />
              <text
                x={step === 0 ? 140 : 490}
                y="94"
                textAnchor="middle"
                fontSize="14"
                fill={palette.strongTickFill}
                fontWeight="600"
              >
                {step >= 2 ? 'by someone' : 'Someone'}
              </text>

              {/* Verb middle */}
              <rect
                x="245"
                y="65"
                width="145"
                height="48"
                rx="8"
                fill={step >= 2 ? palette.svgBlueFill : palette.svgAmberFill}
                stroke={step >= 2 ? palette.svgBlueStroke : palette.svgAmberStroke}
                strokeWidth="2"
              />
              <text x="317" y="94" textAnchor="middle" fontSize="14" fill={palette.strongTickFill} fontWeight="700">
                {step >= 2 ? 'is built' : 'builds'}
              </text>

              {/* Box 2: Object -> Passive Subject */}
              <rect
                x={step === 0 ? 415 : 60}
                y={step === 1 ? 132 : 65}
                width="160"
                height="48"
                rx="8"
                fill={palette.svgEmeraldFill}
                stroke={palette.svgEmeraldStroke}
                strokeWidth="2"
                style={{ transition: 'all 0.5s ease' }}
              />
              <text
                x={step === 0 ? 495 : 140}
                y={step === 1 ? 161 : 94}
                textAnchor="middle"
                fontSize="14"
                fill={palette.svgEmeraldText}
                fontWeight="700"
              >
                {step === 0 ? 'the house' : 'The house'}
              </text>

              <text x="320" y="182" textAnchor="middle" fontSize="13" fill={palette.tickFill}>
                {step >= 2 ? '核心公式：be (am/is/are/was/were) + 过去分词' : '动作承受者准备升级为主语'}
              </text>
            </g>
          )}

          {type === 'comparatives' && (
            <g>
              <line x1="80" y1="165" x2="560" y2="165" stroke={palette.axisStroke} strokeWidth="2" />
              {/* Tom - tall */}
              <rect x="140" y="100" width="70" height="65" rx="6" fill={palette.barNeutralFill} />
              <text x="175" y="90" textAnchor="middle" fontSize="13" fill={palette.tickFill} fontWeight="600">tall (160)</text>
              <text x="175" y="185" textAnchor="middle" fontSize="13" fill={palette.strongTickFill}>Tom</text>

              {/* Mike - taller */}
              <rect
                x="285"
                y={step >= 1 ? 65 : 165}
                width="70"
                height={step >= 1 ? 100 : 0}
                rx="6"
                fill="#60A5FA"
                style={{ transition: 'all 0.4s ease' }}
              />
              {step >= 1 && (
                <text x="320" y="55" textAnchor="middle" fontSize="13" fill={palette.svgBlueText} fontWeight="700">
                  taller (172)
                </text>
              )}
              <text x="320" y="185" textAnchor="middle" fontSize="13" fill={palette.strongTickFill}>Mike</text>

              {/* Alex - tallest */}
              <rect
                x="430"
                y={step >= 2 ? 32 : 165}
                width="70"
                height={step >= 2 ? 133 : 0}
                rx="6"
                fill="#10B981"
                style={{ transition: 'all 0.4s ease' }}
              />
              {step >= 2 && (
                <text x="465" y="23" textAnchor="middle" fontSize="13" fill={palette.svgEmeraldText} fontWeight="700">
                  the tallest (182)
                </text>
              )}
              <text x="465" y="185" textAnchor="middle" fontSize="13" fill={palette.strongTickFill}>Alex</text>
            </g>
          )}

          {type === 'object_clause' && (
            <g>
              <rect x="45" y="65" width="165" height="54" rx="8" fill={palette.svgBoxBg} stroke={palette.svgBoxBorder} strokeWidth="1.5" />
              <text x="127" y="88" textAnchor="middle" fontSize="12" fill={palette.tickFill}>主句</text>
              <text x="127" y="108" textAnchor="middle" fontSize="14" fill={palette.strongTickFill} fontWeight="600">Could you tell me</text>

              {step >= 1 && (
                <g>
                  <line x1="210" y1="92" x2="245" y2="92" stroke={palette.svgBlueStroke} strokeWidth="2" />
                  <rect x="245" y="65" width="110" height="54" rx="8" fill={palette.svgBlueFill} stroke={palette.svgBlueStroke} strokeWidth="2" />
                  <text x="300" y="88" textAnchor="middle" fontSize="12" fill={palette.svgBlueText}>引导词</text>
                  <text x="300" y="108" textAnchor="middle" fontSize="14" fill={palette.svgBlueText} fontWeight="700">where</text>
                </g>
              )}

              {step >= 2 && (
                <g>
                  <line x1="355" y1="92" x2="390" y2="92" stroke={palette.svgEmeraldStroke} strokeWidth="2" />
                  <rect x="390" y="65" width="205" height="54" rx="8" fill={palette.svgEmeraldFill} stroke={palette.svgEmeraldStroke} strokeWidth="2" />
                  <text x="492" y="88" textAnchor="middle" fontSize="12" fill={palette.svgEmeraldText}>陈述语序 (主语 + 谓语)</text>
                  <text x="492" y="108" textAnchor="middle" fontSize="14" fill={palette.svgEmeraldText} fontWeight="700">the library is?</text>
                </g>
              )}

              <text x="320" y="160" textAnchor="middle" fontSize="13" fill={palette.tickFill}>
                注意：不能写成 where is the library!
              </text>
            </g>
          )}

          {type === 'conditional' && (
            <g>
              <rect x="45" y="60" width="215" height="60" rx="10" fill={palette.svgBlueFill} stroke={palette.svgBlueStroke} strokeWidth="2" />
              <text x="152" y="84" textAnchor="middle" fontSize="12" fill={palette.svgBlueText}>If 条件从句（一般现在时）</text>
              <text x="152" y="106" textAnchor="middle" fontSize="14" fill={palette.strongTickFill} fontWeight="700">If it is sunny tomorrow</text>

              {step >= 1 && (
                <g>
                  <line x1="260" y1="90" x2="355" y2="90" stroke={palette.svgEmeraldStroke} strokeWidth="3" />
                  <polygon points="365,90 353,83 353,97" fill={palette.svgEmeraldStroke} />
                  <text x="310" y="78" textAnchor="middle" fontSize="12" fill={palette.svgEmeraldText} fontWeight="600">条件成立</text>
                </g>
              )}

              {step >= 2 && (
                <g>
                  <rect x="368" y="60" width="230" height="60" rx="10" fill={palette.svgEmeraldFill} stroke={palette.svgEmeraldStroke} strokeWidth="2" />
                  <text x="483" y="84" textAnchor="middle" fontSize="12" fill={palette.svgEmeraldText}>主句结果（will + 动词原形）</text>
                  <text x="483" y="106" textAnchor="middle" fontSize="14" fill={palette.strongTickFill} fontWeight="700">we will go for a picnic.</text>
                </g>
              )}

              <text x="320" y="160" textAnchor="middle" fontSize="13" fill={palette.tickFill}>
                主将从现：if 后面千万不要加 will！
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Step caption */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 text-sm text-slate-800">
        {steps[step]}
      </div>
    </div>
  );
};
