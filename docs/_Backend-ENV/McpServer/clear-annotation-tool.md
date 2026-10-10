# clear_workspace_annotations 工具

实现 Interface：`serveClearAnnotations()`

实现文件：`Backend ENV/src/McpServer/mcpClearAnnotationsTool.ts`

## 简要描述

Agent 清除指定项目当前的完整 AnnotationSet。清除是幂等操作，且与提交新集合分离，不能通过向 `annotate_workspace` 传空数组模拟。

## 输入输出

- 输入 `project`：必填的项目目录名。
- 有集合时返回 `{ ok: true, cleared: true, setId, count }`。
- 没有集合时返回 `{ ok: true, cleared: false, setId: null, count: 0 }`。
- project 为空时返回 `{ ok: false, reason }` 并标记 MCP tool error。

## 伪代码

```pseudo
serveClearAnnotations()
  $ 校验 project 并读取清除前集合 : mcpClearAnnotationsTool.ts
  AnnotationStore.clear project : mcpClearAnnotationsTool.ts
  Mcp.out AnnotationClearReceipt : mcpClearAnnotationsTool.ts
```
