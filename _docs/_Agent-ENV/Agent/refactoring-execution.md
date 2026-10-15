# 正式文档执行编排

实现 Skill：`document-first-change`

把 Project/Environment/Domain 的目标职责转成逐份内部设计实施，保持授权、领域边界、源码认领和实际验证可追踪。主 Agent拥有架构边界、任务范围、依赖图、验收与交付责任；经用户授权的 Codex subagent 负责一份完整内部设计的实现闭环。本设计不实现自动派发器或 Agent runtime，也不重复定义产品 Domain 算法。

## 权威来源与分工

### 职责与授权

三个 Environment 不变。主 Agent从 Project/Architecture 和各 Domain 主文档决定 Environment/Domain 架构、公开契约、设计卡范围、依赖图、可并行批次和跨 Domain 接线；Codex subagent 依据一份正式内部设计完成该设计所需的文档、源码、类型、测试及唯一认领闭环。每张卡始终是一个完整内部设计，不能按文件或可并行小块拆散，也不能把彼此独立的设计塞进同一代理任务。执行代理不得自行作跨 Domain 决定、扩大源码认领或改变已确认协议；遇到未决用户行为、公开契约、兼容或 Domain 边界，停止受影响部分并将证据交主 Agent。

用户已明确授权：本轮剩余 Domain 重构卡不再派给 Cursor，而由 Codex subagent 执行；满足依赖且文件范围不重叠的设计卡允许并行。该授权针对当前重构计划的剩余卡，不构成 DSH/DSS 授权。代理不 commit/push，不负责主验收；主 Agent逐卡检查、接受后单独提交并推送当前分支。未验收差异不得与已完成卡混合提交。提交正文记录卡片范围、改动、实际验证和后续工作。

设计规则唯一来源是 FileRules。独立重构计划与审查报告是来源/证据，不是执行时的隐藏需求或架构授权。无论计划或执行代理如何分工，业务事实仍归正式 Project/Architecture/Environment/Domain/Interface/内部设计/Types/test 文档。

### 项目组织摘要（每次派发必须附带）

- 仓库为 `My AI Workspace`，项目仓库位于 `/home/zlh/projects/010-my-ai-workspace`；实际派发还须给出当前分支、基线 HEAD、派发时完整工作区状态及既有差异，不能默认其与本设计编写时相同。
- 三个 Environment 保持：Backend ENV、UI ENV、Agent ENV；Agent ENV 中的 Agent Domain 保留。Backend 是 App Bridge 与规则/文档/编译服务；UI 是独立 Next/React Environment，只通过正式公开 App Bridge 通信，不导入 Backend 源码；Agent Domain/Skill 负责文档驱动 Plan/Build，目前没有 Agent runtime runner。
- Backend 当前 Domains：Workspace、ProjectDocuments、FileRules、Compiler、DesignReview、Gateway。UI 当前活动 Domains：Layout（唯一组合公开 renderer）、Context（唯一项目快照/Focus/导航）、Documents、Diagram、Annotations、ProjectInspector；Review 源码与活动 Domain 注册已退役，仅留迁移记录。Agent 当前活动 Domain 是 Agent。
- 项目源码保存批注权威事实，稳定批注身份为 `annotationKey`；Flow `elementRef` 仅为当前视图跳转引用。源码选择通过 App Bridge 写回。UI 的公开跨 Domain 交互只走正式公开 Interface。
- 本轮不可重议用户已经确认的架构/协议。分配卡之外的决定或 owner 变更交主 Agent处理；不调用 DSH/DSS。

执行代理还必须获得本卡的精确路径级任务范围、完整的正式文件 references、正式契约与依赖、当前差异/状态、验收命令及禁止项。不能只给几个文件路径、目录或行范围，也不能要求代理自行推断系统如何构建、Domain 如何组织或哪些契约生效。

主 Agent先完整读所属 Domain、内部设计、types、test 契约和实际调用；解决普通实现选择。涉及用户可见行为、公开契约、外部协议、兼容承诺或 Domain 所有权的重大未决事项带证据交用户，不把已确认约束重新提问。

## 依赖与并行

按依赖图先满足提供者、公开契约和权威模型，再推进消费者。卡片依赖必须来自正式设计/台账或经主 Agent确认的当前状态；不能仅因两个代理可用就并行。每一批并发派发前，主 Agent须证明所有依赖已验收，并逐路径比较认领范围，证明没有重叠或隐式共享写入。若不满足，先串行完成前置卡或重新划分批次，仍然保持每代理一张设计卡。

共享文件一律由主 Agent统一修改，包括 `_docs/__Progress.md`、执行台账、Project/Architecture/Environment 汇总、公共入口及由多个卡共同更新的契约。卡片虽不同但涉及同一共享文件时不得让多个代理并发编辑该文件；主 Agent在实现卡收敛后整合，并按单卡验收/提交管理差异。

并行期间主 Agent负责跟踪每卡状态和路径认领。代理发现实际修改会越界、与其他卡冲突，或当前工作区出现未分配差异时，应暂停受影响工作并报告，不覆盖/重置/隐藏差异。主 Agent解决冲突并重新确认范围后再继续。

Review 迁移先由主 Agent确定源→目标映射，分别完成 Annotations 和 ProjectInspector 的新内部设计；Layout 负责组合。目标文件可先认领为 pending；实际迁移时核对唯一 owner 并更新公开声明，旧两份设计各自核对退役；新 Domain 主文件不认领源码。Diagram/view 的导航退役也有独立文档结论。

## Codex subagent 单卡生命周期

每个 subagent invocation 只派发一份完整内部设计。主 Agent先阅读该卡正式设计、所属 Domain/Environment、依赖的公开契约、类型、测试场景和真实源码调用；派发包应包含：

1. 当前分支和基线 HEAD、完整工作区状态/差异及其他卡认领路径，指出哪些已有改动必须保留。
2. 上述项目组织摘要，以及本卡正式责任、目标/不变量、前置条件和上下游。
3. 精确的可改路径清单；逐个附件或引用完整文件，不用目录/行范围替代。区分可写路径、只读 references 和共享文件；共享文件由主 Agent处理。
4. 已确认的输入/输出、错误/状态、正式公开 Interface、Type 和源码 owner；列出不得变更的协议与跨 Domain 边界。
5. 逐项验收标准、可以执行的直接命令、禁止命令/事项、报告格式和“不要提交/推送”的明确要求。

外层工具等待或暂时返回时，优先等待/观察同一个 invocation；只有权威状态确认原 invocation 已终止后，才由主 Agent决定是否重派，不重复执行造成重复写入。无固定 900 秒规则。编辑工具调用若拒绝，代理保留已有工作并报告原始错误；这本身不是自动接管或整体任务失败的理由，主 Agent按实际工具/工作区状态决定后续安全步骤，不能指示绕过编辑器策略。

代理返回后，主 Agent针对本卡完整增量 diff 独立复核，而非只检查摘要：核对路径范围、目标 owner、完整设计/类型/测试和调用闭环、公开契约、越界/共享文件，以及每条验收命令实际退出码和输出。代理自述或其自跑测试都不能替代主 Agent独立验收。未通过则指出证据并将本卡交回执行代理补齐；通过后主 Agent才更新台账/进度、单独提交并推送该卡。记录代理身份、回合、差异/归属、主 Agent实际运行的命令/退出码/输出摘要、复核结论和遗留事项；没有实际验证的项目明确记作未运行/未验证。

资源与测试约束：本项目此前报告过疑似资源增长/内存泄漏。禁止执行 UI 全量测试、UI build、完整 FlowWorkbench JSDOM 测试集合、并发测试或大范围高内存命令。按卡选择必要的直接测试/类型/静态检查，逐项串行单进程、限时限内存；不要为追求绿色而扩大验证范围。Backend 既有全量结果是 314 项中 300 通过、14 失败；文档验证仍为 `ok=false`，不得写成全量/文档验证通过。没有新的实际前端产品运行证据前，不声称 UI 已恢复。

## 安全与授权

保留既有工作区差异，不 reset、stash 或覆盖。当前计划的 subagent 实施授权如上；只有主 Agent在独立验收后提交/推送。禁止 subagent 提交/推送；不使用 DSH/DSS。派发前必须闭合 Domain 契约、单卡输入输出/边界、依赖、路径级认领与验收命令；文档编辑或场景静态审查本身不代表 Agent Plan/Build runtime 或产品场景已运行。

## 逐份内部设计入口

每条入口都是独立设计及其目标责任；保留、迁移、退役或条件新增都不得因排队顺序而漏掉。原有 41 份与新增 4 份目标/约束如下；当前编排机制本身是第 46 份独立内部设计：

- [FileRules / source-ownership](../../_Backend-ENV/FileRules/source-ownership.md)：建立请求内源码归属索引，展开精确/glob 认领、路径与真实行数，向 Workspace 提供可透传的 ownership context。
- [FileRules / documentation-contract](../../_Backend-ENV/FileRules/documentation-contract.md)：消费 Workspace 传入的完整文档模型/facts 与归属上下文，执行文档规则并输出 FileRuleReport，不自行重新解析领域事实。
- [FileRules / source-layout](../../_Backend-ENV/FileRules/source-layout.md)：定义并机械落实 Environment/Domain 目录、运行时/测试隔离、符号链接与唯一认领的合法布局。
- [FileRules / document-format](../../_Backend-ENV/FileRules/document-format.md)：定义 Project/Environment/Domain/内部设计/类型/测试文档格式及其元数据与认领要求，作为各设计写作和检查的共同契约。
- [FileRules / controlled-flow](../../_Backend-ENV/FileRules/controlled-flow.md)：维护 Controlled Flow 语言对象、受支持语法和拒绝规则的唯一说明，供 Compiler 落实，不自己拥有解析器。
- [ProjectDocuments / source-assembly](../../_Backend-ENV/ProjectDocuments/source-assembly.md)：定位并读取正式 Project/Bridge/Environment/Domain 文件，装配唯一 Controlled Flow source 并组合外层文档模型。
- [ProjectDocuments / document-projection](../../_Backend-ENV/ProjectDocuments/document-projection.md)：将正式文档转换为阅读模型、类型/引用/目录信息与原始 documentFacts，区分内部事实与对 UI 的投影。
- [Workspace / project-workflows](../../_Backend-ENV/Workspace/project-workflows.md)：按明确顺序编排项目目录、读取、编译、规则检查和投影，构造快照/验证结果并保持请求内复用。
- [Compiler / call-structure](../../_Backend-ENV/Compiler/call-structure.md)：构造 Interface 调用实例、作用域、步骤来源、分支与 await 续体；CallNode/step ID 只作为本次编译内引用，不作为源码批注身份。
- [Compiler / compile-pipeline](../../_Backend-ENV/Compiler/compile-pipeline.md)：协调语法/引用/结构/语义校验阶段，提供编译结果与失败数据，区分生产门面与兼容组合入口。
- [Compiler / compiler-entry](../../_Backend-ENV/Compiler/compiler-entry.md)：组织 Compiler 兼容出口、CJS/TS 桥接与正式跨域门面的关系，限定导出及加载环境的兼容承诺。
- [Compiler / flow-projection](../../_Backend-ENV/Compiler/flow-projection.md)：从 FlowIR/CallStructure 构造 Control Flow、StageMap topology、执行树/语义行等权威逻辑投影，不生成浏览器几何。
- [Compiler / semantic-validation](../../_Backend-ENV/Compiler/semantic-validation.md)：执行 FlowIR 硬性语义、调用/返回/变量时间轴与 Stage 投影检查，输出来源明确、阻断与展示含义准确的诊断。
- [Compiler / syntax-resolution](../../_Backend-ENV/Compiler/syntax-resolution.md)：解析 Controlled Flow 声明和步骤，解析名称/Event/Bridge 引用，形成与语言规则一致的 IR/引用结果。
- [DesignReview / annotation-session](../../_Backend-ENV/DesignReview/annotation-session.md)：校验源码批注 marker/记录和候选方案，支持 Workspace 写回 Human 选择；不维护进程内 AnnotationSet 权威副本。
- [Gateway / annotation-tool](../../_Backend-ENV/Gateway/annotation-tool.md)：记录旧 MCP `annotate_workspace` 的退役及工具注册清理；Agent 通过普通源文件编辑新增/修改批注。
- [Gateway / app-bridge](../../_Backend-ENV/Gateway/app-bridge.md)：将 Workspace/DesignReview 的公开数据映射到 App Bridge HTTP/JSON/SSE 路由与 OpenAPI wire 契约。
- [Gateway / clear-annotation-tool](../../_Backend-ENV/Gateway/clear-annotation-tool.md)：记录旧 MCP 批注清理工具退役；源码删除由普通文件编辑完成。
- [Gateway / json-rpc-surface](../../_Backend-ENV/Gateway/json-rpc-surface.md)：实现 MCP HTTP/JSON-RPC 握手、工具清单/分发、通知/请求和协议错误映射。
- [Gateway / migration-ownership](../../_Backend-ENV/Gateway/migration-ownership.md)：启动独立 HTTP 服务、转换 Node/Fetch 请求响应、挂载路由、关闭进程与传播断连取消。
- [Gateway / read-annotation-selections](../../_Backend-ENV/Gateway/read-annotation-selections.md)：记录旧 MCP 方案选择查询工具退役；Agent 从源文件读取 Human 选择。
- [Gateway / validate-tool](../../_Backend-ENV/Gateway/validate-tool.md)：适配 MCP Validate 到 Workspace 验证用例，投影诊断及成功通知条件，区分业务失败与协议异常。
- [Layout / framework-entry](../../_UI-ENV/Layout/framework-entry.md)：维护 Next page/layout/API 薄入口、UI 同源 HTTP 代理与全局样式装配，遵守独立 Environment 边界。
- [Layout / workbench](../../_UI-ENV/Layout/workbench.md)：组合工作台各 Domain 能力，维护分栏、拖动、比例持久化与框架生命周期，不拥有项目或 Focus。
- [Context / project-context](../../_UI-ENV/Context/project-context.md)：维护当前项目/快照、阅读位置、Stage 目录与唯一 Focus，提供公开导航并处理异步请求、更新及恢复。
- [Context / project-selection](../../_UI-ENV/Context/project-selection.md)：呈现项目目录、加载/错误与项目选择，将用户选择交给 Context 的唯一状态所有者。
- [Documents / design-distribution](../../_UI-ENV/Documents/design-distribution.md)：呈现 Environment/Domain/内部设计的源码行数与文件分布，维护筛选/键盘交互并请求 Context 导航。
- [Documents / docs-surface](../../_UI-ENV/Documents/docs-surface.md)：组合 Project/Environment/Domain 文档阅读面、正文/类型/测试阅读与局部展开，消费唯一 Focus。
- [Documents / interface-pseudocode](../../_UI-ENV/Documents/interface-pseudocode.md)：呈现接口原始步骤、来源编号与分段，在可见接口与图形 anchor 之间绘制文档连接。
- [Documents / source-tree](../../_UI-ENV/Documents/source-tree.md)：把真实源码路径/行数列表投影为可折叠目录树，负责展示排序、编号保留与比例背景。
- [Diagram / flow-animation](../../_UI-ENV/Diagram/flow-animation.md)：驱动图实例的 SVG morph/reveal/光点/await/Stage IO 动画，处理并发代次、取消和终态资源清理。
- [Diagram / geometry-control-scene](../../_UI-ENV/Diagram/geometry-control-scene.md)：将 Backend Control Flow 模型转换为浏览器场景，完成空间布局、展开与最终几何输出。
- [Diagram / geometry-stage-map](../../_UI-ENV/Diagram/geometry-stage-map.md)：布局 StageMap 状态、入口/出口和转移几何，消费明确 topology/端口顺序并保证路径与端点一致。
- [Diagram / overlay-routing](../../_UI-ENV/Diagram/overlay-routing.md)：提供坐标映射、最终占位快照、Stage IO/展开 anchor 与共用曲线避让，保持几何职责统一。
- [Diagram / sequence-flow](../../_UI-ENV/Diagram/sequence-flow.md)：接纳 Control Flow 逻辑投影，组合场景/绘制/交互，把用户图形选择交给 Context。
- [Diagram / stage-map](../../_UI-ENV/Diagram/stage-map.md)：呈现 StageMap 页面/父子目录与状态交互，消费生产 topology 和布局，不从 IR/文字补造语义。
- [Review / annotation-surface](../../_UI-ENV/Review/annotation-surface.md)：完整登记旧批注内部设计的能力、状态与认领到新设计的迁移，核对来源文档与旧归属收口。
- [Review / notification-surface](../../_UI-ENV/Review/notification-surface.md)：完整登记旧检查汇总/组合设计到 ProjectInspector、Annotations、Layout 的迁移，核对旧文档收口。
- [Annotations / annotation-workflow](../../_UI-ENV/Annotations/annotation-workflow.md)：在 Annotations 下完整定义并实现批注读取/展示、选择/写回、目标揭示、观察器与瞬时几何生命周期。
- [ProjectInspector / inspection-surface](../../_UI-ENV/ProjectInspector/inspection-surface.md)：在 ProjectInspector 下完整定义并实现概览/诊断/测试/类型检查面、空错状态与公开阅读导航。
- [Agent / plan-iteration](plan-iteration.md)：形成单内部设计的一轮 Plan，更新正式设计、请求 MCP Validate、保存诊断与已验证版本，返回 ready/revise。
- [Agent / build-from-plan](build-from-plan.md)：消费 ready Plan 与对应文档版本，执行该内部设计的文件变更、验证与交付；发现变化/缺口返回 replan。
- [Workspace / diagnostic-outcome](../../_Backend-ENV/Workspace/diagnostic-outcome.md)：作为可选独立能力，归一 Workspace 的诊断聚合、失败阶段与结果载荷，不重复底层规则或协议包装。
- [Agent / plan-document-revision](plan-document-revision.md)：作为可选独立协作能力，定义验证文档版本身份、前后变更检测与 Build 前重检。

## 新增编排设计的实现范围

当前机制由既有 document-first-change Skill 承担协作约定，具体 case 自动化、版本核对及回合记账尚需相应实现/演练；本文不宣称已有自动派发器或日志存储产品。Plan/Build 仍各自拥有一次调用的返回语义，验证文档版本另有独立约束。新增编排设计要有自己的文档/Skill/场景核对，不并入其他内部设计卡消失。

本设计的协作验收场景见 [Agent 验证场景](../../test/_Agent-ENV.md)，它不豁免自身的正式文档、Skill 与实测闭环。

## pending 认领的阶段处理

内部设计可以先认领尚未创建的源码，这是获准的文档先行状态。当前检查器继续报缺文件 error；主 Agent记录允许的 pending 路径、唯一 owner、目标任务与实际输出，不为了校验变绿创建空文件或撤回计划认领。前端目标展示为 pending/虚线进度，尚未实现时如实记录。

暂时接受的缺文件 error 不等于 Validate ok=true 或最终交付通过，也不豁免其他错误。现阶段保留该错误作为实施缺口，未来再由正式 Plan/Build 流程细化如何区分“待实施、可继续规划、实际验证通过”；本次不暗改 MCP、FileRuleReport 或自动将 failed Plan 变成 ready。

## 把动态文档作为可追踪计划执行

主 Agent先在正式 Domain/内部设计中记录新增、修改、不再采用/拟弃用、待删除与待移动的目标；单卡执行代理只执行当前内部设计已明确且已授权的条目。文档先行不等于静态完成描述，计划状态随执行和复核推进。

开始某条操作时记录真实 Codex subagent invocation/回合，再将 pending 更新为 in-progress；不是运行中的任务不能使用运行状态。执行 move/delete 前核对磁盘、引用、公开兼容和前置依赖；有冲突/越界记录 blocked，回交主 Agent。完成后回写实际路径/owner、类型/测试/调用变更和验证输出；主 Agent独立接受后才标 completed。取消的计划保留 cancelled 与原因。

标记“不想要”只表达弃用意图，不能自动启动删除；待删除/移动也不自动执行。本次登记的是未来实施计划，当前不删除、移动或启动代码任务。

## A-04 本次文档实现与静态验收记录

- **实际改动文件：** `_docs/_Agent-ENV/Agent/refactoring-execution.md`、`Agent/skills/document-first-change/SKILL.md`、`_docs/_Agent-ENV/Agent/Agent.md`、`_docs/_Agent-ENV/_Agent-ENV.md`、`_docs/__Project.md`、`_docs/__Architecture.md`、`_docs/__Top-Down-Refactoring-Plan.md`、`_docs/test/_Agent-ENV.md`。
- **验收命令与核对：** 逐份读取本设计要求的 Project/Architecture/Agent/Plan/Build/revision/types/test 文件和 A-04 计划段；静态搜索了 Cursor/Review/串行规则与本轮职责入口。之后执行 `git diff --check` 与限定文件的变更/术语核对；这些检查不运行产品代码或文档验证器。
- **实际验证范围：** 文档规则与正式项目组织摘要一致性、每个 subagent 一卡、依赖和路径不重叠后并行、主 Agent唯一架构/范围/独立验收/提交推送责任、完整派发上下文、共享文件集中更新、Review 退役现状、资源安全与场景证据等级。
- **未运行/未证明：** 没有 Agent Plan/Build runtime runner，因此未执行其运行场景；没有运行 UI/Backend 测试、build、docs validator、浏览器或真实产品验收。本记录只代表 A-04 文档静态核对，不代表这些场景通过。
- **主 Agent 独立验收：** 已检查 8 个文件的完整差异、项目架构摘要、执行授权、每卡原子性、依赖/路径并行门禁、共享文件边界、错误处理与资源限制。`git diff --check` 通过；未运行测试、构建、文档验证器、浏览器或 Agent runtime。台账与进度由主 Agent更新并随 A-04 单独提交/推送。
