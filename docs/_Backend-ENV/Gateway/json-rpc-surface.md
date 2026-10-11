# JSON-RPC 传输面

实现文件：`Backend ENV/src/Gateway/mcpRoute.ts`

本项目 MCP 的 HTTP/JSON-RPC 外壳：握手、工具列表与 `tools/call` 分发。它不拥有检测、会话或批注语义，只把调用转到相应 Interface。

## 入口

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| POST | `/api/mcp` | JSON-RPC 主入口；可批量；可按 Accept 回 SSE |
| GET | `/api/mcp` | 健康检查与工具名摘要，不执行工具 |

## JSON-RPC 方法

| method | 行为 |
| --- | --- |
| `initialize` | 返回 protocolVersion、tools 能力、serverInfo |
| `notifications/initialized` | 忽略，无响应体 |
| `ping` | 忽略，无响应体 |
| `tools/list` | 返回五个工具，含批注提交、清除和选择读取 |
| `tools/call` | 按工具名分发到对应 serve Interface；未知名报错 |

## 规矩

1. 工具清单变更必须先改本文件与对应工具设计，再改 `route.ts`。
2. Bridge `_Mcp-Bridge.md` 只列跨 Environment Type，不重复本传输面。
3. 不得在本文件发明第二套 ValidationResult、PresentView 或 Annotation 语义。

## 伪代码

```pseudo
POST /api/mcp:
  for msg in asArray(json):
    switch msg.method
      initialize → serverInfo
      tools/list → [validate_project, present, annotate_workspace, clear_workspace_annotations, read_workspace_annotation_selections]
      tools/call → serveValidate | servePresent | serveAnnotations | serveClearAnnotations | serveAnnotationSelections
      ping / initialized → skip
  respond JSON or SSE
```

单消息分发handleOne只接收JSON-RPC消息；HTTP Request仅由外层POST读取正文与生成响应，不传给未使用它的分发器。
