# Annotation · Types

UI 读取 App Bridge 的 AnnotationView，并派生以下浏览器类型。这里的类型均不是第二份项目语义。

## AnnotationViewState

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `selectedId` | string | 最近一次要求揭示的批注 |
| `manualOffsets` | Record<string, Point> | 卡片相对目标中心的拖动偏移 |
| `revealRevision` | number | 每次左键揭示都递增，允许相同 Focus 再次触发定位 |

`manualOffsets` 可按项目保存在浏览器；`selectedId` 和 `revealRevision` 是运行时状态。任何字段都不得回写 AnnotationSet。UI 不定义 hiddenIds 或其他隐藏状态。

## AnnotationNavigation

Layout 对 AnnotationTarget 的解析结果。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `stage` | string? | 需要打开的 Stage |
| `stageTabId` | string? | 需要切换的 Stage Interface 页签 |
| `focus` | WorkspaceFocus? | Environment、Domain、InternalFile、Interface 阅读焦点 |
| `revision` | number | 本次揭示请求身份；相同目标也必须变化 |

Interface 目标应尽可能补齐其所属内部设计和 Stage 页签。InternalFile 必须规范化成 UI 使用的 `__document__:<id>`，不能把 Agent 提交的短 id 直接当成页签状态。

目标解析遵循“最细身份优先”：Control Flow 的 `flowElementId` 优先于 Stage；源码正文的 `stepId` 优先于 Interface / InternalFile；最后才回退到 Domain、Environment 或 Stage 卡片。`stage` 在细目标中只负责先打开正确流程，不能截断后续目标解析。

## AnnotationTargetHit

当前 DOM/SVG 中解析成功的目标：`annotationId`、`element` 与相对工作台的 `box`。它只在当前几何帧有效。

## AnnotationCardLayout

布局器输出：`id`、`x`、`y`、`width`、`height`。输入包含目标 box、placement、manualOffset、文案估算或 DOM 实测的 cardSize、工作台 bounds 和同一帧 obstacles。输出 height 用于避碰，不得反向成为裁剪正文的固定 CSS 高度。

## AnnotationEdgeEndpoints

`from` 与 `to` 均为 `{ point, normal }` 锚点。`from` 来自卡片圆角矩形，`to` 来自目标元素向外扩展 4px 后的类型配色虚线圆角矩形；normal 是该边界点的单位外法向。两个中心重合时使用确定的水平退化方向，禁止产生 NaN、Infinity、中心端点或与圆角不一致的轴向法线。

## AnnotationObstacleSnapshot

一次布局与路由共享的障碍集合，包含工具条、页签、图中关键节点、所有目标和其他批注卡片。箭头不得另取一份不同时间的障碍数据。
