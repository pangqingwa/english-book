# 项目进度总览 (PROJECT_STATUS)

**项目名称**：English Master Builder — 初中英语智能学习与中考复习系统  
**当前版本**：`v1.0.0-alpha`（核心系统已验收，正在执行 Phase A 治理基建对齐与六册全量教材按年级研读导入）  
**最后更新**：2026-11-24

## 阶段执行状态

| 阶段 | 名称 | 状态 | 说明 |
| :--- | :--- | :--- | :--- |
| 第 1–9 阶段 | 系统框架、目录引擎、14 大核心学习模块与测试 | 已完成并验收 | React + TypeScript + Vite + Tailwind 模块化 SPA，`7/7` 单元测试与 Playwright 双端验证通过 |
| Phase A | 工作包治理文档与数据字段规范对齐 | 进行中 | 补齐 `docs/`、`tests/`、`textbooks/` 目录与 `sourcePage` / `verificationStatus` 字段 |
| Phase B（十·1） | 七年级教材研读与导入（`7A` + `7B`） | 待启动 | 逐页提取 `7A` (138p) 与 `7B` (130p)，生成 Markdown 校对稿与 JSON 数据包并验收 |
| Phase C（十·2） | 八年级教材研读与导入（`8A` + `8B`） | 待启动 | 逐页提取 `8A` (150p) 与 `8B` (154p)，保留 8A `Vocabulary` 栏与 8B 无 `Pronunciation` 真实结构 |
| Phase D（十·3） | 九年级教材研读与导入（`9A` + `9B`）与总验收 | 待启动 | 逐页提取 `9A` (142p) 并基于图像转录 `9B` (108p，含 `*Drama`)，存疑标为 `"待核对"` |

## 已知资源边界
- 原版教材 PDF（6 册）已归档于 `public/assets/aistudio/`。
- 原版随书 MP3/WAV 伴音未提供；听力与跟读使用 Web Speech API 合成示范，并在界面明确标注。
- `9B` PDF 底层文本层仅含水印，需通过页面图像研读转录，模糊细节保留 `"待核对"` 标记。
