environment Agent ENV

## 文档驱动重构验证（尚未运行）

以下是目标契约场景，不能将文档更新或静态审查标为通过。实现单元须补充实际输入、断言与命令，并按类型/接口/源码归属和真实用户旅程分别记录结果。

### Agent / plan-iteration

- [ ] 以 [plan-iteration](../_Agent-ENV/Agent/plan-iteration.md) 的正式输入与当前生产入口验证：形成单内部设计的一轮 Plan，更新正式设计、请求 MCP Validate、保存诊断与已验证版本，返回 ready/revise。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：Plan type、例子、伪代码、Agent Domain 主文档和实际 MCP response 对 warning-only success 及 revision 一致；用户修改文档后 ready Plan 失效的路径可演练；Project/Agent ENV 仍保留 `declare environment Agent ENV`。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Agent / build-from-plan

- [ ] 以 [build-from-plan](../_Agent-ENV/Agent/build-from-plan.md) 的正式输入与当前生产入口验证：消费 ready Plan 与对应文档版本，执行该内部设计的文件变更、验证与交付；发现变化/缺口返回 replan。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：伪代码显式表示 ready guard、revision mismatch、replan、实现/验证和交付结果；Domain 主文档覆盖文档、源码、类型、测试；Agent Skill 行为及 Agent ENV 入口一致。按多个 Plan 状态与 revision 组合走查完整情景，并通过 Project/Domain 文档验证。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Agent / plan-document-revision

- [ ] 以 [plan-document-revision](../_Agent-ENV/Agent/plan-document-revision.md) 的正式输入与当前生产入口验证：作为可选独立协作能力，定义验证文档版本身份、前后变更检测与 Build 前重检。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：同版本、验证期间修改、验证后修改、非 ready 与重检失败分别有明确结果；仅加字段不算完成。正式文档、Skill、类型和可演练证据闭合，新建与否独立记录。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Agent / refactoring-execution

- [ ] 主 Agent从正式 Domain 契约确定一个内部设计，Cursor 一次只执行该设计；域外问题返回主 Agent。
- [ ] 外层等待返回后继续原 case，不重复派发；正常等待为 900 秒。
- [ ] 主 Agent独立复核增量 diff、类型/测试和 owner；Cursor 自述不等于接受。
- [ ] 验证旧工作区差异受保护，未授权不提交/推送，不使用 DSH/DSS 或另起其他子代理。

## 动态文件计划场景（尚未实现/运行）

- [ ] 文档保留 action 与 status；标记 delete/move/deprecate 不执行文件系统操作，不改现有 owner。
- [ ] move 完整保留源→目标路径与目标设计；重复条目/路径冲突可定位，完成后实际引用/类型/测试/owner 一致。
- [ ] pending 虚线、动作标签与真实文件/测试状态有明确区别；有真实回合才显示 in-progress。
- [ ] delete 的前置消费者/兼容检查未完成时仍为 pending/blocked，不伪造 completed；执行与独立复核结果回写。
