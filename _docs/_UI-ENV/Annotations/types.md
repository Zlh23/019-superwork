# Annotations · Types

目标浏览器视图模型；不属于 App Bridge，也不意味着当前 Review 组件已迁移。服务端数据形状继续引用 UI Environment 的 AnnotationView/AnnotationTarget。

## AnnotationsViewState

| 字段 | 类型 | 可选性与含义 |
| --- | --- | --- |
| project | string | 必填；当前项目身份 |
| setId | string 或 null | 必填；空集合时为 null |
| selectedId | string 或 null | 必填；当前本地揭示选择，不是服务端 solution selection |
| generation | number | 必填；使请求/写回迟到结果失效的代次 |
| manualOffsets | Record<string, AnnotationOffset> | 必填；本项目批注 id 到拖动偏移，默认空对象 |
| routeCandidates | Record<string, string> | 必填；当前 project/set 的瞬时路由候选，集合/项目变化清空 |

Focus 与揭示 revision 属于 Context 的 WorkspaceFocus，不另存第二份导航事实。Observer/timer/rAF 属于实例资源，不序列化到此记录或服务端集合。

## AnnotationOffset

| 字段 | 类型 | 可选性与含义 |
| --- | --- | --- |
| x | number | 必填；相对目标中心的横向偏移 |
| y | number | 必填；相对目标中心的纵向偏移 |

仅 manualOffsets 可按项目持久化；routeCandidates、generation、selectedId 不作为 Backend 事实。
