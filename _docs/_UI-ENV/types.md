# Types

## ProjectSnapshot

Alpha 1.1 项目快照。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| version | string | Alpha 1.1 |
| environments | Environment[] | Environment 集合 |
| errors | string[] | 结构与源码问题 |

## Feature

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| title | string | 卡片标题 |
| markdown | string | 卡片正文 |
| children | Feature[] | 嵌套卡片 |
