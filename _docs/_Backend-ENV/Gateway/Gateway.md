# Domain Gateway

## 简介

Gateway 是本项目的 HTTP、MCP 接入与项目更新通知 Domain。它拥有本机 JSON-RPC 入口、工具清单与分发规矩；项目及 UI 批注选择用例委托 Workspace，批注事实来自项目源码并由 Compiler 编译。

## 维护状态

1. 协议请求的执行上下文，不维护跨请求业务状态。

2. 批注源数据属于项目文件；UI 选择写回用例由 Workspace 编排。

## 边界

负责协议握手、工具清单、参数校验与错误包装；不编译文档、不持有批注业务状态、不决定 UI 轮询节奏。

## 源码归属

`server.ts` 的 Node HTTP↔Fetch 适配、请求断连取消与进程生命周期由 [HTTP 服务入口](./migration-ownership.md)（G-05）唯一认领。它只组合 Gateway route handlers；各路由/handler 的业务校验和协议契约归对应内部设计，不由入口重复实现或拥有。

## 实现契约

协议导航：[JSON-RPC 工具面](./json-rpc-surface.md)、[App Bridge](./app-bridge.md)、[Gateway Types](./types.md)；批注工具与部署迁移见下方 Interface 落地及对应设计页。

### 目标与不变量

- 本项目 MCP 的唯一 HTTP 入口是 `POST /api/mcp`；`GET /api/mcp` 只返回健康与工具名摘要。
- 工具清单是产品契约。当前 MCP 清单只暴露 `validate_project`；旧 `annotate_workspace`、`clear_workspace_annotations` 与 `read_workspace_annotation_selections` handler/descriptor 保留为迁移兼容导出，但不再从 JSON-RPC `tools/list`、分发或 GET health summary 暴露。未知工具必须 JSON-RPC 错误返回。
- Bridge 只声明跨 Environment 的 Type；本 Domain 规定本项目如何实现与暴露这些能力。
- 项目读取、校验、流程投影和 App Bridge 方案选择写回必须委托 Workspace。Agent 新增/修改/删除批注使用普通源码编辑，不经 MCP AnnotationSet 提交；Gateway 不导入 Workspace/DesignReview 私有实现。
- Backend 内只有本 Domain 对 MCP Bridge 做 `in`/`out`。
- `server.ts` 注册 Gateway 提供的项目/批注 HTTP handlers；App Bridge 只读取编译批注视图并将 Human 方案选择映射到 Workspace 源码写回用例。
- `server.ts` 仅负责 Node HTTP/Fetch 转换、路由组合和连接/进程生命周期；默认监听 `127.0.0.1:9765`，由 `HOST` / `PORT` 覆盖，SIGINT/SIGTERM 优雅关闭。请求/批注业务状态不存于 Gateway server。
- App 路由与载荷导航见 [App Bridge 路由适配](./app-bridge.md)，SSE 项目通知载荷为 `{{ProjectUpdate}}`。

### 内部模型

JSON-RPC 传输面见内部设计；公开 Interface 按 Bridge 事件拆成检测与批注两类入口，避免把工具名 switch 画成业务菱形。

### 执行管线

接收 POST → 验证 JSON-RPC 2.0 message → 按 initialize / tools/list / tools/call / ping 分发；`tools/call` 只调用 `serveValidate` → 按 request ID 包装结果/错误。缺少 id 的通知不回包，批处理中省略通知响应；Accept 含 `text/event-stream` 时用 SSE 帧回传同一 JSON 体。

### 策略与约束

- 服务名固定为 `my-ai-workspace`；协议版本 `2024-11-05`。
- `validate_project` 要求非空 `project` 与 `iterationId`；通过后才发布 UI 刷新。
- Agent 批注语法存在项目源码中：原文旁有轻量 marker，完整批注正文/方案位于同文件下方专用区；Compiler 负责校验映射。
- UI 选择更新写回专用批注记录，不修改 marker 之外的原文；写入冲突必须返回错误，不得覆盖并发源码编辑。
- 浏览器继续走 App Bridge 的 `/api/project` 与 `/api/annotations`，不经本 Domain。

### Interface 落地

- [[annotation-tool.md]]、[[clear-annotation-tool.md]]、[[read-annotation-selections.md]] 分别记录旧 MCP 批注工具退役、行为迁移和注册表清理，不继续实现 AnnotationSet 提交/清空/查询副本。
- App Bridge 批注读取/选择写回的请求校验、项目读取、候选编译与原子文件提交顺序由 Workspace 拥有。

### 重构目标结构与职责

确定 handler、领域操作和 server 的唯一归属；协议行为分别规划，工具委托公开用例；保留 Domain 目录，不把业务规则移入协议层。

### 内部设计归属

[annotation-tool](annotation-tool.md)、[app-bridge](app-bridge.md)、[clear-annotation-tool](clear-annotation-tool.md)、[json-rpc-surface](json-rpc-surface.md)、[migration-ownership](migration-ownership.md)、[read-annotation-selections](read-annotation-selections.md)、[validate-tool](validate-tool.md)。

### 当前实现与迁移

Backend ENV/src/Gateway/server.ts、projectRoute.ts、projectUpdates*.ts、mcpRoute.ts、mcp*Tool.ts；G-01/G-03/G-06 将旧 MCP annotation handlers 退役，G-04 已移除它们在 JSON-RPC 清单与分发中的注册。批注 HTTP adapter 已由 G-02 迁入 Gateway 并委托 Workspace；旧 DesignReview annotation route 已删除。`mcpRoute.ts` 只负责 JSON-RPC 包装/分发，工具业务结果归各 Gateway handler，Node server 生命周期归 G-05。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
