# 数据完整性测试清单 (data-tests)
- [ ] 六册教材目录共 6 册、47 个单元入口（7A 含 3 个 Starter + 7 个正式单元；7B/8A/8B/9A 各 8 单元；9B 共 5 单元）。
- [ ] 8B、9A、9B 不包含教材不存在的单元 `Pronunciation` 栏目；9B 独有 `*Drama` 且不含小学衔接词汇表。
- [ ] 所有词条、题目、阅读与听力 ID 全局唯一，无空 ID 或无效 `bookId`/`unitId` 引用。
- [ ] 所有内容均携带明确 `source` 与 `sourcePage`，未核实条目带 `verificationStatus: "待核对"`。
