# 系统规格说明书 (PROJECT_SPEC)

## 1. 系统定位
**English Master Builder** 是一套面向中国初中七至九年级学生的纯前端互动英语学习与中考复习平台，围绕《义务教育教科书·英语》（人教版 2024–2026）六册教材构建同步学习、词法记忆、语法动画、语音训练、听说读写、错题本与中考专题复习闭环。

## 2. 架构选型说明
- 前端框架：TypeScript + React 19 + Tailwind CSS + Vite 8（基于已验收的第一轮核心框架保留并扩展）。
- 数据与可视化：原生 SVG 动态教学图示、HTML5 Canvas 波形与学情图表、Web Speech API / MediaRecorder / Web Audio API、IndexedDB + LocalStorage 离线持久化。
- 数据分离架构：所有教材结构、课文、词汇、语法、听力文本与练习题均存放于 `src/data/`（主索引与分册数据包 `src/data/books/*.json`）及 `textbooks/` 中间校验层，与 UI 视图代码解耦。

## 3. 14 大导航模块
1. 首页概览 (`dashboard`)
2. 教材同步学习 (`curriculum`)
3. 单词学习中心 (`vocabulary`)
4. 语法学习中心 (`grammar`)
5. 发音与语音训练 (`pronunciation`)
6. 听力训练中心 (`listening`)
7. 口语训练中心 (`speaking`)
8. 阅读理解中心 (`reading`)
9. 英语写作中心 (`writing`)
10. 练习与测试中心 (`quiz`)
11. 错题本 (`mistakes`)
12. 我的学习报告 (`report`)
13. 中考专项复习 (`zhongkao`)
14. 系统设置 (`settings`)

## 4. 教学真实性原则
- 严格区分 **教材原文 (`教材原文`)**、**教材目录信息 (`教材目录信息`)** 与 **系统原创拓展 (`系统原创`)**。
- 无法 100% 确认的扫描文字或音标统一标注 `verificationStatus: "待核对"`。
- 无原版随书 MP3 时明确标注浏览器合成语音，不伪造音素评分或大模型全语义批改。
