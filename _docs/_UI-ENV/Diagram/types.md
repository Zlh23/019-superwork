# Diagram · Types

Diagram 消费 Bridge 的 `FlowViewModel` 与其中的 `SequenceModel`，再在 UI 内部生成 `FlowScene`。`FlowScene` 是浏览器布局产物，不属于 Backend 响应契约。跨流程引用使用 stage/tab、callSite、messageMorphKey、interfaceId 和 stepId 等语义身份；UI 几何字段不作为稳定身份。

StageMap Alpha 1.0.002 DTO 保留旧 `controlPortOrder`，并新增 `controlPortOrderByIdentity`，输入携带 `{domain, interface}`、输出携带 `{domain, interface, condition}`。两字段不能同时非空。旧标签只支持精确 canonical 标签匹配；显示标签及 view-local port ID 不是语义身份。

## StayEdge

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| seq | number | 序列顺序 |
| pathId | string | 执行路径身份 |
| actorId | string | 参与者身份 |
| fromAnchor | { kind: "message" \| "interface" \| "switch"; id: string } \| null | 控制起点；null 表示从入口开始。 |
| toAnchor | { kind: "message" \| "interface" \| "switch"; id: string } | 控制终点 |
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

## StageRailSocket

字段依据：`UI ENV/src/Diagram/geometry/layout/stageRailGeometry.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 视图内唯一身份 |
| label | string | 呈现文本（短名），不作为身份 |
| kind | "in" \| "out" | 端口方向 |
| domain | string | 精确接口身份 Domain（从 stageIO 复制） |
| interface | string | 精确接口身份 interface（从 stageIO 复制） |
| x | number | 相对侧面板局部 x |
| y | number | scene Y |
| condition? | string | out 分支条件 |

每个 socket 携带 `domain`/`interface` 精确接口身份，与 `FlowViewModel.stageIO` 的 `{domain, interface}` 对应；`label` 仅为呈现文本，同短名跨 Domain 接口必须可区分。`stageRailPortOrder()` 保留为 legacy label-only adapter；U-14 生产者优先使用 `stageRailPortOrderByIdentity()` 生成 `controlPortOrderByIdentity` DTO，仅身份不存在时才发送 legacy 字段。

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

## ControlPortOrderByIdentity（UI 几何 API 类型）

字段依据：`UI ENV/src/Diagram/geometry/stageMapLayout.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| stage | string | 目标 Stage 名 |
| inputs | Array<{domain, interface}> | 输入端口排序顺序（语义身份） |
| outputs | Array<{domain, interface, condition}> | 输出端口排序顺序（语义身份） |

此为 `buildStageMapLayout` 的可选第六参数类型，用于 StageMap 端口几何排序。消费 compiled `StageMapTopology` 的 `stageInContracts`/`stageOuts` 做 exact semantic match，映射到 canonical eventLabel；0/多匹配或 ambiguous 身份保留声明顺序。此类型不等同于 App Bridge wire DTO（`controlPortOrderByIdentity`），是 UI 几何函数的内部/公开 TypeScript 参数类型。U-11 实现几何排序；U-14 实现 DTO producer/consumer 接线：`stageRailPortOrderByIdentity()` 从 StageRail sockets 派生语义身份排序并发送到 `requestStageMap`；消费后端 `controlPortOrderByIdentity` 响应通过 `buildStageMapLayout` 第六参数。
