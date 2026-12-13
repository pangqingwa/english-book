# 测试计划 (TEST_PLAN)

## 1. 测试分层
1. **纯逻辑与数据完整性单元测试 (`npx --yes tsx --test src/utils/engines.test.ts`)**：
   - 验证六册教材目录（6 册、3 个 Starter Unit、44 个正式单元）完整性。
   - 验证所有导入词汇、语法、阅读、听力、剧本无重复 ID、均含合法 `bookId` / `unitId` / `source` / `verificationStatus`。
   - 验证 8B/9A/9B 无虚构单元 `Pronunciation`，9B 含 `*Drama` 且无小学词汇表。
   - 验证间隔重复、测验判分、写作规则自检与持久化备份导入导出闭环。
2. **静态构建与类型检查**：
   - `npm run lint` (`tsc --noEmit`)
   - `npm run build` (`vite build`)
3. **真实浏览器端到端验证 (Playwright)**：
   - 桌面端 (`1440×900`) 与移动端 (`390×844`) 零横向溢出、零控制台报错。
   - 按年级检查七年级、八年级、九年级单元原文、词汇、听力原文、阅读文章与九下 Drama 展示及持久化刷新。
