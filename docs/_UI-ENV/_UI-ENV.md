# UI ENV

### 基础与依赖

1. **独立 React 与 Next.js 工程**

   浏览器工作台使用 UI ENV 自己安装的 React 与 Next.js；API Route 仅作为同源 HTTP 代理，转发 Backend 请求。UI 不导入 Backend 源码；UI 与 Backend 分别维护依赖清单、锁文件和安装目录。

2. **流程图绘制**

   StageMap 使用 ELK 布局；Control Flow 消费 Backend 场景，由仓内 SVG 与 Overlay 组件绘制。

3. **Markdown 展示**

   使用 react-markdown 与 remark-gfm。

### 外部沟通

1. **与人类沟通**

   通过项目选择、文档导航、流程图和 Review 通知／批注操作工作台。

2. **与 Backend 沟通**

   经 App Bridge 请求项目和流程投影、接收快照更新、读取批注并提交方案选择。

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

## Environment Verification

| Test | Action | Expected evidence | Result |
| --- | --- | --- | --- |
| UI-PRE-01 | 打开 9664 | Workbench 与项目选择器出现 | - [x] |
| UI-PRE-02 | 选择本仓项目 | 无页面重载即可得到 ProjectSnapshot | - [x] |
| UI-PRE-03 | 检查 SVG/ResizeObserver | StageMap 与时序图完成首帧布局 | - [x] |
| UI-POST-01 | 切换 Plan / Build | Stage 与下栏投影一致 | - [ ] |
| UI-POST-02 | 折叠 ENV、展开 Interface、切文档 tab | ViewState 重投影且语义顺序不变 | - [x] 2026-10-04 浏览器：env-label `data-collapsed=1`；interface `data-interface-expand=1` |
| UI-POST-04 | 折叠/展开/切 Stage 后刷新或 SSE 重载 | ViewState 与分栏比例恢复到操作前 | - [ ] |
| UI-POST-03 | 旧 Present 问答阅读界面 | 已弃用，由 Review 评审阅读界面承担现行沟通 | 历史验收不代表当前入口 |
