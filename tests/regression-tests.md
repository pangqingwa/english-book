# 回归测试清单 (regression-tests)
- [ ] 每次按年级导入新教材数据后，运行 `npx --yes tsx --test src/utils/engines.test.ts` 全部通过。
- [ ] 运行 `npm run lint` (`tsc --noEmit`) 与 `npm run build` (`vite build`) 零报错。
- [ ] Playwright 真机验证新导入年级在教材同步、词库筛选、阅读与听力中心均可正常打开、交互且刷新后状态保持。
