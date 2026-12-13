# 分阶段开发计划 (DEVELOPMENT_PLAN)

## 阶段总览
1. **第 1–9 阶段（已完成）**：完成 14 模块系统框架、六册忠实目录、单词/语法/发音/听说读写/测验/错题/报告/中考复习引擎。
2. **Phase A（治理与数据架构增强）**：补全工作包规范文档、数据来源与校对字段（`sourcePage`、`verificationStatus`）及分册 JSON 数据加载架构。
3. **Phase B（第十阶段 · 七年级导入）**：逐页研读 **七年级上册 (7A)** 与 **七年级下册 (7B)** PDF，整理 Markdown 校对稿，提取单元课文/对话、*Reading Plus*、*Listening Scripts*、*Pronunciation*、*Grammar*、单元词汇与不规则动词表为 JSON，导入系统并完成单测与真机验收。
4. **Phase C（第十阶段 · 八年级导入）**：逐页研读 **八年级上册 (8A)** 与 **八年级下册 (8B)** PDF，完整导入单元课文、对话、*Reading Plus*、*Listening Scripts*、8A 语音及 `Vocabulary in Use`、8B 语法与词汇表（不虚构 8B Pronunciation），完成测试验收。
5. **Phase D（第十阶段 · 九年级导入与最终总验收）**：逐页研读 **九年级上册 (9A)** 文本层与 **九年级下册 (9B)** 页面图像，导入 9A 与 9B（含 9B 特有 `*Drama` 剧本与不含小学词汇表结构），不清晰或待确认处标 `"待核对"`，完成全量回归测试、验收记录与 AI 交接归档。
