# Backend ENV

### 基础与依赖

1. **独立 Node.js 服务**

   作为独立进程运行，使用文件系统读取本机 projects 目录，通过 HTTP/JSON 与 UI、MCP 调用方通信。不依赖 Next.js、React 或 UI ENV 的模块安装。

2. **仓内 Compiler**

   ProjectDocuments 装载文档，FileRules 执行文件规范检查，Compiler 编译语义；Projection 校验查看请求并适配 Compiler 的逻辑模型。浏览器生成场景几何与布局；Gateway 组合外部协议入口。

### 外部沟通

1. **与 UI 沟通**

   App Bridge 是 HTTP/JSON 契约，提供项目目录、ProjectSnapshot、流程查看模型和 AnnotationView，接收项目读取、流程查看与批注选择请求。UI 通过 HTTP 调用，不导入 Backend 源码。

2. **与 Agent 沟通**

   MCP Bridge 交换文档校验、批注和兼容 Present 会话载荷，由 Gateway 提供入口。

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

## 验证记录

当前验证结果只记录在 [Progress](../__Progress.md)，未解决问题只记录在 [Problem Audit](../__Problem-Audit.md)。日期化的浏览器与测试证据保留在 `_AI-verification/`，作为历史记录，不代表当前代码状态。
