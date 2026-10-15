# 单次规划迭代

实现 Interface：`Plan() → {{Plan}}`

实现 Skill：`document-first-change`

每个 `Plan()` Invocation 只完成一个内部设计单元的一次可追踪规划迭代，并且只返回一个 Plan。Agent 先修改正式文档，再经 MCP 请求 Backend Validate，并把本轮检测结论写进返回的 Plan；需要修订时，由后续独立 Invocation 开始新一轮，不在本次调用内自动循环。

规划的实施单位是一个 Environment/Domain 内部设计单元。Plan 需锚定正式内部设计，并闭合其责任、行为、Type、源码认领、相关测试和跨 Domain Interface；同一设计的文档、实现和测试不得仅因文件数量被人为拆成不同任务。若用户要求跨越多个独立设计单元，当前 Plan 只规划一个前置单元；依赖顺序通过各自的正式设计和后续独立 Plan 明确，不把多个单元合并为同一 ready Plan。

## 文档修改

Agent 将用户要求归入拥有该事实的 Project、Environment、Domain、Interface、内部设计、Type 或测试文档。文件修改发生在项目目录中；聊天记录或临时记录不能代替正式设计。

正式 Project、Architecture、Environment、Domain、Interface、内部设计、Type 与测试场景是项目决策的权威来源；Plan 的 `goal`、`documentChanges` 和 diagnostics 是本轮协作记录，不能替代或覆盖这些正式文件。每次修改必须完成设计覆盖核对：行为属于哪个 Domain、改变了哪个共同契约或内部机制、是否改变 Type、由哪个可复现场景验收、真实源码由哪份内部设计认领。若无法回答其中任一项，本次 Plan 必须保持 `revise`，不能把未记录决定交给 Build 猜测。

## MCP 检测

修改完成后，Agent 为本次 Invocation 分配唯一 `iterationId`，用它构造 ValidationRequest。Backend 从磁盘重新读取同一项目的 docs，执行公开验证契约规定的流程与文档检查，再返回携带同一 `iterationId` 的 ValidationResult。Validate 的 MCP 公开结果为 `{ iterationId, ok, diagnostics }`；`ok=true` 可以含 warnings。业务校验失败以 `ok=false` 的 ValidationResult 返回，MCP `isError=false`，属于已执行的校验结果；参数、项目装配或执行异常按 Gateway 契约返回 JSON-RPC error，不伪装成 ValidationResult。只有实际收到且 `iterationId` 匹配本轮的 ValidationResult 才能用于 ready 判断。

## 迭代返回

ValidationResult 为 `ok=false`、结果不存在/不匹配、设计未闭合、版本前后不一致或版本证明不可用时，返回 `status=revise` 的 Plan，并保留可定位的 Backend、协议或本地 revision diagnostics。若收到匹配本轮的 ValidationResult，即使 `ok=false` 或 revision 校验失败，也在 Plan 中保存；无结果或错配结果时 `validationResult=null`，版本证明不完整或不一致时 `documentRevision=null`。revise Plan 的 diagnostics 可作为下一次独立 `Plan()` 的输入，本次 Invocation 随即结束。仅当设计闭合、ValidationResult 对应本轮且 `ok=true`、Validate 前后完整 revision 完全一致时，返回 `status=ready`，保存该 revision 与 ValidationResult；warning-only 成功仍为 ready 并保留 warnings。Backend 在 `ok=true` 时发布 project invalidation，UI 收到后自行重新请求 ProjectSnapshot；Backend 不直接推送快照，Plan 也不等待 UI 重取或渲染。循环由多次独立调用构成，而不是同一 Invocation 中无法分辨边界的自循环。

## 伪代码

```pseudo
Plan() → {{Plan}}
  $ 为本次 Invocation 分配唯一 iterationId；读取用户要求、权威正式文档和上次 revise Plan 的 diagnostics : SKILL.md
  $ 仅选定一个 Environment/Domain 内部设计单元；修改该单元对应的正式文档，不把 Plan 记录当作文档事实 : SKILL.md
  $ 按 plan-document-revision 冻结完整范围并计算 revisionBefore；无法完整证明则直接返回 revise Plan : SKILL.md
  Mcp.out {{ValidationRequest}} : SKILL.md
  await {{ValidationResult}} : SKILL.md
    $ JSON-RPC error 或无结果时视为缺少本轮 ValidationResult，保留协议诊断并返回 revise Plan : SKILL.md
  $ 按相同目标与依赖重新解析完整范围并计算 revisionAfter : SKILL.md
  switch ValidationResult、iterationId 与 revisionBefore/revisionAfter : SKILL.md
    case JSON-RPC error、无结果、iterationId 不匹配、ok=false、设计未闭合、revision 不一致或证明不可用 => Plan : SKILL.md
      $ 返回唯一的 status=revise Plan；仅保存匹配本轮的 ValidationResult，保留可定位 diagnostics，不能进入 Build : SKILL.md
      $ return {{Plan}}；结束本次 Invocation : SKILL.md
    case ValidationResult.iterationId 匹配、ok=true、设计闭合且完整 revision 一致 => Plan : SKILL.md
      $ 返回唯一的 status=ready Plan，保存相同 {{DocumentRevision}} 与本轮 ValidationResult；warnings 可保留 : SKILL.md
      $ Backend 发布 project invalidation；UI 随后自行请求 ProjectSnapshot；本调用不等待 UI 重取/渲染 : SKILL.md
      $ return {{Plan}}；结束本次 Invocation : SKILL.md
```

## 重构目标与实现迁移

该设计承担：形成单内部设计的一轮 Plan，更新正式设计、请求 MCP Validate、保存诊断与已验证版本，返回 ready/revise。

### 目标契约

明确 Agent ENV 是保留的正式 Environment；每个 Plan Invocation 对应一个内部设计单元和一个 iterationId，并只返回一个 ready/revise Plan。正式文档保持项目决策权威，Plan 是本轮协作记录。描述 Backend MCP Validate→project invalidation→UI re-fetch 流程；区分 `ok=false` 的业务 ValidationResult 与无 ValidationResult 的 JSON-RPC error；只有匹配本轮 iterationId 的 `ok=true` 才可能 ready，warnings 可保留。按 [plan-document-revision](plan-document-revision.md) 引用唯一 revision 契约并保存 ready 所对应的 ValidationResult；不在本设计重定义算法或 MCP wire。涵盖 Validate 前后文件变化；ready 后的写入前复核归 [build-from-plan](build-from-plan.md)。Agent 文档仅依赖 MCP public contract，不点名 Compiler 私有函数。

### 审查基线与实现差距

正文误说 Backend 把新 ProjectSnapshot 直接发送 UI；真实 MCP validate 返回 `{iterationId, ok, diagnostics}`，成功后 SSE 只发 `{project}`，UI 收到后再请求 snapshot。Agent Plan type 说通过态 diagnostics 必须为空，但 Backend `ok=true` 可带 warning 且测试已有该场景；Plan 当前没有 document revision/snapshot id。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[project-workflows](../../_Backend-ENV/Workspace/project-workflows.md)/[semantic-validation](../../_Backend-ENV/Compiler/semantic-validation.md)/[validate-tool](../../_Backend-ENV/Gateway/validate-tool.md) 的 ValidationOutcome 和诊断约定；[plan-document-revision](plan-document-revision.md) 明确文档 revision 的计算/权威来源。Agent ENV 保留不再作为待决事项。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

Plan type、伪代码、Agent Domain 主文档和 MCP public contract 对单内部设计/单 Invocation、iterationId 匹配、业务失败与协议错误、warning-only success、revision 及 invalidation→UI re-fetch 一致；Project/Agent ENV 仍保留 `declare environment Agent ENV`。实际 Plan/Validate 工作流由 Agent runtime runner 执行并留存 request/result/Plan 与 revision 证据后才可标为通过；本设计的静态文档一致性检查不能代替真实流程验证。ready 后文档变化的 Build 写入前门禁由 A-02 验收。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 版本与通过态

Plan 使用 [验证文档版本](plan-document-revision.md)定义的唯一 `sha256-files-v1` 记录 {{DocumentRevision}}；该设计只负责一次 Invocation 的单设计单元规划与 ready/revise 决定，不复制版本算法。Plan 的 `iterationId` 与本轮 ValidationRequest/ValidationResult 必须相同；JSON-RPC error、缺少结果、错配结果、`ok=false` 或前后 revision 不一致均只能返回 revise。ready 可以保留 warnings，但必须无阻断问题、文档完整且 Validate 前后的完整文件清单及摘要逐项一致；MCP `ok=true` 不能证明目标实现或未演练行为完成。Backend 成功只发布 project invalidation，UI 随后重新请求 ProjectSnapshot。文档变化或新 Domain 决定使旧 Plan 不能继续作为有效 Build 输入，写入前门禁见 A-02。
