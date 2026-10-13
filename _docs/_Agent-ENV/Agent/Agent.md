# Domain Agent

## 简介

Agent 把人与 AI 对项目的规划变成正式文档，再依据已经通过检测的文档构建项目。`Plan()` 只执行一次规划迭代；是否继续迭代由它返回的 Plan 状态决定。

## 维护状态

1. 每次规划迭代的用户意图、文档变更、ValidationResult 和新 Plan。

2. 构建阶段的 ready Plan 与 BuildResult；属于协作记录，不是产品运行期共享状态。

## 边界

负责理解意图、设计文档、判断检测结果和按文档实施；不负责解析 controlled-flow，也不替 Backend 判断机械有效性。Agent 通过文件系统修改项目文档，通过 MCP 请求 Backend 检测。

## 源码归属

无 `src/` 运行时代码。行为由 `document-first-change` Skill 承担（`Agent/skills/document-first-change/SKILL.md`）；MCP 的实际服务端在 Backend ENV。

## 实现契约

### 目标与不变量

- 文档先于实现：没有通过 Backend Validate 的文档不能进入 Build。
- 一次 `Plan()` 是一次有返回值的迭代，不在同一 Invocation 中伪造无限循环。
- 检测失败也必须返回 Plan，其中包含 diagnostics 和下一轮修订依据。
- 检测通过后，Backend 同步把新的 ProjectSnapshot 发给 UI，Agent 返回可构建的 Plan。
- 项目设计必须归入正式 Domain 文档；代码、聊天和临时记录不能替代正式契约。

### 内部模型

Plan 记录本轮目标、文档差异、检测状态和 diagnostics；ValidationRequest 指向刚被修改的项目文档；ValidationResult 是 Backend 对该版本文档的机械判定。

### 执行管线

Plan：理解要求 → 修改 docs → Validate → 有错误则立刻返回 revise；通过则返回 ready；Backend发布刷新通知，UI重新请求最新文档。当前没有等待UI渲染完成的确认协议。

Build：读取 `ready` Plan 与正式文档 → 修改系统 → 执行文档规定的验证 → 返回 BuildResult。

### 策略与约束

Skill 把用户要求提炼成稳定项目事实，而不是逐句保存对话。Compiler diagnostics 只决定机械上是否通过；Agent 仍负责判断设计是否忠实于用户意图，并核对每项实现是否拥有 Domain、内部设计、Type 与测试归属。
