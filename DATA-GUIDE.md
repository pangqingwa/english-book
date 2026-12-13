# DATA-GUIDE.md — 教材数据规范与增量导入说明

本系统严格坚持**程序逻辑与教材数据分离**。后续按“七年级上 → 七年级下 → 八年级上 → 八年级下 → 九年级上 → 九年级下”顺序补充各册单元正文、单词表、听力、阅读与题库时，只需编写标准 JSON 数据包并通过「系统设置 → 教材内容增量导入 (JSON)」导入，或直接扩展 `src/data/` 下对应 JSON 文件，无需改动任何程序代码。

## 1. 教材增量数据包格式 (`CurriculumImportPayload`)

```json
{
  "version": "1.0.0",
  "bookId": "7a",
  "units": [
    {
      "id": "7a-unit-4",
      "themeZh": "学校课程与学习理由",
      "objectives": ["..."],
      "sectionB": {
        "keySentences": ["My favourite subject is maths because it is fun."]
      }
    }
  ],
  "vocabulary": [
    {
      "id": "v-7a-u4-biology",
      "word": "biology",
      "ipa": "/baɪˈɒlədʒi/",
      "ipaUs": "/baɪˈɑːlədʒi/",
      "pos": "n.",
      "meaningZh": "生物学",
      "bookId": "7a",
      "unitId": "7a-unit-4",
      "topic": "校园课程",
      "exampleEn": "Biology helps us learn about living things.",
      "exampleZh": "生物学帮助我们了解生物。",
      "forms": [],
      "collocations": ["biology class"],
      "source": "教师补充"
    }
  ],
  "questions": [],
  "readings": [],
  "listenings": []
}
```

## 2. 内容来源标记规范 (`source`)

为保证教学严谨性，所有导入条目均需标明来源字段 `source`，允许取值为：
- `教材目录信息`
- `教材原文`
- `教师补充`
- `系统原创`
- `待导入内容`
- `中考真题`（仅限确有真实可核验出处的真题）

## 3. 册别与单元 ID 命名约定

- **七年级上册 (`7a`)**：`7a-starter-1` ~ `7a-starter-3`，`7a-unit-1` ~ `7a-unit-7`
- **七年级下册 (`7b`)**：`7b-unit-1` ~ `7b-unit-8`
- **八年级上册 (`8a`)**：`8a-unit-1` ~ `8a-unit-8`
- **八年级下册 (`8b`)**：`8b-unit-1` ~ `8b-unit-8`
- **九年级上册 (`9a`)**：`9a-unit-1` ~ `9a-unit-8`
- **九年级下册 (`9b`)**：`9b-unit-1` ~ `9b-unit-5`
