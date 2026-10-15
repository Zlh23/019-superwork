# Backend ENV

### 基础与依赖

1. **独立 Node.js 服务**

   作为独立进程运行，使用文件系统读取本机 projects 目录，通过 HTTP/JSON 与 UI、MCP 调用方通信。不依赖 Next.js、React 或 UI ENV 的模块安装。

2. **仓内代码职责**

   Workspace 编排项目用例；ProjectDocuments 读取并解析项目文档；FileRules 执行文件规则；Compiler 编译语义并生成 StageMap 与 Control Flow 的逻辑模型；DesignReview 管理批注；Gateway 适配外部协议。浏览器生成场景几何与布局。

3. **HTTP 入口与生命周期**

   `src/Gateway/server.ts` 是 Node HTTP 服务组合入口，转换 Node/Fetch 请求响应并按路径调用 Gateway handler；它不持有项目业务状态。`npm run start` 启动生产入口，`npm run dev` 以 watch 模式启动；默认监听 `127.0.0.1:9765`，可通过 `HOST` / `PORT` 配置。客户端断连会取消该请求的工作，SIGINT/SIGTERM 会关闭服务。

### 外部沟通

1. **与 UI 沟通**

   App Bridge 是 HTTP/JSON 契约，提供项目目录、ProjectSnapshot、流程查看模型和 AnnotationView，接收项目读取、流程查看与批注选择请求。UI 通过 HTTP 调用，不导入 Backend 源码。

2. **与 Agent 沟通**

   MCP Bridge 交换文档校验与批注载荷，由 Gateway 提供入口。

3. **与人类沟通**

   人类通过 UI 查看项目状态并与 Agent 协作；Backend 保存按项目组织的批注，不提供独立问答会话。

### Domain 职责

| Domain | 负责什么 |
| --- | --- |
| Workspace | [项目用例编排](./Workspace/Workspace.md) |
| ProjectDocuments | [文档读取与模型](./ProjectDocuments/ProjectDocuments.md) |
| FileRules | [规则唯一来源与机械检查](./FileRules/FileRules.md) |
| Compiler | [语义编译与流程投影](./Compiler/Compiler.md) |
| DesignReview | [批注与方案选择](./DesignReview/DesignReview.md) |
| Gateway | [HTTP / MCP / SSE 接入](./Gateway/Gateway.md) |

跨 Domain 共用的无状态基础设施仅限 [`shared-contracts.md`](./shared-contracts.md) 明确列出的函数和调用方；shared 目录中的导出默认不构成公开契约。

```controlled-flow
declare environment Backend ENV

  import bridge App [[../bridge/_App-Bridge.md]]
  import bridge Mcp [[../bridge/_Mcp-Bridge.md]]

  domain Workspace
    listProjects() → {{ProjectCatalog}}
    loadProject() → {{ProjectSnapshot}}
    projectFlow() → {{FlowProjection}}
    validateProject() → {{ValidationOutcome}}
    readAnnotationView() → {{WorkspaceOutcome<AnnotationView>}}
    selectAnnotationSolution() → {{WorkspaceOutcome<AnnotationView>}}

  domain ProjectDocuments
    readProject() → {{ProjectDocumentModel}}
    prepareAnnotationSelectionWrite() → {{SourceUpdateCandidate}}
    commitSourceUpdate() → {{SourceCommitResult}}

  domain FileRules
    prepareSourceOwnership() → {{SourceOwnershipContext}}
    validateDocumentRules() → {{FileRuleReport}}
    validateStageInterfaceCoverage() → {{FileRuleWarnings}}

  domain Compiler
    compileFlow() → {{CompiledFlow}}
    project() → {{FlowViewModel}}
    projectSourceAnnotations() → {{FlowAnnotationTarget[]}}

  domain DesignReview
    validateSourceAnnotations() → {{AnnotationRuleResult}}
    validateAnnotationSelection() → {{AnnotationRuleResult}}

  domain Gateway
    event ServerRender → serveProjects()
    event App.In.ProjectRequest → serveProject()
    event App.In.FlowProjectionRequest → serveFlowProjection()
    event Mcp.In.ValidationRequest → serveValidate()
    event Mcp.In.AnnotationSet → serveAnnotations()
    event Mcp.In.AnnotationClearRequest → serveClearAnnotations()
    event Mcp.In.AnnotationSelectionQuery → serveAnnotationSelections()
    serveProjects() [App.out ProjectCatalog]
    serveProject() [App.out ProjectSnapshot]
    serveFlowProjection() [App.out FlowProjection]
    serveValidate() [Mcp.out ValidationResult]
    serveAnnotations() [Mcp.out AnnotationReceipt]
    serveClearAnnotations() [Mcp.out AnnotationClearReceipt]
    serveAnnotationSelections() [Mcp.out AnnotationSelectionView]
```

同一 Project 的全部 Environment 共享一个 Domain 名称空间；Backend 与 UI 的 Domain 名称必须全局唯一。跨域职责无法区分时，重命名具体 Domain，不能以 Environment 前缀为由保留重名。

### 文档执行责任

Environment 结构保持；主 Agent依据各 Domain 主文档维护职责和公开声明，Cursor Agent依据单份内部设计完成实现闭环。正式执行关系见 [正式文档执行编排](../_Agent-ENV/Agent/refactoring-execution.md)。Environment 级验证包括该环境独立运行/协作条件、每个 Domain 的代表性场景与跨环境通信；当前文档更新不代表这些验证已完成。
