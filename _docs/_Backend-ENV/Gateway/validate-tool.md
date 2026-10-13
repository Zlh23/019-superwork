# validate_project 工具

实现 Interface：`serveValidate()`

实现文件：`Backend ENV/src/Gateway/mcpValidateTool.ts`、`Backend ENV/src/Gateway/projectUpdates.ts`、`Backend ENV/src/Gateway/projectUpdatesRoute.ts`

把 Agent 的 ValidationRequest 交给 Workspace 的 `validateProject()` 完成项目级校验，再把 ValidationResult 经 MCP 返回；只有通过时才通知 UI 刷新。Compiler 编译与 FileRules 检查由 Workspace 编排，本设计只负责请求校验、协议回执与刷新通知。

## 参数

| 参数 | 类型 | 约束 |
| --- | --- | --- |
| `project` | string | projects 根下目录名；必填 |
| `iterationId` | string | 本次 Plan Invocation 身份；必填 |

## 结果

`{ iterationId, ok, diagnostics }`。`ok` 仅当编译成功且 errors 为空。`ok` 时发布 project-update；否则不刷新 UI。

## 回程

Workspace 返回与协议无关的 `ValidationOutcome`；Gateway 加入 iterationId 并合并 diagnostics，形成 ValidationResult 后回复 Agent。
这是设计选择，不是投影器自动补的箭头；若将来改为异步/单向投递，应删掉返回值声明并改文档。

## 伪代码

```pseudo
serveValidate()
  $ 完成 JSON-RPC 参数校验与响应包装 : mcpValidateTool.ts
  Workspace.validateProject() → {{ValidationOutcome}} : mcpValidateTool.ts
  $ 添加 iterationId 并合并 errors / warnings 为 ValidationResult : mcpValidateTool.ts
  $ ok=true 时发布 project-update，载荷只有项目名；UI据此重新请求快照，不直接接收ProjectSnapshot : mcpValidateTool.ts
  Mcp.out ValidationResult : mcpValidateTool.ts
```
