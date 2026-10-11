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

   通过项目选择、文档导航、流程图和 Review 通知／批注操作工作台。

2. **与 Backend 沟通**

   经 App Bridge 请求项目和逻辑流程查看模型、接收快照更新、读取批注并提交方案选择。

3. **数据与兼容边界**

   Backend 保存项目和批注事实；浏览器保存阅读状态与布局比例，计算瞬时几何。旧 Present UI 已弃用。

### Domain 职责

| Domain | 负责什么 |
| --- | --- |
| Layout | 组合页面，调整分栏与布局比例。 |
| Context | 管理项目快照、阅读位置、Stage 导航和当前 Focus。 |
| Documents | 展示文档、类型、源码和设计分布。 |
| Diagram | 绘制 StageMap、Control Flow、动画和图形 Overlay。 |
| Review | 展示错误、警告、Pending 和批注，处理定位与方案选择。 |

```controlled-flow
declare environment UI ENV

  import bridge App [[../bridge/_App-Bridge.md]]

  domain Layout

  domain Context
    event WorkspaceMounted → startWorkspace()
    event WorkspaceClosing → endWorkspace()
    event ProjectSelected
    event ProjectReloadRequested
    event App.In.ProjectCatalog → showCatalog()
    event App.In.ProjectSnapshot
    event AnnotationRevealRequested → revealAnnotation()
    showCatalog()
    revealAnnotation({{AnnotationTarget}})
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

  domain Review
    event ReviewHostReady → renderReview()
    renderReview()
    event WorkspaceMounted → runAnnotations()
    event AnnotationPollRequested → readAnnotations()
    event AnnotationRevealRequested → revealAnnotation()
    event AnnotationSelectionRequested → chooseAnnotation()
    runAnnotations()
    readAnnotations() [App.out AnnotationPoll, App.in AnnotationView]
    revealAnnotation()
    chooseAnnotation() [App.out AnnotationSelection, App.in AnnotationView]
```

## 验证记录

当前验证结果只记录在 [Progress](../__Progress.md)，未解决问题只记录在 [Problem Audit](../__Problem-Audit.md)。日期化的浏览器与测试证据保留在 `_AI-verification/`，作为历史记录，不代表当前代码状态。
