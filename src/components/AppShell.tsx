import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  BookMarked,
  Brain,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Flame,
  GraduationCap,
  Headphones,
  Home,
  Layers,
  Menu,
  MessageSquare,
  Mic,
  PenTool,
  BarChart3,
  Settings,
  AlertCircle,
  Eye,
  Moon,
  Sun,
  User,
  Volume2,
  X,
} from 'lucide-react';
import type { StudentUserProfile } from '../core/contracts/modules';
import type {
  BookId,
  GrammarPoint,
  NavSectionId,
  TextbookVolume,
  ThemeMode,
  VocabularyWord,
} from '../types/learning';
import type { AchievementBadge } from '../utils/achievements';
import { computeStreakMilestoneSummary } from '../utils/streakMotivation';
import { renderBadgeIcon } from './AchievementsPanel';
import { GlobalQuickSearch } from './GlobalQuickSearch';

export interface NavItemConfig {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: '首页概览', icon: Home },
  { id: 'curriculum', label: '教材同步学习', icon: BookOpen },
  { id: 'vocabulary', label: '单词学习中心', icon: BookMarked },
  { id: 'grammar', label: '语法学习中心', icon: Brain },
  { id: 'pronunciation', label: '发音与语音训练', icon: Volume2 },
  { id: 'listening', label: '听力训练中心', icon: Headphones },
  { id: 'speaking', label: '口语训练中心', icon: Mic },
  { id: 'reading', label: '阅读理解中心', icon: FileText },
  { id: 'writing', label: '英语写作中心', icon: PenTool },
  { id: 'quiz', label: '练习与测试中心', icon: ClipboardCheck },
  { id: 'mistakes', label: '错题本', icon: AlertCircle },
  { id: 'report', label: '我的学习报告', icon: BarChart3 },
  { id: 'zhongkao', label: '中考专项复习', icon: GraduationCap },
  { id: 'ai_tutor', label: 'AI 英语助教', icon: MessageSquare },
  { id: 'architecture', label: '系统架构与核心引擎', icon: Layers },
  { id: 'settings', label: '系统设置', icon: Settings },
];

interface AppShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  currentBookId: BookId;
  books: TextbookVolume[];
  onChangeBook: (bookId: BookId) => void;
  onStartDailyQuiz: () => void;
  themeMode?: ThemeMode;
  onToggleTheme?: () => void;
  activeStudent?: StudentUserProfile | null;
  onOpenAuthModal?: () => void;
  vocabulary?: VocabularyWord[];
  grammar?: GrammarPoint[];
  onSelectVocabWord?: (word: VocabularyWord) => void;
  onSelectGrammarPoint?: (point: GrammarPoint) => void;
  streakDays?: number;
  studiedToday?: boolean;
  achievementBadges?: AchievementBadge[];
  animationsEnabled?: boolean;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onSelectSection,
  currentBookId,
  books,
  onChangeBook,
  onStartDailyQuiz,
  themeMode = 'light',
  onToggleTheme,
  activeStudent,
  onOpenAuthModal,
  vocabulary = [],
  grammar = [],
  onSelectVocabWord,
  onSelectGrammarPoint,
  streakDays = 0,
  studiedToday = false,
  achievementBadges = [],
  animationsEnabled = true,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [streakPopoverOpen, setStreakPopoverOpen] = useState(false);
  const streakPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!streakPopoverOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        streakPopoverRef.current &&
        !streakPopoverRef.current.contains(e.target as Node)
      ) {
        setStreakPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStreakPopoverOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [streakPopoverOpen]);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];
  const currentBook = books.find((b) => b.id === currentBookId);
  const isNight = themeMode === 'dark' || themeMode === 'eyecare';
  const unlockedBadges = achievementBadges.filter((b) => b.unlocked);
  const streakMilestone = computeStreakMilestoneSummary(streakDays, studiedToday);

  const handleNavClick = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileOpen(false);
  };

  return (
    <div
      data-app-shell="root"
      className="min-h-screen bg-slate-50 text-slate-900 flex transition-colors duration-200"
    >
      {/* Desktop Sidebar */}
      <aside
        aria-label="主导航"
        className={`hidden lg:flex print:hidden flex-col border-r border-slate-200 bg-white transition-all duration-200 shrink-0 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
          {!collapsed && (
            <button
              type="button"
              onClick={() => handleNavClick('dashboard')}
              className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
            >
              English Master
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? '展开导航栏' : '收起导航栏'}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-${item.id}`}
                data-route-id={item.id}
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-500'}`} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-display font-bold text-lg text-slate-900">English Master</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="关闭导航菜单"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = item.id === activeSection;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`mobile-nav-${item.id}`}
                    data-route-id={item.id}
                    onClick={() => handleNavClick(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 print:hidden bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="打开导航菜单"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden 2xl:inline whitespace-nowrap">初中英语智能学习系统</span>
              <span className="text-slate-300 hidden 2xl:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">{activeNav.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
            {onSelectVocabWord && onSelectGrammarPoint && (
              <GlobalQuickSearch
                vocabulary={vocabulary}
                grammar={grammar}
                onSelectVocabWord={onSelectVocabWord}
                onSelectGrammarPoint={onSelectGrammarPoint}
              />
            )}
            <label className="hidden lg:flex items-center gap-2 text-xs text-slate-600">
              <span className="whitespace-nowrap hidden xl:inline">当前册别</span>
              <select
                aria-label="选择当前学习册别"
                value={currentBookId}
                onChange={(e) => onChangeBook(e.target.value as BookId)}
                className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm text-slate-900 bg-white focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </label>

            {onToggleTheme && (
              <button
                type="button"
                data-testid="global-theme-toggle"
                onClick={onToggleTheme}
                aria-pressed={isNight}
                aria-label={
                  themeMode === 'eyecare'
                    ? '当前为护眼夜间模式，点击切换回日间模式'
                    : themeMode === 'dark'
                      ? '当前为暗色夜间模式，点击切换回日间模式'
                      : '当前为日间模式，点击一键开启暗色或护眼夜间模式'
                }
                title={
                  themeMode === 'eyecare'
                    ? '护眼夜间模式（点击切回日间）'
                    : themeMode === 'dark'
                      ? '深色夜间模式（点击切回日间）'
                      : '一键开启夜间护眼模式'
                }
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  themeMode === 'eyecare'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    : themeMode === 'dark'
                      ? 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {themeMode === 'eyecare' ? (
                  <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : themeMode === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="hidden xl:inline">
                  {themeMode === 'eyecare'
                    ? '护眼夜间'
                    : themeMode === 'dark'
                      ? '暗色夜间'
                      : '夜间模式'}
                </span>
              </button>
            )}

            {onOpenAuthModal && (
              <button
                type="button"
                data-testid="header-auth-button"
                onClick={onOpenAuthModal}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <span className="w-5 h-5 rounded bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {activeStudent?.avatarText || activeStudent?.displayName?.slice(0, 1) || (
                    <User className="w-3 h-3" />
                  )}
                </span>
                <span className="hidden xl:inline">
                  {activeStudent && activeStudent.studentId !== 'stu_guest_default'
                    ? activeStudent.displayName
                    : '登录 / 切换账号'}
                </span>
              </button>
            )}

            {/* Compact Animated Streak & Badge Header Trigger */}
            <div ref={streakPopoverRef} className="relative">
              <button
                type="button"
                data-testid="header-streak-badge-trigger"
                aria-expanded={streakPopoverOpen}
                aria-label={`连续打卡 ${streakDays} 天，已获 ${unlockedBadges.length} 枚勋章`}
                onClick={() => setStreakPopoverOpen((v) => !v)}
                className={`px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  streakDays > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Flame
                  className={`w-3.5 h-3.5 shrink-0 ${
                    streakDays > 0
                      ? `text-amber-500 fill-amber-500 ${animationsEnabled ? 'streak-flame-pulse' : ''}`
                      : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono tabular-nums font-bold">{streakDays}</span>
                <span className="hidden sm:inline">天</span>
                <span className="text-slate-300 hidden md:inline" aria-hidden="true">·</span>
                <Award className="w-3.5 h-3.5 text-indigo-600 hidden md:inline shrink-0" aria-hidden="true" />
                <span className="hidden md:inline font-mono tabular-nums">
                  {unlockedBadges.length}勋章
                </span>
              </button>

              {streakPopoverOpen && (
                <div
                  data-testid="header-streak-badge-popover"
                  role="dialog"
                  aria-label="连续打卡与勋章速览"
                  className="absolute right-0 mt-2 w-72 sm:w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-4 z-50 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
                        <Flame
                          className={`w-4 h-4 ${
                            streakDays > 0 ? 'text-amber-500 fill-amber-500' : 'text-slate-400'
                          }`}
                        />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900 tabular-nums">
                          连续打卡 {streakDays} 天
                        </div>
                        <div className="text-[11px] text-slate-500">{streakMilestone.tierTitle}</div>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                        studiedToday
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {studiedToday ? '今日已打卡' : '今日待打卡'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {streakMilestone.encouragementMessage}
                  </p>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>距 {streakMilestone.nextMilestoneDays} 天里程碑</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {streakMilestone.milestoneProgressPct}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{ width: `${streakMilestone.milestoneProgressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        已点亮勋章 ({unlockedBadges.length}/{achievementBadges.length})
                      </span>
                    </div>
                    {unlockedBadges.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {unlockedBadges.slice(0, 4).map((b) => (
                          <span
                            key={b.id}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium bg-amber-50 text-amber-800 border-amber-200 ${
                              animationsEnabled ? 'badge-medal-shimmer' : ''
                            }`}
                          >
                            {renderBadgeIcon(b.iconKey, 'w-3 h-3')}
                            <span>{b.title}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        完成日常训练即可点亮首枚勋章，去仪表盘查看解锁条件！
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setStreakPopoverOpen(false);
                      onSelectSection('dashboard');
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>前往仪表盘查看勋章墙</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onStartDailyQuiz}
              className="px-3.5 sm:px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              每日练习
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {currentBook && activeSection === 'dashboard' && (
            <div className="sr-only">当前学习册别：{currentBook.title}</div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
};
