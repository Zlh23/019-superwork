# 单次规划迭代

实现 Interface：`Plan() → {{Plan}}`

实现 Skill：`document-first-change`

一次 Plan 调用只完成一次可追踪的规划迭代：Agent 先修改正式文档，再经 MCP 请求 Backend Validate，并把检测结论写进返回的 Plan。

规划的实施单位是一个 Environment/Domain 内部设计单元。Plan 需锚定正式内部设计，并闭合其责任、行为、Type、源码认领、相关测试和跨 Domain Interface；同一设计的文档、实现和测试不得仅因文件数量被人为拆成不同任务。多个独立设计单元须明确依赖顺序。

## 文档修改

Agent 将用户要求归入拥有该事实的 Project、Environment、Domain、Interface、内部设计、Type 或测试文档。文件修改发生在项目目录中；聊天记录或临时记录不能代替正式设计。

每次修改必须完成设计覆盖核对：行为属于哪个 Domain、改变了哪个共同契约或内部机制、是否改变
Type、由哪个可复现场景验收、真实源码由哪份内部设计认领。若无法回答其中任一项，本次 Plan
必须保持 `revise`，不能把未记录决定交给 Build 猜测。

## MCP 检测

修改完成后，Agent 发送 ValidationRequest。Backend 从磁盘重新读取同一项目的 docs，执行公开验证契约规定的流程与文档检查，再返回 ValidationResult。

## 迭代返回

未通过时返回 `status=revise` 的 Plan，diagnostics 是下一次 `Plan()` 调用的输入；本次 Invocation 到此结束。通过时返回 `status=ready` 的 Plan，Backend 发布项目失效通知，UI 随后重新请求 ProjectSnapshot。循环因此由多次独立调用构成，而不是一个无法分辨边界的自循环。

## 伪代码

```pseudo
Plan() → {{Plan}}
  $ 读取用户要求、当前项目文档和上一次 Plan 的 diagnostics : SKILL.md
  $ 修改项目目录中的正式文档文件 : SKILL.md
  $ 按 plan-document-revision 冻结范围并计算 revisionBefore；不能完整证明时返回 revise : SKILL.md
  Mcp.cross({{ValidationRequest}}).await({{ValidationResult}}) : SKILL.md
  $ 按同一目标与依赖重新解析范围并计算 revisionAfter : SKILL.md
  switch ValidationResult 与 revisionBefore/revisionAfter : SKILL.md
    case 本轮 ValidationResult.ok=false、结果不匹配、版本变化或证明不可用 => Plan : SKILL.md
      $ 生成 status=revise 的 Plan，保留 Backend diagnostics 与可定位的 revision 诊断 : SKILL.md
      $ return {{Plan}} : SKILL.md
    case ValidationResult 对应本轮且 ok=true、无阻断问题、完整清单和摘要逐项一致 => Plan : SKILL.md
      $ 生成 status=ready 的 Plan，保存 {{DocumentRevision}} 与对应 ValidationResult；warnings 可保留 : SKILL.md
      $ Backend已发布项目刷新通知；当前实现不等待UI重新请求及渲染完成，ready表示文档验证通过 : SKILL.md
      $ return {{Plan}} : SKILL.md
```

## 重构目标与实现迁移

该设计承担：形成单内部设计的一轮 Plan，更新正式设计、请求 MCP Validate、保存诊断与已验证版本，返回 ready/revise。

### 目标契约

明确 Agent ENV 是保留的正式 Environment；描述准确的 Backend MCP Validate→project invalidation→UI re-fetch 流程。定义 Plan status/diagnostics 与 warning-only success 的关系；按 [plan-document-revision](plan-document-revision.md) 已确认来源引入 revision/fingerprint 字段或引用，并绑定 ready 所对应的 ValidationResult；仅加字段不算闭环，须涵盖验证期间文件变化与验证后 Build 前变化；Agent 文档仅依赖 MCP public contract，不点名 Compiler 私有函数。

### 审查基线与实现差距

正文误说 Backend 把新 ProjectSnapshot 直接发送 UI；真实 MCP validate 返回 `{iterationId, ok, diagnostics}`，成功后 SSE 只发 `{project}`，UI 收到后再请求 snapshot。Agent Plan type 说通过态 diagnostics 必须为空，但 Backend `ok=true` 可带 warning 且测试已有该场景；Plan 当前没有 document revision/snapshot id。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[project-workflows](../../_Backend-ENV/Workspace/project-workflows.md)/[semantic-validation](../../_Backend-ENV/Compiler/semantic-validation.md)/[validate-tool](../../_Backend-ENV/Gateway/validate-tool.md) 的 ValidationOutcome 和诊断约定；[plan-document-revision](plan-document-revision.md) 明确文档 revision 的计算/权威来源。Agent ENV 保留不再作为待决事项。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

Plan type、例子、伪代码、Agent Domain 主文档和实际 MCP response 对 warning-only success 及 revision 一致；用户修改文档后 ready Plan 失效的路径可演练；Project/Agent ENV 仍保留 `declare environment Agent ENV`。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 版本与通过态

Plan 使用 [验证文档版本](plan-document-revision.md)定义的唯一 `sha256-files-v1` 记录 {{DocumentRevision}}；该设计只负责本次调用与 ready/revise 决定，不复制版本算法。ready 可以保留 warnings，但必须无阻断错误、文档完整且 Validate 前后的完整文件清单及摘要逐项一致；MCP ok=true 不能证明目标实现或未演练行为完成。文档变化或新 Domain 决定使旧 Plan 失效。
