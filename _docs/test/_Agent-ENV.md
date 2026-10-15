environment Agent ENV

## 文档驱动重构验证

以下场景分别记录静态文档审查、直接单元/类型检查和真实 Agent/UI 产品运行。文档更新或静态审查不能冒充运行时通过；每项实际执行须记录输入、断言、命令/退出码和结果。Agent Plan/Build runtime runner 当前不存在，相关运行场景保持未验证。

### Agent / plan-iteration

- [ ] **单次调用与业务失败：** 使用 Agent Plan 运行入口，输入一个内部设计单元；检查每次调用只返回一个 Plan，`ValidationRequest.iterationId` 与 `Plan.iterationId` 相同。Backend 返回 `ok=false` 的业务 ValidationResult（MCP `isError=false`）时预期 `status=revise`、保存该结果与 diagnostics、不发布项目刷新通知；下一轮是新的 Invocation。
- [ ] **警告成功与结果错配：** `ok=true` 且含 warning、iterationId 匹配、设计闭合、Validate 前后完整 revision 相同时预期 `ready` 并保留 warning；将结果 ID 改为不匹配，或令 Validate 前后成员/摘要变化时预期 `revise`，无 ready revision。证据须包含 request、result、两份 revision 与 Plan。
- [ ] **协议错误与刷新链：** 让 MCP Validate 返回 JSON-RPC error/无结果，预期 Plan 为 `revise`、无伪造 ValidationResult，diagnostics 可定位协议失败。成功 `ok=true` 时核对 Backend 仅发 project invalidation，UI 收到事件后再请求 ProjectSnapshot；不得把快照描述为 MCP 推送内容。
- [ ] **正式来源与责任闭环：** 以 [plan-iteration](../_Agent-ENV/Agent/plan-iteration.md)、[Agent Domain](../_Agent-ENV/Agent/Agent.md)、[types](../_Agent-ENV/types.md)、[document-first-change Skill](../../Agent/skills/document-first-change/SKILL.md)、[Validate tool](../_Backend-ENV/Gateway/validate-tool.md) 交叉核对字段、状态、协议结果和源码 owner；Project/Agent ENV 仍声明 `Agent ENV`。Plan/聊天记录不能代替拥有事实的正式文档。真实 Plan/Validate runner 与完整 UI re-fetch 旅程尚不可用时，保留未验证，不用静态审查冒充产品场景通过。
- [ ] **后续门禁归属：** ready 之后文档变化的 Build 写入前 revision 检查按 [build-from-plan](../_Agent-ENV/Agent/build-from-plan.md) 验证，不计作 Plan iteration 的运行时通过证据。

### Agent / build-from-plan

- [ ] 以 [build-from-plan](../_Agent-ENV/Agent/build-from-plan.md) 的正式输入与 Agent Build 生产入口验证：消费 ready Plan 与对应文档版本，执行该内部设计的文件变更、验证与交付；发现变化/缺口返回 replan。
- [ ] **Build 输入门禁：** 分别提供非 ready Plan、缺失/不完整 `documentRevision`、缺失/错配 iterationId 的 ValidationResult、`ok=false` ValidationResult。每种情形预期 `status=replan`，记录具体证据且任何文件均未写入。
- [ ] **Build 写入前重检：** 以有效 ready Plan 分别引入文档字节变化、清单成员新增/移除、路径身份差异及无法完整枚举/读取的情况。预期在首次写入前 `status=replan`，证据指出失配成员/摘要或证明缺口，写入数为零；完全匹配时才进入实现，并只按冻结 scope 工作。
- [ ] **执行中范围变化：** 实现前或过程中发现需依赖清单外的正式输入/写入，预期停止并 `status=replan`，不得扩展原 Plan 或产生超出冻结边界的写入。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：伪代码显式表示 ready guard、完整 manifest 重解析、revision mismatch/证明不可用时零写入 replan、范围外操作 replan、实现/验证和交付结果；Domain 主文档覆盖文档、源码、类型、测试；Agent Skill 行为及 Agent ENV 入口一致。当前没有 Agent runtime runner；以下运行场景保持未验证，静态文档核对不构成通过证据。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Agent / plan-document-revision

- [ ] **稳定版本与 Validate 通过：** 对一个有确定依赖集的内部设计记录规范化前清单及逐文件原始字节摘要；Validate 返回本轮 `iterationId`、`ok=true` 且含 warning 后，重解析同一范围。预期 Plan 为 `ready`，保存完全相同的 `sha256-files-v1` revision 与对应 ValidationResult，warning 保留。证据记录两份清单/摘要、ValidationResult 和 Plan 输出。
- [ ] **Validate 期间内容变化：** Validate 过程中修改清单内文件字节，令前后路径集相同而摘要不同，即使 Backend 返回 `ok=true` 也必须 `revise`；诊断指出失配路径，不产生 ready revision。
- [ ] **Validate 期间成员变化：** 分别新增或移除范围内正式文件，令前后路径清单不同。预期 `revise`；仅对旧清单重算摘要、忽略新增/移除项不通过。
- [ ] **版本证明不可用：** 对必需文件注入不可枚举、缺失、不可读取、非普通文件或仓库外解析等情形。预期不静默省略文件、不形成 ready；诊断记录不可证明的成员/原因。通过时提供实际输入和逐项结果。
- [ ] **Build 入门门禁：** 分别传入非 ready Plan、缺 `documentRevision`、缺/不匹配 ValidationResult。预期均返回 `status=replan`，不写文件。
- [ ] **Build 写入前重检：** 对 ready Plan 分别修改某文件字节、新增/移除范围成员、造成证明不可用。预期在任何文件写入前返回 `status=replan`，并提供路径/摘要证据；再以完全匹配 revision 执行成功路径，确认只写入 Plan 冻结范围。
- [ ] **路径与身份边界：** 以不同遍历顺序提供同一文件集，预期排序后身份一致；路径规范化碰撞、越出仓库或不合法路径不得产生有效 revision。文件摘要针对原始字节，换行/空白变化必须改变对应摘要。
- [ ] **契约边界与证据记录：** 检查 Plan/Build 只引用同一个 revision 算法，MCP Validate request/response 未增加 revision 字段；记录实际 case、输入、逐步输出、无写入断言及可复现命令。不得把文档静态审查当作真实工作流通过，也不得声称 Backend 原子快照或覆盖检查间变化后恢复的竞态。当前所有产品工作流场景保持未验证。

### Agent / refactoring-execution

- [ ] **项目结构和派发上下文（静态审查）：** 派发记录包含三个 Environment、活动/退役 Domain、Environment 依赖边界、正式跨 Domain Interface、annotationKey/elementRef 身份规则、当前分支/基线/工作区差异；references 是完整路径级文件，并列任务可写、只读与共享路径、正式契约、验收命令和禁止项。不能要求执行代理自行发现架构。
- [ ] **单卡原子性与并行门禁（流程执行）：** 每个 Codex subagent 只接一份完整内部设计；并行前记录依赖均已验收及每条路径认领无重叠。共享进度/台账/Environment/Architecture/公共入口由主 Agent单独修改；未决用户行为、协议或跨 Domain 边界回交主 Agent。
- [ ] **独立验收和交付（流程执行）：** 主 Agent检查完整 diff、文档、Type、测试、公开边界、owner 和真实命令输出；执行代理自述不作为验收。只有主 Agent验收后才逐卡提交/推送；代理不得 commit/push，卡片不得混合提交。
- [ ] **等待/编辑异常与资源约束（流程执行）：** 暂时返回时继续观察同一 invocation，不重复派发；编辑调用拒绝时保留已有改动并报告原始错误，不以此自动判为整体失败或用脚本绕过。禁止 UI 全量测试、build、完整 FlowWorkbench JSDOM 集合、并发测试及高内存命令；必要直接验证串行、单进程、限时限内存。
- [ ] **项目重构流程记录：** 为每张卡记录执行代理、输入状态、精确改动、主 Agent实际运行的命令/退出码/输出摘要、独立接受结论、提交/推送及后续卡。缺少任何实际证据时标未运行/未验证。

**已有流程观察（不是 Plan/Build runner 证据）：** U-16/U-17 已分别交由 Codex subagent 完成，并由主 Agent独立验收和分卡推送（`24d0abd`、`39ed456`）；U-15 也由 Codex subagent 完成并独立验收。各卡的直接测试/类型/静态检查范围详见执行台账。本记录证明此类项目级委派和主 Agent验收曾发生，不证明 Agent `Plan()` / `Build()` runtime、自动派发器或 UI 真实用户旅程已实现/通过。A-04 本轮规则自身的最终验收由主 Agent在静态复核后记录。

## 动态文件计划场景（尚未实现/运行）

- [ ] 文档保留 action 与 status；标记 delete/move/deprecate 不执行文件系统操作，不改现有 owner。
- [ ] move 完整保留源→目标路径与目标设计；重复条目/路径冲突可定位，完成后实际引用/类型/测试/owner 一致。
- [ ] pending 虚线、动作标签与真实文件/测试状态有明确区别；有真实回合才显示 in-progress。
- [ ] delete 的前置消费者/兼容检查未完成时仍为 pending/blocked，不伪造 completed；执行与独立复核结果回写。
