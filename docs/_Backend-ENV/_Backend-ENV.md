# Backend ENV

### 基础与依赖

1. **独立 Node.js 服务**

   作为独立进程运行，使用文件系统读取本机 projects 目录，通过 HTTP/JSON 与 UI、MCP 调用方通信。不依赖 Next.js、React 或 UI ENV 的模块安装。

2. **仓内 Compiler**

   ProjectDocuments 装载文档，FileRules 执行文件规范检查，Compiler 编译语义，Projection 生成逻辑查看投影；UI 生成场景与布局；Gateway 组合外部协议入口。

### 外部沟通

1. **与 UI 沟通**

   App Bridge 是 HTTP/JSON 契约，提供项目目录、ProjectSnapshot、流程投影和 AnnotationView，接收项目读取、投影与批注选择请求。UI 通过 HTTP 调用，不导入 Backend 源码。

2. **与 Agent 沟通**

   MCP Bridge 交换文档校验、批注和旧 Present 会话载荷，由 Gateway 提供入口。

3. **与人类及兼容调用方沟通**

   人类主要通过 UI 使用服务。旧 Present API 保留兼容，会话仅存在于当前进程；批注按项目管理。

### Domain 职责

| Domain | 负责什么 |
| --- | --- |
| ProjectDocuments | 读取与解析文档、类型、源码认领和阅读模型。 |
| Projection | 生成图表逻辑查看模型。 |
| FileRules | 统一定义文档格式、源码归属和渐进设计规则。 |
| Catalog | 发现项目并校验项目路径。 |
| Compiler | 编译调用与事件语义，组合项目快照。 |
| PresentStore | 保留旧问答会话的读取与回答能力。 |
| DesignReview | 管理批注、目标校验与用户方案选择。 |
| Gateway | HTTP、MCP 协议适配与项目更新通知。 |

```controlled-flow
declare environment Backend ENV

  import bridge App [[../bridge/_App-Bridge.md]]
  import bridge Mcp [[../bridge/_Mcp-Bridge.md]]

  domain ProjectDocuments

  domain Projection

  domain FileRules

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

  domain DesignReview
    event App.In.AnnotationPoll → readAnnotations()
    readAnnotations() [App.out AnnotationView]
    event App.In.AnnotationSelection → selectAnnotation()
    selectAnnotation() [App.out AnnotationView]

  domain Gateway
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
| BE-PRE-01 | 启动根 `npm run dev` | 独立 Node 服务监听 9765 | - [x] |
| BE-PRE-02 | GET `/api/projects` | 返回项目列表 JSON | - [x] |
| BE-PRE-03 | 对非法项目名调用 `/api/project` | 400 且不越过 projects 根目录 | - [x] |
| BE-POST-01 | 装载本仓 docs | ProjectSnapshot 含无错误 FlowIR | - [x] |
| BE-POST-02 | 运行文档/flow 测试 | Catalog 与 Compiler 契约通过 | - [x] |
| BE-POST-03 | 运行 Present polling/store 测试 | 会话状态与轮询策略通过 | - [x] |
