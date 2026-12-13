import type {
  IStorageDriver,
  IUserAuthService,
  LoginCredentials,
  RegisterStudentInput,
  StudentSession,
  StudentUserProfile,
} from '../contracts/modules';

const USERS_STORAGE_KEY = 'ems_core_students_v1';
const SESSION_STORAGE_KEY = 'ems_core_active_session_v1';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredStudentAccount {
  profile: StudentUserProfile;
  passwordSalt: string;
  passwordHash: string;
}

/**
 * 轻量确定性加盐摘要函数（纯 JS 实现，兼容浏览器、Node.js 与 Edge 运行时，无外部加密库依赖；
 * 若接入后端服务，可在 IUserAuthService 服务端实现中替换为 bcrypt/argon2）。
 */
function hashPasswordWithSalt(password: string, salt: string): string {
  const input = `${salt}::${password}::ems_v1`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/**
 * 学生用户管理与身份认证核心服务
 */
export class StudentUserService implements IUserAuthService {
  constructor(private readonly storage: IStorageDriver) {}

  private async loadAccounts(): Promise<Record<string, StoredStudentAccount>> {
    const data = await this.storage.getItem<Record<string, StoredStudentAccount>>(USERS_STORAGE_KEY);
    return data && typeof data === 'object' ? data : {};
  }

  private async saveAccounts(accounts: Record<string, StoredStudentAccount>): Promise<void> {
    await this.storage.setItem(USERS_STORAGE_KEY, accounts);
  }

  private async createAndPersistSession(
    profile: StudentUserProfile,
    now = Date.now(),
  ): Promise<StudentSession> {
    const session: StudentSession = {
      sessionToken: generateId('sess'),
      student: profile,
      issuedAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    await this.storage.setItem(SESSION_STORAGE_KEY, session);
    return session;
  }

  async registerStudent(input: RegisterStudentInput): Promise<StudentSession> {
    const username = input.username.trim().toLowerCase();
    const displayName = input.displayName.trim();
    const password = input.password;

    if (!username || username.length < 3) {
      throw new Error('学生登录账号（username）至少需要 3 个字符。');
    }
    if (!password || password.length < 4) {
      throw new Error('登录密码长度至少需要 4 位。');
    }
    if (!displayName) {
      throw new Error('请填写学生姓名或昵称。');
    }

    const accounts = await this.loadAccounts();
    const duplicate = Object.values(accounts).find(
      (acc) => acc.profile.username.toLowerCase() === username,
    );
    if (duplicate) {
      throw new Error(`账号 "${username}" 已被注册，请直接登录或更换用户名。`);
    }

    const now = Date.now();
    const studentId = generateId('stu');
    const salt = generateId('salt');
    const profile: StudentUserProfile = {
      studentId,
      username,
      displayName,
      gradeLevel: input.gradeLevel ?? 'grade_7',
      currentBookId: input.currentBookId ?? '7a',
      dailyGoalMinutes: Math.max(5, Math.min(180, input.dailyGoalMinutes ?? 30)),
      avatarText: displayName.slice(0, 1).toUpperCase(),
      createdAt: now,
      lastLoginAt: now,
    };

    accounts[studentId] = {
      profile,
      passwordSalt: salt,
      passwordHash: hashPasswordWithSalt(password, salt),
    };

    await this.saveAccounts(accounts);
    return this.createAndPersistSession(profile, now);
  }

  async login(credentials: LoginCredentials): Promise<StudentSession> {
    const username = credentials.username.trim().toLowerCase();
    const password = credentials.password;

    if (!username || !password) {
      throw new Error('请输入学生账号和密码。');
    }

    const accounts = await this.loadAccounts();
    const matched = Object.values(accounts).find(
      (acc) => acc.profile.username.toLowerCase() === username,
    );
    if (!matched) {
      throw new Error('未找到该学生账号，请检查账号或先完成注册。');
    }

    const computedHash = hashPasswordWithSalt(password, matched.passwordSalt);
    if (computedHash !== matched.passwordHash) {
      throw new Error('登录密码错误，请重试。');
    }

    const now = Date.now();
    const updatedProfile: StudentUserProfile = {
      ...matched.profile,
      lastLoginAt: now,
    };
    accounts[updatedProfile.studentId] = {
      ...matched,
      profile: updatedProfile,
    };

    await this.saveAccounts(accounts);
    return this.createAndPersistSession(updatedProfile, now);
  }

  async quickGuestLogin(displayName = '体验同学'): Promise<StudentSession> {
    const cleanName = displayName.trim() || '体验同学';
    const now = Date.now();
    const accounts = await this.loadAccounts();
    const guestId = 'stu_guest_default';
    const existing = accounts[guestId];

    const profile: StudentUserProfile = existing
      ? {
          ...existing.profile,
          displayName: cleanName,
          lastLoginAt: now,
        }
      : {
          studentId: guestId,
          username: 'guest',
          displayName: cleanName,
          gradeLevel: 'grade_7',
          currentBookId: '7a',
          dailyGoalMinutes: 30,
          avatarText: cleanName.slice(0, 1).toUpperCase(),
          createdAt: now,
          lastLoginAt: now,
        };

    accounts[guestId] = {
      profile,
      passwordSalt: existing?.passwordSalt ?? 'guest_salt',
      passwordHash: existing?.passwordHash ?? 'guest_mode',
    };
    await this.saveAccounts(accounts);
    return this.createAndPersistSession(profile, now);
  }

  async logout(): Promise<void> {
    await this.storage.removeItem(SESSION_STORAGE_KEY);
  }

  async getCurrentSession(): Promise<StudentSession | null> {
    const session = await this.storage.getItem<StudentSession>(SESSION_STORAGE_KEY);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      await this.storage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return session;
  }

  async updateProfile(
    studentId: string,
    patch: Partial<
      Pick<StudentUserProfile, 'displayName' | 'gradeLevel' | 'currentBookId' | 'dailyGoalMinutes'>
    >,
  ): Promise<StudentUserProfile> {
    const accounts = await this.loadAccounts();
    const account = accounts[studentId];
    if (!account) {
      throw new Error(`学生档案不存在（studentId=${studentId}）。`);
    }

    const updated: StudentUserProfile = {
      ...account.profile,
      ...(patch.displayName !== undefined ? { displayName: patch.displayName.trim() } : {}),
      ...(patch.gradeLevel !== undefined ? { gradeLevel: patch.gradeLevel } : {}),
      ...(patch.currentBookId !== undefined ? { currentBookId: patch.currentBookId } : {}),
      ...(patch.dailyGoalMinutes !== undefined
        ? { dailyGoalMinutes: Math.max(5, Math.min(180, patch.dailyGoalMinutes)) }
        : {}),
    };

    accounts[studentId] = {
      ...account,
      profile: updated,
    };
    await this.saveAccounts(accounts);

    const active = await this.getCurrentSession();
    if (active && active.student.studentId === studentId) {
      await this.storage.setItem(SESSION_STORAGE_KEY, {
        ...active,
        student: updated,
      });
    }

    return updated;
  }

  async listRegisteredStudents(): Promise<StudentUserProfile[]> {
    const accounts = await this.loadAccounts();
    return Object.values(accounts)
      .map((a) => a.profile)
      .sort((a, b) => b.lastLoginAt - a.lastLoginAt);
  }
}
