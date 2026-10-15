---
name: document-first-change
description: 以一个 Environment/Domain 内部设计单元为完整工作单位，先完成并验证正式设计，再实现其完整代码与测试闭环。
---

# document-first-change

规划与构建必须围绕一个完整的 **内部设计单元** 展开。工作单位由一项连贯的 Domain 职责及其正式内部设计决定，不由文件数量决定。

一个内部设计单元通常包括：该设计文档定义的责任与行为、实现它的源码模块、关联 Type、覆盖行为的测试，以及源码认领和必要的 Domain Interface 引用。它们共同构成一个可实施、可验证、可交付的整体；不得为了控制文件数而把同一设计的人为拆成文档卡、实现卡和测试卡。

## 何时使用

- 用户要求改变系统行为、数据形状、内部职责、验收方式或协作流程。
- 执行 Domain Agent 的 `Plan()` / `Build()`。
- 需要将一项内部设计从正式文档完整落实到实现和测试。

## 工作单位与边界

1. 先按 [FileRules 文档格式](../../../_docs/_Backend-ENV/FileRules/document-format.md)确定所属 Environment、Domain 和正式内部设计文档。内部设计文档是本次工作的锚点；相关源码、Type 和测试按该设计的职责一起纳入。
2. 不按文件数设上限。一个设计单元可以涉及多个源码文件、测试文件和关联设计文档，只要它们共同实现同一项内部职责，且验收条件可以整体验证。
3. 若工作需要改变两个彼此独立的内部设计单元，按依赖关系拆成多个设计单元；每个单元都应先闭合自己的文档、实现和测试，再进入依赖单元。不能仅因为文件较多就拆分，也不能把多个不相干职责塞进一单元。
4. 同一 Domain 的私有实现、私有 Type、状态和 helper 只能由该 Domain 内部使用。跨 Domain 只能调用目标 Domain 正式声明的公开 Interface；能 import、已 export 或经 barrel 转出都不构成公开授权。
5. 若单元需要增加或改变公开 Interface，必须同时更新调用方与目标 Domain 的正式契约，并在计划中说明调用方向。若这会改变已确认的职责边界、产品行为或外部协议，先提交证据和有限选项，等待上级判断；不得在实现中自行决定。
6. 每个单元明确列出预期会涉及的源码/测试区域，供执行者定位和审查；这份清单用于范围透明，不是按单个文件拆任务的理由。发现遗漏的同一设计文件时可以补入；触及别的 Domain 私有实现、另一个独立设计或冻结契约时必须停下并上报。

## Plan：先闭合一个内部设计

按一个内部设计单元完成以下规划：

1. **定位责任**：写明 Environment、Domain、内部设计单元名称及唯一责任；确认其公开 Interface 或明确标为 Domain 私有设计。
2. **描述当前事实**：记录现有实现入口、内部协作者、调用者、状态/副作用、已有行为与测试证据。把文档和代码的矛盾列为问题，不以现状替代用户确认的文档规则。
3. **闭合设计内容**：说明输入/输出、核心步骤、错误/诊断、状态生命周期、内部协作、相关 Type、源码认领和可复现验收场景。跨 Domain 依赖须逐条指向目标 Domain 的公开 Interface。
4. **界定变更**：说明本单元需要完成的文档、源码、Type、测试和迁移；明确保持不变的行为与协议。实现所需的信息若分属另一个独立设计，先定义依赖及顺序，不把边界决定留给 Build。
5. **验证正式文档**：修改项目目录中的正式文档后，给本次 Invocation 分配唯一 `iterationId`，将同一 ID 放入 ValidationRequest；仅将该 ID 匹配的 ValidationResult 当作本轮结果。Backend 业务校验 `ok=false` 仍是 ValidationResult（MCP `isError=false`）；JSON-RPC error、缺结果或 ID 不匹配不能伪装成校验结果。
6. 每个 `Plan()` Invocation 只规划一个内部设计单元，只返回一个 Plan。`revise`：保留 Backend diagnostics 和可定位的 Agent 本地 revision/协议 diagnostics 并结束本次 Invocation；匹配的 ValidationResult 即使失败或 revision 不一致也保留，无结果/错配时 `validationResult` 为 null。未闭合的设计不能交给 Build 猜测，下一轮必须是新的 Invocation。`ready`：仅当本轮 ValidationResult 的 `iterationId` 匹配且 `ok=true`、设计闭合、Validate 前后完整 revision 一致时返回；warning-only 成功可保留 warnings。固定本单元通过验证的文档版本和对应 ValidationResult。

一个 Plan 不能合并多个独立内部设计单元。若用户要求多个单元，按依赖顺序分别规划和 Build；前置设计未闭合时不得将后续设计交给 Build。Plan 的 `goal`、`documentChanges` 和 diagnostics 仅记录本轮协作，不是项目事实的权威来源；事实与决定必须写入拥有该内容的正式 Project/Architecture/Environment/Domain/Interface/内部设计/Type/测试文档。

## Build：实现该设计的完整链路

1. 只读取 `status=ready` Plan 中冻结的内部设计文档及其明确依赖，不从聊天记录补入隐藏需求。
2. 按设计完成该单元所需的源码、Type、测试和必要的实现映射更新。允许修改多个文件；以职责一致性和整体可验证性控制范围。
3. 在所属 Domain 内整理私有实现。不得为图方便扩大公开接口、让其他 Domain 调用私有文件，或新建绕过公开 Interface 的依赖。
4. 运行该单元的行为测试和必要的类型/结构检查。验收既要确认功能行为，也要确认实际源码归属与正式内部设计一致。
5. 若实现暴露出文档缺口、新的跨 Domain 依赖、未决兼容义务或协议/诊断/状态行为变化，停止受影响部分，返回证据并要求重新进入 Plan 或逐级上报；不要用代码、注释或测试名悄悄补决定。
6. 完成报告按内部设计单元汇总：责任、实现变化、涉及的文件、行为测试和检查结果、边界检查、遗留问题。文件列表是追溯信息，不是交付单位。

## 文档版本核对

Plan 与 Build 必须按正式 [验证文档版本](../../../_docs/_Agent-ENV/Agent/plan-document-revision.md)执行同一 `sha256-files-v1` 契约，不自行更换算法或把 Git HEAD、时间戳、mtime、iterationId 当作内容身份。

1. Plan 先冻结本次内部设计的完整正式文档输入范围：Project/Architecture 的适用约束、Environment/Domain/内部设计、所属 types、直接依赖的公开契约与规则，以及相关 `_docs/test/` 场景。该清单不包含 Build 将创建或修改的运行时代码/测试代码；不得把尚不存在的实现输出路径放进摘要清单。若本轮要新建正式文档，须先在 Plan 中创建，再纳入 Validate 前清单。范围不完整或边界无法确定时，返回 `revise`。
2. 按冻结范围重新解析实际文件成员。路径相对仓库根，以 `/` 分隔、Unicode NFC 规范化；拒绝绝对路径、未消解 `..`、NUL、反斜杠、规范化后重复项和仓库外路径，并按规范化路径 UTF-8 字节升序排列。使用实际枚举到的仓库路径读取文件，revision 保存其规范化路径。读取每个可证明为仓库内普通文件的原始字节，逐文件计算 SHA-256 小写十六进制摘要；不得先做文本解码、换行转换或空白规范化。缺文件、枚举不完整、读取失败、非普通文件或无法证明路径安全时，版本证明不可用，不得静默删掉该成员。
3. Validate 前保存 `revisionBefore`，按同一 Plan 目标/依赖在 Validate 返回后再次解析完整成员并保存 `revisionAfter`。两边算法、路径成员、排序和逐文件摘要必须完全一致；只遍历旧清单重算摘要不能检测新增或移除成员。ValidationRequest 使用本次 `iterationId`；仅当 ValidationResult 匹配本次 `iterationId` 且 `ok=true`、设计无未解决阻断问题时才可返回 `ready`；warnings 可保留。JSON-RPC error、无结果、结果错配、`ok=false`、成员/摘要变化或任一边无法证明时返回 `revise`，保留可用 Backend diagnostics 与可定位的 Agent 本地 revision/协议诊断；ready Plan 保存该相同 revision 及对应 ValidationResult。后续修订由独立 Plan Invocation 执行。
4. Build 只接受 `status=ready` 且 `DocumentRevision` 完整的 Plan；对应 `ValidationResult` 必须存在、`iterationId` 与 Plan 相同且 `ok=true`。任一门禁失败时返回 `status=replan`，记录可定位原因和零写入证据，不得修改任何文件。写入前按同一冻结目标/依赖重新解析完整清单并复算 revision，比较算法、完整成员集合、排序路径及逐项摘要；任何新增/移除成员、路径/摘要差异或证明不完整都必须在写入前 `replan` 并保持零写入。门禁全部通过后才按冻结 scope 实施；若发现需要范围外正式输入或写入，停止并 `replan`，不得扩展原 Plan。
5. 这是 Agent 协作侧检查，不是文件锁或事务，不保证 Backend Validate 使用原子快照；不改变 MCP 载荷，也不能声称消除了检查间变化后恢复的竞态。不得通过修改 Backend/Gateway 或假设服务端 snapshot revision 来补足证明。

## 适配层与回程（必须在文档里设计）

新增或改动跨 Domain 适配层（例如 `McpServer` 包一层再调 `Compiler`）时，控制脊中的调用和返回以正式设计声明为准，不假设 emit/检测器会补消息。

1. **谁产生 value**：离开 Stage 的判断（如 `ok`）落在哪个 Domain？菱形应对准 value 生产方，而不是传输壳。
2. **要不要同步回程**：若调用方需要返回值才能继续（如 `Compiler.validatePlan() → {{ValidationResult}}`，再 `Mcp.out ValidationResult`），必须在 Interface 体里写明 `Call() → {{Type}}` 与后续使用该 Type 的步骤。图上的 `Compiler-->>McpServer` 只会在文档声明了返回值时出现。
3. **可以没有回程**：若适配只是单向投递、fire-and-forget，或结果由别的 Bridge/Event 送达，就不要伪造 `→ {{Type}}`。
4. **改结构后自己看图**：改完 docs 后打开对应 Stage 控制脊，确认入口 → 适配/调用 → value Domain →（若设计了）返回链 → 对等待方的回程，与文档一致；不一致就改文档，不要改投影去“圆场”。

## 与其他规则的关系

职责细节以 `_docs/_Agent-ENV/Agent/plan-iteration.md` 与 `build-from-plan.md` 为准；文件规范只引用 [Backend FileRules](../../../_docs/_Backend-ENV/FileRules/FileRules.md)。本 Skill 定义工作单位和执行边界，不复制业务规则。若这些文档与本 Skill 对“内部设计单元”的表述不一致，先更新正式规则文档并验证，再继续执行。

## 项目级重构的职责适配

项目级协调以正式 [执行编排](../../../_docs/_Agent-ENV/Agent/refactoring-execution.md)为准：主 Agent负责 Environment/Domain 架构、公开契约、依赖图、单卡范围、跨设计整合、独立验收及交付；每个经授权的 Codex subagent 只负责一份完整内部设计的实现闭环。不能拆散同一设计或合并多个独立设计。只有主 Agent证明依赖满足且路径级认领无重叠后才可并行；共享进度、台账、Environment/Architecture 汇总和公共入口由主 Agent统一修改。执行代理不作跨 Domain 架构决定、不提交或推送，也不能以自述/自跑检查代替主 Agent独立验收。

本轮 Domain 重构的剩余卡已由用户明确授权使用 Codex subagent，并允许依赖安全、范围不重叠的卡并行；不得改派 Cursor 或使用 DSH/DSS。该授权属于当前计划，不能泛化为其他项目的代理授权。

### 派发材料必须包含

不得只交若干路径并让执行者自己发现项目结构。每次派发必须提供以下项目摘要（以正式文档及当前仓库状态为准）：

- 三个 Environment 保持：Backend ENV、UI ENV、Agent ENV；Agent ENV 中 Agent Domain 保留。Backend 提供 App Bridge 与规则/文档/编译服务；UI 是独立 Next/React Environment，只经正式公开 App Bridge 通信，不导入 Backend 源码；Agent Domain/Skill 负责文档驱动 Plan/Build，当前没有 Agent runtime runner。
- Backend Domains 为 Workspace、ProjectDocuments、FileRules、Compiler、DesignReview、Gateway；UI 活动 Domains 为 Layout（唯一组合公开 renderer）、Context（唯一项目快照/Focus/导航）、Documents、Diagram、Annotations、ProjectInspector；Review 源码与活动 Domain 注册已退役，只留迁移记录；Agent 活动 Domain 为 Agent。
- 项目源码是批注事实权威存储，稳定身份是 `annotationKey`；Flow `elementRef` 仅是当前视图跳转引用。源码选择经 App Bridge 写回；UI 跨 Domain 只走正式公开 Interface。不得重新决定用户已确认的架构/协议。

任务包还须给当前分支、基线 HEAD、工作区完整状态和既有差异；一张卡的唯一目标、依赖与准确可写路径；逐个列出完整正式 references 和只读/共享路径；当前代码事实/调用、输入输出/错误、类型/owner/契约、验收场景、可运行的直接命令及禁止事项。路径引用必须是具体完整文件，不能用目录或行范围代替。共享文件/公共入口排除于并行代理写入范围，由主 Agent整合。

遇到用户行为、公开协议、跨 Domain 边界或 owner 决策未闭合，执行代理停止受影响工作并报告证据。工具编辑拒绝本身不是自动接管或整体失败；保留已完成工作，报告原始错误，由主 Agent根据当前工具状态决定下一步，不通过脚本绕过编辑器。

独立复核后由主 Agent按卡更新记录并单独提交/推送。若等待/调用暂时返回，继续观察同一 invocation；只有确认原执行已终止才决定是否重派，以避免重复写入。没有固定 900 秒时限。不要运行项目 UI 全量测试、UI build、FlowWorkbench JSDOM 全套、并发测试或大范围高内存命令；必要的单卡直接测试/检查逐项串行单进程并限时限内存。未运行的验证须明确记为未验证。

Plan/Build 的版本记录与重检以 [验证文档版本](../../../_docs/_Agent-ENV/Agent/plan-document-revision.md)为准。协作执行必须记录实际 case 和验证；当前尚未演练的版本/自动化步骤不得描述为已实现或已通过。保留既有工作区差异，未经授权不提交/推送，不使用 DSH/DSS 或未经用户要求另起子代理。

## 允许的 pending 源码认领

允许在内部设计“实现文件”声明中登记尚不存在的合法目标路径。保留唯一 owner 和路径边界，记录 pending 与现有缺文件诊断；不创建空实现、不删声明来伪造校验通过。规划继续与 Validate 通过是不同结论；当前错误不自动转换为 ready。后续流程按 [执行编排](../../../_docs/_Agent-ENV/Agent/refactoring-execution.md)细化受控实施状态。

## 动态文件变更意图

正式设计的源码变更计划可以表达 create/modify/deprecate/delete/move；动作与执行状态分别记录。主 Agent确定归属/公开边界，单卡执行代理逐条落实当前内部设计的授权操作，回写实际差异和验证，不凭“标记删除/移动”就视为已执行。不再采用或拟弃用不自动等同立即删除。格式与状态以 FileRules/document-format.md 为准。
