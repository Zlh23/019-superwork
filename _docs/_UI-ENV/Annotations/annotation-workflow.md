# 批注工作流

本设计定义 UI Environment 中源码批注的读取、展示、Human 方案写回、Context 揭示、卡片空间层和瞬时几何生命周期。

实现 Interface：`renderAnnotations()`

实现文件：`UI ENV/src/Annotations/components/AnnotationWorkspace.tsx`、`UI ENV/src/Annotations/index.ts`、`UI ENV/src/Annotations/annotationLayout.ts`、`UI ENV/src/Annotations/annotation.css`、`UI ENV/src/Annotations/types.ts`

测试文件：`UI ENV/test/features/annotations/annotation-workflow.test.mjs`、`UI ENV/test/features/annotations/annotation-layout.test.mjs`

## 输入与来源

- `GET /api/annotations?project=...` 返回 `SourceAnnotationViewDTO`。`sourceRevision` 是该响应的非空来源修订；`annotations` 按源文档顺序排列，可以为空。
- 每条 `SourceAnnotationDTO` 必有 `annotationKey` 和 `documentTarget`。批注身份只来自源码记录的 `annotationKey`。`flowTarget.elementRef` 是当前编译快照的可选临时引用，不能作为身份或写回依据。
- Human 选择读取自源码记录。`selectedAnnotationKey` 仅表示 UI 当前揭示项；卡片偏移是 UI 布局偏好。
- App Bridge `POST /api/annotations` 接收 `{ project, sourceRevision, annotationKey, solutionId }`。请求修订必须取自当前 AnnotationView，而不是可能滞后的 ProjectSnapshot。
- `project-update` 由 Context 消费并重新读取 ProjectSnapshot；新的快照修订触发本组件重读 AnnotationView。不做定时轮询。

## 实现位置与责任

- `UI ENV/src/Annotations/components/AnnotationWorkspace.tsx`：读写、状态机、Context 揭示、目标解析、观察器和卡片层。
- `UI ENV/src/Annotations/index.ts`：公开 `renderAnnotations(input: AnnotationWorkspaceInput): React.ReactElement` 并把输入映射到内部组件。
- `UI ENV/src/Annotations/annotationLayout.ts`：纯卡片位置与边界连接计算。
- `UI ENV/src/Annotations/annotation.css`：批注工具条、卡片、目标框与连线样式。
- `UI ENV/src/Annotations/types.ts`：本地 offset、卡片大小和视图状态类型。
- `UI ENV/test/features/annotations/annotation-workflow.test.mjs`：本设计直接测试。

Review 中旧组件已由 U-16 退役；U-19 是当前 Annotations 源码、公开 renderer 和直接测试的唯一 owner。本卡不认领 Layout、Review、Context 或 Gateway 源码。

## 公开 renderer 伪代码

```pseudo
renderAnnotations(input)
  $ 将唯一 Layout 组合输入传入 Annotations 工作区 : index.ts
  $ 由工作区负责 AnnotationView 读取/写回、Context 揭示与唯一当前 Flow overlay : AnnotationWorkspace.tsx
  $ 布局与边界连接使用纯几何函数 : annotationLayout.ts
```

## 行为与失败语义

1. 初次选择项目、项目变化或 ProjectSnapshot 修订变化时读取 AnnotationView。项目切换清除旧项目视图；同项目修订刷新保留最近一次成功视图，避免短暂读错误导致卡片消失。手动刷新同样读取当前项目。
2. 成功响应接纳完整服务端视图并清除 read error。空数组显示明确空态。读取失败保留已有视图，显示错误和刷新入口；初次读取失败显示失败状态，不伪造空成功。
3. 写方案时以 AnnotationView 的 `sourceRevision`、`annotationKey` 和所选方案键发 POST。重复点击当前已选方案或显式清除发送 `solutionId: null`。成功响应整体替换当前视图；失败时保留服务端上次确认的选择并展示错误，可重试。
4. POST `409` 不重放 POST，也不先清空视图。显示“刷新后重新选择”提示并自动 GET；成功后显示新服务端选择且保留提示，由 Human 再次选择。该 GET 若失败，旧视图和提示都保留，并额外显示读取错误。
5. GET 按请求代次只接纳当前项目/修订的最新响应，并 abort 被替代的 GET。项目/修订变化和卸载使迟到 GET/POST 失效；卸载同时 abort 当前 GET。
6. 点批注 chip 把 `{ project, sourceRevision, sourceFile, annotationKey }` 交给 Context 重新解析。Flow 空目标或 DOM 中没有恰好一个可见匹配时，保留 document 批注卡片但不产生 Flow 目标框或连线。不得用文本、显示顺序或 CallNode/step/DOM ID 猜目标。
7. 目标、视图或根节点几何变化时更新布局。每次接纳新的 GET/POST AnnotationView 前清空 route candidate cache；该 cache 只能作为当前视图的瞬时选路滞回提示。ResizeObserver、IntersectionObserver、MutationObserver 和待执行 rAF 在视图替换或卸载时清理。只有用户拖动 offset 写入项目本地 localStorage。

### 状态流程（伪代码）

```text
project/revision/manual refresh:
  abort previous GET; generation++
  if project changed: clear old project view and errors
  GET(project)
    if response generation is stale: ignore
    if success: accept view; clear readError; clear stale notice except 409 refresh
    if failure: preserve current view; set readError

choose(annotationKey, solutionId | null):
  POST(project, currentView.sourceRevision, annotationKey, solutionId)
    if write generation is stale: ignore response
    if success: accept returned source view
    if 409: keep current view; set stale notice; GET once without replaying POST
    if other failure: keep current view and show writeError

reveal(annotation): Context({project, currentView.sourceRevision,
  annotation.documentTarget.sourceFile, annotation.annotationKey})
geometry invalidation: recalculate exact visible Flow targets and card positions
cleanup: abort GET; invalidate request generations; disconnect observers; cancel rAF
```

## Types 与 Domain 边界

公开组合类型与字段由 [Annotations Types](types.md) 唯一说明；wire DTO 定义于 `UI ENV/src/shared/bridge/appBridge.ts`，导航参数由 `UI ENV/src/Context/model.ts` 定义。`renderAnnotations` 只把 `projectName`、当前快照、Workbench `rootRef` 和 Context `revealAnnotation` 回调传给内部组件，不改请求/响应 payload。UI 仅调用 App Bridge，不读写 AnnotationSet、本地批注事实或旧 MCP 批注工具。Context 负责 Focus 和基于 `annotationKey` 的重新解析；Diagram 提供当前 UI 几何/路由能力。

## 方法与测试映射

| 状态/行为 | 组件机制 | 直接测试 |
| --- | --- | --- |
| ready 与 document-only | `loadAnnotations`、卡片渲染、目标匹配 | `U-19 ready view renders source annotation cards without inventing a Flow target`; `U-19 draws a Flow overlay only for the exact unique visible element reference`; `U-19 with ambiguous or off-screen Flow elements keeps the document card but no overlay`; `U-19 accepted view replacement recalculates the overlay against its new target` |
| 卡片布局与连接几何 | `layoutAnnotationCards`、`annotationEdgeEndpoints`、`roundedRectAnchorToward`、`expandBox` | `annotation-layout.test.mjs: U-19 layout keeps cards within bounds and avoids card overlap`; `U-19 manual offsets take precedence over automatic card placement`; `U-19 layout uses measured card dimensions`; `U-19 straight connector endpoints meet the nearest rectangle edges`; `U-19 diagonal and coincident connector endpoints remain finite and on boundaries`; `U-19 connector ends on the expanded highlight box`; `U-19 rounded corner anchors use the circular arc and radial normal` |
| 公共 renderer | `renderAnnotations` 映射 `AnnotationWorkspaceInput` 到 `AnnotationWorkspace` | `U-19 public renderer mounts AnnotationWorkspace with its declared composition input` |
| empty | 空 `annotations` 分支 | `U-19 empty view renders the explicit empty state` |
| 初次读取失败与重试 | `loadAnnotations` catch、`handleManualRefresh` | `U-19 read failure exposes an error and retry loads annotations` |
| 已有视图刷新失败 | `loadAnnotations` 保留最近视图 | `U-19 failed refresh retains the last good view and reports the read error` |
| 选择成功 | `chooseSolution` POST 与返回视图接纳 | `U-19 selecting a solution writes source identity and the view revision` |
| 选择失败 | `chooseSolution` 保留当前视图并显示 write error | `U-19 write failure leaves the source selection unchanged and is visible` |
| stale 409 | `chooseSolution` → 一次 GET，不重放且保留 notice/view | `U-19 HTTP 409 refreshes once, retains the old view until refresh, and requires reselection`; `U-19 a failed 409 refresh preserves both old view and stale notice` |
| cancel | 当前选中方案再次点击发 `null` | `U-19 selecting the active solution sends null to cancel source selection` |
| reveal | `reveal` 传递源码导航目标 | `U-19 reveal passes the source key and document location to Context` |
| 项目/修订竞争响应与 route cache 生命周期 | GET 代次守卫和 AbortController；接纳新视图前清空 route candidate cache | `U-19 project and source revision changes re-read without accepting an older GET`; `U-19 a late POST from a previous project cannot replace the new project's view`; `U-19 accepted view replacement recalculates the overlay against its new target` |
| observer / 请求清理 | effect cleanup、abort、disconnect | `U-19 superseded reads are aborted and observers disconnect on unmount` |

## 场景与验收状态

主 Agent 独立验收：工作流测试 17/17、布局几何测试 7/7、UI typecheck 与 `git diff --check` 通过。`_docs/test/_UI-ENV.md` 的 U-19 三条场景仍未勾选：组件级直接测试不证明用户完整产品场景、真实浏览器空间层、源码写入持久性或 Agent 文件编辑与 Human 写回的交错行为。以上仍需集成及端到端证据，不以本单元测试代替；U-16 Review 源码退役与 U-02 Layout 接线已完成并由独立卡记录。
