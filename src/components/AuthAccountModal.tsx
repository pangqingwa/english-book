import React, { useEffect, useState } from 'react';
import { LogIn, LogOut, UserCheck, UserPlus, Users, X } from 'lucide-react';
import type {
  StudentGradeLevel,
  StudentSession,
  StudentUserProfile,
} from '../core/contracts/modules';
import type { BookId, TextbookVolume } from '../types/learning';

type AuthModalTab = 'accounts' | 'login' | 'register';

const GRADE_LABELS: Record<StudentGradeLevel, string> = {
  grade_7: '七年级',
  grade_8: '八年级',
  grade_9: '九年级（中考备考）',
};

interface AuthAccountModalProps {
  open: boolean;
  onClose: () => void;
  activeSession: StudentSession | null;
  registeredStudents: StudentUserProfile[];
  books: TextbookVolume[];
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (input: {
    username: string;
    displayName: string;
    password: string;
    gradeLevel: StudentGradeLevel;
    currentBookId: BookId;
    dailyGoalMinutes: number;
  }) => Promise<void>;
  onQuickGuestLogin: () => Promise<void>;
  onSwitchStudentLogin: (student: StudentUserProfile) => void;
  onLogout: () => Promise<void>;
}

export const AuthAccountModal: React.FC<AuthAccountModalProps> = ({
  open,
  onClose,
  activeSession,
  registeredStudents,
  books,
  onLogin,
  onRegister,
  onQuickGuestLogin,
  onSwitchStudentLogin,
  onLogout,
}) => {
  const [tab, setTab] = useState<AuthModalTab>('accounts');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form state
  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regGrade, setRegGrade] = useState<StudentGradeLevel>('grade_9');
  const [regBookId, setRegBookId] = useState<BookId>('9a');
  const [regDailyGoal, setRegDailyGoal] = useState(30);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
  }, [open, tab]);

  if (!open) return null;

  const activeStudent = activeSession?.student ?? null;
  const isGuest = !activeStudent || activeStudent.studentId === 'stu_guest_default';

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onLogin(loginUsername, loginPassword);
      setLoginPassword('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '登录失败，请检查账号或密码');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onRegister({
        username: regUsername,
        displayName: regDisplayName,
        password: regPassword,
        gradeLevel: regGrade,
        currentBookId: regBookId,
        dailyGoalMinutes: regDailyGoal,
      });
      setRegPassword('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '注册失败，请检查输入信息');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuestSwitch = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onQuickGuestLogin();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '切换体验模式失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogoutClick = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onLogout();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="学生账号与学习档案管理"
      data-testid="auth-account-modal"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-lg overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              学生账号登录与学习档案
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              每个学生账号独立保存词汇记忆、错题本、模拟考与知识点掌握度进度
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭账号窗口"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-6 pt-4">
          <div
            role="tablist"
            aria-label="账号操作模式"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'accounts'}
              data-testid="auth-tab-accounts"
              onClick={() => setTab('accounts')}
              className={`px-3 py-2 text-xs font-medium rounded-md inline-flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'accounts'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>账号概览</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              data-testid="auth-tab-login"
              onClick={() => setTab('login')}
              className={`px-3 py-2 text-xs font-medium rounded-md inline-flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>账号登录</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              data-testid="auth-tab-register"
              onClick={() => setTab('register')}
              className={`px-3 py-2 text-xs font-medium rounded-md inline-flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>新同学注册</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              data-testid="auth-error-banner"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {errorMsg}
            </div>
          )}

          {tab === 'accounts' && (
            <div className="space-y-4">
              {/* Active Session Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-blue-600 text-white font-display font-bold flex items-center justify-center shrink-0">
                    {activeStudent?.avatarText || activeStudent?.displayName?.slice(0, 1) || '同'}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {activeStudent ? activeStudent.displayName : '默认体验模式'}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {activeStudent
                        ? `@${activeStudent.username} · ${GRADE_LABELS[activeStudent.gradeLevel]} · 每日目标 ${activeStudent.dailyGoalMinutes} 分钟`
                        : '本地体验学习中 · 注册后可多账号隔离学习档案'}
                    </div>
                  </div>
                </div>
                {activeStudent && !isGuest ? (
                  <button
                    type="button"
                    data-testid="auth-logout-btn"
                    disabled={submitting}
                    onClick={handleLogoutClick}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>退出账号</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTab('register')}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shrink-0"
                  >
                    创建学生账号
                  </button>
                )}
              </div>

              {/* Registered Accounts Quick Select */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>本机已注册学生账号 ({registeredStudents.length})</span>
                  {!isGuest && (
                    <button
                      type="button"
                      onClick={handleGuestSwitch}
                      className="text-blue-700 hover:underline font-medium"
                    >
                      切回体验账号
                    </button>
                  )}
                </div>
                {registeredStudents.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                    暂无已注册独立账号，点击上方「新同学注册」即可创建并自动切换。
                  </div>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {registeredStudents.map((stu) => {
                      const isCurrent = activeStudent?.studentId === stu.studentId;
                      return (
                        <div
                          key={stu.studentId}
                          className="rounded-lg border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate">
                              {stu.displayName}
                              <span className="ml-1.5 text-xs font-mono text-slate-500">
                                @{stu.username}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500">
                              {GRADE_LABELS[stu.gradeLevel]} · 主修 {stu.currentBookId.toUpperCase()}
                            </div>
                          </div>
                          {isCurrent ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0">
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>当前登录</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (stu.studentId === 'stu_guest_default') {
                                  handleGuestSwitch();
                                } else {
                                  setLoginUsername(stu.username);
                                  onSwitchStudentLogin(stu);
                                  setTab('login');
                                }
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg shrink-0"
                            >
                              {stu.studentId === 'stu_guest_default' ? '切换' : '密码登录'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'login' && (
            <form
              onSubmit={handleLoginSubmit}
              className="space-y-4"
              data-testid="auth-login-form"
            >
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">学生登录账号</span>
                <input
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="例如：lihua2027"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white focus-visible:outline-2 focus-visible:outline-blue-600"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">登录密码</span>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="请输入密码（至少 4 位）"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white focus-visible:outline-2 focus-visible:outline-blue-600"
                />
              </label>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setTab('register')}
                  className="text-xs text-blue-700 hover:underline font-medium"
                >
                  还没有账号？去注册
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="auth-login-submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                >
                  {submitting ? '登录中...' : '登录账号'}
                </button>
              </div>
            </form>
          )}

          {tab === 'register' && (
            <form
              onSubmit={handleRegisterSubmit}
              className="space-y-3.5"
              data-testid="auth-register-form"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">登录账号（至少3位）</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="如 zhangwei01"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">学生姓名/昵称</span>
                  <input
                    type="text"
                    required
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="如 李华"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">登录密码（至少4位）</span>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="设置登录密码"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">当前年级</span>
                  <select
                    value={regGrade}
                    onChange={(e) => setRegGrade(e.target.value as StudentGradeLevel)}
                    className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-slate-900 bg-white"
                  >
                    <option value="grade_7">七年级</option>
                    <option value="grade_8">八年级</option>
                    <option value="grade_9">九年级（中考）</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">主修教材册别</span>
                  <select
                    value={regBookId}
                    onChange={(e) => setRegBookId(e.target.value as BookId)}
                    className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-slate-900 bg-white"
                  >
                    {books.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.shortTitle}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">每日目标(分钟)</span>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={regDailyGoal}
                    onChange={(e) =>
                      setRegDailyGoal(Math.max(5, Math.min(180, Number(e.target.value) || 30)))
                    }
                    className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="auth-register-submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                >
                  {submitting ? '创建中...' : '注册并进入学习面板'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
