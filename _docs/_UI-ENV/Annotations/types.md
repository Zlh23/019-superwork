# Annotations · Types

本页维护 U-19 批注工作流消费的 Bridge DTO、Context 导航参数和本地瞬时状态。源码事实来自 App Bridge；UI 不以编译 ID、Flow 引用或 DOM 节点作为批注身份。

## AnnotationWorkspaceInput（Annotations 公共 Interface）

由 `renderAnnotations(input: AnnotationWorkspaceInput): React.ReactElement` 消费；Layout 是唯一组合方。`UI ENV/src/Annotations/index.ts` 将该输入传给内部 `AnnotationWorkspace`，不更改 App Bridge payload。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| projectName | string | 当前项目名；空值由工作区组件呈现为空状态 |
| projectSnapshot | Pick<WorkspaceProject, "name"> \& { sourceRevision?: string } \| null | 当前 ProjectSnapshot 的最小读取字段；Context 更新对象/修订时触发新批注读取 |
| rootRef | RefObject<HTMLDivElement \| null> | Workbench 根节点，供目标匹配与几何测量使用 |
| revealAnnotation | (target: SourceAnnotationNavigationTarget) => void | Context 源码导航回调；Annotations 不直接修改 Focus |

## SourceAnnotationViewDTO（Bridge）

来自 `GET /api/annotations?project=...` 的完整视图。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| sourceRevision | string | 非空的当前源码修订，用于写回乐观并发检查 |
| annotations | SourceAnnotationDTO[] | 按源码顺序排列的批注；可以为空 |

## SourceAnnotationDTO（Bridge）

字段依据：`UI ENV/src/shared/bridge/appBridge.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| annotationKey | string | 源码记录身份 |
| documentTarget | { sourceFile: string, anchorRange: { start: number, end: number } } | 必有的源码位置；range 是源码字节范围 |
| flowTarget? | { elementRef: string } \| null | 可选的当前 Flow 投影引用；缺失或无唯一可见 DOM 匹配时不画连线/目标框 |
| message | string | 批注正文 |
| kind | "debug" \| "description" | 批注种类；仅 debug 显示方案选择 |
| title? | string | 可选标题；缺省时 UI 用正文摘要 |
| severity? | "note" \| "suggestion" \| "warning" | 可选严重程度 |
| placement? | "auto" \| "top" \| "right" \| "bottom" \| "left" | 可选卡片摆放偏好 |
| solutions | AnnotationSolutionDTO[] | 候选方案数组；无方案时为空数组 |
| selectedSolutionId | string \| null | 源文件中当前 Human 选择；不是 UI 揭示状态 |

## AnnotationSolutionDTO（Bridge）

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 源方案身份 |
| title | string | 方案标题 |
| description | string | 方案描述 |

## AnnotationChoiceRequestDTO（Bridge）

发往 `POST /api/annotations` 的写回请求。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名 |
| sourceRevision | string | 从当前 AnnotationView 读取的修订；不得改用可能滞后的 ProjectSnapshot 修订 |
| annotationKey | string | 源码记录身份 |
| solutionId | string \| null | 选择的方案；null 表示取消选择 |

## SourceAnnotationNavigationTarget（Context）

点击批注 chip 时交给 Context 的导航请求。Context 按源码身份重新解析；它不是 Flow element、DOM 或 overlay ID。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名 |
| sourceRevision | string | 当前 AnnotationView 修订 |
| sourceFile | string | document target 的源码路径 |
| annotationKey | string | 源码记录身份 |

## AnnotationOffset 与 AnnotationCardSize（本地）

| 类型 | 字段 | 类型 | 含义 |
| --- | --- | --- | --- |
| AnnotationOffset | x, y | number | 卡片中心相对目标中心的用户拖动偏移 |
| AnnotationCardSize | width, height | number | 当前视图中的实测卡片大小 |

仅 `offsets` 按项目写入 localStorage。它是 UI 布局偏好，不是批注源事实。

## AnnotationsViewState（本地组件状态）

`UI ENV/src/Annotations/types.ts` 中的组件状态聚合描述；请求代次、AbortController、GeometryObserver 与 route candidate 是私有 ref 资源，不能保存为 Backend 事实。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 当前组件项目 |
| view | SourceAnnotationViewDTO \| null | 最近一次成功读取的快照；读取失败时保留 |
| selectedAnnotationKey | string \| null | UI 当前揭示项，不代表 Human 方案选择 |
| offsets | Record<string, AnnotationOffset> | 按 annotationKey 索引的用户拖动偏移 |
| cardSizes | Record<string, AnnotationCardSize> | 当前卡片大小缓存 |
| geometryVersion | number | 触发当前布局重算的局部版本 |
| readError | string \| null | 初次读取或保留快照期间的读取错误 |
| writeError | string \| null | 方案写回错误 |
| isWriting | boolean | 当前方案写回进行中 |
| staleRevision | string \| null | 409 后要求刷新并重新选择的提示 |
