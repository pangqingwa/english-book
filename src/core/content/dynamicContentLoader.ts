import type {
  CoreModuleId,
  ITextbookContentLoader,
  ITextbookDatabaseProvider,
  KnowledgeNodeRef,
  TextbookUnitMeta,
  TextbookVolumeMeta,
} from '../contracts/modules';

/**
 * 通用动态教材内容加载器（零硬编码教材数据）
 *
 * 特点：
 * 1. 本身不包含任何七~九年级具体课文、词汇或题目数据；
 * 2. 运行时通过 mountDatabase(provider) 动态注入本地 JSON / IndexedDB / 云端 SQL / REST API；
 * 3. 内置册别与单元元数据缓存，切换或卸载数据源时自动失效缓存。
 */
export class DynamicTextbookContentLoader implements ITextbookContentLoader {
  private provider: ITextbookDatabaseProvider | null;
  private volumesCache: TextbookVolumeMeta[] | null = null;
  private readonly unitsCache = new Map<string, TextbookUnitMeta[]>();

  constructor(provider: ITextbookDatabaseProvider | null = null) {
    this.provider = provider;
  }

  mountDatabase(provider: ITextbookDatabaseProvider | null): void {
    this.provider = provider;
    this.clearCache();
  }

  getMountedDatabaseName(): string | null {
    return this.provider?.providerName ?? null;
  }

  clearCache(): void {
    this.volumesCache = null;
    this.unitsCache.clear();
  }

  async loadVolumes(): Promise<TextbookVolumeMeta[]> {
    if (!this.provider) return [];
    if (this.volumesCache) return [...this.volumesCache];
    const volumes = await this.provider.listVolumes();
    const sorted = [...volumes].sort((a, b) => a.orderIndex - b.orderIndex);
    this.volumesCache = sorted;
    return [...sorted];
  }

  async loadUnits(bookId: string): Promise<TextbookUnitMeta[]> {
    if (!this.provider) return [];
    const cached = this.unitsCache.get(bookId);
    if (cached) return [...cached];
    const units = await this.provider.listUnitsByBook(bookId);
    const sorted = [...units].sort((a, b) => a.orderIndex - b.orderIndex);
    this.unitsCache.set(bookId, sorted);
    return [...sorted];
  }

  async loadKnowledgeCatalog(filter?: {
    bookId?: string;
    unitId?: string;
    moduleId?: CoreModuleId;
  }): Promise<KnowledgeNodeRef[]> {
    if (!this.provider) return [];
    const nodes = await this.provider.listKnowledgeNodes(filter);
    return [...nodes];
  }
}
