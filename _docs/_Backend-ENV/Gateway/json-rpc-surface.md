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
| `notifications/initialized` | 无 id 时忽略、无响应；携带 id 属于 -32600 Invalid Request |
| `ping` | 带 id 返回 result {}；无 id 视为 notification，无响应 |
| `tools/list` | 仅返回 validate_project |
| `tools/call` | 仅分发 validate_project；未知工具 -32601 |

## 规矩

1. 工具清单变更必须先改本文件与对应工具设计，再改 `route.ts`。
2. Bridge `_Mcp-Bridge.md` 只列跨 Environment Type，不重复本传输面。
3. 不得在本文件发明第二套 ValidationResult 或 Annotation 语义。

## 伪代码

```pseudo
POST /api/mcp:
  for msg in asArray(json):
    switch msg.method
      initialize → validate protocolVersion, return version+capabilities+serverInfo
      tools/list → [validate_project]
      tools/call → serveValidate if validate_project else -32601
      ping → { id: msg.id, result: {} } if msg.id !== undefined else skip
      notifications/initialized → skip if msg.id === undefined else -32600
      other with id → -32601 Method not found
  respond JSON or SSE
```

单消息分发handleOne只接收JSON-RPC消息；HTTP Request仅由外层POST读取正文与生成响应，不传给未使用它的分发器。

## 重构目标与实现迁移

该设计承担：实现 MCP HTTP/JSON-RPC 握手、工具清单/分发、通知/请求和协议错误映射。

### 目标契约

依已确认的 MCP/JSON-RPC 版本准确处理 request id、notification、ping、batch、parse/invalid request、unknown method/tool 与未捕获异常；保留工具自身 `isError` 业务约定，不把 notification 回包或工具结果与 JSON-RPC error 混淆。对错误分类不能确认的兼容问题先返回主 Agent。

G-04 清理 G-01/G-03/G-06 退役工具的路由注册：移除 `annotate_workspace`、`clear_workspace_annotations`、`read_workspace_annotation_selections` 的导入、工具清单条目和分发分支；保留 `validate_project` 的完整行为与 -32001/-32603 语义。health summary 更新为仅列 `validate_project`。

### 请求结构验证

每条请求必须通过以下验证：
- `jsonrpc` 必须为精确字符串 `"2.0"`
- `method` 必须为非空字符串
- `params` 若存在必须为对象（非 null、非数组）
- `id` 若存在必须为字符串或整数；缺失视为 notification；显式 null 或其他类型 → -32600

无效请求结构/id → -32600，**保留有效 id**（若存在且类型合法）；仅当 id 本身无效或缺失时使用 null。空字符串 id 按 JSON-RPC 2.0 是合法的。

**notifications/initialized 带 id** 违反 MCP 通知形状，应返回 -32600（保留该 id），不是 -32601。无 id 的 notifications/initialized 仍被忽略且无响应。

### Notification 处理

id 缺失的消息视为 notification，任何 method 均不产生 JSON-RPC 响应：
- `notifications/initialized` → 忽略
- `ping` → 忽略
- `tools/list` → 忽略
- `tools/call` → 忽略
- 未知 method → 忽略

### initialize 版本处理

- `params.protocolVersion` 必须为字符串，缺失或非字符串 → -32602（保留 request id）
- 若客户端请求版本与服务器唯一支持版本 `2024-11-05` 相同，回显客户端版本；否则返回 `2024-11-05`
- 保持 `serverInfo` 和 `tools` capability

### 审查基线与实现差距

基线审查发现（实现前）：`mcpRoute.ts:17-21` 把无 id 通知归一成 `id:null` 并回响应；带 id `ping` 在 `:81-88` 被静默丢弃；无效请求对象/批量输入错误分类不完整，传输级测试稀少。

实现修正（G-04 交付）：
- ping 带 id 返回 `{}` 成功响应；无 id ping 为 notification，无响应
- notification 无响应（含 ping、tools/list、tools/call、未知 method）
- 请求结构验证：jsonrpc "2.0"、非空 method、params 对象、id 字符串或整数（空字符串有效）
- id 缺失视为 notification；显式 null id → -32600；无效 id 类型 → -32600
- initialize 必须含字符串 protocolVersion，缺失/非字符串 → -32602（保留 request id）
- initialize 版本回显：客户端版本相同则回显，否则回显服务器版本 `2024-11-05`
- 批处理空数组返回 -32600；全 notification 批处理返回 HTTP 202 无 body
- 混合批处理只返回 request 响应，不返回 notification 响应
- 移除 G-01/G-03/G-06 退役工具路由注册
- GET health summary 仅列 `validate_project`

### 源码与测试所有权

- `Backend ENV/src/Gateway/mcpRoute.ts` — 唯一所有权归 G-04
- `Backend ENV/test/gateway/json-rpc-protocol.test.mjs` — 唯一所有权归 G-04（新增协议测试）

### 迁移与依赖

- G-04 依赖 G-01、G-03、G-06、G-07 已交付（退役工具 handler 保留但不再注册）
- G-05 负责 server.ts 和进程生命周期，不受 G-04 影响
- G-02（App Bridge）路由不受影响

### 交付依据

针对每种 request/notification/ping/batch/error 的协议测试验证 id/响应数/错误码；尤其无 id 的 tools call 不回包、带 id ping 有关联成功响应。运行 MCP route tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

### 依赖与责任

主 Agent先批准协议兼容行为；Gateway 保留 Domain，目录/命名整理不构成 wire semantics 变更授权。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。
