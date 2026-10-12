# Review · Types

`AnnotationTarget`、`AgentAnnotation`、`AnnotationSet` 与 `AnnotationView` 是跨 Domain 共享契约，权威定义见 [Backend Environment Types](../types.md)。本文件只定义 Review 私有类型。

## AnnotationReceipt

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| ok | boolean | 结果判别 |
| setId? | string | 成功时集合身份 |
| count? | number | 成功时批注数 |
| reason? | string | 失败时原因 |

成功分支 ok=true 包含 setId/count，失败分支 ok=false 包含 reason。

## AnnotationSelectionView

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| ok | true | 成功响应 |
| project | string | 项目目录 |
| setId | string \| null | 集合身份 |
| title | string | 集合标题 |
| annotations | AnnotationSelection[] | 选择记录；无集合为空数组 |

## AnnotationSelection

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 批注身份 |
| title | string | 标题 |
| kind | AnnotationKind | 批注种类 |
| message | string | 说明 |
| solutions | AnnotationSolution[] | 候选方案 |
| selectedSolutionId | string \| null | 已选方案身份 |
| selectedSolution | AnnotationSolution \| null | 已选方案 |
