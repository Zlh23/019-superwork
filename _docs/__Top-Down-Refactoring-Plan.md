# My AI Workspace 自顶向下重构方案

> 状态：2026-10-14 的初始规划；自 2026-10-14 接手后进入 Domain 契约收敛与逐内部设计执行阶段。当前进度以 `_docs/__Progress.md` 和第 10 节执行台账为准。
> 执行方式更新：2026-10-16 用户授权本轮剩余设计卡由 Codex subagent 执行；依赖满足且路径范围不重叠时允许并行。本文其余章节里“Cursor Agent”“全局串行”“900 秒”等表述均为初始规划历史，不是当前授权或执行规则；当前规则见 [_Agent-ENV/Agent/refactoring-execution.md](./_Agent-ENV/Agent/refactoring-execution.md)。
> 依据：`_docs/__Project.md`、`_docs/__Architecture.md`、三个 Environment 入口及 41 份内部设计审查报告 `_docs/__Internal-Design-Review.md`。
> 历史规划基线：分支 `alpha-1.0.001-app-bridge`，HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`。当前接手基线为 `fc61cb9dd8f7b302474abe12f7a950717edb3a61`，与远端一致且工作区干净；历史三处 FileRules 改动已包含在当前交接，不作为未提交改动处理。
> 本文先给出项目目标结构和迁移方案，再将方案拆为可独立执行的内部设计单元。它不是逐条审查发现的整改清单。

## 0. 这份计划的用途与分工

本计划先拆清目标架构：**保持 Backend ENV、UI ENV、Agent ENV 三个 Environment 不变，重构其中的 Domain 与内部设计。**它提供每个 Domain、每份现有及拟新增内部设计的职责、调整方向、当前代码联系和迁移依赖，供未来逐步拆分执行，不要求现在就把所有工作写成可直接发送的实现提示。

- **主 Agent 负责架构与交付。**设计和调整 Domain 职责、状态所有权、公开 Interface、类型边界、依赖图及任务范围，处理新增/拆分/退役、跨设计接线与集成，并独立验收、逐卡提交推送。
- **Codex subagent 负责单设计实现。**依照用户当前授权，每个执行代理只接收一份完整内部设计，在主 Agent 已确定的 Domain 边界下完成该设计的正式文档、实现、相关类型、测试和源码认领闭环。它不自行决定 Domain 架构，不提交或推送。依赖已满足、路径级文件范围不重叠时，多个设计卡可并行。
- **每份设计都有自己的卡片。**保留、修改、迁移、退役或拟新增，都分别列卡；关联设计通过依赖连接，不以合并卡片或“暂不派发”省略设计。无实现的导航设计也有单独文档处理卡。

现行 FileRules 是约束，方案必须满足 Domain 全局名称唯一、源码在所属 Domain 目录内、内部设计唯一认领、Domain 主文档不认领源码及跨域公开接口边界。旧 Agent 的路线只提供待核实的历史线索，不作为正确性、架构批准或执行授权依据。

已确定保留 Agent ENV 及其中的 Agent Domain。Layout/Gateway 在本方案中仍为 Domain，其装配/协议技术职责在 Domain 内拆成内部设计；不为移出 Domain 放宽 FileRules。

### 当前事实与证据边界

最初规划、审查和 2026-10-14 接手时的 HEAD/工作区状态是历史事实，不能作为后续派发的当前状态。每次任务开始时主 Agent重新读取分支、HEAD、远端和完整工作区差异并将其提供给执行者；保护所有未分配差异，不 reset、stash、覆盖。2026-10-16 用户明确授权本轮剩余设计卡改用 Codex subagent；主 Agent独立验收后按卡提交并推送。

审查清单为 Backend 22、UI 17、Agent 2，共 41 份现有内部设计；41/41 表示静态审查覆盖，不代表重构完成或测试通过。当前代码事实与目标方向在各卡分开描述，疑点不能写成已确认事实。

## 1. 要解决的项目问题

My AI Workspace 的核心产品链路是：正式文档定义项目语义，Backend 把文档编译成可消费的语义模型，UI 展示文档和流程，Agent 与人协作修改正式文档并请求验证。重构应让这条链路拥有一套明确的语义来源和职责边界。

审查报告揭示的问题需要放在整条链路中看：生产 StageMap 数据没有保留根类型、App Bridge/MCP 的边界行为、Workspace/Compiler 诊断和失败数据流、UI 的 Review 责任混合、Agent Plan 与 Build 的版本交接，分别落在不同设计里，但共同影响“文档语义能否可靠地成为用户看到和 Agent 使用的项目状态”。因此方案按目标架构和数据流排序，审查发现只作为证据和风险输入。

### 重构完成后应成立的架构原则

1. **文档是唯一业务语义源。** Backend 负责装配和解释文档；UI 不从文档文字或图形位置重新推导业务语义。
2. **Backend 对外提供闭合的项目读模型。** ProjectSnapshot、Control Flow、StageMap、诊断和批注视图有明确来源、类型及兼容边界；App Bridge 与 MCP 只负责各自协议适配。
3. **用例编排与领域能力分开。** Workspace 负责编排项目操作；文档事实、规则、编译语义分别由其所有者维护。批注 marker、正文、候选方案和 Human 选择是项目源码事实，由 Compiler 形成当前视图。
4. **UI 按用户能力组织，而非把所有工作区侧栏都塞入 Review。** 文档阅读、流程图、批注处理、项目状态检查职责清楚；Layout 明确拥有页面组合技术职责，不持有项目业务语义。
5. **Agent 协作是项目工作流，不是产品运行时模块。** 保留 Plan/Build 的项目级约束与 MCP 接入，但清楚标出 Agent 与 Backend/UI 的运行及文件所有权差别。
6. **重构围绕稳定边界迁移。** 先定目标职责与公开契约，再由提供者到消费者逐个完成内部设计；只有确实改变职责时才新增、拆分、迁移或退役设计。

## 2. 建议的目标结构

以下是建议目标，不是已确认的最终文档。建议采纳其职责方向，再在正式 Project/Architecture 文档中完成命名和边界确认。

### 2.1 保留三个 Environment：两个产品运行时与 Agent 协作环境

Backend ENV 与 UI ENV 继续是独立部署、独立依赖的产品运行时。**Agent ENV 保留为正式 Environment**，承载 Plan/Validate/Build 协作工作流；它是由 Agent 会话和 Skill 执行的协作环境，不是仓库内的第三个产品服务。三者有不同的运行、依赖和文件写入边界，但都属于 My AI Workspace 的 Project 结构。

```text
正式项目文档
   │
   ├── Backend ENV（产品运行时）
   │     ProjectDocuments → Workspace ← FileRules
   │                              └── Compiler
   │     DesignReview ─────────────────┘
   │     App Bridge / MCP adapters
   │
   ├── UI ENV（产品运行时）
   │     Context · Documents · Diagram
   │     Annotations · ProjectInspector
   │     Workbench composition / Next adapter
   │
   └── Agent ENV（协作执行环境，不是产品服务）
         Agent Domain: Plan → Backend MCP Validate → Build → formal files
```

### 2.2 Backend：保留领域能力，明确应用编排和协议适配

建议继续保留 Backend 当前六项业务/技术职责，因为它们分别对应不同所有权：

| 能力 | 目标职责 |
|---|---|
| Workspace | 项目级用例、操作顺序和请求内模型协调；不重复持有文档解析或编译语义。 |
| ProjectDocuments | 读取正式文件，产出统一的文档阅读模型和可供规则/编译使用的文档事实。 |
| FileRules | 按正式规则校验文档、源码归属和布局；消费 ProjectDocuments/Workspace 提供的事实，不复制解析器。 |
| Compiler | 从已装配事实构造 FlowIR、调用结构、逻辑投影和语义诊断；保证 StageMap/Control Flow 的语义完整。 |
| DesignReview | 校验源码批注记录/锚点和候选方案，提供方案选择规则；批注及选择事实保存在项目源码，不持有进程内 AnnotationSet 副本；不承担 MCP 或 HTTP 协议职责。 |
| Gateway | 暂保留为 Backend 的接入边界，内部明确分成 App Bridge 与 MCP 适配；不持有项目、编译或批注业务规则。按现行 FileRules 保留 Gateway Domain 与其内部设计目录；协议适配是其技术职责，不要求额外持有业务状态。 |

当前审查不支持仅因 Compiler 文件多而拆分它。Compiler 内部可按语法解析、调用结构、投影、校验等 Module 组织；只有出现不同状态所有权或独立变化理由时才提议新增 Domain。

### 2.3 UI：把批注与项目检查从 Review 中分出

将 Review 当前包含的两类用户任务分为独立 Domain：

- **Annotations（新 Domain 候选）**：读取编译后的源码批注、写回 Human 方案选择、目标揭示和批注呈现；不提交 MCP AnnotationSet。
- **ProjectInspector（新 Domain 候选）**：项目概览、诊断、测试状态、类型揭示和检查导航；消费 ProjectSnapshot 与 Documents 的公开能力。
- **Context** 继续持有当前项目、阅读位置和 Focus；Annotations/ProjectInspector 发起语义导航时通过 Context 的公开操作，不各自维护一份 Focus。
- **Documents** 继续负责正式文档、类型和接口说明的阅读；**Diagram** 继续负责 StageMap、Control Flow 的呈现、几何和图形交互。StageMap 与 Control Flow 是不同视图，但现有共享图形布局/交互基础足以先作为 Diagram 下的独立 Modules，不因“有两张图”立即拆成两个 Domain。
- **Layout** 保留为 UI Domain，负责 Workbench composition / Next adapter 技术职责。页面和框架入口负责挂载、组合与生命周期，不拥有项目语义或 Focus。实现继续位于 `src/Layout/` 并由其内部设计认领；工程根 `app/` 保持 FileRules 已规定的薄清单例外。

```text
UI ENV
├── Context             当前项目、阅读位置、Focus
├── Documents           正式文档与类型阅读
├── Diagram             StageMap / Control Flow 语义视图与几何
├── Annotations         批注工作流（从 Review 拆出）
├── ProjectInspector    概览、诊断、测试/类型检查导航（从 Review 拆出）
└── Layout              Workbench 组合、Next 路由代理和框架生命周期
```

这次拆分依据当前代码与用户任务：批注集合/Overlay 状态和项目检查面状态分别持有，除共享 Context Focus/快照外没有共同写入状态；Layout 只负责组合。因此目标为独立 Annotations 与 ProjectInspector，Review 作为迁移来源退役。该 Domain 归属决定由主 Agent依据当前实现闭合，不留作执行 Agent 的选择。

### 2.4 Agent ENV：保留 Environment，补齐 Plan/Build 交接

Agent ENV 与其 Agent Domain 都保留。Plan 的 `ready` 必须能标识它验证所依据的正式文档版本；Build 只能消费同一版本，或者在版本变化后重新 Validate。Agent ENV 通过 MCP 请求 Backend 校验，并依其文件写入职责完成获准的文件变更；Backend 返回验证事实，不替 Agent 决定设计。Agent ENV 不复制 Backend 的校验规则，也不与 Backend/UI 共用运行时依赖。

## 2.5 Domain 规划卡（未来由主 Agent 负责）

目标共 13 个 Domain：Backend 6、UI 6、Agent 1；另有现有 Review 的退役卡，故本节共 14 张卡。结构与职责已确定；对应源码迁移尚未实施。保留 Domain 也有自己的职责与调整卡。Domain 主文档不认领源码，具体代码变更由下属内部设计卡承接。

### DOM-B01 Backend ENV → Workspace

- **文档/变化：** `_docs/_Backend-ENV/Workspace/Workspace.md`；保留并收敛。
- **Domain 大致职责：** 项目目录、读取/校验/投影用例的请求内编排；Human 选择方案时组合源修订校验、DesignReview 规则、ProjectDocuments 文件更新和候选编译；组装 ProjectSnapshot 与 ValidationOutcome。Agent 批注由普通源码编辑完成，不经 MCP 提交。
- **与当前代码的联系：** Backend ENV/src/Workspace/compileProject.ts、prepareWorkspaceModel.cjs、validateWorkspaceDocs.cjs、projectRequest.ts、projects.ts、projectPath.ts；当前先 read→compile→prepare→FileRules。
- **主 Agent 大致工作：** 明确 ProjectDocuments/FileRules/Compiler 输入输出和失败结果；已确定批注锚点/正文由项目源码持有、UI 选择由 Workspace 编排并原子写回，Gateway 不得直连 Domain 私有实现。诊断归一由 W-01 持有，调用顺序由 B-03 持有。
- **内部设计卡：** B-03；拟新增 W-01（条件）。
- **公开边界与依赖：** 调用 ProjectDocuments、FileRules、Compiler、DesignReview；向 Gateway 提供项目用例与源码方案选择更新用例；Agent 不通过 MCP 写入批注集合。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-B02 Backend ENV → ProjectDocuments

- **文档/变化：** `_docs/_Backend-ENV/ProjectDocuments/ProjectDocuments.md`；保留并收敛。
- **Domain 大致职责：** 正式文件读取/受限提交、Controlled Flow source 装配、文档阅读投影、源码批注 marker/记录读取与原始 documentFacts。
- **与当前代码的联系：** Backend ENV/src/ProjectDocuments/readProject.cjs、loadProjectSource.cjs、loadWorkspaceDocs.cjs、structureMeta.cjs、overviewSections.ts 等；facts 已在当前代码产出。
- **主 Agent 大致工作：** 区分装配与阅读投影；facts 不泄露到 UI；声明 canonical source identity 和标题投影来源；只在实际职责不清处调整模块。
- **内部设计卡：** B-01、B-02。
- **公开边界与依赖：** 向 Workspace 提供 ProjectDocumentModel；不调用 FileRules/Compiler，UI 通过快照消费阅读数据。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-B03 Backend ENV → FileRules

- **文档/变化：** `_docs/_Backend-ENV/FileRules/FileRules.md`；保留规则权威与执行职责。
- **Domain 大致职责：** 文档格式、Controlled Flow 语言、源码布局和唯一认领的唯一规则源及机械检查。
- **与当前代码的联系：** Backend ENV/src/FileRules/public.cjs、validateDocumentRules.cjs、sourceOwnership.cjs；三个受保护修改正改为消费传入 facts。
- **主 Agent 大致工作：** 保持现行规则；闭合公开 facade、模型输入和规则诊断，支持按现行模型声明的新 Domain；补齐缺失检查/证据，不降低规则。
- **内部设计卡：** F-01、F-02、F-03、F-04、F-05。
- **公开边界与依赖：** Workspace 提供模型/上下文；Compiler 落实语言与语义，不导入 ProjectDocuments 私有 parser。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-B04 Backend ENV → Compiler

- **文档/变化：** `_docs/_Backend-ENV/Compiler/Compiler.md`；保留 Domain，整理内部设计。
- **Domain 大致职责：** 解析、引用解析、语义校验、调用身份及 StageMap/Control Flow 逻辑投影。
- **与当前代码的联系：** Backend ENV/src/Compiler/compileFlow.cjs、flow/project.ts、flow/internal/parse.cjs、shared.cjs、callStructure.cjs、validatePlan.cjs、stageTopology.cjs、emit*.cjs、collapse.cjs。
- **主 Agent 大致工作：** 按六份内部设计明确管线/模型/错误责任；生产 topology 承载 root kind；诊断来源与稳定身份边界准确；不因文件大另拆 Domain。
- **内部设计卡：** C-01、C-02、C-03、C-04、C-05、C-06。
- **公开边界与依赖：** 接收 Workspace source/IR 请求，遵守 FileRules；向 Workspace 提供逻辑模型，不读取 UI 状态或计算像素。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-B05 Backend ENV → DesignReview

- **文档/变化：** `_docs/_Backend-ENV/DesignReview/DesignReview.md`；保留并闭合公开边界。
- **Domain 大致职责：** 校验源码批注记录、marker 引用和候选方案；源码是批注事实，Human 选择由 Workspace 写回源文件，不维护进程内 AnnotationSet。
- **与当前代码的联系：** Backend ENV/src/DesignReview/store.ts、targetValidation.ts、route.ts；目标快照校验目前由 MCP 写路径组合，Store 是进程内 Map。
- **主 Agent 大致工作：** 按已确认 HTML marker + 下方 `workspace-annotations` YAML block/anchorText 契约分层源文件记录、Compiler 位置投影和选择合法性；向 Workspace 提供纯规则验证；Agent 通过普通文件编辑增删改；UI 选择经 Workspace 校验并写回文件。旧 AnnotationSet Store 及 MCP submit/clear/read-selection 工作流逐项迁移/退役。
- **内部设计卡：** D-01。
- **公开边界与依赖：** Workspace 提供当前项目快照，Gateway 适配 HTTP/MCP；不得通过公开导出绕过 Domain Interface。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-B06 Backend ENV → Gateway

- **文档/变化：** `_docs/_Backend-ENV/Gateway/Gateway.md`；保留技术 Domain。
- **Domain 大致职责：** 独立 HTTP 服务、App Bridge、MCP JSON-RPC 与 SSE 通知适配；App Bridge 提供源码批注视图读取和方案选择写回，旧 MCP AnnotationSet 工具退役。
- **与当前代码的联系：** Backend ENV/src/Gateway/server.ts、projectRoute.ts、projectUpdates*.ts、mcpRoute.ts、mcp*Tool.ts；部分批注 HTTP handler 当前在 DesignReview/route.ts。
- **主 Agent 大致工作：** 确定 handler、领域操作和 server 的唯一归属；协议行为分别规划，UI 批注读取/选择写回委托 Workspace，退役 MCP 提交/清空/选择读取工具；保留 Domain 目录，不把业务规则移入协议层。
- **内部设计卡：** G-01、G-02、G-03、G-04、G-05、G-06、G-07。
- **公开边界与依赖：** 消费 Workspace/DesignReview 公开能力；App Bridge 接 UI，MCP 接 Agent；通知只使项目失效后重读；不得导入 Workspace/DesignReview 私有模块或 Store。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-U01 UI ENV → Layout

- **文档/变化：** `_docs/_UI-ENV/Layout/Layout.md`；保留技术 Domain。
- **Domain 大致职责：** Next 页面/代理入口、Workbench 组合、分栏与布局比例持久化。
- **与当前代码的联系：** UI ENV/src/Layout/framework/**、components/FlowWorkbench.tsx、workspace/useWorkbenchLayout.ts、layoutSettings.ts；工程根 app/ 为薄清单；代理实现位于 src/shared/bridge/backendProxy.ts。
- **主 Agent 大致工作：** 修正跨 Environment handler 描述；替换 Review 挂载为两个新能力；组合只接公共能力，项目/Focus 留给 Context；shared 文件仍须内部设计唯一认领。
- **内部设计卡：** U-01、U-02。
- **公开边界与依赖：** 组合 Context/Documents/Diagram/Annotations/ProjectInspector；通过 App Bridge 连接 Backend，禁止导入 Backend 源码。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-U02 UI ENV → Context

- **文档/变化：** `_docs/_UI-ENV/Context/Context.md`；保留唯一导航所有权。
- **Domain 大致职责：** 当前项目、快照、阅读位置、Stage 目录与全局唯一 Focus。
- **与当前代码的联系：** UI ENV/src/Context/useContextController.ts、model.ts、ProjectDockBar.tsx 及持久化/导航模块；现有事件图与 props/composition 有差异。
- **主 Agent 大致工作：** 定义公开 selection/reveal/focus 能力，纠正不存在的宿主事件，统一异步请求与恢复；为两个新 Domain 提供导航契约。
- **内部设计卡：** U-03、U-04。
- **公开边界与依赖：** 消费 App Bridge 快照/失效通知；所有阅读能力请求 Context 导航，不创建另一份 Focus。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-U03 UI ENV → Documents

- **文档/变化：** `_docs/_UI-ENV/Documents/Documents.md`；保留文档阅读职责。
- **Domain 大致职责：** 文档正文、类型/接口说明、伪代码、源码树及设计分布。
- **与当前代码的联系：** UI ENV/src/Documents/EnvironmentPanel.tsx、InterfaceExplanation.tsx、PseudoDiagramConnectors.tsx、SourceTree.tsx、DomainDesignDistribution.tsx、TypeHover.tsx、TestsTree.tsx。
- **主 Agent 大致工作：** 区分文档正文/测试正文阅读与检查汇总；给 ProjectInspector 明确的公共类型阅读/导航能力；来源编号使用完整身份，连接层只消费 Diagram 公开几何。
- **内部设计卡：** U-05、U-06、U-07、U-08。
- **公开边界与依赖：** 从快照读取内容，经 Context 导航；向检查面提供公开阅读能力，与 Diagram 通过 anchor/geometry 协作。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-U04 UI ENV → Annotations

- **文档/变化：** `_docs/_UI-ENV/Annotations/Annotations.md`；从 Review 拆出的新 Domain 候选。
- **Domain 大致职责：** 批注读取、工具条、目标揭示、空间卡片/连线与方案选择。
- **与当前代码的联系：** UI ENV/当前 src/Review/components/AnnotationWorkspace.tsx、annotationLayout.ts、annotation.css；旧正式设计 Review/annotation-surface.md。
- **主 Agent 大致工作：** 建立 Annotations.md 与公共接口/类型；定义瞬时 UI 状态、Backend 事实和 Context Focus 边界；源码迁入 src/Annotations 并由 U-19 唯一认领。
- **内部设计卡：** U-19（新增）；迁移来源 U-16。
- **公开边界与依赖：** 消费 Gateway AnnotationView/selection、Context reveal 与 Diagram 公共 anchor/routing；不拥有批注服务端事实或项目检查面。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-U05 UI ENV → ProjectInspector

- **文档/变化：** `_docs/_UI-ENV/ProjectInspector/ProjectInspector.md`；从 Review 拆出的新 Domain 候选。
- **Domain 大致职责：** 项目概览、诊断、测试与类型检查汇总及阅读导航。
- **与当前代码的联系：** UI ENV/当前 src/Review/components/ReviewNotifications.tsx、ProjectTypes.tsx、notifications.css；ReviewWorkspace.tsx 还承担组合，旧正式设计 notification-surface.md。
- **主 Agent 大致工作：** 建立 ProjectInspector.md 与公共接口/类型；inspection-surface 认领检查面，组合职责移归 Layout；诊断只展示 Backend 事实，不重新解析业务语义。
- **内部设计卡：** U-21（新增）；迁移来源 U-17。
- **公开边界与依赖：** 消费快照、Context Focus/导航与 Documents 公开阅读能力；不拥有 Annotations 工作流。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-U06 UI ENV → Diagram

- **文档/变化：** `_docs/_UI-ENV/Diagram/Diagram.md`；保留 Domain，明确几何设计分工。
- **Domain 大致职责：** StageMap 与 Control Flow 呈现、几何、Overlay、Interface 展开与动画。
- **与当前代码的联系：** UI ENV/src/Diagram/StageMap.tsx、stageMapModel.ts、geometry/stageMapLayout.ts、FlowDiagram.tsx、scene/**、overlayRouter.ts、morphSvg.ts、pathSpark.ts。
- **主 Agent 大致工作：** 逻辑语义来自 Backend，明确 StageMap 模型/布局、Control scene、routing、绘制/交互、动画所有权；view.md 仅导航，不认领实现。
- **内部设计卡：** U-09、U-10、U-11、U-12、U-13、U-14；U-15 导航退役候选。
- **公开边界与依赖：** 消费 App Bridge 逻辑投影与 Context；向 Documents/Annotations 提供明确公开 anchor/路由能力，不持有全局导航或批注事实。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-U07 UI ENV → Review

- **文档/变化：** `_docs/_UI-ENV/Review/Review.md`；拆分后的退役候选 Domain。
- **Domain 大致职责：** 作为现行批注与项目检查两类职责的迁移来源，确保原行为无遗漏。
- **与当前代码的联系：** UI ENV/src/Review/** 与 Review.md/types.md、annotation-surface.md、notification-surface.md；FlowWorkbench 当前直接组合 ReviewWorkspace。
- **主 Agent 大致工作：** 逐项把能力/状态/接口/类型/源码/测试映射到 Annotations、ProjectInspector、Layout；两边接纳后退役 Review 主入口及旧归属，不把旧卡合并消失。
- **内部设计卡：** U-16、U-17（分别保留独立迁移/退役卡）。
- **公开边界与依赖：** 依赖两个新 Domain 和 Layout 接线；不得在迁移前解除现有源码 owner，不重复认领。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

### DOM-A01 Agent ENV → Agent

- **文档/变化：** `_docs/_Agent-ENV/Agent/Agent.md`；保留 Environment 内的 Agent Domain。
- **Domain 大致职责：** Plan/Validate/Build 协作、正式文件变更与交付证据。
- **与当前代码的联系：** Agent ENV/Agent/skills/document-first-change/SKILL.md；正式 plan-iteration.md、build-from-plan.md 与 _Agent-ENV/types.md；没有自有产品运行时 src。
- **主 Agent 大致工作：** 明确 ready 与 warnings、验证文档版本及 Build 门禁/replan；声明文档/源码/类型/测试写入责任；按实际 MCP 通知/重取行为描述交接。
- **内部设计卡：** A-01、A-02；拟新增 A-03（条件）。
- **公开边界与依赖：** 通过 MCP 请求 Backend Validate；只按已确定的单元边界写正式文件，不复制 Backend 校验规则。
- **未来拆分依据：** 先由主 Agent 完成职责、公开 Interface、类型与设计归属，再按下属卡依赖交给 Cursor；最后复核边界、唯一认领与用户工作流。

## 3. 项目级权威数据流与契约

目标数据流为：

```text
正式文档
  → ProjectDocuments 装配文档模型与 document facts
  → Workspace 编排一次读取/校验/投影用例
       ├─ FileRules 消费文档事实并返回规则结果
       └─ Compiler 消费同一模型并返回 FlowIR、StageMap/Control Flow 逻辑模型、诊断
  → Backend ProjectSnapshot / ValidationOutcome / semantic projections
  → Gateway 的 App Bridge (HTTP/JSON/SSE) 与 MCP (JSON-RPC)
  → UI Context / Documents / Diagram / Annotations / ProjectInspector
  → Agent Plan 验证与 Build 文件交接
```

实施前需要把以下跨层契约定成一套，而不是分别修补多个报告条目：

1. **语义投影：** StageMap topology 必须在生产链保留设计所需的根类型与转移语义；测试模型必须使用真实生产输入，不再通过 wrapper 注入生产环境没有的字段。
2. **诊断：** Compiler/Workspace 统一诊断身份、severity、阻断条件和失败阶段数据；App Bridge 与 MCP 各自映射为协议载荷，UI 统一展示，避免 errors/warnings 的同源诊断重复或级别漂移。
3. **协议：** App Bridge 是 UI 的 HTTP/JSON/SSE 契约；MCP 是 Agent 的 JSON-RPC 契约。请求、通知、ping、异常和业务校验失败都按各自约定映射，协议错误不混进领域错误。
4. **语义身份：** CallNode/step/annotation target 的稳定范围需与实际身份算法一致；批注引用只承诺实现能保证的稳定边界。
5. **Plan 版本：** Plan ready 绑定明确的文档 revision/snapshot；Build 检查其匹配性。
6. **UI 状态：** Context 是项目与 Focus 的唯一拥有者；Documents、Diagram、Annotations、ProjectInspector 通过公开 UI 接口读写导航上下文。

### 3.1 Domain 层需细化的共同契约主题

下列编号只是方便关联卡片的规划主题，不是当前执行门禁，也不表示已确认实现：

- **LC-01 文档事实与诊断/失败结果：**DOM-B01/B02/B03/B04/B06 明确模型不变量错误、诊断身份/等级/阻断、去重、部分数据与 HTTP/MCP 映射；关联 F-02/C-05/C-02/B-03/W-01/G-07。
- **LC-02 StageMap：**DOM-B04/B06/U06 明确 root kind、事件排序键、wire 兼容、父卡片/展开/出口导航和子目录 entry；关联 C-04/G-02/U-11/U-14。
- **LC-03 身份与导航：**DOM-B04/B05/U02/U03/U04 明确 CallNode/step 稳定范围、canonical target/sourceFile、Focus 与本地展开及类型揭示；关联 C-01/D-01/U-03/U-06/U-07/U-19/U-21。
- **LC-04 MCP：**DOM-B06 明确所支持协议版本/transport、request/notification/ping/batch/error 与已知客户端兼容；关联 G-04 及工具卡，不能直接把 JSON-RPC batch 能力等同于 MCP transport 承诺。
- **LC-05 Plan 版本：**DOM-A01 确定 Agent 本地 fingerprint 或 Backend snapshot revision、文件清单、验证期间变化与 Build 重检；关联 A-01/A-02/A-03，必要时 B-01/B-03/G-07。
- **LC-06 语言落实：**DOM-B03/B04 以现行 FileRules 为目标，确定实现差距和兼容迁移安排；关联 F-05/C-06，不通过放宽语言规则迁就 Parser。

## 4. 设计新增、调整与退役方向

### 新增候选

在主 Agent 的 Domain 设计采纳 UI 拆分后新增：

- `_docs/_UI-ENV/Annotations/Annotations.md`：Domain 职责、状态来源、对 Backend 的 UI Bridge 操作及与 Context 的导航契约。
- `_docs/_UI-ENV/Annotations/annotation-workflow.md`：批注读取、方案选择、揭示/导航和空/错误状态。
- `_docs/_UI-ENV/ProjectInspector/ProjectInspector.md`：检查信息的来源、展示与导航职责。
- `_docs/_UI-ENV/ProjectInspector/inspection-surface.md`：overview、diagnostics、tests、types 的读取模型、空态、错误态及 Documents/Context 边界。
- `_docs/_Backend-ENV/Workspace/diagnostic-outcome.md`（候选）：仅当 主 Agent 的 Domain 设计 确认跨 Compiler/FileRules 的诊断聚合和失败载荷由 Workspace 所有时新增；否则把契约留在现有 `project-workflows.md` 与 `semantic-validation.md`，不制造重复设计。
- `_docs/_Agent-ENV/Agent/plan-document-revision.md`（候选）：若版本绑定无法自然纳入 `plan-iteration.md` 和 `build-from-plan.md`，再独立成设计；默认优先扩展现有设计，避免过度拆分。

### 调整候选

- `_docs/__Project.md` 与 `_docs/__Architecture.md`：表达上述整体职责、两类产品运行时与 Agent 协作边界，以及目标数据流。
- `_docs/_Backend-ENV/_Backend-ENV.md`、`_docs/_UI-ENV/_UI-ENV.md`、`_docs/_Agent-ENV/_Agent-ENV.md`：同步 Domain 清单、Layout/Gateway 内部设计认领和运行模型。
- Backend 类型与 App/MCP Bridge 文档：为 StageMap 根类型、诊断、错误映射、CallNode 身份及 Plan 验证结果提供唯一契约。
- UI `Review` 的两个现有设计：分别迁移其批注内容与项目检查/通知内容；完成迁移后 Review 不再保留双重所有权。
- `Layout` 的 `framework-entry.md` / `workbench.md`：保留 Domain 内部设计，明确 Workbench adapter/composition 技术职责；明确其不拥有项目语义或 Focus。
- Agent `plan-iteration.md` / `build-from-plan.md`：把 validated revision 身份和变更后重新 Validate 的规则写入闭环。

### 退役候选

- **UI `Review` Domain 主文档及旧域归属**：只在 Annotations、ProjectInspector 的新入口、接口和源码认领全部闭合后退役；旧设计内容迁移，不丢弃尚有效契约。
- **UI `Layout` Domain 身份不退役**：遵守现行 FileRules，保留该 Domain 及 `framework-entry.md`、`workbench.md` 的源码归属。澄清框架启动与页面组合两种内部职责，不为分类变化合并或搬迁。
- **UI `Diagram/view.md`**：报告确认它是重复导航入口，无独立实现契约。迁移有效链接至 `Diagram.md` 后退役该设计文件；若工具链或外部文档仍引用，先提供过渡链接。
- **旧 Review CSS 选择器和编译器遗留项**：不在架构决定中直接删除，留待对应内部设计单元完成消费者/兼容核查后处理。

不建议重写 Backend 六个领域的全部设计。除了数据流/契约需要的更新，其余内部设计只在实际职责变化时才纳入重构；审查中只发现维护性不足的单元保留为后续常规改进，不因此扩大本轮架构迁移。

## 5. 未来如何拆成步骤

本节给出当前执行依赖与顺序；实际派发仍须符合第 6 节单设计卡前置条件。

1. **主 Agent 先处理目标 Domain 图。**保持三个 Environment，按 2.5 的 Domain 卡确定职责、状态、公开 Interface、类型及内部设计归属。Review 拆分、批注公开边界等重大问题由主 Agent 带当前代码证据处理；FileRules 不因目标图改变而放宽。
2. **主 Agent 准备跨域契约。**文档事实、诊断/失败结果、StageMap root kind/身份与 wire 映射、Context 导航、Plan 版本由各自 Domain 卡落实。契约准备与代码实现分开，避免 Workspace 等 Compiler、Compiler 又等 Workspace 的循环。
3. **按依赖实现内部设计。**每份内部设计有自己的卡与结果，先提供者再消费者。ProjectDocuments/FileRules/Compiler 提供模型，Workspace 编排，Gateway 映射，Context/阅读与图形消费，Agent 完成 Plan→Build 交接；主 Agent依据当前依赖和路径认领决定派发顺序或安全并行批次。
4. **迁移来源与目标分别交付。**U-16/U-17 负责旧设计的职责/引用迁出与退役核对；U-19/U-21 负责新内部设计的完整文档与实现。主 Agent先建立不含重复认领的迁移映射；新卡完成迁移时同步转移源码 owner，旧卡随后确认源设计不再认领已迁源码。每份文档仍有独立卡与结论，不重复实现同一能力。
5. **主 Agent 整合验收。**负责 Domain/Project 文档、跨设计接线、整合类型/测试树与真实工作流验收；subagent 交付不是自动验收。未完设计和待决事项逐卡保留，不以“没必要派发”删掉规划覆盖。

公开行为、协议、兼容或 Domain 所有权改变由主 Agent处理决定；当前卡片只说明需要解决什么，不替架构决定给出未获授权的实现结果。执行方式更新后，卡片依赖和路径范围由主 Agent核实；一份内部设计始终只交给一个 subagent，安全的不同设计卡可以并行。

## 6. 内部设计规划卡（每份设计独立执行）

内部设计逐项 owner、源码认领、类型契约、独立验收场景、Cursor case、当前状态和验收结论统一记录在[内部设计执行台账](./__Internal-Design-Execution-Register.md)。台账覆盖全部 46 张卡；不得只更新域级总数。

### 6.0 覆盖与计数

- **41 份现有内部设计：**Backend 22、UI 17、Agent 2，每份分别保留自己的卡，包括拟迁移/退役的 `Review/annotation-surface.md`、`Review/notification-surface.md` 和纯导航 `Diagram/view.md`。
- **2 份 UI 拟新增内部设计：**`Annotations/annotation-workflow.md`（U-19）、`ProjectInspector/inspection-surface.md`（U-21），各有独立卡。
- **2 份新增内部设计：**`Workspace/diagnostic-outcome.md`（W-01）拥有 Compiler/FileRules 结果聚合及失败阶段分类，区别于 project-workflows 的调用顺序；`Agent/plan-document-revision.md`（A-03）拥有 Plan 版本身份与 Build 前重检，区别于 Plan/Build 的单轮执行流程。两者均保留独立实现卡。
- **本规划原有 41 张审查卡，当前执行台账为 46 张。**计数为原有 41 份内部设计 + 4 份新增目标/约束设计 + 1 份新增执行编排设计。Domain 卡另计 14 张；UI Review 的两份来源设计和 Diagram 导航设计仍单独计数。状态见执行台账，不代表已完成。

每张卡说明正式路径、所属 Domain、当前证据、目标职责、当前代码联系、需要调整的文档/实现/类型/测试与依赖。保留、调整、新增和退役均需要有记录。未来主 Agent再把卡细化为输入输出、精确接口/错误、实现区段与验收命令，当前规划不要求这些未决细节都先定好。

现有审查中的维护性发现作为相应设计的背景证据，不拆成独立问题单。规划覆盖全部设计，不等于每份都重写代码；保留项也必须逐卡说明职责、代码映射及核对结果。

### 6.1 每份内部设计的独立卡片

下面是未来拆分工作的规划卡，不是当前派发提示。每份文档都有稳定编号和独立职责；主 Agent先完成对应 Domain 卡，再为 Cursor 补齐该设计的具体实施要求。每次内部设计任务最终应包含正式设计、同设计的源码/类型/测试及认领映射闭环，外域工作回交主 Agent。

#### Backend ENV → FileRules

##### F-01 `source-ownership.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/FileRules/source-ownership.md`；现有设计，所属 Domain 规划卡 DOM-B03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 建立请求内源码归属索引，展开精确/glob 认领、路径与真实行数，向 Workspace 提供可透传的 ownership context。
- **当前代码联系：** `Backend ENV/src/FileRules/public.cjs`、`Backend ENV/src/FileRules/sourceOwnership.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `_docs/__Internal-Design-Review.md` 的本设计记录确认：设计实现清单漏列 `validateDocumentRules.cjs` 的 `prepareSourceOwnership()` 包装；`validateWorkspaceDocs.test.mjs:136-190` 在未运行 `prepareWorkspaceModel()` 时遍历空的 `resolvedImplementationFiles/Stats`；非法路径、缺失认领文件、`src/` 下测试文件三个硬错误分支没有直接负例。`SourceOwnershipContext` 以含内部索引的对象字面返回，目前依赖 Workspace 不检查/序列化的约定。
- **目标/任务：** 按最终 Domain 目录重算源码所有权，准确写出 public facade→wrapper→index 的真实调用链；修正空循环断言，使测试实际经过生产准备路径；为三个错误分支加直接负例。opaque context 暂保持现有公开行为，在类型/设计中明确只能请求内透传且不序列化，不在本卡擅自引入运行时隔离机制。
- **边界/依赖：** 依赖 主 Agent 的 Domain 设计 确认的新 UI Domain 名称；Layout/Gateway 文件继续按现行内部设计认领。不得重置或覆盖审查前工作区的 FileRules 文件。
- **验收：** 测试断言真实非空的归属路径/行数，三个错误场景各自能失败；设计列出 wrapper；FileRules facade 仍是生产跨域入口。运行 FileRules 相关测试和 Backend typecheck。

##### F-02 `documentation-contract.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/FileRules/documentation-contract.md`；现有设计，所属 Domain 规划卡 DOM-B03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 消费 Workspace 传入的完整文档模型/facts 与归属上下文，执行文档规则并输出 FileRuleReport，不自行重新解析领域事实。
- **当前代码联系：** `Backend ENV/src/FileRules/validateDocumentRules.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** HEAD 的 `validateDocumentRules.cjs` 导入 ProjectDocuments 私有解析器；当前工作区的三处预存改动已转为 Workspace 传入 `documentFacts`，删去私有 import，并对缺失/非法 facts fail-closed 抛错。当前工作区新增断言存在于 `validateWorkspaceDocs.test.mjs`；`_docs/__Architecture.md` 仍按 HEAD 写旧依赖方向，重构路线对 BND 状态与工作区差异的归属也未闭合。
- **目标/任务：** 以主 Agent核实后的当前工作区作为迁移输入，完成且仅完成此设计认领的契约：FileRules 消费 Workspace 提供的文档事实、不调用 ProjectDocuments 私有解析器；合法输入的既有规则诊断保持；缺失模型事实属于模型不变量错误还是普通诊断必须按 主 Agent 的 Domain 设计 决议明确。准确同步此设计自己的文件范围/错误语义；将 Architecture、Refactoring 状态记录等外域改动列为主 Agent 集成项。
- **边界/依赖：** 三处已有改动必须保留；派发前核实其内容及来源，不以提交作为派发条件；不覆盖、不重置、不把未提交内容描述为 HEAD 已有。不得由本卡修改共享 Architecture 或替用户选择异常/诊断语义。
- **验收：** diff 对比 HEAD 与工作区逐项可解释；测试分别验证合法规则输出及模型不变量失败；工作区差异仍可追踪。运行对应文档/规则测试和 Backend typecheck。

##### F-03 `source-layout.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/FileRules/source-layout.md`；现有设计，所属 Domain 规划卡 DOM-B03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 定义并机械落实 Environment/Domain 目录、运行时/测试隔离、符号链接与唯一认领的合法布局。
- **当前代码联系：** 规则定义在当前正式文档；机械执行涉及 `Backend ENV/src/FileRules/sourceOwnership.cjs`、`validateDocumentRules.cjs`，语言落实还涉及 Compiler Parser/validator；各符号按主 Agent明确的设计归属分别实施。

- **当前（审查证据）：** FileRules 展开精确/glob owner 后 canonicalize 判重；已有直接覆盖精确与 glob 重叠，但未见 glob-glob 和无 owner 负例。源码枚举跳过 symlink、路径校验使用 realpath，设计没有声明该契约；Domain layout 规则由 `enforceDomainLayout` 控制而生产调用为 true。
- **目标/任务：** 依据 主 Agent 的 Domain 设计 确认的 Review/Annotations/ProjectInspector/Layout 既有认领目录，重画合法源码树及跨 Domain 唯一认领。明确 symlink 文件/目录参与枚举与 canonical path 的规则、生产开关；为 glob-glob、无 owner 直接负例补测试。裸 `docs` 规则是否作为机械规则执行，按既定 FileRules 政策落文，不扩展本卡之外的规则系统。
- **依赖：** F-04 document-format、F-05 controlled-flow 与主 Agent 的 Domain 目标设计先完成。F-03 先确定合法布局、符号链接枚举及 production option 契约，F-01 source-ownership 随后据此落实唯一索引；不得形成 F-01 ↔ F-03 循环依赖。不删除任何被迁移模块，不单独决定 Domain 名称。
- **验收：** 源码树图、production option 与实际路径行为一致；新旧目录均有明确迁移/移除条件；新增负例准确失败。运行 FileRules 相关测试和 Backend typecheck。

##### F-04 `document-format.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/FileRules/document-format.md`；现有设计，所属 Domain 规划卡 DOM-B03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 定义 Project/Environment/Domain/内部设计/类型/测试文档格式及其元数据与认领要求，作为各设计写作和检查的共同契约。
- **当前代码联系：** 规则定义在当前正式文档；机械执行涉及 `Backend ENV/src/FileRules/sourceOwnership.cjs`、`validateDocumentRules.cjs`，语言落实还涉及 Compiler Parser/validator；各符号按主 Agent明确的设计归属分别实施。

- **当前（审查证据）：** 内部设计一级标题与逐行伪代码 basename 规则已有实现，但审查没有找到对应直接测试；若干可解析章节是否必须机械拒绝存在契约疑点。Domain 主文件必须具有来源认领且按格式被 ProjectDocuments/FileRules 处理。
- **目标/任务：** 将新建 Annotations、ProjectInspector 设计的文档纳入统一格式、入口索引和 source ownership；以现行 FileRules 格式要求为准，区分既有机械检查与尚需实现的检查，不由本卡削弱要求。给一级标题、伪代码认领/同名歧义规则加直接断言；Layout/Gateway 的接入说明仍归其内部设计，Domain 主文档只声明职责和公开契约。
- **依赖：** 结构 主 Agent 的 Domain 设计 确认 Review 拆分/退役及新 Domain 内部设计归属，Layout/Gateway 保持现行归属；现行硬规则不由本卡重定；只有实现边界不清时由主 Agent核实。
- **验收：** 新旧文档模板与目录图一致；格式检查只按已确认规则拒绝；对应正/负测试非空且可定位。运行 Backend FileRules/documentation tests 与 typecheck。

##### F-05 `controlled-flow.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/FileRules/controlled-flow.md`；现有设计，所属 Domain 规划卡 DOM-B03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 维护 Controlled Flow 语言对象、受支持语法和拒绝规则的唯一说明，供 Compiler 落实，不自己拥有解析器。
- **当前代码联系：** 规则定义在当前正式文档；机械执行涉及 `Backend ENV/src/FileRules/sourceOwnership.cjs`、`validateDocumentRules.cjs`，语言落实还涉及 Compiler Parser/validator；各符号按主 Agent明确的设计归属分别实施。

- **当前（审查证据）：** Parser `parse.cjs:164-170` 仍静默跳过 `phase`/`pretest`/`ai`/`human` 行，与 FileRules 的退役说明冲突；ViewState 把 UI Focus 混入 Compiler projection 类型；Validator 还保留无解析路径的 `request` 枚举；`alt/else/opt` 是支持的 Parser 结构但规则是否禁止未决。
- **目标/任务：** 按 LC-06 已确认的语言迁移/兼容政策定义正式语法、废弃输入诊断及条件表达规则；记录 ProjectionViewState 与 UI Focus 文档冲突，由主 Agent安排 Compiler 类型与 Context 契约的归属更新；本卡只改 FileRules 的语言说明；对退役枚举给出是否删除的证据结论。保持 FileRules 为语言规则唯一来源，Compiler Parser 的落实交给 C-06，不新增跨域私有 parser import。
- **依赖/边界：** 用户已确认：Controlled Flow 中旧 `phase/pretest/ai/human` 行退役并由 Parser 报错；Parser 继续支持 `alt/else/opt`，`switch/case` 是本项目写作约定而非拒绝其他结构的硬规则。F-05 记录唯一语言契约及测试场景；Compiler C-06 随后实现旧行诊断和直接自动化测试。`_docs/test` 的 `pretest` 元数据不属于 Controlled Flow 语法。F-05 不修改 Parser 或 Compiler 行为。
- **验收：** 文档样例、Parser 识别、validator 规则和 ViewState 类型逐项一致；已确认支持/拒绝行为有正反例。运行 Backend flow parse/validation tests、FileRules 测试和 typecheck。

#### Backend ENV → ProjectDocuments / Workspace

##### B-01 `source-assembly.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/ProjectDocuments/source-assembly.md`；现有设计，所属 Domain 规划卡 DOM-B02；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 定位并读取正式 Project/Bridge/Environment/Domain 文件，装配唯一 Controlled Flow source 并组合外层文档模型。
- **当前代码联系：** `Backend ENV/src/ProjectDocuments/readProject.cjs`、`Backend ENV/src/ProjectDocuments/loadProjectSource.cjs`、`Backend ENV/src/shared/controlledFlowText.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `readProject.cjs` 组合 `loadProjectSource()` 与 `loadWorkspaceDocs()`；文档把阅读投影误归给它，而实际投影在 `loadWorkspaceDocs.cjs:479-570`。`loadProjectSource.cjs:246-274` 已实现缺文件错误及 Bridge→Environment→Project stage 固定拼接，但缺少这些失败/顺序的直接测试；`envDirForFile` 在同 Domain 两处逐字重复。
- **目标/任务：** 在原已验收 source assembly 行为基础上补交用户确认的源码批注输入模型：只扫描固定装配的 Project/Bridge/Environment/Domain Markdown；按原文邻接 HTML marker 与唯一 `workspace-annotations` YAML fenced block 解析配对记录，严格验证 key 唯一、record 完整、`anchorText` 精确匹配 marker 后相邻原文；输出 sourceFile 与原始 UTF-8 半开字节 ranges，计算受编译文件路径+原始字节的非空 SHA-256 `sourceRevision`。后续同设计增量还必须提供 sourceFile/raw UTF-8 byte range 到 assembled source 同字节片段的 `sourceMap`；保持 `loadProjectSource()` string 契约，并由 `readProject()` 暴露 map。实现 `prepareAnnotationSelectionWrite()` 生成只更新 YAML 选择字段的候选和 `commitSourceUpdate()` 的 sourceRevision 冲突检测、路径校验、单文件原子替换；ProjectDocuments 不做方案语义验证或候选编译。YAML block 不得进入 Compiler Controlled Flow source；普通阅读文档剔除归 B-02。旧固定拼接/缺文件行为和回归测试继续保留。
- **依赖：** 主 Agent已确认 SourceAnnotationInput、ProjectDocumentModel sourceAnnotations/sourceAnnotationDiagnostics/sourceRevision 及 UTF-8 range 契约；此卡只提供源事实，不做 Compiler viewTarget 投影、App Bridge 写回、选择校验或文档阅读投影，不修改其他设计。
- **验收：** 保留历史批注解析/装配断言；新增 sourceMap 对 Bridge、Environment、Project 和 Domain pseudo 行的 UTF-8 等字节映射正例，并证明 fence/合成缩进/标题/分隔符无伪来源；选择候选只改目标选择值并保留其他记录/外围源码；未知 key 和结构错误拒绝；写入前修订变化、非编译输入路径、原子写失败均不得覆盖原文件，成功提交返回可重读的新 sourceRevision。主 Agent运行 ProjectDocuments 相关测试、Backend typecheck 与 `git diff --check`，之后按集成范围决定是否全量 Backend 测试。

##### B-02 `document-projection.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/ProjectDocuments/document-projection.md`；现有设计，所属 Domain 规划卡 DOM-B02；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 将正式文档转换为阅读模型、类型/引用/目录信息与原始 documentFacts，区分内部事实与对 UI 的投影。
- **当前代码联系：** `Backend ENV/src/ProjectDocuments/domainRefs.ts`、`Backend ENV/src/ProjectDocuments/extractInterfaceBodies.cjs`、`Backend ENV/src/ProjectDocuments/loadWorkspaceDocs.cjs`、`Backend ENV/src/ProjectDocuments/overviewSections.ts`、`Backend ENV/src/ProjectDocuments/parseDocParts.ts`、`Backend ENV/src/ProjectDocuments/parseEnvTypes.cjs`、`Backend ENV/src/ProjectDocuments/parseTypeDoc.ts`、`Backend ENV/src/ProjectDocuments/stepsToPseudo.cjs`、`Backend ENV/src/ProjectDocuments/structureMeta.cjs`、`Backend ENV/src/ProjectDocuments/typeRefs.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `validateWorkspaceDocs.test.mjs:136-190` 的行数排序循环因未调用 `prepareWorkspaceModel()` 而为空；Backend `overviewSections.ts` 只认中文标题，而 UI 镜像另认多种别名；设计认领和正文对 `readProject`/documentFacts 的责任表述交错；有几个导出未见消费者但不等于可删。
- **目标/任务：** 定义 ProjectDocuments 产出的 UI 阅读投影与仅供 Workspace/FileRules/Compiler 使用的内部 document facts 边界；读取 source-assembly 提供的 source annotation records，隐藏每篇阅读文档中的专用 YAML block，同时保留 marker 附近原文与稳定来源路径/range 关联；不重新解析/持有权威 annotation store。统一 overview aliases 的既定语义；源码统计空断言由 F-01 在其测试职责内修正，本卡复用真实准备结果，不重复修改同一断言。对未见消费者导出逐项核对全仓引用、测试和公开承诺，结论只能是保留或有证据的退役。
- **依赖：** overview alias 决策、source-assembly 和 ProjectInspector 数据来源已确认；涉及 UI Bridge 类型时先由提供方确定。
- **验收：** facts 不泄露到 UI wire DTO；排序/lineCount 测试迭代真实数据；Backend/UI 对标题行为有同一契约和对照测试；设计准确列出认领源文件。运行 Backend 文档测试、UI Bridge 相关测试与两侧 typecheck。

##### B-03 `project-workflows.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Workspace/project-workflows.md`；现有设计，所属 Domain 规划卡 DOM-B01；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 按明确顺序编排项目目录、读取、编译、规则检查和投影，构造快照/验证结果并保持请求内复用。
- **当前代码联系：** `Backend ENV/src/Workspace/catalogRoot.ts`、`Backend ENV/src/Workspace/compileProject.ts`、`Backend ENV/src/Workspace/projectDiscovery.ts`、`Backend ENV/src/Workspace/projectPath.ts`、`Backend ENV/src/Workspace/projectRequest.ts`、`Backend ENV/src/Workspace/projects.ts`、`Backend ENV/src/Workspace/validateWorkspaceDocs.cjs`、`Backend ENV/src/Workspace/prepareWorkspaceModel.cjs`、`Backend ENV/src/shared/compilationFiles.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `compileProject.ts:51-65` 实际先读取、编译，再经 prepare/validate 运行 FileRules；独立文档校验也先编译再查规则。设计伪代码给出的顺序及 `projectPath.ts`、`validateWorkspaceDocs.cjs` 实现映射不准确；projectRequest 400/422、非法项目名和缺 Project 文档缺少直接测试证据。
- **目标/任务：** 让每个 Workspace 用例按生产调用图描述 read→compile→prepare→FileRules→snapshot/outcome；明确校验失败、装配失败、成功且带 warning 的结果形态和通知触发条件。更新真实路径归属；补直接失败路径验证。核实 Compiler 是否实际读取快照文件，并据证据修订 shared-contracts 使用限制的集成建议。
- **依赖：** 依赖 ProjectDocuments、FileRules、Compiler 的已确认输入/输出；不把协议错误映射搬入 Workspace。
- **验收：** 伪代码顺序与源码调用链一致，失败/通知场景与 MCP/App Bridge 约定一致；有直接负例。运行 Workspace/Gateway 验证测试和 Backend typecheck。

#### Backend ENV → Compiler

##### C-01 `call-structure.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Compiler/call-structure.md`；现有设计，所属 Domain 规划卡 DOM-B04；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 构造 Interface 调用实例、作用域、步骤来源、分支与 await 续体，声明 CallNode/step 仅作为当前编译内引用的身份边界；源码批注身份由源文件标记与记录确定。
- **当前代码联系：** `Backend ENV/src/Compiler/flow/internal/callStructure.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `callStructure.cjs:84-100` 以父作用域、节点内容和 occurrence 生成 id；不同内容兄弟插入不影响已有 id，相同内容兄弟插入/重排可改变 occurrence。递归循环由声明栈拒绝；Parser 未生产 `branchArm.localId`；fallback 的唯一生产消费者不触发该分支。
- **目标/任务：** 已完成：CallNode/step ID 是编译内引用，不承诺跨修改持久身份，也不是批注锚点；补递归失败直接负例；核对 `localId` 无 Parser 生产路径并保留字段；因无删除证据保留兼容 fallback。
- **依赖：** 已由主 Agent确认 CallNode/step ID 不作为批注身份；DesignReview 使用源码标记与同文件批注记录。
- **验收：** 已通过 callStructure/sequenceOps/executionTree 25/25、Backend typecheck 与 `git diff --check`；独立审查确认未改 `callStructure.cjs`、未触碰 C-04 的 `flow/types.ts`。详见正式设计交付记录与执行台账。

##### C-02 `compile-pipeline.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Compiler/compile-pipeline.md`；现有设计，所属 Domain 规划卡 DOM-B04；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 协调语法/引用/结构/语义校验阶段，提供编译结果与失败数据，区分生产门面与兼容组合入口。
- **当前代码联系：** `Backend ENV/src/Compiler/compileFlow.cjs`、`Backend ENV/src/Compiler/flow/parse.ts`、`Backend ENV/src/Compiler/flow/types.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 伪代码把 CallStructure/引用解析放在不准确实现步骤且顺序与 Parser 实际构建相反；正式与兼容编译入口的警告合并不同，重复 PortIn warning 只在兼容路径有证据；Workspace 编译失败和 Compiler projection failure 的诊断保留程度不同。
- **目标/任务：** 以真实生产路径重写编译阶段图，分别标出正式门面和兼容入口，不把兼容行为泛化。依据已确认诊断契约定义每阶段输出、部分 source/IR 是否保留及 warning/error 转换；只在确认目标后统一重复诊断来源。把请求内文件复用承诺限定到确实实现的入口。
- **依赖：** 先由 `syntax-resolution.md`、`call-structure.md`、`semantic-validation.md` 给出输入/输出和错误语义；行为决定由主 Agent 确认。
- **验收：** 文档伪代码每一步映射到生产模块；不同入口差异显式且无矛盾；失败/重复告警用已有或新增测试保护。运行 Compiler pipeline/parse/Workspace tests 与 Backend typecheck。

##### C-03 `compiler-entry.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Compiler/compiler-entry.md`；现有设计，所属 Domain 规划卡 DOM-B04；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 组织 Compiler 兼容出口、CJS/TS 桥接与正式跨域门面的关系，限定导出及加载环境的兼容承诺。
- **当前代码联系：** `Backend ENV/src/Compiler/flow.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 正式 Workspace 门面和 `flow.cjs` 兼容入口已区分；`flow.cjs` 还提供 CommonJS 与 `root.Flow` UMD 分支，仓内只发现 CommonJS 消费，未证明仓外兼容义务或全局执行环境契约。
- **目标/任务：** 对外 API、内部测试/兼容入口、TS 桥接和 UMD 的范围分别列清；核对仓内包导出、脚本和文档引用，并将仓外承诺作为主 Agent 待确认项。只有兼容义务确认后才收窄导出或删除 UMD 分支。
- **边界/依赖：** 本卡不自行决定是否破坏外部消费者；不以“仓内没有引用”作为删除证据。
- **验收：** 所有受支持入口的签名、环境条件和错误/返回类型可定位；新增测试覆盖保留的入口；任何删除都有兼容确认。运行 Compiler facade tests 和 Backend typecheck。

##### C-04 `flow-projection.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Compiler/flow-projection.md`；现有设计，所属 Domain 规划卡 DOM-B04；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 从 FlowIR/CallStructure 构造 Control Flow、StageMap topology、执行树/语义行等权威逻辑投影，不生成浏览器几何。
- **当前代码联系：** `Backend ENV/src/Compiler/flow/project.ts`、`Backend ENV/src/Compiler/flow/emit.ts`、`Backend ENV/src/Compiler/flow/index.ts`、`Backend ENV/src/Compiler/flow/internal/stageTopology.cjs`、`Backend ENV/src/Compiler/flow/internal/collapse.cjs`、`Backend ENV/src/Compiler/flow/internal/deriveStayEdges.cjs`、`Backend ENV/src/Compiler/flow/internal/emit.cjs`、`Backend ENV/src/Compiler/flow/internal/emitAsyncFrames.cjs`、`Backend ENV/src/Compiler/flow/internal/emitRuntime.cjs`、`Backend ENV/src/Compiler/flow/internal/emitWalk.cjs`、`Backend ENV/src/Compiler/flow/internal/emitWires.cjs`、`Backend ENV/src/Compiler/flow/internal/envVisualOrder.cjs`、`Backend ENV/src/Compiler/flow/internal/executionTree.cjs`、`Backend ENV/src/Compiler/flow/internal/index.cjs`、`Backend ENV/src/Compiler/flow/internal/projectNoteSegments.cjs`、`Backend ENV/src/Compiler/flow/internal/sequenceModel.cjs`、`Backend ENV/src/Compiler/flow/internal/sequenceOps.cjs`、`Backend ENV/src/Compiler/flow/internal/stayTree.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 文档声明空 `graph` 字段已移除，但 `collapse.cjs:88-97,149-158` 及兼容 `index.cjs:18-28` 仍返回 `graph: ""`；Stage topology 的输入类型在 Backend `stageTopology.cjs:109-117` 中没有为 root kind 生成可供 UI 生产链消费的语义字段，构成 UI `stage-map.md` 阻塞发现的提供方。
- **目标/任务：** 在本单元内定义 Stage topology 的权威 producer DTO，新增 `inputKinds: Record<inputPortId, "scope" | "in">` 并与 `ids.inputs` 一一对应；与 Stage/transition/input/output/navigation 一并由 Backend 生产，不得由 UI 猜测或通过测试 wrapper 注入。另按本设计增量实现 `projectSourceAnnotations()`：消费 C-06 语义节点 UTF-8 sourceRange 与 ProjectDocuments sourceMap/records，仅为唯一可靠匹配生成当前 Flow elementRef；模糊/缺失映射只保留 document target，不 fuzzy-match、不以显示 ID 做批注身份。同步实际仍存在的 graph 占位字段契约，删除字段必须经过所有消费者核查。
- **依赖：** 主 Agent已确认保留 scope/in，并决定将 inputKinds 加入 Alpha 1.0.002。C-04 仅交付 Backend producer/type/tests；OpenAPI、route/UI DTO 由后续 G-02 按该契约更新，UI 消费由对应 U 卡完成。
- **验收：** Backend 真实生产 topology 能表达根类型；本设计输出与 Compiler types 一致；OpenAPI/wire 映射由 G-02、Workspace 接纳由 B-03、全链验收由主 Agent完成；graph 现状文档不再谎报已删。运行 `stageTopology`/projection tests 和 Backend typecheck。

##### C-05 `semantic-validation.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Compiler/semantic-validation.md`；现有设计，所属 Domain 规划卡 DOM-B04；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 执行 FlowIR 硬性语义、调用/返回/变量时间轴与 Stage 投影检查，输出来源明确、阻断与展示含义准确的诊断。
- **当前代码联系：** `Backend ENV/src/Compiler/flow/internal/validatePlan.cjs`、`Backend ENV/src/Compiler/flow/internal/judge.cjs`、`Backend ENV/src/Compiler/flow/internal/validateStageProjections.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `validatePlan.cjs` 把 IR warnings 加入阻断 errors，而 Compiler facade 同时原样返回 warnings；Workspace 和 MCP 再分别传播/合并，导致同源诊断可同时出现在 error/warning 通道。`validateStageProjections()` 缺 projection function 时静默通过；judge 规则无具名直接测试。
- **目标/任务：** 按主 Agent 已在 `semantic-validation.md` 与 Workspace `diagnostic-outcome.md` 确认的契约，保留 `errors/warnings` 字符串结果形状；严格编译把 Parser `ir.warnings` 仅作为阻断 errors 暴露；按完整消息文本去重且 error 优先，不引入结构化 ID/wire 字段。无流程或无 Stage 可跳过投影；有 Stage 却缺 projectIr 必须报错。为 judge 规则和投影失败分类补直接测试。
- **依赖：** C-01、C-06；Compiler→Workspace 诊断契约已由主 Agent确认并记录于正式设计；本单不修改 Workspace/Gateway。
- **验收：** 完全相同的消息只出现在一个等级通道，严格 Parser 诊断保持阻断；projection 缺失/异常/空结果行为有明示且直接测试；文档解释错误阶段保留。运行 Compiler validation、Workspace、Gateway validate tests 和 Backend typecheck。

##### C-06 `syntax-resolution.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Compiler/syntax-resolution.md`；现有设计，所属 Domain 规划卡 DOM-B04；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 解析 Controlled Flow 声明和步骤，解析名称/Event/Bridge 引用，形成与语言规则一致的 IR/引用结果。
- **当前代码联系：** `Backend ENV/src/Compiler/flow/internal/parse.cjs`、`Backend ENV/src/Compiler/flow/internal/resolve.cjs`、`Backend ENV/src/Compiler/flow/internal/shared.cjs`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** Parser 静默剥离 `phase/pretest/ai/human` 与 `controlled-flow.md` 退役规则矛盾；Bridge `cross` 目标引用失败目前一概豁免，但普通查找严格性和豁免适用边界待决；handlerGroups 的 `displayFrame` 由消费者默认推导而非 Parser 明示。
- **目标/任务：** 执行已确认语言决策，将旧语法处理与 FileRules 完全对齐；把 Bridge outbound-only 合法豁免与“声明/显式引用了缺失目标”分开描述和验证；明确 displayFrame 属于 Parser 语义还是消费方呈现默认。源码批注投影增量还要求所有真实源行节点（含 step/annotate）携带相对于 `compileFlow()` 完整 UTF-8 输入的半开 `sourceRange`；允许 `shared.cjs` 通过可选 source-line metadata 配回 Interface-body 来源行，缺参时旧行为不变。合成/推导节点不伪造范围，分支 arm 保持当前 shape；不改变节点语义、身份或 wire shape。
- **依赖：** `controlled-flow.md` 的语法决定和 Bridge 缺失引用行为须先由主 Agent确定；本单元不得私自选兼容策略。
- **验收：** Parser/resolvePlan/validator 对每种已确认输入有正反例；输出类型与文档伪代码匹配；handlerGroups 默认语义可追踪。运行 parse/resolve/validate tests 和 Backend typecheck。

#### Backend ENV → DesignReview

##### D-01 `annotation-session.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/DesignReview/annotation-session.md`；现有设计，所属 Domain 规划卡 DOM-B05；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 校验源码批注记录、marker 引用和候选方案；源码是批注事实，Human 选择由 Workspace 写回源文件，不维护进程内 AnnotationSet。
- **当前代码联系：** legacy `Backend ENV/src/DesignReview/store.ts`、`Backend ENV/src/DesignReview/targetValidation.ts`；Gateway 迁移来源 `Backend ENV/src/DesignReview/annotationRoute.ts` 由 G-02 接手。D-01 目标源码 `Backend ENV/src/DesignReview/sourceRules.ts` 与规则直接测试属于本设计。

- **当前（审查证据）：** Store 在 `sets.set()` 前校验并原子替换 AnnotationSet；MCP adapter 组合当前项目读取和旧 target validation。该实现是历史事实，目标不再使用进程内批注集。
- **目标/任务：** 实现 `validateSourceAnnotations(records)` 与 `validateAnnotationSelection(records, annotationKey, solutionId)` 两个纯规则接口，只验证 DesignReview 拥有的 kind/severity/placement、正文/方案字段、唯一 solution id、描述批注无方案及选择引用；不重做 ProjectDocuments 的结构校验，不读 sourceRevision/文件，不编译或适配协议。保留现行 Store/targetValidation/route 实现供未迁移的旧消费者；旧 Store 只在 G-01/G-02/G-03/G-06 全部迁走后由同设计后续增量退役，annotationRoute 由 G-02 唯一迁移。
- **依赖：** C-01/C-04 已确认 CallNode/step ID 不是源码批注身份，B-01/B-02 已提供源码记录与读取投影；用户已确认原文旁 marker、同文件 YAML 区及 UI 选择写回方向。D-01 不承担 App Bridge DTO/version/status（Alpha 1.0.002 已获授权，精确 wire 归 G-02/G-04），只返回 `AnnotationRuleResult { ok, diagnostics }`。
- **验收：** 每种枚举/空正文/重复方案 id/描述方案/未知选择都有独立正反例；多条记录诊断完整且带 sourceFile/key；缺 key、歧义 key、错误 solution 和 null 清除行为有直接测试；接口不改输入、不抛异常、不依赖文件/Store/Compiler/Gateway；遗留 Store 与旧路由未被本卡破坏。主 Agent运行 D-01 定向测试、Backend typecheck、diff checks，按集成范围再跑 Backend 全量。

#### Backend ENV → Gateway

##### G-01 `annotation-tool.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Gateway/annotation-tool.md`；现有设计，所属 Domain 规划卡 DOM-B06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 记录旧 MCP `annotate_workspace` 工具的迁移/退役；Agent 批注通过普通源码编辑完成，不在 MCP 建立 AnnotationSet。
- **当前代码联系：** `Backend ENV/src/Gateway/mcpAnnotationTool.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** MCP annotate 伪代码漏写实际先 `Workspace.loadProject()` 再全量 target validation、最后原子替换；没有专门工具外壳测试，severity 默认值未在本设计重复声明。批注业务状态属于 DesignReview。
- **目标/任务：** 移除工具注册、参数 schema 与 submit adapter，更新 MCP 工具清单和测试；保留可追踪退役记录，不用其他 MCP 工具继续写批注集合。
- **边界/依赖：** Agent 普通编辑项目源码；不实现 App Bridge 选择写回链，由 G-02/W-01/D-01 协调。
- **验收：** MCP 清单不含 submit；旧工具名按既有 JSON-RPC unknown-tool 规则报错；批注源码解析/展示不依赖此 adapter。

##### G-02 `app-bridge.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Gateway/app-bridge.md`；现有设计，所属 Domain 规划卡 DOM-B06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 将 Workspace/DesignReview 的公开数据映射到 App Bridge HTTP/JSON/SSE 路由与 OpenAPI wire 契约。
- **当前代码联系：** `Backend ENV/src/Gateway/projectsRoute.ts`、`Backend ENV/src/Gateway/projectRoute.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** App Bridge 设计总体与生产 route 和 OpenAPI 契约相符；SSE 只发项目名，UI 随后重新请求快照。StageMap producer 当前缺 `scope/in` root kind；App Bridge/UI DTO 也没有该字段。Annotation request 存在模型命名疑点。
- **目标/任务：** 在不推翻现有 HTTP/SSE 生命周期的前提下，把 C-04 topology 与源码 AnnotationView / AnnotationChoiceRequest 映射进唯一 OpenAPI/DTO 契约；定义 UI request→snapshot/projection 的一致类型；区分 SSE invalidation event 和 ProjectSnapshot；明确 stale revision、无效 key/solution 的 HTTP 状态映射。
- **依赖：** C-04 完成后再定稿 DTO；用户已授权批注读取/选择改为源文件事实，并授权主 Agent 将此 breaking wire 契约升级至 Alpha 1.0.002。G-02 同步更新 OpenAPI、Backend route、UI DTO 与 contract tests；其他 Alpha 1.0.001 route/event 语义保持冻结。
- **验收：** OpenAPI、Backend serialization、UI wire DTO、SSE 消费/重取流程一致；contract tests 覆盖真实 scope/in production payload 和错误状态；运行 Backend contract tests/typecheck，UI Bridge tests/typecheck。

##### G-03 `clear-annotation-tool.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Gateway/clear-annotation-tool.md`；现有设计，所属 Domain 规划卡 DOM-B06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 记录旧 MCP 批注清理工具退役；源码批注删除由 Agent 普通文件编辑完成。
- **当前代码联系：** `Backend ENV/src/Gateway/mcpClearAnnotationsTool.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** Gateway 清理路径调用 DesignReview clear，幂等回执和工具注册与设计一致；缺少纯空白 project 输入的直接测试，不存在项目时返回空集合回执且不编译项目。
- **目标/任务：** 移除 `clear_workspace_annotations` 注册/schema/adapter；源码删除批注时删除 marker 与 YAML record，不保留后端清理副本。
- **依赖：** G-04 工具注册更新；ProjectDocuments/Compiler 已确立源码事实模型。
- **验收：** MCP 清单不含 clear；旧工具名按既有规则报错；源码删除能在编译批注视图中反映。

##### G-04 `json-rpc-surface.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Gateway/json-rpc-surface.md`；现有设计，所属 Domain 规划卡 DOM-B06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 实现 MCP HTTP/JSON-RPC 握手、工具清单/分发、通知/请求和协议错误映射。
- **当前代码联系：** `Backend ENV/src/Gateway/mcpRoute.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `mcpRoute.ts:17-21` 把无 id 通知归一成 `id:null` 并回响应；带 id `ping` 在 `:81-88` 被静默丢弃；无效请求对象/批量输入错误分类不完整，传输级测试稀少。
- **目标/任务：** 依已确认的 MCP/JSON-RPC 版本准确处理 request id、notification、ping、batch、parse/invalid request、unknown method/tool 与未捕获异常；保留工具自身 `isError` 业务约定，不把 notification 回包或工具结果与 JSON-RPC error 混淆。对错误分类不能确认的兼容问题先返回主 Agent。
- **依赖：** 主 Agent先批准协议兼容行为；Gateway 保留 Domain，目录/命名整理不构成 wire semantics 变更授权。
- **验收：** 针对每种 request/notification/ping/batch/error 的协议测试验证 id/响应数/错误码；尤其无 id 的 tools call 不回包、带 id ping 有关联成功响应。运行 MCP route tests 和 Backend typecheck。

##### G-05 `migration-ownership.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Gateway/migration-ownership.md`；现有设计，所属 Domain 规划卡 DOM-B06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 启动独立 HTTP 服务、转换 Node/Fetch 请求响应、挂载路由、关闭进程与传播断连取消。
- **当前代码联系：** `Backend ENV/src/Gateway/server.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 实际 `Gateway/server.ts` 只做 Node HTTP↔Fetch 转换、取消信号与路由分发，不持有项目/批注状态；设计文件名与正文偏 migration ownership 且入口不明显。Backend Architecture 当前把 Gateway 描述为 Domain。
- **目标/任务：** 保留 Gateway Domain，把本设计准确描述为 HTTP server composition 边界；只认领 server.ts 本身的转换/生命周期与调用。route registry、App Bridge/MCP handler 的各自设计归属由主 Agent整合，不能扩展本设计认领。若保留 Gateway Domain，明确它拥有接入/协议适配技术职责，不为了维持 Domain 分类添加业务行为。
- **依赖：** Gateway Domain 保留已确定；公开用例/协议契约仍按对应局部决定确认，本卡不改邻域。
- **验收：** server/route/handler 源码认领完整，协议入口无领域状态，Project/Architecture/Backend entry 的集成更新列入主 Agent项目级变更；运行 Gateway route/contract tests 和 Backend typecheck。

##### G-06 `read-annotation-selections.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Gateway/read-annotation-selections.md`；现有设计，所属 Domain 规划卡 DOM-B06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 记录旧 MCP 方案选择查询工具退役；Agent 直接读取源文件中的批注记录和 Human 选择。
- **当前代码联系：** `Backend ENV/src/Gateway/mcpAnnotationSelectionsTool.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** MCP 查询将 Store selection 投影为 `selectedSolutionId` 与 `selectedSolution`，伪代码漏掉后者；没有空 AnnotationSet/缺 project/失败包装的直接测试。公开写路径保证引用有效，但未定义内部失配时的投影。
- **目标/任务：** 移除 `read_workspace_annotation_selections` 注册/schema/query adapter 和旧数据类型；Human 选择随 YAML record 保存，Agent 从项目文件读取。
- **依赖：** D-01 确认源选择记录；G-04 更新工具清单和 unknown-tool 测试。
- **验收：** MCP 清单和类型不再包含此工具；未知工具按协议报错；源码能表达已选/未选方案状态。

##### G-07 `validate-tool.md`

- **正式路径/负责方：** `_docs/_Backend-ENV/Gateway/validate-tool.md`；现有设计，所属 Domain 规划卡 DOM-B06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 适配 MCP Validate 到 Workspace 验证用例，投影诊断及成功通知条件，区分业务失败与协议异常。
- **当前代码联系：** `Backend ENV/src/Gateway/mcpValidateTool.ts`、`Backend ENV/src/Gateway/projectUpdates.ts`、`Backend ENV/src/Gateway/projectUpdatesRoute.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 测试树把 `serveValidate()` 成功刷新/失败不刷新标为已测，但现存测试只测工具名或直接测 SSE publisher；缺 MCP validate 调用测试。缺 Project 文档时可能无诊断；异常未转 JSON-RPC error；errors/warnings 拼接会重复同源问题；业务 `ok:false` 是否 `isError:true` 未定义。
- **目标/任务：** 按 B-03/C-05/G-04 已批准契约实现 validate request→Workspace ValidationOutcome→MCP result/error，并在仅成功时发布 project invalidation；缺 Project/装配失败返回有意义且不伪装为业务诊断的结果。重建测试树，直接调用工具路由覆盖非法输入、warning-only success、errors、异常、通知条件及 diagnostics 去重。
- **依赖：** B-03/C-05/G-04 决定诊断、异常与 `isError` 语义后执行；不在本单自选。
- **验收：** validate 工具端到端测试直接验证 Gateway 层条件；测试清单不得声称未测试行为已完成；SSE event 仍只表示失效，UI 后续重取。运行 MCP validate/route/Workspace tests 和 Backend typecheck。

#### UI ENV → Layout / Context

##### U-01 `framework-entry.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Layout/framework-entry.md`；现有设计，所属 Domain 规划卡 DOM-U01；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 维护 Next page/layout/API 薄入口、UI 同源 HTTP 代理与全局样式装配，遵守独立 Environment 边界。
- **当前代码联系：** `UI ENV/src/Layout/framework/**`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 正式设计称 UI API route 导出/调用 Backend handler；实际 `app/api` 是同源 HTTP thin proxy，不能 import Backend source。薄入口检查已有，但其测试只覆盖合成页面入口且不解析 route/proxy 语义；跨 Domain 全局 CSS 装配也未说明。
- **目标/任务：** 将本设计定位为 Next/HTTP adapter：项目 UI 只通过 OpenAPI 对应的 Backend HTTP 契约，route 只校验必要路径并转发请求/响应；清楚登记 pages、SSE、错误传递、全局 CSS 及框架生命周期归属。页面 composition 属 workbench 设计，不在这里声明 Review/Domain handler。
- **依赖：** G-02 App Bridge wire contract；Layout 保留 Domain，`source-layout.md` 既有源码认领规则不变；按 G-02 已确认契约澄清 Next adapter 职责。
- **验收：** route 真实行为、代理设计和 no-cross-env-import 门禁一致；至少直接验证代理 URL/method/body/status/SSE 传递；不得导入 Backend 源码。运行 UI route/contract tests 和 UI typecheck。

##### U-02 `workbench.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Layout/workbench.md`；现有设计，所属 Domain 规划卡 DOM-U01；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 组合工作台各 Domain 能力，维护分栏、拖动、比例持久化与框架生命周期，不拥有项目或 Focus。
- **当前代码联系：** `UI ENV/src/Layout/components/FlowWorkbench.tsx`、`UI ENV/src/Layout/workspace/useWorkbenchLayout.ts`、`UI ENV/src/Layout/layoutSettings.ts`、`UI ENV/src/Layout/layout.css`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 页面组合仍有活动的旧 overview ratio 输入，而设计将其描述为旧字段；拖动算法有测试引用但无组件消费者依据；separator ARIA min/max 与实际比例不同步，持久化恢复时序缺直接测试。
- **目标/任务：** 将 Layout 行为收窄为 Workbench composition、分栏和生命周期；查清 ratio 的唯一持久化模型与旧键兼容，删除已无消费者算法只能在同单元完成 consumer/测试核查后进行。完善动态 divider 可访问性和保存/恢复状态，不把项目/Focus状态移入 Workbench。
- **依赖/边界：** U-03 `project-context.md` 持有项目/Focus；本单不实现 Context 状态或重做 UI Domain 拆分。
- **验收：** 组合组件没有业务语义状态；ratio 加载/拖动/保存/恢复及键盘/ARIA 行为有组件级验证；旧算法去留有引用证据。运行 Workbench tests、UI typecheck 和 lint。

##### U-03 `project-context.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Context/project-context.md`；现有设计，所属 Domain 规划卡 DOM-U02；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 维护当前项目/快照、阅读位置、Stage 目录与唯一 Focus，提供公开导航并处理异步请求、更新及恢复。
- **当前代码联系：** `UI ENV/src/Context/documentNavigation.ts`、`UI ENV/src/Context/useContextController.ts`、`UI ENV/src/Context/useContextLifecycle.ts`、`UI ENV/src/Context/persistContext.ts`、`UI ENV/src/Context/model.ts`、`UI ENV/src/Context/useContextFocus.ts`、`UI ENV/src/shared/bridge/**`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 项目 Focus 状态由 `useContextController` 持有；生命周期/异步事件链和 localStorage 往返缺直接 hook/组件覆盖。Context 从 Documents 组件模块导入展示类型；同名项目恢复优先级未定义。ReviewHostReady 事件在源码不存在，实际由 `FlowWorkbench` 直接组合挂载。
- **目标/任务：** 明确 Context 是唯一 project/focus/read-location owner，对外提供可供 Documents、Diagram、Annotations、ProjectInspector 调用的导航/selection interface；移除不存在的 Review host-ready 事件合同，改为实际 composition/props 调用；UI shared 类型移到中立 wire/view Type 所有者，避免 Context 依赖 Documents 实现模块。
- **依赖：** 主 Agent 的 Domain 设计 新 UI Domain 与 composition 确定；U-04、Annotations 和 ProjectInspector 的消费者接口按提供者契约迁移。
- **验收：** Project change、Focus、reveal revision、异步事件取消、localStorage restore 和同名项目选择优先级都有明确测试/文档；consumer 通过公开 Context interface。运行 Context hook tests、UI typecheck。

##### U-04 `project-selection.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Context/project-selection.md`；现有设计，所属 Domain 规划卡 DOM-U02；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 呈现项目目录、加载/错误与项目选择，将用户选择交给 Context 的唯一状态所有者。
- **当前代码联系：** `UI ENV/src/Context/context.css`、`UI ENV/src/Context/ProjectDockBar.tsx`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `project-selection.md` 事件/接口图与真实组件 props 传递不一致；测试树把 selector 行为标为完成但没有对应 UI 行为测试；原生 select 的无障碍保证没有被写成设计契约。
- **目标/任务：** 按实际 Select→Context→Backend catalog 流程重写接口图和伪代码，明确加载/失败/重试/选择后 Focus 初始化；补真实 selector 的键盘/屏幕阅读器及选择行为测试，并修正测试树归属/状态。
- **依赖：** U-03 Context 的 project selection contract；不得让 selector 保存第二份项目权威状态。
- **验收：** 图中每条跨 Domain 调用是接收方公开接口；props/event 与源码一致；测试树状态由真实 selector test 支持。运行 UI project-selection tests/typecheck。

#### UI ENV → Documents

##### U-05 `design-distribution.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Documents/design-distribution.md`；现有设计，所属 Domain 规划卡 DOM-U03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 呈现 Environment/Domain/内部设计的源码行数与文件分布，维护筛选/键盘交互并请求 Context 导航。
- **当前代码联系：** `UI ENV/src/Documents/components/DomainDesignDistribution.tsx`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 三层导航、筛选、SVG 比例/避让、键盘和 Focus 场景没有对应测试；禁用测试状态点后组件仍接收 status 参数并保留样式；分布组件从兄弟组件实现文件导入类型。
- **目标/任务：** 作为正式文档设计发现/分发视图，明确 Domain/设计入口的来源和与新 ProjectInspector 的目录/检查信息边界；去除确实已禁用的状态路径或恢复其正式职责（依据 source/docs current consumer）；把共享 Type 放在 Documents public/type contract，而非兄弟组件实现；覆盖筛选、键盘、SVG 缩放/避让与 Focus。
- **依赖：** 主 Agent 的 Domain 设计 Documents / ProjectInspector information ownership；与 ProjectInspector 链接正式入口，不把检查面板状态搬入 Documents。
- **验收：** 三层路径和键盘可操作性经组件测试；源码/设计入口的链接可解析；禁用状态无死参数/样式；UI typecheck/test/lint 通过。

##### U-06 `docs-surface.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Documents/docs-surface.md`；现有设计，所属 Domain 规划卡 DOM-U03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 组合 Project/Environment/Domain 文档阅读面、正文/类型/测试阅读与局部展开，消费唯一 Focus。
- **当前代码联系：** `UI ENV/src/Documents/useDocsPanelLayout.ts`、`UI ENV/src/Documents/useDocumentScrollEdges.ts`、`UI ENV/src/Documents/components/ProjectOverviewCard.tsx`、`UI ENV/src/Documents/components/EnvironmentPanel.tsx`、`UI ENV/src/Documents/components/OverviewSectionsView.tsx`、`UI ENV/src/Documents/components/MarkdownView.tsx`、`UI ENV/src/Documents/components/DesignDescription.tsx`、`UI ENV/src/Documents/components/TestsTree.tsx`、`UI ENV/src/Documents/components/TypeRichText.tsx`、`UI ENV/src/Documents/components/TypeHover.tsx`、`UI ENV/src/Documents/components/PhaseTestsTable.tsx`、`UI ENV/src/Documents/documents.css`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 内部设计切换时 Interface 展开/Focus 清理有两条行为路径；测试树归属与实现清单不自洽；阅读、IntersectionObserver 等多项契约缺 DOM/行为测试；残留旧概览注释/导入；TestsTree 默认首项选择规则未说明。
- **目标/任务：** 闭合文档阅读状态从 Context 输入、展开/折叠与 Focus 输出的单一路径；将 overview/diagnostic/tests/types 检查信息交给 ProjectInspector，Documents 只负责文档内容、目录和测试正文阅读；删改过时注释/导入并明示首项选择规则。
- **依赖：** U-03 Context Focus interface 与新 ProjectInspector 数据/导航界面先冻结。
- **验收：** Domain 切换、Focus/展开状态、空文档、目录选择和观察器清理有组件行为测试；TestsTree 规则与测试树/设计相符。运行 Documents tests/typecheck/lint。

##### U-07 `interface-pseudocode.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Documents/interface-pseudocode.md`；现有设计，所属 Domain 规划卡 DOM-U03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 呈现接口原始步骤、来源编号与分段，在可见接口与图形 anchor 之间绘制文档连接。
- **当前代码联系：** `UI ENV/src/Documents/components/InterfaceExplanation.tsx`、`UI ENV/src/Documents/components/PseudoDiagramConnectors.tsx`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 伪代码/跨栏 connector 无组件渲染测试；同 basename 源码会使编号来源混淆；Documents step type 与上游 Source/Backend 类型存在多套真相；basename 匹配弱化身份；连接层轮询持续运行。
- **目标/任务：** 以 Backend ProjectDocuments/Compiler 提供的 canonical file identity + interface step identity 为唯一数据关联；UI wire/view types 只做明确映射，不自行靠 basename 配对；针对同 basename 多文件显示正确来源/编号。将 connector 更新改为有明确失效信号/停止条件的机制，或证明轮询生命周期和频率符合资源预算。
- **依赖：** B-02 文档模型、C-01 step identity、G-02 wire contract；跨域字段变化在本单之外由主 Agent安排。
- **验收：** 同 basename、多 Interface step、折叠展开和 connector 渲染有真实 DOM/组件测试；source path 可追溯，轮询/观察器停用条件有测试。运行 UI Documents tests/typecheck。

##### U-08 `source-tree.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Documents/source-tree.md`；现有设计，所属 Domain 规划卡 DOM-U03；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 把真实源码路径/行数列表投影为可折叠目录树，负责展示排序、编号保留与比例背景。
- **当前代码联系：** `UI ENV/src/Documents/components/SourceTree.tsx`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** SourceTree 排序、压缩、编号、背景比例没有行为测试；name tie-break 与 Backend 完整路径排序键不同；零行文件/无子项目录保留语义未说明。
- **目标/任务：** 以 Backend canonical path 与列表索引作为来源身份/编号输入；保留 UI 树内展示排序，除非另有获准的行为变更，不强制其与 Backend 平铺列表次序相同；明确空文件、空目录展示和背景比例算法；将新 ProjectInspector 的 source/test/type 检查链接为导航而非复制 SourceTree 数据。
- **依赖：** B-02/B-03 的 source facts 与 source order contract；U-03 Context Focus contract。
- **验收：** 多同名/同路径 tie-break、折叠压缩、空节点和缩放在组件测试中稳定；前后端排序输入一致。运行 UI SourceTree tests/typecheck。

#### UI ENV → Diagram

##### U-09 `flow-animation.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Diagram/flow-animation.md`；现有设计，所属 Domain 规划卡 DOM-U06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 驱动图实例的 SVG morph/reveal/光点/await/Stage IO 动画，处理并发代次、取消和终态资源清理。
- **当前代码联系：** `UI ENV/src/Diagram/morphSvg.ts`、`UI ENV/src/Diagram/morphGeometry.ts`、`UI ENV/src/Diagram/pathSpark.ts`、`UI ENV/src/Diagram/animationWait.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 宿主 generation/串行/取消、reduced-motion 最终提交、await 动画恢复高度、morph/pathSpark 异常与取消清理均无直接测试；统一 Web Animation waiter 的文字与主 morph 路径不同。
- **目标/任务：** 按动画真实宿主生命周期说明 generation、并发串行、取消、重复触发、reduced-motion、DOM 清理与最终状态提交；不让被取消动画留下中间高度/路径；修正文档和实现主路径的差异，必要时只统一真正共用的 waiter。
- **依赖：** Diagram geometry/model contract 不变；UI component tests environment 可驱动 animation clock。
- **验收：** 每个生命周期终态（完成、取消、宿主卸载、reduced motion、异常）有可重复测试并检查最终 DOM/样式及 listener/timer 清理；运行动画/Diagram tests 和 UI typecheck。

##### U-10 `geometry-control-scene.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Diagram/geometry-control-scene.md`；现有设计，所属 Domain 规划卡 DOM-U06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 将 Backend Control Flow 模型转换为浏览器场景，完成空间布局、展开与最终几何输出。
- **当前代码联系：** `UI ENV/src/Diagram/geometry/awaitBars.ts`、`UI ENV/src/Diagram/geometry/buildMeta.ts`、`UI ENV/src/Diagram/geometry/domainColors.ts`、`UI ENV/src/Diagram/geometry/drawingElements.ts`、`UI ENV/src/Diagram/geometry/environmentDisplay.ts`、`UI ENV/src/Diagram/geometry/layout/expandInterfaceInScene.ts`、`UI ENV/src/Diagram/geometry/layout/extract/tabs.ts`、`UI ENV/src/Diagram/geometry/layout/frameGeometry.ts`、`UI ENV/src/Diagram/geometry/layout/fromGraph.ts`、`UI ENV/src/Diagram/geometry/layout/overlayGeometry.ts`、`UI ENV/src/Diagram/geometry/layout/reserveEnvLabelSpace.ts`、`UI ENV/src/Diagram/geometry/layout/rhythm.ts`、`UI ENV/src/Diagram/geometry/layout/stageRailGeometry.ts`、`UI ENV/src/Diagram/geometry/layout/tightenActors.ts`、`UI ENV/src/Diagram/geometry/litTimeline.ts`、`UI ENV/src/Diagram/geometry/materialize/materializeScene.ts`、`UI ENV/src/Diagram/geometry/messageLabelPlace.ts`、`UI ENV/src/Diagram/geometry/metrics.ts`、`UI ENV/src/Diagram/geometry/palette.ts`、`UI ENV/src/Diagram/geometry/projectScene.ts`、`UI ENV/src/Diagram/geometry/types.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** `buildSceneMeta` active 默认回退、缺失上游 ID 的最终失败点、Interface 展开过滤 module actor 未在文档写明；临时 await 范围与最终 await 激活共用函数；展开范围框不作为 obstacle 是现有约定；几何接线需与相邻设计一致。
- **目标/任务：** 仅消费 Backend Control Flow 逻辑模型并把几何容错限定为 presentation fallback；写明 active/default 语义、invalid ID 的 fail-fast 所在层、module actor 筛选与 await 临时/最终范围差异；保持展开范围框不作为 obstacle 的约定，其他 obstacle 生产归属按主 Agent确认的几何契约落实。
- **依赖：** C-04 projection semantics、主 Agent先确定的 U-12 overlay routing obstacle interface（契约先定，不等待 U-12 实现）；不能用坐标反推调用语义。
- **验收：** scene metadata/invalid id/filter/await 范围有固定测试；所有 route obstacle 由明确的几何接口传入。运行 Control scene/Diagram tests 和 UI typecheck。

##### U-11 `geometry-stage-map.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Diagram/geometry-stage-map.md`；现有设计，所属 Domain 规划卡 DOM-U06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 布局 StageMap 状态、入口/出口和转移几何，消费明确 topology/端口顺序并保证路径与端点一致。
- **当前代码联系：** `UI ENV/src/Diagram/geometry/stageMapLayout.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 端口重排后只更新 edge 首尾点，ELK 中间 bendPoints 可能仍以旧位置计算；Backend 与 UI 的 event label 缩写规则不同，可能使 ControlPortOrder 找不到键；兼容 `buildStageMapEdges()` 不接受 ControlPortOrder，跨页边静默跳过。
- **目标/任务：** 端口排序结束后重新路由或重算曲线，使端点与中间路径一致；将 event label canonicalization 移至双方共用的 wire key/提供者契约，避免 UI 自行猜短名；明确跨页边 omit/warning 的产品呈现；保留旧摘要 API 仅限有测试/兼容消费者时。
- **依赖：** C-04 topology + G-02 DTO canonical label settled；与 `stage-map.md` 同一业务语义，但本卡只负责 geometry contract。
- **验收：** 改变 ControlPortOrder 的端点、bendPoints 与排序顺序均通过几何测试；限定名/重名事件匹配有 Backend/UI contract fixture；跨页边结果可预期。运行 StageMap geometry tests/typecheck。

##### U-12 `overlay-routing.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Diagram/overlay-routing.md`；现有设计，所属 Domain 规划卡 DOM-U06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 提供坐标映射、最终占位快照、Stage IO/展开 anchor 与共用曲线避让，保持几何职责统一。
- **当前代码联系：** `UI ENV/src/Diagram/fitSvg.ts`、`UI ENV/src/Diagram/overlayRouter.ts`、`UI ENV/src/Diagram/scene/render/viewport.ts`、`UI ENV/src/Diagram/scene/render/overlayNodes.ts`、`UI ENV/src/Diagram/scene/render/interfaceExpandOverlay.ts`、`UI ENV/src/Diagram/scene/render/stageRailOverlay.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 已画 Stage IO curve 未加入下一曲线 obstacles；障碍快照没有 label rect；Documents connector 的跨 Domain/Environment 伪代码锚点身份未参与匹配且影响待确认（其私有实现归 U-07）；候选不足时法线退化策略未写。
- **目标/任务：** 让后续路由的 obstacle snapshot 包含已画曲线、节点/标签及真实目标身份；现有约定不把 Interface 展开范围框作为障碍，不直接改变它；为公开 anchor 提供完整身份；Documents 匹配实现由 U-07 消费，不在此修改；限定所有候选失败后的退化/重叠策略并记录用户可见影响。
- **依赖：** U-07 canonical source identity、U-10/U-11 obstacle 接口；若跨层身份字段需 wire 更改，交主 Agent排序。
- **验收：** 多条 Stage IO curve 不穿越先画曲线；label 参与避让；展开范围框按既有契约处理；同名跨域锚点不误配；候选全部失败有稳定结果。运行 overlay routing tests/typecheck。

##### U-13 `sequence-flow.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Diagram/sequence-flow.md`；现有设计，所属 Domain 规划卡 DOM-U06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 接纳 Control Flow 逻辑投影，组合场景/绘制/交互，把用户图形选择交给 Context。
- **当前代码联系：** `UI ENV/src/Diagram/requestControlFlow.ts`、`UI ENV/src/Diagram/ControlFlowPanel.tsx`、`UI ENV/src/Diagram/FlowDiagram.tsx`、`UI ENV/src/Diagram/acceptFlowProjection.ts`、`UI ENV/src/Diagram/scene/types.ts`、`UI ENV/src/Diagram/scene/visibleInterfaces.ts`、`UI ENV/src/Diagram/scene/render/renderScene.ts`、`UI ENV/src/Diagram/scene/render/element.ts`、`UI ENV/src/Diagram/scene/render/handlers.ts`、`UI ENV/src/Diagram/scene/render/sceneIndex.ts`、`UI ENV/src/Diagram/scene/render/primitives.ts`、`UI ENV/src/Diagram/scene/render/layers/**`、`UI ENV/src/Diagram/messageColors.ts`、`UI ENV/src/Diagram/diagram.css`、`UI ENV/src/shared/palette.ts`、`UI ENV/src/shared/domainColors.ts`、`UI ENV/src/shared/envLabelStyle.ts`、`UI ENV/src/shared/diagramAnchors.ts`、`UI ENV/src/shared/environmentDisplay.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 仍有存活入口命名为弃用期 `present`；缺 label position 文案把 UI geometry 误称服务器坐标；跨项目消息方向和源码跳转没有直接行为测试；shared 三个 palette/export 是 Diagram geometry 的转发壳，但 Documents 没直接导入私有实现。
- **目标/任务：** 明确 Sequence Flow 是 Control Flow 视图的产品能力而非已退役 Present；在不破坏外部入口前提下统一函数/事件命名；修正文案归因；补跨项目 hop/消息方向和源码 reveal 行为测试。shared forwarding export 先核对消费者再决定移位/保留。
- **依赖：** G-02 FlowProjection contract、U-03 Context navigation interface；不能搬动 Documents consumer 到 Diagram private implementation。
- **验收：** 视图顺序/消息方向/跨项目交互与 Backend projection 一致；源码跳转可测试；重命名有兼容 re-export 依据或仓外确认。运行 Sequence tests/typecheck。

##### U-14 `stage-map.md`

- **正式路径/负责方：** `_docs/_UI-ENV/Diagram/stage-map.md`；现有设计，所属 Domain 规划卡 DOM-U06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 呈现 StageMap 页面/父子目录与状态交互，消费生产 topology 和布局，不从 IR/文字补造语义。
- **当前代码联系：** `UI ENV/src/Diagram/panels.css`、`UI ENV/src/Diagram/StageMapPanel.tsx`、`UI ENV/src/Diagram/StageMap.tsx`、`UI ENV/src/Diagram/stageMapModel.ts`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 生产 `stageMapModel.ts` 向布局传空 blocks；Backend topology、App Bridge DTO 都缺 scope/in root kind，因此生产 Update scope 被推成 in。测试 wrapper 注入了生产 payload 没有的 `ir.blocks`。父 Stage 主体点击展开与文档所说点击打开内容矛盾；出口 navigation 未传；嵌套页面隐藏虚拟 entry 但 ELK 仍布局；IR 新引用会触发重复 request/layout。
- **目标/任务：** 消费 C-04/G-02 真实生产 root kind 并删除 wrapper 专属伪输入；依据 主 Agent 的 Domain 设计 已确认的父卡片/展开按钮/出口 click 与 context-menu 行为更新 UI 和正式文档；对嵌套目录只布局可见 topology；使用 U-11 已交付的排序/路由结果，不重复修改其布局算法；把布局失效条件从任意 IR identity 收敛到实际 stages/order/parent inputs。
- **依赖：** 必须等待用户/主 Agent确认父卡片、出口导航及 root kind 是否保留；依赖 C-04→G-02→U-14 顺序。
- **验收：** 从真实 App Bridge response 到 StageMap DOM 的端到端 test 证明 scope/in；交互 tests 覆盖父主体/展开 control/出口；framed/unframed 布局不含隐藏图元空白；ControlOrder 曲线连接正确；无无关 IR 更新重排。运行 StageMap model/component tests 和 UI typecheck。

##### U-15 `view.md`（现有内部设计导航页；独立退役/保留卡）

- **正式路径/负责方：** `_docs/_UI-ENV/Diagram/view.md`；现有设计，所属 Domain 规划卡 DOM-U06；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 维护旧 Diagram 导航页的有效引用与正式索引关系；作为独立文档迁移/退役工作，不认领运行时源码。
- **当前代码联系：** 无运行时实现认领；当前相关投影/注释在 `Backend ENV/src/ProjectDocuments/loadWorkspaceDocs.cjs`，该相邻实现由 B-02 处理。

- **当前（审查证据）：** 本文件自称 Diagram 设计入口，`Diagram.md` 已有同一份子设计索引；Backend projection 注释称其“权威索引”，另一设计称历史页；无实现认领。
- **目标/任务：** 在 `Diagram.md` 作为唯一 Domain 索引的前提下，迁移所有有效链接和文档加载器说明，退役 `view.md`。若 FileRules/外部使用者必须保留路径，则降为短期 redirect-only 页并写明移除条件。
- **边界：** 本卡可删除导航文档但不可删除 `stage-map.md`、Control Flow 或其实现。
- **验收：** 全仓、文档 validator 和 Loader 无死链接；没有第二个自称权威的 Diagram index；删除/保留结论与 source projection 规则一致。运行文档验证测试。

#### UI ENV → Review 迁移与新 Domain

##### U-16 `annotation-surface.md`（现有设计；独立迁移/退役卡）

- **正式路径/负责方：** `_docs/_UI-ENV/Review/annotation-surface.md`；现有设计，所属 Domain 规划卡 DOM-U07；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 完整登记旧批注内部设计的能力、状态与认领到新设计的迁移，核对来源文档与旧归属收口。
- **当前代码联系：** `UI ENV/src/Review/components/AnnotationWorkspace.tsx`、`UI ENV/src/Review/annotationLayout.ts`、`UI ENV/src/Review/annotation.css`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** Backend target validation、Context 导航和 UI DOM 查找的大小写/参数/`·`/basename 规范化不一致；`revealRevision` 文档存在但具体由 Context Focus revision 驱动；route candidate map 未按 project/set 生命周期重置；MutationObserver 未监听 step/flow identity attributes；Review 组件生命周期测试未归入 UI test tree。
- **目标/任务：** 逐项梳理旧设计的读取/方案选择/揭示、观察器、布局与瞬时状态契约，形成到 U-19 的迁移映射。U-19 承担新实现；本卡维护旧设计迁移说明、有效链接及退役状态，核对旧认领/旧接口没有残余或丢失行为。若保留 Review 而不拆分，本卡直接承担原设计的完整调整，并记录 U-19 不新增的结论。
- **代码联系/边界：** 当前 AnnotationWorkspace.tsx、annotationLayout.ts、annotation.css 是迁移来源；不得与 U-19 重复实施。旧设计在转移时解除相应认领，公开调用和 Domain 主文档由主 Agent协调。
- **依赖：** DOM-U07→DOM-U04 的归属映射、C-01/D-01 身份与 U-03 导航契约先明确；本卡收口依赖 U-19 接纳后的实际证据。
- **验收方向：** 原每项行为、类型、测试和源码都有目标 owner；无重复认领/死链接；旧文档保留或退役有独立结论。迁移后的用户行为由 U-19 测试与主 Agent整体验收证明。

##### U-17 `notification-surface.md`（现有设计；独立迁移/退役卡）

- **正式路径/负责方：** `_docs/_UI-ENV/Review/notification-surface.md`；现有设计，所属 Domain 规划卡 DOM-U07；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 完整登记旧检查汇总/组合设计到 ProjectInspector、Annotations、Layout 的迁移，核对旧文档收口。
- **当前代码联系：** `UI ENV/src/Review/ReviewWorkspace.tsx`、`UI ENV/src/Review/components/ReviewNotifications.tsx`、`UI ENV/src/Review/components/ProjectTypes.tsx`、`UI ENV/src/Review/notifications.css`；这是当前文档认领，未来须按实际调用核对职责区段。

- **当前（审查证据）：** 设计前半写独立通知标题栏/收起按钮，后半明确没有标题栏、只有可拖动页签；实际仅有 `ReviewNotifications` tab。`ReviewHostReady→renderReview` 文档事件在源码不存在，`FlowWorkbench` 直接组合挂载。CSS `.workspace-diagnostics-drag`、`.workspace-notice-target`、`.workspace-diagnostics-toggle` 无 TSX 使用；动态 `overview/tests` 选择器仍活跃。
- **目标/任务：** 对旧检查面和组合职责逐项映射：overview/diagnostics/tests/types 与页签交互到 U-21，批注能力到 U-19，ReviewWorkspace 组合到 Layout/U-02。统一旧设计迁移说明与引用；目标接纳后撤销旧认领、退役 notification-surface。若不拆分，本卡直接调整原设计并记录新设计不新增的结论。
- **代码联系/边界：** ReviewWorkspace.tsx、ReviewNotifications.tsx、ProjectTypes.tsx、notifications.css 是来源；本卡不同时实现两个新 Domain，不重复 U-21 的检查面代码或 U-02 的组合接线。
- **依赖：** 主 Agent先明确 DOM-U07 与 DOM-U01/DOM-U04/DOM-U05 的职责映射；新目标实现完成后，本卡逐项确认源设计收口。
- **验收方向：** 原文档每项有效契约有接纳者；旧宿主事件/标题栏矛盾被记录并在目标解决；活跃样式/测试映射不丢失；旧路径/源码认领无残余，结论独立记录。

##### U-19 `Annotations/annotation-workflow.md`（拟新增设计；独立完整交付卡）

- **正式路径/负责方：** `_docs/_UI-ENV/Annotations/annotation-workflow.md`；拟新增，所属 Domain 规划卡 DOM-U04；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 在 Annotations 下定义并实现编译批注读取/展示、方案源码写回、目标揭示、观察器与瞬时几何生命周期。
- **当前代码联系：** 来源为 `UI ENV/src/Review/components/AnnotationWorkspace.tsx`、`annotationLayout.ts`、`annotation.css`；目标目录 `UI ENV/src/Annotations/`。

- **当前（审查证据）：** 批注读取、选择、reveal、Observer、poll timer、animation frame、方案写回都集中在 `AnnotationWorkspace.tsx`；当前设计对 HTTP failure、网络 rejection、迟到 response 和项目切换生命周期覆盖不足。
- **目标/任务：** 在新路径建立正式设计、类型和源码/测试认领并迁移 AnnotationWorkspace、annotationLayout、annotation.css；显示 Compiler 从 source marker/批注区生成的记录；Human 选择经 App Bridge 写回源文件，覆盖 stale revision、冲突和失败；不以 stepId/DOM ID 建立批注身份。
- **依赖：** DOM-U04 结构准备、主 Agent为 U-16/U-19 制定的迁移映射、D-01 与 G-01/G-02。
- **验收：** 流程图/伪代码覆盖 ready/fail/race/cancel；每条状态分支映射到明确组件方法和测试；UI 测试树认领状态及异步清理。

##### U-21 `ProjectInspector/inspection-surface.md`（拟新增设计；独立完整交付卡）

- **正式路径/负责方：** `_docs/_UI-ENV/ProjectInspector/inspection-surface.md`；拟新增，所属 Domain 规划卡 DOM-U05；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 在 ProjectInspector 下完整定义并实现概览/诊断/测试/类型检查面、空错状态与公开阅读导航。
- **当前代码联系：** 来源为 `UI ENV/src/Review/components/ReviewNotifications.tsx`、`ProjectTypes.tsx`、`notifications.css`；目标目录 `UI ENV/src/ProjectInspector/`，旧组合代码另归 U-02。

- **当前（审查证据）：** UI Review 组件按动态 class 呈现 overview/diagnostics/tests；现有审计确认其中部分 CSS 活跃，部分 selector 无消费者；类型 reveal 由 Documents 派发 Review 消费，相关通知/scroll 展开无组件测试。
- **目标/任务：** 在新路径完整建立正式设计、类型、源码/测试认领并迁移 ReviewNotifications、ProjectTypes、notifications.css 的检查面部分；定义检查面板的四类数据投影、empty/loading/error 状态、diagnostic 排序/严重级别展示、type reveal 到 Documents 的 interface、tests selection 与 Context focus。明确文档标题别名从 Backend ProjectSnapshot 提供，UI 不额外解析另一套 overview sections。
- **依赖：** DOM-U05 结构准备、主 Agent为 U-17/U-21 制定的迁移映射、B-02/G-02、U-03 和 Documents public reveal Interface。
- **验收：** Overview/diagnostics/tests/types 展示与 snapshot 类型字段一一对应；type reveal 支持重复/未定义/大小写目标的规范处理；selector 只有活跃消费者；组件测试覆盖显示/空态/点击导航。

#### Agent ENV → Agent

##### A-01 `plan-iteration.md`

- **正式路径/负责方：** `_docs/_Agent-ENV/Agent/plan-iteration.md`；现有设计，所属 Domain 规划卡 DOM-A01；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 形成单内部设计的一轮 Plan，更新正式设计、请求 MCP Validate、保存诊断与已验证版本，返回 ready/revise。
- **当前代码联系：** `Agent/skills/document-first-change/SKILL.md` 与 Agent ENV 类型/Interface；没有 Agent 自有产品运行时代码。

- **当前（审查证据）：** 正文误说 Backend 把新 ProjectSnapshot 直接发送 UI；真实 MCP validate 返回 `{iterationId, ok, diagnostics}`，成功后 SSE 只发 `{project}`，UI 收到后再请求 snapshot。Agent Plan type 说通过态 diagnostics 必须为空，但 Backend `ok=true` 可带 warning 且测试已有该场景；Plan 当前没有 document revision/snapshot id。
- **目标/任务：** 明确 Agent ENV 是保留的正式 Environment；描述准确的 Backend MCP Validate→project invalidation→UI re-fetch 流程。定义 Plan status/diagnostics 与 warning-only success 的关系；按 LC-05 已确认来源引入 revision/fingerprint 字段或引用，并绑定 ready 所对应的 ValidationResult；仅加字段不算闭环，须涵盖验证期间文件变化与验证后 Build 前变化；Agent 文档仅依赖 MCP public contract，不点名 Compiler 私有函数。
- **依赖：** B-03/C-05/G-07 的 ValidationOutcome 和诊断约定；LC-05 明确文档 revision 的计算/权威来源。Agent ENV 保留不再作为待决事项。
- **验收：** Plan type、例子、伪代码、Agent Domain 主文档和实际 MCP response 对 warning-only success 及 revision 一致；用户修改文档后 ready Plan 失效的路径可演练；Project/Agent ENV 仍保留 `declare environment Agent ENV`。

##### A-02 `build-from-plan.md`

- **正式路径/负责方：** `_docs/_Agent-ENV/Agent/build-from-plan.md`；现有设计，所属 Domain 规划卡 DOM-A01；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 消费 ready Plan 与对应文档版本，执行该内部设计的文件变更、验证与交付；发现变化/缺口返回 replan。
- **当前代码联系：** `Agent/skills/document-first-change/SKILL.md` 与 Agent ENV 类型/Interface；没有 Agent 自有产品运行时代码。

- **当前（审查证据）：** 正文要求只有 ready Plan 才可 Build，遇文档缺口/新决定需 replan；伪代码没有 ready 门禁或 `BuildResult.status=replan` 分支。Plan Type 没有冻结文档版本；Agent Domain 主文档只说修改文档，而 Build Skill 会改源码、types、测试及必要映射。
- **目标/任务：** 把 Build 入口写成：读取 ready Plan→核对文档 revision→不匹配则返回 replan/重新 Validate→按确认 scope 修改正式设计/源码/types/tests→运行所需验证→产出完整结果。更新 Agent Domain 文件写入边界，准确区分 Agent 修改正式文件与 Backend 只提供校验；明示测试/Source ownership 也属于 Build 范围。
- **依赖：** A-01 Plan revision type 与 Stage/Validate contract；不能 Build 一个未经同一文档版本验证的 Plan。
- **验收：** 伪代码显式表示 ready guard、revision mismatch、replan、实现/验证和交付结果；Domain 主文档覆盖文档、源码、类型、测试；Agent Skill 行为及 Agent ENV 入口一致。按多个 Plan 状态与 revision 组合走查完整情景，并通过 Project/Domain 文档验证。

#### 条件新增设计（也分别保留卡片）

##### W-01 `diagnostic-outcome.md`（Workspace 拟新增）

- **正式路径/负责方：** `_docs/_Backend-ENV/Workspace/diagnostic-outcome.md`；拟新增，所属 Domain 规划卡 DOM-B01；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 作为可选独立能力，归一 Workspace 的诊断聚合、失败阶段与结果载荷，不重复底层规则或协议包装。
- **当前代码联系：** `Backend ENV/src/Workspace/compileProject.ts`、`validateWorkspaceDocs.cjs` 当前承担结果组合；新设计须与 B-03 在职责区段上分开。

- **目标职责：** 若诊断聚合与失败结果构造成为 Workspace 独立内部能力，负责来源、severity、阻断标志、去重、失败阶段与可保留数据的统一结果；不是第二份 Compiler/FileRules 规则。
- **当前证据与代码联系：** 现有 ValidationOutcome 为 ok/errors/warnings；compileProject.ts 聚合模型/规则结果，validateWorkspaceDocs.cjs 传播校验结果，Gateway/mcpValidateTool.ts 再拼 diagnostics；审查记录重复级别与缺文档失败诊断缺口。
- **未来大致工作：** 主 Agent在 DOM-B01 定义该能力与 B-03 的边界后，Cursor 创建正式设计并落实其结果类型、聚合实现、失败/去重测试与认领；B-03 只编排调用，不再同时拥有聚合算法。若不独立成设计，本卡记录由 B-03 承接的职责和理由。
- **上下游/边界：** 消费已定义的 Compiler/FileRules 结果；供 B-03 用例及 G-07/G-02 协议映射消费；不改变底层诊断规则、不实现 MCP/HTTP 错误包装。
- **验收方向：** 每种失败有可辨识结果，同源诊断按确定契约处理；结果类型/生产链/测试一致，无 B-03 重复认领。新建与否及原因单独记录。

##### A-03 `plan-document-revision.md`（Agent 拟新增）

- **正式路径/负责方：** `_docs/_Agent-ENV/Agent/plan-document-revision.md`；拟新增，所属 Domain 规划卡 DOM-A01；未来内部设计工作由 Cursor Agent负责，Domain 边界与整合由主 Agent负责。
- **设计大致职责：** 作为可选独立协作能力，定义验证文档版本身份、前后变更检测与 Build 前重检。
- **当前代码联系：** `Agent/skills/document-first-change/SKILL.md`、Agent Plan 类型与两个既有设计目前只有对应版本的文字要求。

- **目标职责：** 若版本绑定是独立协作能力，负责已验证文档身份、Validate 前后文档变化检测、ready 绑定和 Build 前重检，向 A-01/A-02 提供结果。
- **当前证据与代码联系：** Agent types 的 Plan 缺冻结版本身份；plan-iteration/build-from-plan 与 Agent/skills/document-first-change/SKILL.md 描述对应版本但未形成可核对数据。当前 MCP 结果仅有 iterationId/ok/diagnostics，不声称已有 Backend revision。
- **未来大致工作：** 主 Agent在 DOM-A01 明确 Agent 本地 fingerprint 或 Backend snapshot revision 的权威来源、文件集合和比较规则；Cursor 创建正式设计、相关 Plan 类型/Skill 行为与场景证据。A-01 负责调用并形成 ready，A-02 负责消费门禁，不重复维护版本算法。若纳入两份既有设计更自然，本卡记录不新增及具体承接区段。
- **上下游/边界：** Backend revision 若被选中，由主 Agent另外分配 B-01/B-03/G-07 的生产/协议工作，不能让本 Agent 设计修改 Backend 私有实现；Agent ENV 与 Agent Domain 保留。
- **验收方向：** 同版本、验证期间修改、验证后修改、非 ready 与重检失败分别有明确结果；仅加字段不算完成。正式文档、Skill、类型和可演练证据闭合，新建与否独立记录。

## 7. 未来使用卡片的方法

> **执行方式更新（2026-10-16）：** 本节及下方早期卡片中“Cursor Agent”“串行派发/900 秒”等文字是 2026-10-14 的初始计划记录，已被用户 2026-10-16 的明确授权覆盖。本轮剩余设计卡改由 Codex subagent 承担；依赖均已满足且路径级认领不重叠时可以并行。每个 subagent 仍只接一份完整内部设计；主 Agent负责架构/范围/依赖、项目结构说明、独立验收、台账、逐卡提交与推送。当前执行规范以 [refactoring-execution](./_Agent-ENV/Agent/refactoring-execution.md) 和当前台账为准。

主 Agent先根据 Domain 正式契约、依赖图和当前状态，选择一张依赖已满足的内部设计卡，准备完整派发包：项目组织摘要、当前分支/基线/工作区差异、正式设计及完整路径级 references、职责/输入输出/错误、类型与 owner 边界、验收场景/命令/禁止项。并行批次须先核实依赖已接受且路径级认领无重叠；共享文件由主 Agent集中编辑。每个 Codex subagent 只处理一份完整设计并交付文档、实现、类型、测试和认领闭环。

提供者模型先于消费者；新目标实现先于源设计的最终退役。U-16/U-17 的迁移映射由主 Agent先准备，使 U-19/U-21 不必等待旧卡退役完成；旧卡随后用新卡已接受的结果核对收口。W-01/A-03 是否新增先在 Domain 层决定，再调整相邻卡的职责，避免重复实现。

主 Agent独立复核每个 Codex subagent 交付；不足时补齐原卡，不并入已验收卡。暂时返回时观察同一 invocation，不能重复派发；已终止后再由主 Agent决定是否重派。subagent 遇到相邻设计、用户行为或 Domain 边界问题时回报主 Agent。subagent 不提交/推送，主 Agent逐卡验收后提交/推送。不使用 DSH/DSS。当前用户已明确授权本轮剩余卡使用 Codex subagent，不能继续引用早期“未经授权不得另起子代理”的初始方案。

每卡记录：目标/来源路径、保留/调整/迁移/新增/退役状态、Domain 负责方、前置依赖、当前代码与决定来源、Codex subagent invocation、差异、主 Agent实际验证及独立复核结果、分卡提交/推送。Domain 卡、内部设计卡、候选新增/退役分别统计，审查覆盖不能当作实施进度。

## 8. 验证方向与保护边界

各卡的验收描述是未来准备测试与真实验证的依据。当前卡片没有声称测试通过；精确 focused 命令在未来派发时根据实际测试路径补齐。现有 runner 支持分别从各 Environment 加载 tsx/tsconfig；全量命令为：

```bash
npm --prefix "Backend ENV" test
npm --prefix "Backend ENV" run typecheck
npm --prefix "UI ENV" test
npm --prefix "UI ENV" run typecheck
npm --prefix "UI ENV" run lint
npm --prefix "UI ENV" run build
```

Backend 没有 build script。现有 UI 名为 components/FlowDiagram 的测试只测纯函数，不等同于组件/DOM 环境；几何、生命周期与真实画面证据分别准备和记录。Agent 的 Skill 工作流通过正式文档/类型与可演练场景核对，不能用 Backend 单元测试冒充真实 Agent 工作流验证。

本计划初始整理于 2026-10-14；后续 Domain 决策、逐项实现和验证变化记录在 `_docs/__Progress.md` 和内部设计执行台账。初始规划时的 46 个执行 case 均未派发；当前逐项进度以执行台账为准。目标文档/类型边界整理不作为产品实现或运行证据。

## 9. 与审查报告的关系

审查报告提供 41 份现有内部设计的当前文档/实现/类型/测试与边界证据；本计划提供在三个 Environment 不变的约束下，Domain 重构及每份内部设计的目标与代码迁移关系。不是把每条发现各派一单，也不是删掉未纳入首批实施的设计。每份现有/拟新增设计都有独立卡与未来结论，结构或行为决定变化时更新其 Domain 卡及受影响内部设计卡。

## 10. 正式文档承接状态

2026-10-14 已将职责/目标/代码差距/依赖分别写入 Project、Architecture、三个 Environment、各 Domain 主文档与全部 41 份既有内部设计；四份新增设计已建立正式目标/约束文档。该日期记录的是当时的规划状态。当前 Annotations/ProjectInspector 已实施接纳；U-16/U-17 已完成 Review 源码 owner 与活动 Domain 注册退役。Review 主文档/types 仅保留历史迁移说明，不是当前活动来源。

另新增 Agent 私有内部设计 `refactoring-execution.md`，单独负责主 Agent/执行代理的任务编排和独立复核；这是原计划之外新增的第五份内部设计，不实现新的产品公开 Interface，无产品 src。正式执行入口为 [_docs/_Agent-ENV/Agent/refactoring-execution.md](./_Agent-ENV/Agent/refactoring-execution.md)。2026-10-16 用户授权本轮剩余卡由 Codex subagent 执行，依赖与范围安全时可并行；早期 Cursor-only 描述作为历史规划保留，不再是当前执行规则。

当前正式内部设计总数 46：原有 41、新增目标/约束 4、执行编排 1；每一份设计均有唯一执行卡。每份设计的源码/类型/测试/负责 Agent 与 case/状态/独立验收结论见[执行台账](./__Internal-Design-Execution-Register.md)。文档建立不等于源码实施或验收完成。本计划以后保留为规划来源，执行以正式设计契约和台账为准。

2026-10-14 接手后曾按 Gateway → Workspace.submitAnnotations() → DesignReview.submitAnnotationSet() 规划旧 AnnotationSet 提交；该流程已被用户后续决策明确取代。现行目标为：项目编译源码中，原文旁放 `<!-- workspace-annotation: <key> -->`，同文件下方 `workspace-annotations` YAML block 保存 anchorText、批注正文、候选方案和 Human 选择；anchorText 精确匹配 marker 后原文。Agent 直接编辑源码，不使用 MCP submit/clear/read-selection；UI 点击方案经 App Bridge 写回源码。CallNode/step/flow/DOM ID 仅用于当前编译/投影，不是批注身份。全编译源路径+字节形成非空 sourceRevision；stale write 拒绝、不覆盖外部编辑。MCP 工具卡仍分别保留迁移/退役结论，不视为已完成。App Bridge annotation request/response 需调整，具体版本兼容策略尚待用户选择；明确前后再由主 Agent在 D-01/W-01/G-02/U-19 派发前闭合其余错误映射和源码 owner。其余 Environment/Domain 和执行规则不变。Domain Interface、类型和依赖顺序见 Architecture 与各 Domain 文档；台账内逐卡范围、状态与验收命令在派发前继续闭合。

##### A-04 `refactoring-execution.md`（新增协作内部设计）

- **正式路径/负责方：** `_docs/_Agent-ENV/Agent/refactoring-execution.md`；所属 Domain 为 Agent。主 Agent定义项目架构、卡片范围、依赖批次、独立验收与提交推送；经用户授权的 Codex subagent 完成本设计的文档/Skill/场景闭环。
- **设计大致职责：** 正式文档驱动的任务依赖、每个 subagent 单设计生命周期、可验证的安全并行条件、主 Agent独立复核和进度追踪；不重复单次 Plan/Build 或产品算法。
- **当前代码联系：** `Agent/skills/document-first-change/SKILL.md`；没有自动派发器或 Agent runtime runner。
- **目标/任务：** 派发包必须包含项目组织摘要、当前分支/基线/工作区差异、该卡完整正式 references、精确写入范围、契约/依赖、验收命令及禁止项。共享文件由主 Agent统一修改；执行代理不跨 Domain 决策、不 commit/push。用户已授权本轮剩余卡用 Codex subagent，依赖满足且路径认领不重叠时并行。
- **依赖：** Agent Domain 的职责与已有 Plan/Build/验证文档版本契约；Project/Architecture 的正式 Environment/Domain/通信边界。
- **验收方向：** 通过静态交叉核对确认角色、原子性、依赖/路径并行门禁、派发上下文、独立验收和提交责任一致；更新流程场景，使流程证据与 Plan/Build runtime、单元测试和真实产品证据区分。不得虚构 runner 或真实用户旅程已通过。

## 11. 已确认的 pending 认领规则

用户已明确允许认领尚未创建的源码文件。Annotations、ProjectInspector、Workspace 的新设计已登记各自目标路径；文件未创建为 pending，当前缺文件 error 暂时接受。前端目标是源码进度条的待实现段使用虚线；当前仅有已解析统计的展示，不声称已实现。FileRules 规则、文档投影、App Bridge、Documents 分布/源码树与 Agent 执行编排均记录该目标，后续由各自内部设计分别实现。原先“必须先有文件才能认领”的限制已撤回，唯一 owner 与路径边界不撤回。

## 12. 正式文档作为动态计划

用户明确正式文档不只是静态结果描述，也可承载计划新增/修改、不再采用/拟弃用、待删除和待移动的脚本。动作与 pending/in-progress/completed/blocked/cancelled 分开记录；当前事实与目标意图同时保留。

对应格式与合法性进入 FileRules，读取进入 ProjectDocuments，展示进入 Documents，序列化进入 Gateway，执行/复核进入 Agent。这里的初始迁移清单并不代表当前文件状态；U-16/U-17 的 Review 来源退役已完成，新增目标和待处理路径状态以当前执行台账为准。初始计划中的 pending/缺文件记录不能覆盖后续验收结果。
