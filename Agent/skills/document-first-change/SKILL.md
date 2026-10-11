---
name: document-first-change
description: 先改正式文档并经 Backend Validate，再进入 Build；用于 Agent Plan/Build 迭代。
---

# document-first-change

Agent 规划与构建时必须文档先行：没有通过 Backend Validate 的文档变更不得进入 Build。

## 何时使用

- 用户要求改变系统行为、数据形状、布局、验收或协作流程。
- 执行 Domain Agent 的 `Plan()` / `Build()`。
- 需要把聊天意图落成可检测的正式设计。

## 工作约定

1. 按 [FileRules 文档格式](../../../_docs/_Backend-ENV/FileRules/document-format.md)确定正式设计归属。
2. 每次修改完成设计覆盖核对：行为归属 Domain、共同契约或内部机制、Type、验收场景、源码认领；任一项答不上则 Plan 保持 `revise`。
3. 修改磁盘上的正式文档后，经 MCP 发送 ValidationRequest；以 ValidationResult 写入返回的 Plan。
4. `revise`：保留 diagnostics，结束本次 Invocation。`ready`：固定已通过文档版本，再允许 Build。
5. Build 只读取 `ready` Plan 与对应正式文档，不从聊天记录补充隐藏需求。
6. 文件规则只引用 [Backend FileRules](../../../_docs/_Backend-ENV/FileRules/FileRules.md)，不在 Skill 中维护副本。

## 适配层与回程（必须在文档里设计）

新增或改动跨 Domain 适配层（例如 `McpServer` 包一层再调 `Compiler`）时，**不要假设 emit/检测器会替你补消息**。控制脊上出现什么，以你写进 Domain controlled-flow 的 Call / 返回值为准。

设计时逐项想清楚并写进正式文档：

1. **谁产生 value**：离开 Stage 的判断（如 `ok`）落在哪个 Domain？菱形应对准 value 生产方，而不是传输壳。
2. **要不要同步回程**：若调用方需要返回值才能继续（如 `Compiler.validatePlan() → {{ValidationResult}}`，再 `Mcp.out ValidationResult`），必须在 Interface 体里写明 `Call() → {{Type}}` 与后续使用该 Type 的步骤。  
   图上的 `Compiler-->>McpServer` 只会在文档声明了返回值时出现。
3. **可以没有回程**：若适配只是单向投递、fire-and-forget，或结果由别的 Bridge/Event 送达，就不要伪造 `→ {{Type}}`。没有返回值声明时，投影不应发明回程箭头。
4. **改结构后自己看图**：改完 docs 后打开对应 Stage 控制脊，确认入口 → 适配/调用 → value Domain →（若设计了）返回链 → 对等待方的回程，与文档一致；不一致就改文档，不要改投影去“圆场”。

## 与文档的关系

职责细节以 `_docs/_Agent-ENV/Agent/plan-iteration.md` 与 `build-from-plan.md` 为准；本 Skill 是可执行载体，不另立第二套业务规则。适配/回程的取舍属于设计，不属于 Compiler 包装逻辑。
