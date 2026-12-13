/**
 * 初中英语智能学习与中考复习系统 — 后端业务逻辑层 RESTful API 路由（/api/v1/*）
 *
 * 架构特性：
 * - 前后端严格分离：所有题库检索、智能推题、即时判分、错题收集、进度追踪与中考复习计划均由本层提供标准 JSON API；
 * - 存储驱动解耦：默认采用受限目录 JSON 文件持久化（JsonFileStorageDriver），单测或无盘环境可无缝切换 InMemoryStorageDriver；
 * - 零硬编码教材：支持通过 POST /api/v1/knowledge-points/import 与 POST /api/v1/questions/import 运行时热加载教材包。
 */

import express, { type Request, type Response, type Router } from 'express';
import fs from 'fs';
import path from 'path';
import type { IStorageDriver } from '../contracts/modules';
import { InMemoryStorageDriver } from '../storage/storageDrivers';
import {
  createCoreApiController,
  type CoreApiControllerOptions,
  type StudentProgressDashboardSnapshot,
} from './coreApiController';
import type { DynamicCurriculumPack } from './coreSeedCatalog';

export type { StudentProgressDashboardSnapshot };

/**
 * 服务端受限目录 JSON 文件持久化存储驱动
 * 文件路径严格限定在构造时指定的 baseDir 内，永不接受外部输入拼装路径。
 */
export class JsonFileStorageDriver implements IStorageDriver {
  private readonly filePath: string;
  private cache: Record<string, unknown>;

  constructor(baseDir: string, fileName = 'core-learning-store.json') {
    const safeName = path.basename(fileName);
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(resolvedBase, safeName);
    if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
      throw new Error('Invalid storage path outside base directory.');
    }
    this.filePath = resolvedTarget;
    this.cache = this.loadFromDisk();
  }

  private loadFromDisk(): Record<string, unknown> {
    try {
      if (!fs.existsSync(this.filePath)) return {};
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private persistToDisk(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.cache, null, 2), 'utf-8');
  }

  getItem<T>(key: string): T | null {
    if (!Object.prototype.hasOwnProperty.call(this.cache, key)) return null;
    return JSON.parse(JSON.stringify(this.cache[key])) as T;
  }

  setItem<T>(key: string, value: T): void {
    this.cache[key] = JSON.parse(JSON.stringify(value));
    this.persistToDisk();
  }

  removeItem(key: string): void {
    delete this.cache[key];
    this.persistToDisk();
  }
}

export interface CoreApiServerOptions extends CoreApiControllerOptions {
  storage?: IStorageDriver;
  dataDir?: string;
  initialPack?: DynamicCurriculumPack;
}

export function createCoreApiRouter(options: CoreApiServerOptions = {}): Router {
  const router = express.Router();
  const storage: IStorageDriver =
    options.storage ??
    (options.dataDir
      ? new JsonFileStorageDriver(options.dataDir)
      : new InMemoryStorageDriver());

  const controller = createCoreApiController({
    storage,
    initialPack: options.initialPack,
  });

  router.use(async (req: Request, res: Response) => {
    const query: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.query)) {
      if (typeof v === 'string') {
        query[k] = v;
      } else if (Array.isArray(v) && typeof v[0] === 'string') {
        query[k] = v[0];
      }
    }

    const result = await controller.handleRequest({
      method: req.method,
      path: req.path,
      query,
      body: req.body,
    });
    res.status(result.status).json(result.data);
  });

  return router;
}
