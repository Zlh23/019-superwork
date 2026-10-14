# Annotations · Types

目标浏览器视图模型；批注由源码 marker/同文件下方批注区产生，位置由 Backend 当前 ProjectSnapshot 编译；不使用 CallNode/step/DOM ID 作为批注身份。

## AnnotationsViewState

| 字段 | 类型 | 可选性与含义 |
| --- | --- | --- |
| project | string | 必填；当前项目身份 |
| sourceRevision | string | 必填；当前项目源码视图修订；即使无批注也必须非空，以便拒绝过期写回 |
| selectedId | string 或 null | 必填；当前本地揭示选择，不是服务端 solution selection |
| generation | number | 必填；使请求/写回迟到结果失效的代次 |
| manualOffsets | Record<string, AnnotationOffset> | 必填；本项目源码 annotationKey 到拖动偏移，默认空对象 |
| routeCandidates | Record<string, string> | 必填；当前 project/sourceRevision 的瞬时路由候选，源码/项目修订变化清空 |

Human 方案选择是源文件事实，UI 不另存方案选择；点击选择由 App Bridge 更新源码并刷新 ProjectSnapshot。Focus 与揭示 revision 属于 Context 的 WorkspaceFocus，不另存第二份导航事实。Observer/timer/rAF 属于实例资源，不序列化到此记录或源文件。

## AnnotationOffset

| 字段 | 类型 | 可选性与含义 |
| --- | --- | --- |
| x | number | 必填；相对目标中心的横向偏移 |
| y | number | 必填；相对目标中心的纵向偏移 |

仅 manualOffsets 可按项目持久化；routeCandidates、generation、selectedId 不作为 Backend 事实。
# Annotations · Types

## AnnotationWorkspaceInput

`renderAnnotations(input)` 的 Layout 输入；这些目标类型必须与 Context/Bridge Environment 声明一致。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| projectName | string \| null | 当前项目名；null 表示空工作台 |
| project | WorkspaceProject \| null | Context 接纳的当前快照；本 Domain 只读取 |
| workspaceElement | HTMLElement \| null | 当前工作台根节点，用于目标观察/Overlay 坐标映射 |
| onRevealAnnotation | (target: AnnotationNavigationTarget) => void | Context 导航回调，不直接改写 Focus |

## AnnotationWorkspaceState

本地视图状态；服务端 AnnotationSet 不复制为可写事实。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| selectedAnnotationId | string \| null | 当前选中批注 |
| revealGeneration | number | 同一目标重复揭示时仍触发滚动/观察更新 |
| manualOffsets | Record<string, {x:number;y:number}> | 按项目保存的用户手动偏移 |
