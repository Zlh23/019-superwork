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
| `tools/list` | 返回四个当前工具，含项目校验、批注提交、清除和选择读取 |
| `tools/call` | 按工具名分发到对应 serve Interface；未知名报错 |

## 规矩

1. 工具清单变更必须先改本文件与对应工具设计，再改 `route.ts`。
2. Bridge `_Mcp-Bridge.md` 只列跨 Environment Type，不重复本传输面。
3. 不得在本文件发明第二套 ValidationResult 或 Annotation 语义。

## 伪代码

```pseudo
POST /api/mcp:
  for msg in asArray(json):
    switch msg.method
      initialize → serverInfo
      tools/list → [validate_project, annotate_workspace, clear_workspace_annotations, read_workspace_annotation_selections]
      tools/call → serveValidate | serveAnnotations | serveClearAnnotations | serveAnnotationSelections
      ping / initialized → skip
  respond JSON or SSE
```

单消息分发handleOne只接收JSON-RPC消息；HTTP Request仅由外层POST读取正文与生成响应，不传给未使用它的分发器。

## 重构目标与实现迁移

该设计承担：实现 MCP HTTP/JSON-RPC 握手、工具清单/分发、通知/请求和协议错误映射。

### 目标契约

依已确认的 MCP/JSON-RPC 版本准确处理 request id、notification、ping、batch、parse/invalid request、unknown method/tool 与未捕获异常；保留工具自身 `isError` 业务约定，不把 notification 回包或工具结果与 JSON-RPC error 混淆。对错误分类不能确认的兼容问题先返回主 Agent。

### 审查基线与实现差距

`mcpRoute.ts:17-21` 把无 id 通知归一成 `id:null` 并回响应；带 id `ping` 在 `:81-88` 被静默丢弃；无效请求对象/批量输入错误分类不完整，传输级测试稀少。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

主 Agent先批准协议兼容行为；Gateway 保留 Domain，目录/命名整理不构成 wire semantics 变更授权。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

针对每种 request/notification/ping/batch/error 的协议测试验证 id/响应数/错误码；尤其无 id 的 tools call 不回包、带 id ping 有关联成功响应。运行 MCP route tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
