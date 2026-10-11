# Review · Types

## AnnotationTarget

字段依据：`Backend ENV/src/DesignReview/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| environment? | string | 所属 Environment |
| domain? | string | 所属 Domain |
| internalFile? | string | 内部设计身份 |
| interface? | string | Interface 名称 |
| stage? | string | 所属 Stage |
| elementId? | string | 元素身份 |
| flowElementId? | string | Control Flow 元素身份 |
| stepId? | string | 内部步骤身份 |

## AgentAnnotation

字段依据：`Backend ENV/src/DesignReview/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| title | string | 标题 |
| message | string | 说明正文 |
| kind | AnnotationKind | 种类判别 |
| solutions | AnnotationSolution[] | 候选解决方案 |
| target | AnnotationTarget | 语义目标 |
| severity | AnnotationSeverity | 严重程度 |
| placement | AnnotationPlacement | 建议放置方位 |

## AnnotationSet

字段依据：`Backend ENV/src/DesignReview/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| project | string | 项目名称 |
| title | string | 标题 |
| createdAt | number | 创建时间戳 |
| annotations | AgentAnnotation[] | 有序批注集合 |
| selections | Record<string, string> | 批注身份到所选方案身份 |

## AnnotationView

依据 DesignReview/annotationRoute.ts 的实际响应。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| set | AnnotationSet \| null | 当前集合；没有集合时为 null |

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
