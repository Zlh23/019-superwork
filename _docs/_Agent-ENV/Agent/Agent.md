# Domain Agent

## 简介

Agent 把人与 AI 对项目的规划变成正式文档，再依据已经通过检测的文档构建项目。`Plan()` 只执行一次规划迭代；是否继续迭代由它返回的 Plan 状态决定。

## 维护状态

1. 每次规划迭代的用户意图、文档变更、ValidationResult 和新 Plan。

2. 构建阶段的 ready Plan 与 BuildResult；属于协作记录，不是产品运行期共享状态。

## 边界

负责理解意图、设计文档、判断检测结果和按文档实施；不负责解析 controlled-flow，也不替 Backend 判断机械有效性。Agent 通过文件系统修改项目文档、源码、类型、测试与必要映射，通过 MCP 请求 Backend 检测。

## 源码归属

无 `src/` 运行时代码。行为由 `document-first-change` Skill 承担（`Agent/skills/document-first-change/SKILL.md`）；MCP 的实际服务端在 Backend ENV。

## 实现契约

### 目标与不变量

- 文档先于实现：没有通过 Backend Validate 的文档不能进入 Build。
- 一次 `Plan()` Invocation 只规划一个 Environment/Domain 内部设计单元，并且只返回一个 ready/revise Plan；后续修订使用新 Invocation 和新 `iterationId`。
- 检测失败、JSON-RPC 协议错误、结果缺失或 `iterationId` 不匹配时仍返回 `revise` Plan，携带可定位 diagnostics 和可用的本轮 ValidationResult。
- 只有对应本轮 `iterationId` 的 ValidationResult `ok=true`、设计闭合且 Validate 前后完整文档 revision 一致时才返回 `ready`；warning-only 成功可以保留 warnings。
- 成功后 Backend 发布 project invalidation，UI 随后自行请求新的 ProjectSnapshot；Backend 不直接推送快照，Plan 不等待 UI 完成重取或渲染。
- 项目设计必须归入正式 Domain 文档；代码、聊天和临时记录不能替代正式契约。

### 内部模型

Plan 记录本轮目标、文档差异、检测状态和 diagnostics；ValidationRequest 指向刚被修改的项目文档；ValidationResult 是 Backend 对该版本文档的机械判定。

### 执行管线

Plan：为本次调用生成 `iterationId` → 根据正式文档权威来源选定一个内部设计单元并修改 docs → 按 `plan-document-revision` 固定范围并计算 Validate 前 revision → 请求 MCP Validate → 重解析完整范围并计算 Validate 后 revision → 匹配本轮结果并检查设计闭合与 revision。业务校验失败（`ok=false`）、JSON-RPC error/结果缺失、结果错配或 revision 不一致都返回 `revise`；匹配的 `ok=true` 且 warnings-only 可以返回 `ready`。成功后 Backend 发布项目失效通知，UI 收到后重新请求快照。当前没有等待 UI 渲染完成的确认协议。

Build：读取 `ready` Plan 与正式文档 → 修改系统 → 执行文档规定的验证 → 返回 BuildResult。

### 策略与约束

Skill 把用户要求提炼成稳定项目事实，而不是逐句保存对话。Compiler diagnostics 只决定机械上是否通过；Agent 仍负责判断设计是否忠实于用户意图，并核对每项实现是否拥有 Domain、内部设计、Type 与测试归属。

### 重构目标结构与职责

明确 ready 与 warnings、验证文档版本及 Build 门禁/replan；声明文档/源码/类型/测试写入责任；按实际 MCP 通知/重取行为描述交接。

### 内部设计归属

[plan-iteration](plan-iteration.md)、[build-from-plan](build-from-plan.md)；版本约束见 [plan-document-revision](plan-document-revision.md)，执行编排见 [refactoring-execution](refactoring-execution.md)。

### 当前实现与迁移

Agent/skills/document-first-change/SKILL.md；正式 plan-iteration.md、build-from-plan.md 与 _Agent-ENV/types.md；没有自有产品运行时 src。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界、依赖图与跨设计协调；经用户授权的 Codex subagent 一次只实现一份完整内部设计，不扩张到相邻 Domain。依赖满足且文件范围不重叠时可以并行；共享文档由主 Agent统一修改。实现以各内部设计的正式契约为依据，项目级顺序与派发要求见 [正式文档执行编排](refactoring-execution.md)。

### 正式文档与执行代理协作

主 Agent完成架构、公开契约、任务范围、依赖判断、独立验收和交付记录；每个 Codex subagent 完成分配给它的一份内部设计闭环。subagent 不提交、不推送，代理自述不构成独立验收证据。当前 Domain 重构剩余设计卡已获用户授权使用 Codex subagent；后续任务按 [正式文档执行编排](refactoring-execution.md)提供项目结构摘要、完整路径级 references、当前差异、契约和验收限制。Plan 的版本核对由 [验证文档版本](plan-document-revision.md)定义；warnings 可以与 ready 共存，ready 仍须绑定可核对版本。Agent 文件写入范围包括正式文档、源码、类型、测试和必要映射，不局限于文档。Backend 只发布项目失效通知，UI 再请求快照，不直接推送新 ProjectSnapshot。
