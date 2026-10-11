# present 工具

实现 Interface：`servePresent()`

实现文件：`Backend ENV/src/Gateway/mcpPresentTool.ts`

把 Agent 的 PresentAsk 交给 PresentStore 阻塞等待 Human 答完，再以 PresentBundle 经 MCP 返回。

## 参数

| 参数 | 类型 | 约束 |
| --- | --- | --- |
| `title` | string? | 问题包标题 |
| `questions` | array | 必填；每题含 id、prompt、options |
| `timeoutMs` | number? | 最长等待；默认 30 分钟 |

## 结果

成功：整包「问/答」文本与 replies。失败：`ok=false` 与 reason。独立 Present UI 已弃用；该工具仅保留旧协议兼容。当前工作台不会显示问题或提交回答，调用可能等待至超时；现行交互使用 Review 批注与方案选择。

## 伪代码

```pseudo
servePresent()
  $ 完成 JSON-RPC 参数校验与响应包装 : mcpPresentTool.ts
  $ 调用 PresentStore 阻塞等待整包回答并得到 {{PresentBundle}} : mcpPresentTool.ts
  Mcp.out PresentBundle : mcpPresentTool.ts
```
