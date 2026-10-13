# Backend ENV Refactor · Domain 内部设计单元执行计划

更新日期：2026-10-14。本文把 Backend ENV 重构路线改为按 **Environment/Domain 的一个内部设计单元**组织 Cursor Agent 工作。阶段 0–5 是主 Agent 的事实收集、行为审计和接口设计，不直接作为 Cursor 的实施任务。阶段 6–11 的执行任务以各 Domain 正式内部设计为锚点，将该设计对应的文档、实现、Type、测试和源码认领作为一个完整交付单元。

## 执行原则

### 工作单位

- 一个任务交付一个边界清楚的 Domain 内部设计单元，例如 `FileRules/documentation-contract.md` 所定义的文档规则输入与校验职责，或 `DesignReview/annotation-session.md` 所定义的批注集合生命周期。
- 任务包含落实该设计所需的相关正式文档、源码模块、Type、行为测试和必要的直接调用点。不要把同一设计拆成“先文档、再代码、最后测试”三张卡，也不要因为涉及文件多就机械拆分。
- 文件清单用于说明预期触及范围、审查来源和保护无关改动；它不是任务大小上限。若实现过程中发现同一设计下还需改动其他相关文件，可以在同一任务内补齐并说明。若要改另一个独立设计单元，则停下并报告依赖及拆分建议。
- 任务可以跨越一个公开 Interface 的声明方和调用方，以完成同一用例设计；必须事先冻结双方公开契约。不能跨 Domain 触碰对方的私有实现。多个独立 Domain 设计按依赖顺序分别交付。
- 大型 Domain 的拆分按正式内部设计的责任划分。例如 Compiler 后续按 `syntax-resolution`、`semantic-validation`、`call-structure`、`flow-projection` 等设计单元分别整理；不按大文件、函数个数或行数拆卡。

### 责任与保护

- 主 Agent 负责重新核查 Git 状态和完整 diff、代码/文档研究、确定责任边界与接口、准备行为基线、撰写完整任务、独立审查 Cursor diff、运行集成验证、决定提交/推送并逐级上报。
- Cursor Agent 负责实现当前已闭合的单元，必要时补充同一设计范围内的 Type、源码和测试，并报告事实。不得自行决定产品功能是否退役、改公开接口、改变跨 Domain 职责、改协议或跳过冻结行为。
- 同一 Domain 的私有实现、私有 Type、Store、parser 与 helper 只允许该 Domain 内使用。跨 Domain 调用只能从目标 Domain 文档明确声明的公开 Interface 进入。导出、barrel、路径可达不构成公开授权。
- 外部协议和已确认行为保持不变：不得自行修改 App Bridge/OpenAPI 路由、字段、必填性、可空性、枚举、状态码或 SSE 语义；不得改变 MCP 工具名、schema、错误包装和副作用；不得改变 Compiler 语法、诊断、IR/身份/顺序或批注生命周期。
- 不得 reset、stash、覆盖、清理或混入无关工作区改动。Cursor 不提交、不推送。主 Agent 只有在整个设计单元通过独立验收后，才按用户已给出的授权提交并推送该单元；GitHub 结果需回报。

### 每个设计单元的派发包

派发前由主 Agent 整理一份完整包，包含：

1. 稳定任务 ID、Environment/Domain、锚定的正式内部设计及唯一目标。
2. 当前事实与根因证据：实际入口/调用者、状态与副作用、源码认领、已存在测试和基线结果。
3. 已冻结的设计输入/输出、内部步骤、相关 Type、允许的公开 Interface 与不允许跨越的私有边界。
4. 本单元涉及的文档、实现和测试区域。允许清单表达预期范围；它不限制同一设计内为了闭环所需的文件数量。
5. 必须保持的产品行为/外部契约，以及要验证的正例、边界例、负例和实际入口。
6. 聚焦命令与主 Agent 集成验收命令。验证结果须报告退出码和实际摘要。
7. 停止条件：发现需上级判断的兼容义务、公开 Interface/职责变化、规则或诊断改变、协议改变、跨 Domain 私有调用，或其他设计单元的依赖。

可从以下 Prompt 框架生成执行请求，围绕设计责任表达，不用“只改 N 个文件”限制工作：

```text
Workspace: /home/zlh/projects/010-my-ai-workspace
Work unit: <Environment / Domain / internal design name>
Design source: <formal design document and any frozen public interface contract>
Goal: <one coherent responsibility and expected behavior>
Facts and invariants: <observed code path, behavior baseline, boundary rules>
Implement: complete this design unit, including its related source, types, tests, and ownership mappings.
Scope: <expected affected areas; add same-unit files if needed and report them>
Do not: change another independent design, cross a Domain-private boundary, alter frozen behavior/protocol, or commit/push.
Verify: <focused behavior tests and any specified static/type checks>
Return: design responsibility implemented, changed files with reasons, behavior impact, commands/results, boundary result, unresolved questions, and any work outside this unit discovered.
```

## 当前状态与执行顺序

- **BND-01 项目目录目录接口：已完成并验收。**Gateway 只消费 Workspace 的 `listProjects()` / `ProjectCatalog`，不读取 Workspace 私有目录常量。
- **BND-02 FileRules 公开门面：已完成并验收。**Workspace 经 `FileRules/public.cjs` 调用明确的公开规则操作。
- **BND-03-PD ProjectDocuments 文档投影设计单元：已完成并验收。**`ProjectDocuments/document-projection.md` 对应的 `documentFacts` 已由 ProjectDocuments 输出，提交 `46d6c62` 已推送。测试证明原始 Environment 声明与合并 UI 投影分开。
- **BND-03-FR FileRules 文档契约设计单元：待完整实施与验收。**锚点为 `FileRules/documentation-contract.md`。工作区里已有一份未提交的文档候选改动；必须保留并纳入本单元完整审查，不能单独视为已验收成果。该单元包含契约、FileRules 实现、相关测试与同请求输入路径。
- **BND-04 批注用例：后续按三个内部设计单元完成。**依次为 DesignReview 批注集合设计、Workspace 项目工作流设计、Gateway 协议适配设计。外部协议映射保持不变。
- **BND-06 Workspace facade 名称收敛：并入 Workspace `project-workflows` 设计单元**，与 BND-04 Workspace 批注编排一起按该设计完整验收，避免重复修改同一个工作流边界。
- **BND-07 Domain 边界门禁：主 Agent先完成允许路径/符号清单与检查设计，再整体实施扫描器及其反例测试。**不得让 Cursor 从当前代码推导并放宽规则。
- **DEP-01/02、COMP-01、DEP-03、TEST-01：先完成相应证据/使用者审计。**有产品或仓外兼容不确定性时先上报；没有批准的退役决定时不生成删除任务。
- **Compiler 与 ProjectDocuments 结构拆分：按各自已有内部设计单元映射函数职责和测试后依次实施**；阶段 6/7 的大阶段不直接派发。

推荐依赖顺序：

```text
BND-03-FR FileRules 文档契约
  → BND-04-DR DesignReview 批注集合
  → BND-04-WS Workspace 项目工作流（含 BND-06）
  → BND-04-GW Gateway 协议适配
  → BND-07 Domain 边界门禁
  → 有证据且无未决决策的重复/退役单元
  → Compiler / ProjectDocuments 内部设计单元迁移
  → 阶段 11 独立交付审查
```

如果实际依赖图要求不同顺序，主 Agent先更新依赖与证据，不让 Cursor 自己改计划。

## 设计单元一：BND-03-FR · FileRules 文档规则输入与执行

**锚点：**`_docs/_Backend-ENV/FileRules/documentation-contract.md`，并与 `FileRules.md`、`types.md` 及 ProjectDocuments 的 `ProjectDocumentModel` 对照。

**责任：**FileRules 基于 Workspace 提供的完整 ProjectDocumentModel、`documentFacts`、同次请求文件快照及归属上下文执行既有文档/源码规则。FileRules 不回调 ProjectDocuments、不导入其 parser；Workspace 承担 `readProject()` 与 `compileFlow()` 的组合编排。

**设计与实现要求：**

1. 文档准确说明 `environment.parts.domains` 是合并后的 UI 阅读投影，不能替代原始 Environment 声明；`documentFacts.environmentDeclarations` 用于原始结构检查，`designPseudoInterfaces` 与已有阅读/实现元数据用于内部设计检查。
2. `documentFacts` 仅是 Backend 内部模型，不得进入 Workspace `ProjectSnapshot.environments`、App Bridge payload 或 FlowIR。
3. 保持 FileRules 对文件系统检查、源码 ownership、规则判断与诊断组合的现有所有权。Workspace 提供输入与上下文，不替 FileRules 执行其规则。
4. 替换来自 ProjectDocuments 私有解析 helper 的读取路径。原始 Environment 结构与内部伪代码 Interface 签名从 `documentFacts` 读取；文档简介从 `document.reading.intro` 读取。`document.markdown` 只用于维持既有“缺少非空伪代码围栏”与“伪代码没有认领 Interface 体”的诊断区别，不得从中重新解析 Interface 签名，也不得导入 ProjectDocuments 私有 parser。
5. 不增加或改变 ProjectDocuments 的 `documentFacts` 数据契约，不做 fallback parser；缺失的必需 facts 不得导致规则静默跳过。遇到当前已加载模型无法提供必需信息时，先停下并上报，不能猜测新的输入/错误策略。
6. 完整纳入现有工作区对 `documentation-contract.md` 的未提交修改；根据实现和行为证据修正文案，但不得覆盖或丢弃该 diff。

**保持不变：**规则覆盖、`ok/errors/warnings`、诊断分类和文字、源码认领语义、App Bridge/MCP 响应、UI 投影字段。

**单元验收：**

- FileRules 文档、ProjectDocuments 类型和实际输入字段一致；行为与对应规则文档一致。
- 正向、负向、文件缺失、原始 Environment 与合并投影差异等既有场景的结果保持。
- FileRules 生产源码不再依赖 ProjectDocuments 私有 parser/helper；Workspace 通过正式 FileRules Interface 调用。
- Backend focused documentation validation tests、typecheck、全量 tests 与跨域依赖搜索通过；由主 Agent独立确认。

## 设计单元二：BND-04-DR · DesignReview 批注集合

**锚点：**`_docs/_Backend-ENV/DesignReview/annotation-session.md`、`DesignReview.md` 和 `types.md`。

**责任：**DesignReview 独占 AnnotationSet 的领域状态、规范化、目标验证与原子替换；Gateway/Workspace 不直接接触 Store 或私有 validator。

**完整范围：**把已确认的 `readAnnotations()`、`selectAnnotation()`、`submitAnnotationSet(snapshot, request)`、`clearAnnotations()`、`readAnnotationSelections()` 契约与 DesignReview facade、实现协作关系和行为测试一并闭合。按该内部设计定义的生命周期保持“先完整验证目标，再原子替换；失败时旧集合保留”。若需要在同一单元内调整目标验证器或 Store 模块，属于本 Domain 私有实现整理。

**跨 Domain 边界：**DesignReview 如需投影 Compiler 数据，只调用 Compiler 文档明确公开的 `project()`；不得访问 Compiler internals。不得调用 Gateway 或 Workspace 私有实现。Gateway 直接发起的单 Domain read/select/clear 由 Gateway 后续适配；Workspace 提交由下一个单元编排。

**保持不变与验收：**批注字段、进程内生命周期、target 语义、选择/取消语义、MCP receipt 映射和 App Bridge 视图保持；全量批注行为测试、Compiler 投影交互、typecheck 与生产跨域检查通过。App Bridge/MCP 合同测试由主 Agent复验。

## 设计单元三：BND-04-WS / BND-06 · Workspace 项目工作流

**锚点：**`_docs/_Backend-ENV/Workspace/project-workflows.md` 与 `Workspace.md`。

**责任：**Workspace 持有跨多个 Backend Domain 的用例编排。Gateway 只适配协议；单 Domain 内部细节不得穿越其公开 Interface。

**完整范围：**

1. 将当前实现名 `projectRequest()` 收敛到文档公开操作 `projectFlow(input)`，由 Workspace facade 提供，Gateway 项目适配器通过该 facade 调用。
2. 增加文档已确认的 `annotateWorkspace(input)`：Workspace 按当前项目流程加载/编译项目，调用 DesignReview 的 `submitAnnotationSet()`，返回领域结果，不包含 MCP/JSON-RPC framing。
3. 关联 `compileProject.ts`、Workspace facade/路由调用、批注工作流相关测试和类型按 `project-workflows` 设计整体调整。测试覆盖两种现有 flow projection 分支、加载失败、整组提交成功/失败及现有错误状态。

**保持不变：**Control Flow/StageMap 分支、现有 HTTP/MCP 请求与响应、错误映射、编译行为及批注原子性。Gateway 后续只传递当前协议已有数据。

**单元验收：**Workspace 所有跨 Domain 调用都走文档公开 Interface；没有 Gateway → Workspace 私有模块或 Workspace → DesignReview Store 的跨域导入；Workspace behavior tests、Gateway 集成测试、Backend typecheck/full tests 与接口名搜索通过。

## 设计单元四：BND-04-GW · Gateway 协议适配与批注传输归属

**锚点：**`_docs/_Backend-ENV/Gateway/Gateway.md`、`annotation-tool.md`、`clear-annotation-tool.md`、`read-annotation-selections.md`、`app-bridge.md` 及相关 JSON-RPC surface 文档。

**责任：**Gateway 拥有 HTTP handlers、MCP tool adapters、路由注册、协议验证/错误映射和外部收据构造；它通过公开 Domain Interface 调用用例，不藏业务规则。

**完整范围：**批注 HTTP handler 移入 Gateway；MCP submit adapter 委托 Workspace `annotateWorkspace()`；MCP clear/read-selection 与 HTTP read/select adapter 调用 DesignReview 的对应公开操作；Server 注册和所有相关协议/集成测试随同设计一起更新。必要的删除/移动旧 Handler 只在所有新调用者与行为测试闭合后进行。

**保持不变：**App Bridge OpenAPI 不改；HTTP 路由、DTO、状态码、错误形状、选择切换语义不改；MCP 工具名、schema、receipt、错误和副作用不改；SSE 语义不改。

**单元验收：**Gateway 生产代码无 DesignReview Store/validator/private route imports；每个 adapter 只调用相应公开入口；真实 HTTP Server 与 MCP 测试通过；OpenAPI contract tests、Backend typecheck 和全量测试通过；Gateway 文档与实际 route 注册一致。

## 设计单元五：BND-07 · Domain 边界门禁

**设计准备由主 Agent负责：**从 Phase 5 目标接口及每个 Domain 的正式 Interface 文档建立 Domain 路径归属、公开 facade 和符号 allowlist、shared allowlist、测试排除规则、别名/TS/CJS/re-export 解析规则。规则不清时不实现自动放行。

**锚点：**`phase-5-target-domain-interfaces.md` 中的允许依赖图和本执行计划的边界原则；实现位置为 `Backend ENV/test/lib/architecture/`。

**完整范围：**扫描器、解析/符号规则、反例夹具和实际生产源码扫描在一个门禁单元中闭环。验证路径解析、named/namespace/CJS/re-export 符号解析、跨 Domain 私有导入拒绝、facade allowlist、shared allowlist、未解析的本地路径/动态边报告以及真实源码结果。不得拆成多个只会识别路径但还不能强制策略的独立卡。

**单元验收：**合法公开入口通过；私有深层路径、未许可符号和 shared 调用失败；扫描器遇到无法解析的本地边时明确报告；测试确实扫描 `Backend ENV/src`。Backend full tests、typecheck 和主 Agent人工复核 allowlist 后才能接受。

## 后续单元：弃用、重复与内部模块整理

### DEP-01/DEP-02 ProjectDocuments 文档投影单元

锚点为 `ProjectDocuments/document-projection.md` 与相关 `source-assembly.md`。主 Agent先完成 Backend/UI 对应能力与真实消费者审计、UI 行为测试归属及镜像等价证据。若证据闭合且无兼容问题，再把确认为无 Backend 消费者的镜像实现/专属测试、文档认领修正和唯一实际所有者的测试纳入该设计单元。不能按四个源文件分别发删除任务，也不能因路径搜索无结果即删除。若发现用户可见行为差异或仓外消费者，暂停并上报有限选项。

### COMP-01 Compiler 入口/兼容路径

继续保持 OPEN。主 Agent先建立兼容入口与服务编译入口的输入、诊断、输出、消费者和测试差异矩阵，确认仓外使用约束。若路径确为同一 Compiler 内部设计，可按 `compiler-entry.md` 闭合一个设计单元并迁移/归一；未证明可删前保留兼容出口。

### DEP-03 StageMap legacy identity

继续保持 OPEN。主 Agent追踪真实 IR 来源、UI identity 消费、生成样例和历史测试；没有证据前不删除 fallback、不改变标识语义。确认处理方案后按对应 `flow-projection.md`/类型设计单元完整实现和验收。

### TEST-01 UI 测试与 Backend 源码耦合

先由主 Agent固定每项测试真正要验证的用户行为和本地 fixture。若测试属于 UI 行为，将 UI parser 与其测试一起归入 UI 自己的设计/实现单元，移除 Backend 源码依赖；Backend compiler/parser 行为测试仍归 Backend 的 Compiler 设计单元。不得把迁移简化成逐文件复制。

### Compiler / ProjectDocuments 大型实现整理

每个实施任务都先由主 Agent对照正式内部设计，完成符号/职责/调用者/状态/测试映射。Compiler 初始候选锚点为 `syntax-resolution.md`、`semantic-validation.md`、`call-structure.md`、`flow-projection.md`、`compile-pipeline.md`、`compiler-entry.md` 与 `types.md`；ProjectDocuments 锚点为 `source-assembly.md`、`document-projection.md`。先确认职责是否真的落在这些设计内，再选一个设计单元实施。

一个设计单元可以移动或拆分多个大文件中的同一职责簇，并更新该职责的全部直接调用点和行为测试。不得把整文件改写、算法改造、TS/CJS 转换和其他设计责任混在一起。测试必须证明语法、诊断、IR/身份、顺序、投影或文档投影按该设计维持。文档无法认领的代码应先回到 Plan 补设计，不凭文件位置猜职责。

## 验收、升级与进度记录

- 主 Agent独立审查整个设计单元的完整 diff，逐项核实设计、源码、Type、测试、源码认领和 Domain 边界一致；不能只接受 Cursor 的自述。
- 聚焦测试证明单元行为；主 Agent再运行影响面所需的 typecheck、完整 Backend/UI 测试或协议合同验证。不得把未执行的命令写成通过。
- 若需要改变协议、产品行为、诊断/规则语义、状态生命周期、Compiler 语法/IR/身份、Domain 公开 Interface 或职责归属，立即暂停受影响决策，整理代码/文档/测试证据与有限选项，交用户判断。
- 主 Agent能从证据确定的内部实现问题，由主 Agent作出并记录决定，再更新单元设计/任务；不能让 Cursor 猜测，也不能把问题静默移出计划。
- 一个单元通过验收后，更新 `_docs/__Progress.md` 和相关阶段/Domain 文档；在用户既有授权范围内，由主 Agent提交并推送该单元，记录 commit、push 和验证结果，再派发依赖单元。
- 全部计划完成后，按 Backend-Refactoring-Roadmap 阶段 11 进行独立交付审查。尚未解决的 OPEN 项必须列明，不能以测试全绿代替结构验收。
