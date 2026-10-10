# Backend ENV

运行时：Next.js Node 进程；读本机 projects 根目录并提供 Server Component / API Route 边界。

- 架构基线：同步文件系统装载 + 纯语义编译；Project 请求之间不共享编译状态。
- 关键依赖：Node.js、Next.js；文档解析器和 validator 均在仓内。
- 通信边界：通过 App Bridge 向 UI 提供 Catalog、ProjectSnapshot、PresentView 与 AnnotationView；通过 MCP Bridge 与 Agent 交换检测、Present 和批注载荷。本项目 MCP 服务端由 McpServer Domain 实现。
- 数据生命周期：项目快照按请求生成；PresentStore 会话只在当前 Node 进程内存在；AnnotationStore 按项目原子保存当前集合，UI 几何不进入存储。
- 故障边界：非法项目名、缺失 Project 文档、语义错误、读取失败和 Present 超时必须可观察。
- 所属 Domain：Catalog、Compiler、PresentStore、AnnotationStore、McpServer。
- 不负责：浏览器 ViewState、SVG 几何、动画和 Markdown DOM。

类型：[[types.md]]  
实现知识：[[Catalog/Catalog.md]] · [[Compiler/Compiler.md]] · [[PresentStore/PresentStore.md]] · [[AnnotationStore/AnnotationStore.md]] · [[McpServer/McpServer.md]]

```controlled-flow
declare environment Backend ENV

  import bridge App [[../bridge/_App-Bridge.md]]
  import bridge Mcp [[../bridge/_Mcp-Bridge.md]]

  domain Catalog
    event ServerRender → listProjects()
    listProjects() [App.out ProjectCatalog]
    resolveProject() → {{ProjectPath}}

  domain Compiler
    event App.In.ProjectRequest → loadProject()
    event App.In.FlowProjectionRequest → projectFlow()
    loadProject() [App.out ProjectSnapshot]
    projectFlow() [App.out FlowProjection]
    validatePlan() → {{ValidationResult}}

  domain PresentStore
    event App.In.PresentPoll → readPresent()
    event App.In.PresentAnswer → answerPresent()
    readPresent() [App.out PresentView]
    answerPresent() [App.out PresentView]

  domain AnnotationStore
    event App.In.AnnotationPoll → readAnnotations()
    readAnnotations() [App.out AnnotationView]
    event App.In.AnnotationSelection → selectAnnotation()
    selectAnnotation() [App.out AnnotationView]

  domain McpServer
    event Mcp.In.ValidationRequest → serveValidate()
    event Mcp.In.PresentAsk → servePresent()
    event Mcp.In.AnnotationSet → serveAnnotations()
    event Mcp.In.AnnotationClearRequest → serveClearAnnotations()
    event Mcp.In.AnnotationSelectionQuery → serveAnnotationSelections()
    serveValidate() [Mcp.out ValidationResult]
    servePresent() [Mcp.out PresentBundle]
    serveAnnotations() [Mcp.out AnnotationReceipt]
    serveClearAnnotations() [Mcp.out AnnotationClearReceipt]
    serveAnnotationSelections() [Mcp.out AnnotationSelectionView]
```

## Environment Verification

| Test | Action | Expected evidence | Result |
| --- | --- | --- | --- |
| BE-PRE-01 | 启动 `npm run dev` | Node 服务监听 9664 | - [x] |
| BE-PRE-02 | GET `/api/projects` | 返回项目列表 JSON | - [x] |
| BE-PRE-03 | 对非法项目名调用 `/api/project` | 400 且不越过 projects 根目录 | - [x] |
| BE-POST-01 | 装载本仓 docs | ProjectSnapshot 含无错误 FlowIR | - [x] |
| BE-POST-02 | 运行文档/flow 测试 | Catalog 与 Compiler 契约通过 | - [x] |
| BE-POST-03 | 运行 Present polling/store 测试 | 会话状态与轮询策略通过 | - [x] |
