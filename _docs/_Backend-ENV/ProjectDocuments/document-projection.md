# 阅读文档投影

实现文件：`Backend ENV/src/ProjectDocuments/sourceChanges.cjs`、`Backend ENV/src/ProjectDocuments/domainRefs.ts`、`Backend ENV/src/ProjectDocuments/extractInterfaceBodies.cjs`、`Backend ENV/src/ProjectDocuments/loadWorkspaceDocs.cjs`、`Backend ENV/src/ProjectDocuments/overviewSections.ts`、`Backend ENV/src/ProjectDocuments/parseDocParts.ts`、`Backend ENV/src/ProjectDocuments/parseEnvTypes.cjs`、`Backend ENV/src/ProjectDocuments/parseTypeDoc.ts`、`Backend ENV/src/ProjectDocuments/stepsToPseudo.cjs`、`Backend ENV/src/ProjectDocuments/structureMeta.cjs`、`Backend ENV/src/ProjectDocuments/typeRefs.ts`

`loadWorkspaceDocs.cjs` 从同一 docs 目录产生前端可阅读的 Project、Environment、Domain、Interface、Type、测试、内部设计和源码批注模型；批注内容从源文件批注区读取，源锚点位置仍对应原文，不接受编译节点 ID 作为来源身份。

`readProject()` 在该阅读模型根部附带 Backend 内部 `documentFacts`，供 Workspace 转交 FileRules 校验：`environmentDeclarations` 从各 Environment 文件原文分别解析；`designPseudoInterfaces` 记录每份内部设计伪代码实际声明的 Interface 签名。`environment.parts.domains` 是把内部设计实现合并后生成的 UI 阅读投影，不能代替原始 Environment 声明。`documentFacts` 不得并入 `environment.parts`、Workspace 的 UI 响应模型、App Bridge payload 或 FlowIR。

## 投影边界

controlled-flow 围栏负责可执行语义，围栏外 Markdown 负责给人阅读。Domain 主文件提供概览和公开 Interface 声明；同目录的其余 Markdown 每个都是一个内部设计页签，并在阅读界面中包含其所实现的 Interface。Environment 投影不套「设计包含接口」的 UI 嵌套。

概览投影只向阅读表面提供简介及可选测试说明；过程历史不属于项目概览。

## 设计索引

设计文档标题取首个一级标题；`实现 Interface：...` 形成公开 Interface 到设计文件的显式映射，`实现文件：...` 形成设计到源码的覆盖关系。Interface 实现文件排在辅助设计文件之前，但文件内容保持普通 Markdown，不被转换成另一套执行 IR。

`实现 Interface` 与 `实现文件` 是编译元数据。DocsPanel 不把原始行混入正文：前者投影为可跳转的 Interface 按钮，后者投影为源码归属信息；其余 Markdown 原样交给阅读表面。`认领 Interface` 不再作为 `实现 Interface` 的别名。

源码归属投影同时读取每个已解析实现文件的实际行数，并输出 `{ path, lineCount }`。同一 owner 的源码必须按 `lineCount` 降序排列；行数相同时按路径稳定排序。行数由 Backend 对磁盘上的真实文件计算，UI 不自行读取源码或估算行数。

## 内部设计读取

Domain 源码仅来自内部设计。历史 `view.md` 导航页已退役；ProjectDocuments 对该文件名的排除仅为通用投影兼容规则，不代表它仍是活动文档或源码 owner。图形出口实现使用 sequence-flow.md。主文件的非法认领仍保留原始元数据供检测器报错，不用于展示源码。

源码认领只允许同 Environment 的 Domain 自身目录或 shared；工程根 app 不进入源码树。

## 说明分段

每个 Interface 的步骤与 segmentation 在 Backend 一起交付。旧 pseudo 文本仅由 Backend 读取适配为步骤；Documents 不再解析 pseudo 或重算分组。分组错误保留在 segmentation.errors，阅读界面明确显示而不是隐藏步骤。

## 内部设计描述投影

loadWorkspaceDocs 为每份 Aspect 提供 `reading.features`，每个 Feature 具有 title、markdown、children，按 Markdown 标题层级组织。无标题开头简述和明确的「简介 / intro / introduction」章节不进入 Feature 阅读投影；实现元数据与独立「伪代码」章节也不进入卡片。原始 Markdown 保留，FileRules 不再要求开头简述。`简要描述` 仍是普通主题；围栏内标题保留为代码，Markdown 引用定义随 Feature 分段保留。该投影不改变 FlowIR、Interface 体或源码归属。

## Environment 简介段

overviewSections 按基础与依赖、外部沟通、Domain 职责三级标题提取三个正文，供依赖、通信、分工 Tab 展示。旧文档未分段时正文保留在依赖中，不猜测通信与职责。

### 概览标题 aliases（本轮决定）

主 Agent 决定采用 UI 当前实现的受支持集合，UI 源码保持原样；Backend parser 增补相同显式集合，使两侧对同一输入返回一致结果。canonical heading 与 aliases 精确对照：intro 为「简介/introduction/intro」，tests 为「测试/tests/Tests/验证」。现有规范中文文档的输出不变；不改 OpenAPI 字段/requiredness/nullability/status，不扩大到其他标题，不做大小写猜测。该决定由 Backend 直接测试 `overviewSections.test.mjs` 的 Backend/UI 对照用例锁定，UI 源码作为 alias parity 参考读取，不修改。

## 测试目录投影

项目快照提供 testTree，按项目、Environment、Domain、Interface 组织全部已有测试声明。测试来自解析的 phases 与正式 Verification 表；无测试的 Domain 和 Interface 也保留节点。目录递归统计 passed/total，不从缺少记录推断通过。叶保存来源、输入、预期、说明与状态；已有文档验证不是实时执行结果。

overviewSections 从 Domain 主文件的 `## 维护状态` 提取维护状态段；围栏内标题不作为分隔。

## 批注存储块阅读剔除（本轮决定）

Project、Environment、Domain 主文件与内部设计交付给阅读表面的 Markdown，以及由其派生的 intro、sections、overview、reading 等字段，必须移除顶层功能 `workspace-annotations` YAML 存储围栏；marker 附近的原文与相邻 HTML marker 保留在阅读模型中（HTML 注释渲染时不可见）。只有按 CommonMark 围栏配对处于顶层且 info string 去除首尾空白后完全等于 `workspace-annotations` 的围栏是功能存储块（带额外 token 的 `workspace-annotations example` 不是存储块，不得只比较第一个 token）；被外层围栏保护的嵌套示例、inline code 示例与其他围栏按现有投影原样保留。本剔除只作用于阅读投影，不修改源文件，不新建批注存储，不重复解析或替换 source-assembly 的 SourceAnnotationInput 记录，不新增 App Bridge DTO 或 wire 字段。

## 单一文档解析实现

loadWorkspaceDocs.cjs 是 Project/Environment/Domain 文档阅读模型的运行时实现；其输入包含 Workspace 预先提供的文件归属与 Compiler 结果，不从内部动态调用 FileRules 或 Compiler。parseDocParts.ts 只维护静态数据契约，不保留另一份解析器。Project 与 Interface 的 Phase 分段共享一个算法，只有标题层级、注释过滤规则不同。


## 类型定义预览

`parseTypeDoc.ts` 与 `typeRefs.ts` 提供定义解析及文档标记切分。字段表解析保留 Markdown 转义的联合类型竖线（\|）作为单元格内容，不将其误作列分隔。前端悬停预览和浮动窗口定义共享同一解析结果与三列样式；正文悬停显示临时预览，点击关闭该预览并定位浮动窗口中的定义。

## 重构目标与实现迁移

该设计承担：将正式文档转换为阅读模型、类型/引用/目录信息与原始 documentFacts，区分内部事实与对 UI 的投影。

### 目标契约

定义 ProjectDocuments 产出的 UI 阅读投影与仅供 Workspace/FileRules/Compiler 使用的内部 document facts 边界；如本轮需要统一 overview aliases，先按局部行为决定 明确唯一语义及两 Environment DTO 镜像策略；源码统计空断言由 [source-ownership](../FileRules/source-ownership.md) 在其测试职责内修正，本卡复用真实准备结果，不重复修改同一断言。对未见消费者导出逐项核对全仓引用、测试和公开承诺，结论只能是保留或有证据的退役。

### 审查基线与实现差距

`validateWorkspaceDocs.test.mjs:136-190` 的行数排序循环因未调用 `prepareWorkspaceModel()` 而为空；Backend `overviewSections.ts` 只认中文标题，而 UI 镜像另认多种别名；设计认领和正文对 `readProject`/documentFacts 的责任表述交错；有几个导出未见消费者但不等于可删。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

overview alias 决策、source-assembly 和 ProjectInspector 数据来源已确认；涉及 UI Bridge 类型时先由提供方确定。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

facts 不泄露到 UI wire DTO；排序/lineCount 测试迭代真实数据；Backend/UI 对标题行为有同一契约和对照测试；设计准确列出认领源文件。运行 Backend 文档测试、UI Bridge 相关测试与两侧 typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 待实现认领的阅读投影

阅读模型保留 declared implementationFiles，即使 resolvedImplementationFiles/Stats 为空也不能将有计划源码的设计当成无实现设计。展示模型须区分 planned path、文件已存在、未知行数及对应诊断；后续映射为 pending 展示。FileRules 提供合法归属与存在性事实，ProjectDocuments 不重新维护文件规则。

已实现：读取 source-changes 的 YAML 计划、保留解析错误；每份设计的 sourceChanges/sourceChangeErrors 与 FileRules 回填的 sourceClaims 经快照返回。missing path 可以保留 error，模型仍应可阅读。后缀/Domain/设计身份均来自声明，不由 UI 猜 owner。

## 动态计划的阅读模型

读取内部设计的源码变更计划并保留每个条目的 id、动作、状态、源路径、目标路径/目标设计、原因、依赖与验证记录；当前文件事实和目标计划同时可读。按 source-changes 结构解析，不从段落措辞或文件缺失猜测 delete/move。

计划事实由文档提供，磁盘存在性/合法 owner 由 FileRules 提供，执行结果由实际差异和验证证据提供；三者不能相互冒充。2026-10-14 已实现动作解析及 SourceChange 类型，经 Workspace/Gateway 投影给 UI；解析失败保存为诊断，不执行文件操作。

阅读/展示字段对应 {{SourceClaim}} 与 {{SourceChange}}；文件存在性和计划执行状态分别使用其明确字段，不混同。

### 交付记录（2026-10-14）

Cursor case `96f7d160-b2fc-4f2f-b15a-fd9a2756731b` 完成并经主 Agent独立接受。改动包括 Backend overview parser 与 UI 当前显式 aliases 对齐、补充 Backend/UI 精确对照测试、让源码行数测试先经真实 Workspace preparation 并断言非空 owner，以及精确修正 `_docs/_Backend-ENV/types.md` 中 ProjectDocumentModel 的组合来源。未改 App Bridge/OpenAPI、UI 实现、source-assembly 所属源码或其他 Domain。

验证（均退出码 0）：`npm --prefix "Backend ENV" test`（196/196）、Backend typecheck、`npm --prefix "UI ENV" test`（138/138）、UI typecheck；`git diff --check` 通过。文档加载仍为 HTTP 200、14 条合法 pending-source 缺文件错误、0 条其他错误、7 条 warning；`ok=false`，不构成 Validate 成功。

### 交付记录：源码批注阅读投影增量（2026-10-14）

Cursor case `f874668c-a1a0-4589-b17f-1de38d664167` 在原 B-02 聊天完成；主 Agent 独立复核并接受。`loadWorkspaceDocs.cjs` 在 Project、Environment、Domain 主文档和内部设计阅读入口剔除顶层、info string 精确等于 `workspace-annotations` 的围栏；保留相邻 HTML marker 与原文、嵌套和未闭合示例及带额外 info token 的围栏，不修改源文件。`parseDocParts.test.mjs` 覆盖四种文档投影、派生阅读字段、测试树、真实工作区和额外 info token；真实工作区读取路径改为根 `_docs`，适配已移除的项目自有 symlink。未新增类型、协议字段或另一份批注存储。

主 Agent 独立验证：`node --test "Backend ENV/test/lib/_docs/parseDocParts.test.mjs"` 16/16；两份 source-annotation 测试 24/24；Backend typecheck 与 `git diff --check` 退出码 0。Backend 全量测试 270 项，255 pass、15 fail，不能记为全量通过。失败涉及 OpenAPI/Workspace/FileRules/Compiler/Flow 等其他设计；其中 Workspace validator 当前实际报告计数 41，而两条现有测试仍断言 14，需后续按动态计划和根 `_docs` 状态单独核对。B-02 的直接验收通过，跨设计失败不归入本卡修复范围。
