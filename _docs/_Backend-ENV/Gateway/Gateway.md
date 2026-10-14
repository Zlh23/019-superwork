# Domain Gateway

## 简介

Gateway 是本项目的 HTTP、MCP 接入与项目更新通知 Domain。它拥有本机 JSON-RPC 入口、工具清单与分发规矩；项目用例委托 Workspace，批注事实归 DesignReview。

## 维护状态

1. 协议请求的执行上下文，不维护跨请求业务状态。

2. 批注状态由 DesignReview 维护。

## 边界

负责协议握手、工具清单、参数校验与错误包装；不编译文档、不持有批注业务状态、不决定 UI 轮询节奏。

## 源码归属


## 实现契约

协议导航：[JSON-RPC 工具面](./json-rpc-surface.md)、[App Bridge](./app-bridge.md)、[Gateway Types](./types.md)；批注工具与部署迁移见下方 Interface 落地及对应设计页。

### 目标与不变量

- 本项目 MCP 的唯一 HTTP 入口是 `POST /api/mcp`；`GET /api/mcp` 只返回健康与工具名摘要。
- 工具清单是产品契约：当前为 `validate_project`、`annotate_workspace`、`clear_workspace_annotations` 与 `read_workspace_annotation_selections`；未知工具必须 JSON-RPC 错误返回。
- Bridge 只声明跨 Environment 的 Type；本 Domain 规定本项目如何实现与暴露这些能力。
- 项目读取、校验与流程投影必须委托 Workspace；`serveAnnotations()` 把已校验的 AnnotationSetRequest 交给 DesignReview 生成并原子替换 AnnotationSet；`serveClearAnnotations()` 只清除指定项目当前集合。
- Backend 内只有本 Domain 对 MCP Bridge 做 `in`/`out`。
- `server.ts` 注册 DesignReview 提供的批注 HTTP handlers；项目 HTTP handler 和 JSON-RPC 工具适配由 Gateway 自己负责。
- App 路由与载荷导航见 [App Bridge 路由适配](./app-bridge.md)，SSE 项目通知载荷为 `{{ProjectUpdate}}`。

### 内部模型

JSON-RPC 传输面见内部设计；公开 Interface 按 Bridge 事件拆成检测与批注两类入口，避免把工具名 switch 画成业务菱形。

### 执行管线

接收 POST → 解析 JSON-RPC → `tools/list` 或 `tools/call` → 分发到 `serveValidate` / `serveAnnotations` / `serveClearAnnotations` / `serveAnnotationSelections` → 包装结果。Accept 含 `text/event-stream` 时用 SSE 帧回传同一 JSON 体。

### 策略与约束

- 服务名固定为 `my-ai-workspace`；协议版本 `2024-11-05`。
- `validate_project` 要求非空 `project` 与 `iterationId`；通过后才发布 UI 刷新。
- `annotate_workspace` 只接收语义身份，不接收屏幕坐标；同一次调用完整替换该项目上一组批注。
- `clear_workspace_annotations` 只接收 project，幂等删除当前集合；不得要求 Agent 用空 annotations 绕过非空集合契约。
- 浏览器继续走 App Bridge 的 `/api/project` 与 `/api/annotations`，不经本 Domain。

### Interface 落地

- `serveAnnotations()`：见 [[annotation-tool.md]]。
- `serveClearAnnotations()`：见 [[clear-annotation-tool.md]]。
- `serveAnnotationSelections()`：见 [[read-annotation-selections.md]]。
- `annotate_workspace` 在替换集合前编译项目目标目录；任一 AnnotationTarget 无法在 ProjectSnapshot 中闭合时，整组调用返回错误且旧集合保持不变。

### 重构目标结构与职责

确定 handler、领域操作和 server 的唯一归属；协议行为分别规划，工具委托公开用例；保留 Domain 目录，不把业务规则移入协议层。

### 内部设计归属

[annotation-tool](annotation-tool.md)、[app-bridge](app-bridge.md)、[clear-annotation-tool](clear-annotation-tool.md)、[json-rpc-surface](json-rpc-surface.md)、[migration-ownership](migration-ownership.md)、[read-annotation-selections](read-annotation-selections.md)、[validate-tool](validate-tool.md)。

### 当前实现与迁移

Backend ENV/src/Gateway/server.ts、projectRoute.ts、projectUpdates*.ts、mcpRoute.ts、mcp*Tool.ts；部分批注 HTTP handler 当前在 DesignReview/route.ts。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
