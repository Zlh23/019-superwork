# Diagram · Types

使用 Environment 的 `FlowViewModel`、`SequenceModel` 与 `FlowScene`。稳定 identity 包括
stage/tab、callSite、messageMorphKey、interfaceId 和 stepId。

## ActivationAnchor

| Field | Type | Meaning |
| --- | --- | --- |
| `kind` | `message \| interface \| switch` | 合法控制脊端点类型 |
| `id` | `string` | sequenceModel/FlowScene 之间保持稳定的元素身份 |

## StayEdge

| Field | Type | Meaning |
| --- | --- | --- |
| `actorId` | `string` | 正在推进的 Domain |
| `fromAnchor` | `ActivationAnchor` | lit 起点；不存在合法起点时不生成边 |
| `toAnchor` | `ActivationAnchor` | lit 终点 |
| `seq` / `pathId` | `number / string` | reveal 与光点共享的因果顺序 |
| `parentId` / `children` | `string? / string[]` | 因果树连接，不从坐标恢复 |

## AwaitSpan

`waitDomain + startMessageId + endMessageId` 定义宽等待条。它与 StayEdge 分开保存，渲染时
对同一 Domain 做区间互斥；等待不能伪装成推进。

## ActivationNode

L4 产物。`kind=lit` 是细亮条，`kind=await` 是宽等待条；几何仅由对应稳定端点映射得到，
不反向改变 StayEdge 或 AwaitSpan。

## OverlayObstacleSnapshot

`FlowScene.overlayObstacles` 是 L4 最终布局快照，在所有 refit、pin、activation 和 Stage rail 连接完成后生成。每项包含稳定 `id`、元素 `kind`（`node | activation | wire`）与最终 `box`。

Overlay 只读取此快照，不从屏幕距离重新猜测主图几何。Environment、Frame 和 Interface 展开括号只作为容器，不进入障碍集合。

## OverlayRoute

`routeOverlayCurve(from, to, obstacles, options)` 是伪代码引线和 Stage IO 线共用的路由入口。`fromDirection` 约束起点外法线，`bounds` 约束宿主边界，`localOnly` 用于跨栏说明线，`lane` 用于同组曲线分道。路由结果只能是连续 `C` 贝塞尔段；路径不得越界、重叠既有曲线或把起点切线反向折回。


## StageScope 类型补充

StageScope 包含 stage、rootKind（scope / in）、owner、behavior、handlers。handler 包含 domain / event / kind，以及 continuations；请求续体包含 bridge、requestType、replyType、receiver domain / event 和 correlation=invocation。它描述静态请求归属，不是实际请求 ID 或运行记录。

StageBehavior 读面保留 declarationKind=stage-behavior；StageMap 输入端口保留 rootKind=scope，执行树中对应 sequence 保留 stageScope=true。公开能力继续使用 Interface 声明，私有阶段行为不加入 declaredInterfaces。
