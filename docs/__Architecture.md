# Architecture

## 端到端数据链

```text
projects root
  → Catalog.listProjects / safeProjectDir
  → Compiler.loadProject
      → loadProjectSource
      → parse → resolve → compile
      → loadWorkspaceDocs
          → Domain Interface + InternalDesign
  → ProjectSnapshot / App Bridge
  → Layout state
      ├─ 左栏文档读面 + 右上项目概览 + 右下图槽（Layout）
      ├─ Diagram（STAGES/CONTROL）：FlowIR → 自制图 / overlay
      ├─ Floating：PresentView ↔ Human answer
      └─ Annotation：AnnotationView → 语义目标 → 工具条 + 空间 overlay

Formal docs
  → Backend.loadProject()
  → Backend.compileProject()
  → ProjectSnapshot
  → UI document panel + StageMap + Control Flow
```

## Backend ENV 实现映射

### Catalog

- `Backend ENV/src/projects.ts`：Catalog Domain 的集合出口。
- `Backend ENV/src/Catalog/catalogRoot.ts`：Catalog 共享的 `PROJECTS_ROOT`。
- `Backend ENV/src/Catalog/projectDiscovery.ts`：`listProjects()`。
- `Backend ENV/src/Catalog/projectPath.ts`：`safeProjectDir()`。
- `UI ENV/src/app/page.tsx`：服务端首屏读取项目目录并传给 Workbench。
- `UI ENV/src/app/api/projects/route.ts`：项目列表 JSON 薄入口；真实处理位于 Backend HTTP 边界。

### Compiler

- `Backend ENV/src/Compiler/compileProject.ts`：ProjectRequest 的唯一文档编译入口。
- `Backend ENV/src/Compiler/projectRoute.ts`：ProjectRequest 的 HTTP 处理与 ProjectSnapshot 响应；`UI ENV/src/app/api/project/route.ts` 仅负责 Next 路由导出。
- `Backend ENV/src/McpServer/mcpRoute.ts`：`validate_project` 的 MCP 边界与 ValidationResult 响应；`UI ENV/src/app/api/mcp/route.ts` 仅负责 Next 路由导出。
- `Backend ENV/src/McpServer/projectUpdates.ts`、`Backend ENV/src/McpServer/projectUpdatesRoute.ts`：Validate 通过后的 UI 更新发布与 SSE 处理；`UI ENV/src/app/api/project/updates/route.ts` 是薄入口。
- `Backend ENV/src/Compiler/loadProjectSource.cjs`：按 Project 声明组合 Bridge、Environment、Domain 源。
- `Backend ENV/src/Compiler/docs/loadWorkspaceDocs.cjs`：Project/Environment/Domain/Type/测试面板模型。
- `Backend ENV/src/Compiler/docs/validateWorkspaceDocs.cjs`：文档和计划语义联合检测。
- `Backend ENV/src/Compiler/flow/internal/{parse,resolve,validatePlan,callStructure}.cjs`：FlowIR 语义核。

### PresentStore

- `Backend ENV/src/PresentStore/store.ts`：进程内会话、等待者、回答、超时和清理。
- `Backend ENV/src/PresentStore/presentRoute.ts`：浏览器读写 PresentView；`UI ENV/src/app/api/present/route.ts` 是薄入口。

### AnnotationStore

- `Backend ENV/src/AnnotationStore/store.ts`：按项目原子保存最新 AnnotationSet。
- `Backend ENV/src/AnnotationStore/annotationRoute.ts`：浏览器读取/清空 AnnotationView；`UI ENV/src/app/api/annotations/route.ts` 是薄入口。

### McpServer

- `Backend ENV/src/McpServer/mcpRoute.ts`：本项目 MCP 的唯一 JSON-RPC 处理与工具面。
- 工具 `validate_project` 委托 Compiler；`present` 委托 PresentStore；`annotate_workspace`、`clear_workspace_annotations` 与 `read_workspace_annotation_selections` 委托 AnnotationStore。
- Bridge `_Mcp-Bridge.md` 只声明跨 ENV Type；实现规矩见 `docs/_Backend-ENV/McpServer/`。

## UI ENV 实现映射

### Layout

- `UI ENV/src/Layout/workspace/{model,useWorkspace,useWorkbenchLayout,useDocsPanelLayout,persistWorkspace}.ts`
- `UI ENV/src/Layout/components/FlowWorkbench.tsx`：整页组合壳。
- `ProjectDockBar` / `ProjectOverviewCard`：右上项目概览。
- `EnvironmentPanel` / `DocTabs` / `OverviewSectionsView`：左栏文档读面。
- `PseudoDiagramConnectors`：左栏伪代码 → 图上 expand 锚点虚线（引线属 Diagram overlay 语义，宿主在 Layout）。

### Diagram

- `Backend ENV/src/Compiler/flow/project.ts`：FlowIR + ViewState → FlowViewModel。
- `Backend ENV/src/Compiler/flow/internal/{sequenceOps,emit,collapse,sequenceModel}.cjs`：时序语义投影。
- `UI ENV/src/Diagram/stageMapModel.ts`：Stage in/out 拓扑与 ELK 几何。
- `UI ENV/src/Diagram/scene/**`：sequenceModel → FlowScene → SVG。
- `UI ENV/src/Diagram/{overlayRouter,morphSvg,pathSpark,fitSvg}.ts`：overlay 曲线、动画、光点、fit。
- `UI ENV/src/Diagram/{StageMap,FlowDiagram}.tsx`：SVG 宿主与交互绑定。

激活控制脊的跨层链固定为：

```text
sequenceModel + awaitSpans
  → deriveStayEdges（L3：ActivationAnchor / StayEdge）
  → buildLitTimelineSegments + buildAwaitActivations（L4：ActivationNode）
  → lifeline / activation renderer（SVG）
  → playStageRevealTour（同一 StayEdge、同一逐帧进度驱动 lit 与光点）
```

`message / interface / switch` 是唯一合法激活端点。L4 不得用坐标、距离或 Domain 名恢复缺失语义。

### Floating

- `ItemBar.tsx`：屏幕正中问答浮层。
- `UI ENV/src/Floating/present/polling.ts`：pending 800ms；idle/error 5s→10s→20s→30s；focus 立即检查。

### Annotation

- `AnnotationWorkspace.tsx`：轮询集合、解析语义目标、驱动唯一 Workspace Focus、渲染工具条与 Overlay。
- `annotationLayout.ts`：在统一障碍快照内放置全部卡片；手动相对偏移优先，自动卡片避让。
- 箭头复用 Diagram `overlayRouter`；目标、卡片或宿主几何改变时重算，但不建立第二套滚动状态。

批注链路固定为：

```text
Agent annotate_workspace
  → MCP AnnotationSet（完整、有序、只有语义目标）
  → AnnotationStore 原子替换项目当前集合
  → App AnnotationView 只读轮询
  → Annotation 顶部索引
      ├─ 目标不可见：暗标签 → Layout.revealAnnotation → Workspace Focus / Stage
      └─ 目标可见：目标框 + 卡片 + 避障箭头
  → DOM/SVG 几何变化 → 重新布局与路由
```

AnnotationSet、浏览器视图状态和瞬时几何是三个不同层级：Backend 不保存 UI 选中与拖动偏移，UI 不把当前坐标写回语义目标，Layout 仍是唯一页面导航所有者；产品没有批注隐藏操作。

## Agent ENV 设计映射

### Agent

- `docs/_Agent-ENV/Agent/Agent.md`：Plan 与 Build 的职责、状态及迭代边界。
- `docs/_Agent-ENV/Agent/plan-iteration.md`：文档修改、MCP Validate 与 Plan 返回契约。
- `docs/_Agent-ENV/Agent/build-from-plan.md`：只依据 ready Plan 与正式文档构建系统。
- `document-first-change` Skill 承担语义判断；Backend Compiler 只给出机械 diagnostics。

## 层级不变量

1. docs 是语义源；FlowIR 是编译结果；ViewState 不是第二份语义。
2. Environment 主文件声明公开 Interface；Domain 主文件负责概览、公开接口的责任边界与总体契约；内部设计负责具体算法、伪代码与私有源码认领，两者不重复展开同一实现。
3. parse 不画图；emit 不计算最终坐标；layout 不推断调用；组件不补契约。
4. Interface 父子关系只来自 CallStructure；Environment/Domain/坐标不能决定嵌套。
5. sequenceModel 是时序布局的唯一输入；Mermaid/graph 文本不参与产品主链。
6. StageMap 与下栏控制脊是同一 FlowIR 的不同投影；下栏默认不展开对端整树，switch 菱形只在下栏。
7. 文件系统错误、语义错误和运行时错误必须进入 diagnostics，不得伪造成功 IR。
8. PresentStore 是进程内单用户状态；重启后不保证保留会话。
9. `Plan()` 的每次调用都是独立 Invocation；失败通过返回 revise Plan 进入下一次迭代，不画成无身份的自循环。
10. Agent 的意图理解与交付评价不进入 Compiler；Compiler 只处理机械可判定规则。
11. 任何设计决定必须归入 Project、Architecture、Environment、Domain 契约、内部设计、Type 或 test；
    Progress、聊天、代码注释和测试名称不能成为唯一记录。
12. 每个 Environment 的内部实现按 Domain 一级目录组织；内部设计不得跨 Domain 认领源码。`src/` 根文件是公共装配面，由所属 Domain 主文件认领，不属于内部设计；UI `src/app/**` 仅是 Next.js 公共薄入口，由 Layout 主文件唯一认领。
13. Agent 批注只保存语义身份，不保存绝对像素；Annotation UI 的目标可见性、坐标、选中和拖动偏移属于视图状态或几何投影，不能回写语义目标。

Diagram 的几何、视口与动画分别见 [`scene-layout.md`](./_UI-ENV/Diagram/scene-layout.md)、[`viewport.md`](./_UI-ENV/Diagram/viewport.md) 与 [`animation.md`](./_UI-ENV/Diagram/animation.md)。

## 目标边界与当前实现差异

Environment 边界与上述分层不变量是目标契约。当前兼容实现仍有跨层引用：Backend 的 `Compiler/flow/render.ts` 使用 UI Diagram scene 和 DOM/SVG，UI 的 FlowDiagram 与其他组件通过 Backend flow 入口引用投影及内部工具。该历史链尚未完成归属拆分，本轮保持行为，不把文档认领通过视为依赖隔离已经完成。后续拆分与验收见 [问题审计 STRUCT-06](./__Problem-Audit.md)。

生命层的 Start 只建立空工作台和持续控制器；Update 是独立事件作用域，分别表达项目选择/重载、快照接纳、文档与图投影、问答和批注；关闭事件进入 End。End 清理浏览器资源并撤销迟到响应提交权，不删除持久化事实。
