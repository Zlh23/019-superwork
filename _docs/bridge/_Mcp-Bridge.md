# MCP Bridge

Agent ENV 与 Backend ENV 之间的通信边界。本文件只声明跨 Environment 的 Type 与方向，
**不**描述本项目 MCP 服务如何实现、暴露哪些工具或 JSON-RPC 细节。

本项目的 MCP 实现与规矩见 Backend Domain：[[../_Backend-ENV/Gateway/Gateway.md]]。

| Type | 方向 | 含义 |
| --- | --- | --- |
| ValidationRequest | Agent → Backend | 请求检测当前项目磁盘上的文档 |
| ValidationResult | Backend → Agent | 本次检测是否通过及 diagnostics |
| AnnotationSetRequest | Agent → Backend | 项目名、可选集合标题与完整有序批注草稿；新提交原子替换旧集合。Agent 不提供集合 id、创建时间或已选方案 |
| AnnotationReceipt | Backend → Agent | 成功时返回 setId 与数量；失败时返回 reason，且旧集合保持不变 |
| AnnotationClearRequest | Agent → Backend | 指定 project，清除该项目当前批注集合 |
| AnnotationClearReceipt | Backend → Agent | 幂等清除结果，以及被删除集合的 id 与批注数量 |
| AnnotationSelectionQuery | Agent → Backend | 按 project 查询当前批注与选择 |
| AnnotationSelectionView | Backend → Agent | 每条批注的全部方案与 selectedSolutionId 或 null |

`annotate_workspace` 的目标不是自由文本。Backend 校验文档、Stage、Control Flow 行与 Interface 步骤身份；无效目标返回 `{ ok:false, reason }`，其中 reason 指明 annotation id 和不存在的身份，不允许静默接收。`flowElementId` 必须同时提供 Stage；`stepId` 必须同时提供 Environment、Domain 与 Interface。

AnnotationSetRequest 只描述“要说明什么、指向什么”，不描述“画在哪里”。像素位置、DOM selector、可见性、卡片坐标和箭头路径均不得跨 MCP Bridge。

```controlled-flow
declare bridge Mcp

  out plain({{McpPayload}})
  in plain({{McpPayload}})
```
