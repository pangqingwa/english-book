# AI 项目交接记录 (HANDOVER)

## 项目名称
初中英语智能学习与中考复习系统（English Master Builder）

## 当前版本
`v1.0.1-wip`（第一轮核心系统已完成，正在按年级逐册研读导入六册教材）

## 已完成阶段
- 第 1–9 阶段：核心架构、14 模块界面、SVG/Canvas 可视化、核心交互引擎、统一测验与错题本、本地持久化、增量 JSON 导入机制。
- Phase A：项目规范与交接文档体系、增强型 TypeScript 教材正文与溯源数据模型。

## 核心文件结构
- `src/App.tsx`：主应用状态调度与持久化同步。
- `src/types/learning.ts`：教材、词汇、语法、音标、听力、阅读、写作、测验、错题与 Drama 数据模型。
- `src/utils/curriculumData.ts`：主索引与分册数据包加载合并引擎。
- `src/data/`：`curriculum.json`、`vocabulary.json`、`grammar.json`、`phonetics.json`、`skills.json`、`questions.json` 及 `src/data/books/{7a,7b,8a,8b,9a,9b}.json`。
- `textbooks/grade{7,8,9}/semester{1,2}/{markdown,json}/`：各册教材 PDF 提取 Markdown 整理稿与结构化 JSON 存档。

## 注意事项（交接必读）
1. **九年级下册 (`9b`) PDF 特殊说明**：原 PDF 文本层仅含水印 `微信：czyyzs001`，文字内容须通过页面图像研读转录，模糊细节需标注 `verificationStatus: "待核对"`。
2. **音频边界**：无原版随书 MP3 伴音，语音朗读调用浏览器 Web Speech API 并明确标注为合成语音。
3. **新增或更新教材**：按 `textbooks/` Markdown → JSON 流程生成后更新 `src/data/books/<bookId>.json`，并执行 `npx --yes tsx --test src/utils/engines.test.ts` 验证唯一性与完整性。
