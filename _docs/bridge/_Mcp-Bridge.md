# MCP Bridge

Agent ENV 与 Backend ENV 之间的通信边界。本文件只声明跨 Environment 的 Type 与方向，
**不**描述本项目 MCP 服务如何实现、暴露哪些工具或 JSON-RPC 细节。

本项目的 MCP 实现与规矩见 Backend Domain：[[../_Backend-ENV/Gateway/Gateway.md]]。

| Type | 方向 | 含义 |
| --- | --- | --- |
| ValidationRequest | Agent → Backend | 请求检测当前项目磁盘上的文档 |
| ValidationResult | Backend → Agent | 本次检测是否通过及 diagnostics |

旧 AnnotationSet MCP 工具（annotate_workspace、clear_workspace_annotations、read_workspace_annotation_selections）已退役，其请求/回执/查询类型（AnnotationSetRequest、AnnotationReceipt、AnnotationClearRequest、AnnotationClearReceipt、AnnotationSelectionQuery、AnnotationSelectionView）不再是 Bridge 契约的一部分。批注事实现在通过项目源码文件维护；UI 批注选择走 App Bridge HTTP。

```controlled-flow
declare bridge Mcp

  out plain({{McpPayload}})
  in plain({{McpPayload}})
```
