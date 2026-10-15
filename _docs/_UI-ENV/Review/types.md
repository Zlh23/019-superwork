# Review · Types

> **已退役（U-16/U-17）**：以下类型仅是旧 Review 实现的历史记录，不属于当前生产 UI 契约。源码批注类型现由 [Annotations Types](../Annotations/types.md) 定义；批注揭示导航由 [Context Types](../Context/types.md) 定义；检查面类型由 [ProjectInspector Types](../ProjectInspector/types.md) 定义；通用连接几何由 [Diagram Types](../Diagram/types.md) 定义。当前生产源码不导入本文件对应的旧类型。

UI 读取 App Bridge 的 AnnotationView，并派生以下浏览器类型。这里的类型均不是第二份项目语义。

## AnnotationViewState

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `selectedId` | string | 最近一次要求揭示的批注 |
| `manualOffsets` | Record<string, Point> | 卡片相对目标中心的拖动偏移 |
| `revealRevision` | number | 每次左键揭示都递增，允许相同 Focus 再次触发定位 |

`manualOffsets` 可按项目保存在浏览器；`selectedId` 和 `revealRevision` 是运行时状态。任何字段都不得回写 AnnotationSet。UI 不定义 hiddenIds 或其他隐藏状态。

## AnnotationNavigation

字段依据：`UI ENV/src/Context/model.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| stage? | string | 所属 Stage |
| stageTabId? | string | stageTabId |
| focus | FocusInput \| null | 统一阅读焦点 |

## AnnotationCardLayout

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 批注身份 |
| x | number | 左坐标 |
| y | number | 上坐标 |
| width | number | 宽度 |
| height | number | 避碰高度 |

依据 annotationLayout.ts，Box 与 id 的交集结构。

## EdgeAnchor

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| point | Point | 边界坐标 |
| normal | Point | 单位外法向 |

## AnnotationEdgeEndpoints

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| from | EdgeAnchor | 卡片端点 |
| to | EdgeAnchor | 目标端点 |

依据 annotationEdgeEndpoints 的实际返回结构。

## Point

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| x | number | 横坐标 |
| y | number | 纵坐标 |
