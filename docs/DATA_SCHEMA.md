# 数据结构与导入规范 (DATA_SCHEMA)

## 1. 数据流转流水线
`原始 PDF (public/assets/aistudio/)` → `文本/图像研读提取` → `Markdown 结构化校对稿 (textbooks/grade*/semester*/markdown/)` → `分册 JSON 数据包 (textbooks/grade*/semester*/json/ & src/data/books/)` → `App 数据引擎加载合并 (src/utils/curriculumData.ts)`

## 2. 来源与核验状态字段
- `source`: `'教材目录信息' | '教材原文' | '教师补充' | '系统原创' | '待导入内容' | '待核对' | '中考真题'`
- `sourcePage`: `number | string | null`（记录原教材印刷页码，如 `19` 或 `"106-108"`）
- `verificationStatus`: `'verified' | '待核对'`

## 3. 分册独立结构约束
- **七上 (`7a`)**：独立保留 `Starter Unit 1–3` 与 `Unit 1–7`；附录含 `Reference Word List`。
- **七下 (`7b`)**：`Unit 1–8`；附录含 `Irregular Verbs`。
- **八上 (`8a`)**：`Unit 1–8`；Section B 增加 `Vocabulary in Use`；含单元 `Pronunciation`。
- **八下 (`8b`)**：`Unit 1–8`；**无**单元 `Pronunciation` 栏；含 `Irregular Verbs`。
- **九上 (`9a`)**：`Unit 1–8`；**无**单元 `Pronunciation` 栏；含 `Irregular Verbs`。
- **九下 (`9b`)**：`Unit 1–5`；**无**单元 `Pronunciation` 与 `Vocabulary from Primary School`；独有 `*Drama` 栏目（*The Nine-Coloured Deer*、*The Necklace*）。
