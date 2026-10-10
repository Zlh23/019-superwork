# present 工具

实现 Interface：`servePresent()`

实现文件：`Backend ENV/src/McpServer/mcpPresentTool.ts`

## 简要描述

把 Agent 的 PresentAsk 交给 PresentStore 阻塞等待 Human 答完，再以 PresentBundle 经 MCP 返回。

## 参数

| 参数 | 类型 | 约束 |
| --- | --- | --- |
| `title` | string? | 问题包标题 |
| `questions` | array | 必填；每题含 id、prompt、options |
| `timeoutMs` | number? | 最长等待；默认 30 分钟 |

## 结果

成功：整包「问/答」文本与 replies。失败：`ok=false` 与 reason。UI 经 Floating 浮层回答。

## 伪代码

```pseudo
servePresent()
  $ 完成 JSON-RPC 参数校验与响应包装 : mcpPresentTool.ts
  $ 调用 PresentStore 阻塞等待整包回答并得到 {{PresentBundle}} : mcpPresentTool.ts
  Mcp.out PresentBundle : mcpPresentTool.ts
```
