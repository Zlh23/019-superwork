# Diagram · Types

使用 Environment 的 `FlowViewModel`、`SequenceModel` 与 `FlowScene`。稳定 identity 包括
stage/tab、callSite、messageMorphKey、interfaceId 和 stepId。

## ActivationAnchor

| Field | Type | Meaning |
| --- | --- | --- |
| `kind` | `message \| interface \| switch` | 合法控制脊端点类型 |
| `id` | `string` | sequenceModel/FlowScene 之间保持稳定的元素身份 |

## StayEdge

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| seq | number | 序列顺序 |
| pathId | string | 执行路径身份 |
| actorId | string | 参与者身份 |
| fromMessageId | string \| null | fromMessageId |
| toMessageId | string \| null | toMessageId |
| fromAnchor? | { kind: "message" \| "interface" \| "switch"; id: string } \| null | 权威控制端点；旧 message 字段仅保留兼容。 |
| toAnchor? | object | 内嵌结构 |
| toAnchor.kind | "message" \| "interface" \| "switch" | toAnchor.kind |
| toAnchor.id | string | toAnchor.id |
| parentId | string \| null | 父节点身份 |
| children | string[] | 子节点身份或结构 |
| fromEvent? | string \| null | 根边：无 from 消息时挂在顶层 in-event 名上（L4 投影到 in-tag） |
| callSiteId? | string \| null | 所属 CallStructure callSite（若发射时已知） |

## AwaitSpan

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| waitDomain | string | 等待所属 Domain |
| startMessageId | string | 起始消息身份 |
| endMessageId | string | 结束消息身份 |
| inType | string | 等待的返回类型 |

## ActivationNode

字段依据：`UI ENV/src/Diagram/geometry/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| actorId | string | 参与者身份 |
| box | Rect | box |
| kind? | "call" \| "await" \| "lit" | await = bar（等回程）；lit = 激活条（消息停留点亮）；call 未用 |
| label? | string | bar：当前等待的结果类型；图上不写大标签 |
| seq? | number | 激活条：沿线序号（光点按此序移动；树状分叉各枝续编） |
| pathId? | string | 激活条：因果路径 id（stage\|顶层入口 event）；嵌套 morph 归到顶层 |
| stayId? | string | L3 stay 边 id；光点按 children 走树 |
| stayParentId? | string | stayParentId |
| stayChildren? | string[] | stayChildren |
| fromAnchor? | object | 内嵌结构 |
| fromAnchor.kind | "message" \| "interface" \| "switch" | fromAnchor.kind |
| fromAnchor.id | string | fromAnchor.id |
| toAnchor? | object | 内嵌结构 |
| toAnchor.kind | "message" \| "interface" \| "switch" | toAnchor.kind |
| toAnchor.id | string | toAnchor.id |
| entryEvent? | string | 根 lit：对应顶层 in-event 名（emit stay.fromEvent） |

## OverlayObstacleSnapshot

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 障碍身份 |
| kind | "node" \| "label" \| "activation" \| "wire" | 障碍类别 |
| box | Rect | 最终主图矩形 |

此结构是 FlowScene.overlayObstacles 的数组元素。

## OverlayRoutePlan

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| path | string | SVG 路径 |
| candidateId | number | 候选路线身份 |
| score | number | 路线评分 |

依据 overlayRouter.ts；路由算法归 Overlay 内部设计。
