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
  → Backend 独立 HTTP 服务
  → ProjectSnapshot / App Bridge（HTTP / JSON）
  → Context state
      ├─ Layout 组合，Context 统一快照与 Focus，Documents 呈现文档
      ├─ Diagram（STAGES/CONTROL）：FlowIR → 自制图 / overlay
      └─ Review：通知/Pending + AnnotationView → 语义目标 → 工具条 + 空间 overlay

Formal docs
  → Backend.loadProject()
  → Backend.compileProject()
  → ProjectSnapshot
  → UI document panel + StageMap + Control Flow
```

## Backend ENV 实现映射

### Environment 运行与依赖边界

- 根目录的 `package.json` 只负责启动、构建、测试和类型检查编排，不声明产品依赖。
- `Backend ENV/package.json` 与 `UI ENV/package.json` 各自维护依赖、锁文件和安装目录；不使用 npm workspaces 或根目录依赖提升。
- Backend 运行独立 Node HTTP 服务；UI Next.js API Route 只代理同路径请求，不直接导入 Backend 源码。
- UI 与 Backend 的唯一运行时边界是 App Bridge 的 HTTP/JSON 契约。Backend 不依赖 Next.js/React，UI 不依赖 Backend 内部模块。

### Catalog

- `Backend ENV/src/Catalog/projects.ts`：Catalog Domain 的集合出口。
- `Backend ENV/src/Catalog/catalogRoot.ts`：Catalog 共享的 `PROJECTS_ROOT`。
- `Backend ENV/src/Catalog/projectDiscovery.ts`：`listProjects()`。
- `Backend ENV/src/Catalog/projectPath.ts`：`safeProjectDir()`。
- `Backend ENV/src/Catalog/`：项目目录枚举和路径安全。
- `UI ENV/app/page.tsx`：读取 UI 自身声明的启动目录状态并传给 Workbench，不直接访问 Backend 源码。
- `UI ENV/app/api/**/route.ts`：同源 HTTP 代理，转发到 Backend 服务。

### FileRules

- `docs/_Backend-ENV/FileRules/`：文件规则唯一正式来源；无运行时 Interface。
- Compiler 执行机械校验，规则定义与执行实现分别归属，不复制规则。

### Compiler

- `Backend ENV/src/Compiler/compileProject.ts`：ProjectRequest 的唯一文档编译入口。
- `Backend ENV/src/Gateway/projectRoute.ts`：与框架无关的 ProjectRequest HTTP 处理与 ProjectSnapshot 响应，由独立 HTTP 服务挂载。
- `Backend ENV/src/Gateway/mcpRoute.ts`：`validate_project` 的 MCP 边界与 ValidationResult 响应，由独立 HTTP 服务挂载。
- `Backend ENV/src/Gateway/projectUpdates.ts`、`Backend ENV/src/Gateway/projectUpdatesRoute.ts`：Validate 通过后的 UI 更新发布与 SSE 处理。
- `Backend ENV/src/ProjectDocuments/loadProjectSource.cjs`：按 Project 声明组合 Bridge、Environment、Domain 源。
- `Backend ENV/src/ProjectDocuments/loadWorkspaceDocs.cjs`：Project/Environment/Domain/Type/测试面板模型。
- `Backend ENV/src/FileRules/validateWorkspaceDocs.cjs`：文档和计划语义联合检测。
- `Backend ENV/src/Compiler/flow/internal/{parse,resolve,validatePlan,callStructure}.cjs`：FlowIR 语义核。

### PresentStore（兼容服务，当前 UI 弃用）

- `Backend ENV/src/PresentStore/store.ts`：进程内会话、等待者、回答、超时和清理。
- `Backend ENV/src/Gateway/presentRoute.ts`：保留兼容 PresentView API；当前 UI 不再调用，由独立 HTTP 服务挂载。

### AnnotationStore

- `Backend ENV/src/DesignReview/store.ts`：按项目原子保存最新 AnnotationSet。
- `Backend ENV/src/DesignReview/annotationRoute.ts`：浏览器读取/清空 AnnotationView，由独立 HTTP 服务挂载。

### McpServer

- `Backend ENV/src/Gateway/mcpRoute.ts`：本项目 MCP 的唯一 JSON-RPC 处理与工具面。
- 工具 `validate_project` 委托 Compiler；`present` 委托 PresentStore；`annotate_workspace`、`clear_workspace_annotations` 与 `read_workspace_annotation_selections` 委托 AnnotationStore。
- Bridge `_Mcp-Bridge.md` 只声明跨 ENV Type；实现规矩见 `docs/_Backend-ENV/McpServer/`。

## UI ENV 实现映射

### Layout

- `UI ENV/src/Layout/components/FlowWorkbench.tsx`：页面组合和分栏宿主。
- `UI ENV/src/Layout/workspace/useWorkbenchLayout.ts` 与 `layoutSettings.ts`：chrome 几何、夹紧和持久化。

### Context

- `UI ENV/src/Context/{model,useContextController,persistContext,useContextLifecycle,useContextFocus,legacyNavigation}.ts`：项目快照、请求一致性、阅读状态、目录导航与唯一 Focus。
- `UI ENV/src/Context/ProjectDockBar.tsx`：项目选择表面。

### Documents

- `UI ENV/src/Documents/components/`：项目概览、Environment / Domain / 内部设计、类型、源码与分布。
- `PseudoDiagramConnectors`：文档伪代码到图形展开锚点的展示连线。
- `useDocsPanelLayout.ts`：文档内部三条分栏，使用 Layout 的 chrome 存储。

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

### Review

- `ReviewWorkspace.tsx`：汇总通知与批注，Context 提交唯一导航状态。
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
      ├─ 目标不可见：暗标签 → Context.revealAnnotation → Workspace Focus / Stage
      └─ 目标可见：目标框 + 卡片 + 避障箭头
  → DOM/SVG 几何变化 → 重新布局与路由
```

AnnotationSet、浏览器视图状态和瞬时几何是三个不同层级：Backend 不保存 UI 选中与拖动偏移，UI 不把当前坐标写回语义目标，Context 是唯一页面导航所有者；产品没有批注隐藏操作。

## Agent ENV 设计映射

### Agent

- `docs/_Agent-ENV/Agent/Agent.md`：Plan 与 Build 的职责、状态及迭代边界。
- `docs/_Agent-ENV/Agent/plan-iteration.md`：文档修改、MCP Validate 与 Plan 返回契约。
- `docs/_Agent-ENV/Agent/build-from-plan.md`：只依据 ready Plan 与正式文档构建系统。
- `document-first-change` Skill 承担语义判断；Backend Compiler 只给出机械 diagnostics。

## 层级不变量

1. docs 是语义源；FlowIR 是编译结果；ViewState 不是第二份语义。
2. 文件职责遵循 [FileRules 文档格式](./_Backend-ENV/FileRules/document-format.md)。
3. parse 不画图；emit 不计算最终坐标；layout 不推断调用；组件不补契约。
4. Interface 父子关系只来自 CallStructure；Environment/Domain/坐标不能决定嵌套。
5. sequenceModel 是时序布局的唯一输入；Mermaid/graph 文本不参与产品主链。
6. StageMap 与下栏控制脊是同一 FlowIR 的不同投影；下栏默认不展开对端整树，switch 菱形只在下栏。
7. 文件系统错误、语义错误和运行时错误必须进入 diagnostics，不得伪造成功 IR。
8. PresentStore 是进程内单用户状态；重启后不保证保留会话。
9. `Plan()` 的每次调用都是独立 Invocation；失败通过返回 revise Plan 进入下一次迭代，不画成无身份的自循环。
10. Agent 的意图理解与交付评价不进入 Compiler；Compiler 只处理机械可判定规则。
11. 正式设计归属遵循 [FileRules 文档格式](./_Backend-ENV/FileRules/document-format.md)。
12. 源码布局与认领遵循 [FileRules 源码规则](./_Backend-ENV/FileRules/source-layout.md)。
13. Agent 批注只保存语义身份，不保存绝对像素；Annotation UI 的目标可见性、坐标、选中和拖动偏移属于视图状态或几何投影，不能回写语义目标。

Diagram 的 Control Flow 由[绘制与交互](./_UI-ENV/Diagram/sequence-flow.md)、[动画](./_UI-ENV/Diagram/flow-animation.md)及[视口与 Overlay](./_UI-ENV/Diagram/overlay-routing.md)三个内部设计共同承担；[StageMap](./_UI-ENV/Diagram/stage-map.md)独立。主图布局归 Backend Compiler.presentation；宿主屏幕映射与 Overlay 曲线避让归 UI，UI 不生成流程场景。

## 目标边界与当前实现差异

浏览器布局、绘制和投影请求已归UI Diagram；Backend的旧render.ts与present.ts已移除。UI只提交阅读选择并消费服务端FlowViewModel，没有引用Compiler内部步骤分组算法。仍需收口的是StageMap的旧顶层Call入口兼容、标签配对等拓扑适配，以及持久稳定元素身份；不能把当前目录与认领检查通过等同于所有流程语义已完成。后续工作见 [问题审计](./__Problem-Audit.md)。

生命层的 Start 只建立空工作台和持续控制器；Update 是独立事件作用域，分别表达项目选择/重载、快照接纳、文档与图投影、问答和批注；关闭事件进入 End。End 清理浏览器资源并撤销迟到响应提交权，不删除持久化事实。

## 当前工程检查配置



根 `tsconfig.json` 维护共同严格选项与路径别名；根类型检查只纳入实际 `UI ENV/src`、`Backend ENV/src`、`UI ENV/next-env.d.ts` 与 `UI ENV/.next` 的生成类型。旧根 `.next` 产物不再进入检查，避免已废弃根工程生成的路由类型干扰实际 UI 工程。

`UI ENV/tsconfig.json` 继承根配置的共同选项，只使用自己的源码与构建产物。整理后的配置必须同时通过 `npx tsc --noEmit` 与 `npx tsc -p 'UI ENV/tsconfig.json' --noEmit`；配置不承担业务行为变更。
