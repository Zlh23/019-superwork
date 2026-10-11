# Domain Gateway

## 简介

Gateway 是本项目的 HTTP、MCP 接入与项目更新通知 Domain。它拥有本机 JSON-RPC 入口、工具清单与分发规矩；业务真相仍分别属于 Compiler、PresentStore 与 Review。

## 维护状态

1. 协议请求的执行上下文，不维护跨请求业务状态。

2. 问答和批注状态分别由 PresentStore、Review 维护。

## to do

无跨请求业务状态。工具调用同步进入对应 Domain；`present` 可阻塞等待 PresentStore 会话结束。

## 历史

（暂无）

## 边界

负责协议握手、工具清单、参数校验与错误包装；不编译文档、不持有问答或批注业务状态、不决定 UI 轮询节奏。

## 源码归属


## 实现契约

### 目标与不变量

- 本项目 MCP 的唯一 HTTP 入口是 `POST /api/mcp`；`GET /api/mcp` 只返回健康与工具名摘要。
- 工具清单是产品契约：当前为 `validate_project`、`present`、`annotate_workspace`、`clear_workspace_annotations` 与 `read_workspace_annotation_selections`；未知工具必须 JSON-RPC 错误返回。
- Bridge 只声明跨 Environment 的 Type；本 Domain 规定本项目如何实现与暴露这些能力。
- `serveValidate()` 必须委托 Compiler.validatePlan；`servePresent()` 必须委托 PresentStore 等待会话；`serveAnnotations()` 必须把完整 AnnotationSet 原子交给 Review；`serveClearAnnotations()` 只清除指定项目当前集合。
- Backend 内只有本 Domain 对 MCP Bridge 做 `in`/`out`。

### 内部模型

JSON-RPC 传输面见内部设计；公开 Interface 按 Bridge 事件拆成检测与问答两条入口，避免把工具名 switch 画成业务菱形。

### 执行管线

接收 POST → 解析 JSON-RPC → `tools/list` 或 `tools/call` → 分发到 `serveValidate` / `servePresent` / `serveAnnotations` / `serveClearAnnotations` → 包装结果。Accept 含 `text/event-stream` 时用 SSE 帧回传同一 JSON 体。

### 策略与约束

- 服务名固定为 `my-ai-workspace`；协议版本 `2024-11-05`。
- `validate_project` 要求非空 `project` 与 `iterationId`；通过后才发布 UI 刷新。
- `present` 默认最长等待 30 分钟；超时与替换会话不得留下悬挂等待。
- `annotate_workspace` 只接收语义身份，不接收屏幕坐标；同一次调用完整替换该项目上一组批注。
- `clear_workspace_annotations` 只接收 project，幂等删除当前集合；不得要求 Agent 用空 annotations 绕过非空集合契约。
- 浏览器继续走 App Bridge 的 `/api/project` 与 `/api/present`，不经本 Domain。

### Interface 落地

- `serveAnnotations()`：见 [[annotation-tool.md]]。
- `serveClearAnnotations()`：见 [[clear-annotation-tool.md]]。
- `serveAnnotationSelections()`：见 [[read-annotation-selections.md]]。
- `annotate_workspace` 在替换集合前编译项目目标目录；任一 AnnotationTarget 无法在 ProjectSnapshot 中闭合时，整组调用返回错误且旧集合保持不变。
