# UI ENV

运行时：浏览器 React 工作台；由 Next.js Server Component 提供首屏项目列表。

UI 分四个 Domain：

| Domain | 关心什么 |
| --- | --- |
| **Layout** | 整个项目工作台如何布局（分栏、文档读面、项目加载与 ViewState） |
| **Diagram** | 自制流程图与 overlay 如何画（StageMap、时序、Stage IO、展开锚点、引线） |
| **Floating** | 正中问答浮层（原 PresentBar） |
| **Annotation** | Agent 空间批注工具条、目标解析、卡片布局、拖动与 overlay |

- 关键依赖：React、ELK（仅 StageMap）与仓内 SVG / overlay renderer。
- 通信边界：App Bridge 请求项目、接收快照更新、读写 Present 会话与读取/选择 Annotation；Backend 保存批注事实，浏览器只维护视图与瞬时几何。
- 数据生命周期：ProjectSnapshot 替换；ViewState 与分栏 chrome 经 `localStorage` 保留（键 `my-ai-workspace:layout` / `my-ai-workspace:view:<name>`）。
- 故障边界：请求失败、FlowIR 错误、render 异常和 Present 冲突必须在 UI 可见。
- 不负责：文件系统枚举、controlled-flow 语义修复、服务端会话持久化。

类型：[[types.md]]  
实现知识：[[Layout/Layout.md]] · [[Diagram/Diagram.md]] · [[Floating/Floating.md]] · [[Annotation/Annotation.md]]

```controlled-flow
declare environment UI ENV

  import bridge App [[../bridge/_App-Bridge.md]]

  domain Layout
    event WorkspaceMounted → startWorkspace()
    event WorkspaceClosing → endWorkspace()
    event ProjectSelected
    event ProjectReloadRequested
    event App.In.ProjectCatalog → showCatalog()
    event App.In.ProjectSnapshot
    event DocsHostReady → renderDocs()
    event AnnotationRevealRequested → revealAnnotation()
    showCatalog()
    renderDocs()
    revealAnnotation({{AnnotationTarget}})
    startWorkspace()
    behavior updateWorkspace()
    endWorkspace()

  domain Diagram
    event StageMapHostReady → renderStageMap()
    event SequenceHostReady → renderSequence()
    event App.In.FlowProjection → acceptFlowProjection()
    renderStageMap()
    renderSequence() [App.out FlowProjectionRequest, App.in FlowProjection]
    acceptFlowProjection()

  domain Floating
    event WorkspaceMounted → runPresent()
    event PresentPollRequested → pollPresent()
    event PresentAnswerSubmitted → answerPresent()
    runPresent()
    pollPresent() [App.out PresentPoll, App.in PresentView]
    answerPresent() [App.out PresentAnswer, App.in PresentView]

  domain Annotation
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
| UI-POST-03 | 轮询并回答 Present 浮层 | pending 快轮询、idle 退避、回答可提交 | - [x] 2026-10-04 浏览器：seed-env 后 `.present-overlay` 显示题干与 4 选项 |
