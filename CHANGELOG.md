# 版本更新日志 (CHANGELOG)

## [v1.0.0] - 2026-11-23（第一轮系统框架与核心功能验收）
### 新增
- 完成 14 个学习模块界面与路由框架（`AppShell` + `DashboardView` + 12 大功能中心 + `SettingsView`）。
- 完成 6 册人教版新版教材目录索引（44 个正式单元 + 七上 3 个 Starter Unit，含各册独立附录索引）。
- 实现单词学习中心与 `[0, 1, 3, 7, 15, 30]` 天间隔重复算法、4 种练词模式及 CSV 导出。
- 实现语法学习中心与 6 种交互式 SVG 动画演示（时态轴、现在进行时、被动语态、比较级、宾语从句、条件句）。
- 实现发音与语音训练中心（26 字母、48 国际音标、SVG 口腔舌位/声带动画、自然拼读、音节重音、语调 SVG 曲线、MediaRecorder + Canvas 实时波形对比）。
- 实现听力、口语、阅读（逐句点击精讲）、写作（确定性规则检查）、统一测验与自动判分、错题本、Canvas 学习报告及可配置中考模拟中心。
- 实现 IndexedDB + LocalStorage 双层持久化、全量 JSON 备份恢复与增量 JSON 教材导入引擎。

## [v1.0.1-wip] - 2026-11-24（Phase A 治理与教材全量流水线初始化）
### 变更
- 扩展 `src/types/learning.ts` 数据模型，新增 `sourcePage`、`verificationStatus`（`"verified" | "待核对"`）、单元对话原文、阅读原文、*Reading Plus*、*Listening Scripts*、*Grammar Focus*、不规则动词表与九年级下册 *Drama* 数据结构。
- 建立 `docs/`、`tests/` 与 `textbooks/grade7..9/` 标准文档及教材中间归档骨架。
