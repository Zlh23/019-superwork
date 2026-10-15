# UI ENV

### 基础与依赖

1. **独立 React 与 Next.js 工程**

   浏览器工作台使用 UI ENV 自己安装的 React 与 Next.js；API Route 仅作为同源 HTTP 代理，转发 Backend 请求。UI 不导入 Backend 源码；UI 与 Backend 分别维护依赖清单、锁文件和安装目录。

2. **流程图绘制**

   StageMap 使用浏览器端布局；Control Flow 消费 Backend 提供的逻辑流程模型，由 UI 自己计算几何并使用 SVG 与 Overlay 绘制。

3. **Markdown 展示**

   使用 react-markdown 与 remark-gfm。

### 外部沟通

1. **与人类沟通**

   通过项目选择、文档导航、流程图、批注与项目检查面操作工作台。

2. **与 Backend 沟通**

   经 App Bridge 请求项目和逻辑流程查看模型、接收快照更新、读取批注并提交方案选择。

3. **数据与兼容边界**

   Backend 保存项目和批注事实；浏览器保存阅读状态与布局比例，计算瞬时几何。旧 Present UI 已弃用。

### Domain 职责

| Domain | 负责什么 |
| --- | --- |
| Layout | [页面与工作台组合](./Layout/Layout.md) |
| Context | [项目快照、阅读状态与 Focus](./Context/Context.md) |
| Documents | [文档阅读与导航](./Documents/Documents.md) |
| Diagram | [StageMap、Control Flow 与绘制](./Diagram/Diagram.md) |
| Annotations | [批注工作流](./Annotations/Annotations.md)；公开组合能力 `renderAnnotations(AnnotationWorkspaceInput) → React.ReactElement` |
| ProjectInspector | [项目检查面](./ProjectInspector/ProjectInspector.md)；公开组合能力 `renderProjectInspector(ProjectInspectorInput) → React.ReactElement` |

```controlled-flow
declare environment UI ENV

  import bridge App [[../bridge/_App-Bridge.md]]

  domain Layout
    event WorkbenchMounted → renderWorkbench()
    renderWorkbench()

  domain Context
    event WorkspaceMounted → startWorkspace()
    event WorkspaceClosing → endWorkspace()
    event ProjectSelected
    event ProjectReloadRequested
    event App.In.ProjectCatalog → showCatalog()
    event App.In.ProjectSnapshot
    event AnnotationRevealRequested → revealAnnotation()
    showCatalog()
    revealAnnotation({{SourceAnnotationNavigationTarget}})
    startWorkspace()
    behavior updateWorkspace()
    endWorkspace()

  domain Documents
    event DocsHostReady → renderDocs()
    renderDocs()

  domain Diagram
    event StageMapHostReady → renderStageMap()
    event SequenceHostReady → renderSequence()
    event App.In.FlowProjection → acceptFlowProjection()
    renderStageMap()
    renderSequence() [App.out FlowProjectionRequest, App.in FlowProjection]
    acceptFlowProjection()

  domain Annotations
    renderAnnotations({{AnnotationWorkspaceInput}})

  domain ProjectInspector
    renderProjectInspector({{ProjectInspectorInput}})

```

### 重构与迁移边界

当前为 Context、Documents、Diagram、Annotations、ProjectInspector、Layout 六个活动 Domain。U-16 与 U-17 已完成 Review 的批注和检查职责迁移、源码退役及主 Domain 文档收口。U-19/U-21 的公开 renderer 由 Layout 唯一组合；[Review/Review.md](./Review/Review.md) 只保留历史迁移说明，不再属于活动 Domain 注册。

Environment 验证包括独立安装/启动、HTTP 代理不导入 Backend、真实文档/StageMap/Control Flow/批注/检查旅程和组件资源清理；未运行场景不标通过。
