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

#### G-07 已确认的协议语义

| 场景 | 返回 | MCP isError | JSON-RPC code | SSE 发布 |
| --- | --- | --- | --- | --- |
| 验证成功（ok:true，可带 warnings） | ValidationResult {ok:true, diagnostics} | false | — | 一次 project-update |
| 业务验证失败（ok:false，有 errors/warnings） | ValidationResult {ok:false, diagnostics} | false | — | 无 |
| 参数缺失/类型错误（非 string project/iterationId） | JSON-RPC invalid-params | — | -32602（路由） | 无 |
| 缺 Project 文档/装配失败（ok:false, errors:[], warnings:[]） | JSON-RPC application error | — | -32001 | 无 |
| Workspace 执行异常（抛错） | JSON-RPC internal-error | — | -32603 | 无 |
| publishProjectUpdate 抛错 | JSON-RPC internal-error | — | -32603 | 无 |

- `ok:false` 的业务结果不是 JSON-RPC error；`isError:false` 在 MCP 层面表达"校验运行了但发现问题"。
- 缺项目/装配失败（`ok:false` 且无任何诊断）是结构性失败，使用 JSON-RPC -32001，不返回业务诊断对象。
- 协议错误消息不包含原始异常细节（路径、堆栈），仅说明失败类别。

### 审查基线与实现差距

测试树把 `serveValidate()` 成功刷新/失败不刷新标为已测，但现存测试只测工具名或直接测 SSE publisher；缺 MCP validate 调用测试。缺 Project 文档时可能无诊断；异常未转 JSON-RPC error；errors/warnings 拼接会重复同源问题；业务 `ok:false` 是否 `isError:true` 未定义。

G-07 已实现：新增直接测试 `Backend ENV/test/lib/gateway/mcpValidateTool.test.mjs`（本设计唯一认领）——覆盖正常/警告成功与一次发布、业务失败不发布、缺项目 JSON-RPC -32001 错误、参数缺失回调、异常 JSON-RPC -32603。W-01 已处理诊断去重。主 Agent 独立验收待运行。

### 依赖与责任

[project-workflows](../Workspace/project-workflows.md)/[semantic-validation](../Compiler/semantic-validation.md)/[json-rpc-surface](json-rpc-surface.md) 决定诊断、异常与 `isError` 语义后执行；不在本单自选。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

validate 工具端到端测试直接验证 Gateway 层条件；测试清单不得声称未测试行为已完成；SSE event 仍只表示失效，UI 后续重取。运行 MCP validate/route/Workspace tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
