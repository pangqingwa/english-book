import type { IStorageDriver } from '../contracts/modules';

/**
 * 纯内存持久化驱动 — 适用于单元测试、Node.js 环境或无本地存储权限时的优雅降级
 */
export class InMemoryStorageDriver implements IStorageDriver {
  private readonly store = new Map<string, string>();

  getItem<T>(key: string): T | null {
    const raw = this.store.get(key);
    if (raw === undefined) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  setItem<T>(key: string, value: T): void {
    this.store.set(key, JSON.stringify(value));
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }
}

/**
 * 浏览器 LocalStorage 持久化驱动 — 附带内存兜底以兼容隐私模式或 SSR 预渲染
 */
export class BrowserLocalStorageDriver implements IStorageDriver {
  private readonly fallback = new InMemoryStorageDriver();

  private hasLocalStorage(): boolean {
    try {
      return typeof globalThis !== 'undefined' && 'localStorage' in globalThis && Boolean(globalThis.localStorage);
    } catch {
      return false;
    }
  }

  getItem<T>(key: string): T | null {
    if (!this.hasLocalStorage()) {
      return this.fallback.getItem<T>(key);
    }
    try {
      const raw = globalThis.localStorage.getItem(key);
      if (raw === null) return null;
      return JSON.parse(raw) as T;
    } catch {
      return this.fallback.getItem<T>(key);
    }
  }

  setItem<T>(key: string, value: T): void {
    this.fallback.setItem(key, value);
    if (!this.hasLocalStorage()) return;
    try {
      globalThis.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 存储配额满时保留内存兜底
    }
  }

  removeItem(key: string): void {
    this.fallback.removeItem(key);
    if (!this.hasLocalStorage()) return;
    try {
      globalThis.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}
