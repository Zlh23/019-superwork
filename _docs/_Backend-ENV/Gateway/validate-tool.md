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

## 重构目标与实现迁移

该设计承担：适配 MCP Validate 到 Workspace 验证用例，投影诊断及成功通知条件，区分业务失败与协议异常。

### 目标契约

按 [project-workflows](../Workspace/project-workflows.md)/[semantic-validation](../Compiler/semantic-validation.md)/[json-rpc-surface](json-rpc-surface.md) 已批准契约实现 validate request→Workspace ValidationOutcome→MCP result/error，并在仅成功时发布 project invalidation；缺 Project/装配失败返回有意义且不伪装为业务诊断的结果。重建测试树，直接调用工具路由覆盖非法输入、warning-only success、errors、异常、通知条件及 diagnostics 去重。

### 审查基线与实现差距

测试树把 `serveValidate()` 成功刷新/失败不刷新标为已测，但现存测试只测工具名或直接测 SSE publisher；缺 MCP validate 调用测试。缺 Project 文档时可能无诊断；异常未转 JSON-RPC error；errors/warnings 拼接会重复同源问题；业务 `ok:false` 是否 `isError:true` 未定义。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[project-workflows](../Workspace/project-workflows.md)/[semantic-validation](../Compiler/semantic-validation.md)/[json-rpc-surface](json-rpc-surface.md) 决定诊断、异常与 `isError` 语义后执行；不在本单自选。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

validate 工具端到端测试直接验证 Gateway 层条件；测试清单不得声称未测试行为已完成；SSE event 仍只表示失效，UI 后续重取。运行 MCP validate/route/Workspace tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
