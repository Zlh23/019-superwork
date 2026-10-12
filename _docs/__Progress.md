> 本文件是按时间倒序追加的工作记录，不是当前问题清单。行数、测试数与验证结果只适用于各条记录所述的那次基线；当前未完成项以 [Problem Audit](./__Problem-Audit.md) 为准。

# 2026-10-12 · 修复 STRUCT-03 共享调用者误判

复现确认：三个独立 Event 调用者 `first()`、`third()`、`fourth()` 各自固定调用同一 `second()` 时，旧检查因未保存调用者身份而错误要求三组 Interface 合并。先更新 Controlled Flow 连续性规则与 Compiler 语义校验设计，再在 `validatePlan.cjs` 为每个 AST 调用点保留所属 `Domain.Interface`；目标的调用点若由多个不同 Interface 发起，就不满足“独占”。原有单调用者固定独占与真正相邻调用拒绝规则保持。

Backend 全测 167/167，严格类型检查通过；文档校验 0 error / 7 条真实 Stage coverage warning，分类见 Problem Audit；`git diff --check` 通过。STRUCT-03 共享调用者误判已关闭；STRUCT-04 对完整 CallStructure 证明的剩余范围仍开放，STRUCT-02/01/07 仍待处理。本组未改 UI 或 HTTP/MCP/App Bridge 契约。

# 2026-10-12 · 修正 UI hop 测试的源码文本断言

当前自动化测试为 Backend 166 项、UI 135 项，分布于 57 个文件。数量本身与当前项目规模相称；主要维护问题是少数测试断言实现文本而非可观察行为，且文档校验测试文件达到 482 行、27 个用例，职责导航偏粗。本组先修一个确定的低质量断言：原 hop 测试只检查 `calls.ts` 是否包含某个旧函数调用字符串，不能验证实际 SVG。改为调用 `drawMessages()`，检查跨 Environment hop 的输出只有连线、没有边界圆圈。UI 全测 135 项通过，测试数量不变；全套测试整理尚未完成。

# 2026-10-12 · 退役 tag.out 事件出口整条实现链

旧 `tag.out` 输出事件标签此前仍留有 Parser 的专用 AST 校验、CallStructure 与运行时发射代码，以及 Backend/UI 两份角色类型、SVG 绘制和 morph 动画支持。删除整条 `event-out` 路径；在通用 `Bridge.out` 识别前，将 `tag.out Name [=> Actor]` 明确降为非执行文字，避免它被误解析为跨 Environment 消息。`event-in` 与 Stage 的 `out` 转移保持原语义。先更新 Controlled Flow 与 Compiler 投影设计，再同步实现和回归用例。

Backend `src` 11,400→11,358 行，Compiler 7,432→7,390 行；生产源码删除 48 行、增加 6 行，净减 42 行；没有迁移或合并代码。Backend 全测 166/166、UI 全测 135/135；双方严格类型检查、UI 生产构建、Backend 静态依赖无环检查通过。独立文档校验 0 error / 7 条 Stage coverage warning：项目列表读取与 HTTP 入口 2 条、Gateway 批注外部请求入口 3 条、UI 目录事件 1 条、Review 用户操作事件 1 条；均为真实按需/事件入口，未伪造调用。`git diff --check` 通过。整体 Backend 重构仍未完成。

# 2026-10-12 · 删除旧 request DSL 专用识别分支

旧 `request Link.Api(...)` 语法此前已不生成请求节点或消息，但 Parser 仍保留专用识别、退役 warning 和专属参数传递。当前 Project 文档没有该语法，按其已退役状态删除识别与 warning 分支；文本仅走普通非执行 Step fallback。负向回归仍验证没有 request 节点或 wire，正式语法文档不再承诺旧格式诊断。

本组 Backend `src` 11,405→11,400 行、Compiler 7,437→7,432 行；生产代码净删 5 行，无搬移。Backend 全测 165/165、严格类型检查通过；文档校验 0 error / 7 条原有 Stage coverage warning，分类见 Problem Audit。整体 Backend 重构仍未完成。

# 2026-10-12 · 移除 Interface 体旧结构吞行过滤

`shared.cjs` 曾在 Interface 体进入 Flow 解析前，静默丢弃 `phase` / `pretest` 子树及 `ai` / `human` 标题行；全仓当前只有独立 `_docs/test` 场景文件使用 `pretest`，生产 Interface 体没有这些旧包装。按 Controlled Flow 设计移除此过滤器与内部导出，Interface 语句直接交给当前 Flow/Step 解析；测试前置条件归 `_docs/test`，Human 参与者使用 `declare human`。

本组 Backend `src` 11,429→11,405 行、Compiler 7,461→7,437 行；代码删除 26 行、增加 2 行，净减 24 行，无搬移。Backend 全测 165/165、严格类型检查通过；独立文档校验 0 error / 7 条真实 Stage coverage warning，分类见 Problem Audit。整体 Backend 重构仍未完成。

# 2026-10-12 · 删除未调用的 attachToChain

Compiler `shared.cjs` 中的局部 `attachToChain()` 只有定义，没有任何调用，也未导出；当前 await/cross 链组合直接设置 AST children，不经过此函数。删除这段不可达的旧链拼接实现，不改变解析或投影行为。

本组 Backend `src` 11,441→11,429 行、Compiler 7,473→7,461 行（净删 12 行，无搬移或新增）。Backend 全测 165/165、严格类型检查通过；独立文档校验 0 error / 7 条原有 Stage coverage warning，分类见 Problem Audit。整体 Backend 重构仍未完成。

# 2026-10-12 · 退役 Export→Export 直连发射路线

Controlled Flow 设计明确 `export` 仍声明跨 Environment 可见的 Domain 边界，但不再单独承担传输；跨 Environment 消息必须经当前 Bridge port 语义。删除 `emitRuntime` 中 Export→Export 直连的 bind 检查、订阅/回程拆分与 wire 发射分支，并保留 Bridge port 解析仍使用的 export 索引及 `export` 声明本身。同步删除 Parser 中仅供这条路线使用、且已无调用点的 `exportsAreBound()`。旧 `cross ExportName {{Type}}` 现在给出迁移诊断且不发射消息；新增完整旧格式回归夹具验证解析通过、发射被拒绝。文档给出迁移到 Bridge port 的写法。

本组 Backend `src` 11,537→11,441 行、Compiler 7,569→7,473 行；`emitRuntime.cjs` 1,495→1,410 行。实现删除 101 行、增加 5 行，净减 96 行；无搬移或合并。Backend 全测 165/165、严格类型检查通过；测试覆盖 Backend 静态依赖无环。独立文档校验 0 error / 7 条 Stage coverage warning：Workspace.listProjects 与 Gateway.serveProjects 是按需目录读取；Gateway 三项批注接口由外部 Agent 按需调用；Context.showCatalog 是首屏目录显示；Review.runAnnotations 是真实 mount/unmount 行为但覆盖检测只认 Call，详见 Problem Audit。无 HTTP、MCP、App Bridge 或 UI 契约变化。整体 Backend 重构仍未完成。

# 2026-10-12 · 删除未消费的 deferredWires 队列

`emitRuntime` 的 deferredWires 只在 cross 分支被 push，没有任何读取或 drain；检查全部内部调用点也没有数组创建或非空传入路径。实际发射始终由 SequenceOps `drive` 就地调用 AST emitter，cross 的消息顺序由当前序列决定。已删除 push-and-return 分支，并从 `emitSeq`、`emit`、`emitCore`、SequenceOps 播放和分支发射中移除整条空参数传递链。`astOpsBySite` 保留：它为 AST drive 恢复稳定 CallStructure op 身份，不是 deferred wire 逻辑。Compiler 投影设计同步说明即时发射语义。

本组 Backend `src` 11,541→11,537 行、Compiler 7,573→7,569 行；`emitRuntime.cjs` 1,499→1,495 行，净删 4 行，无代码迁移。Backend 全测 164/164、严格类型检查通过；测试包含 Backend 静态依赖无环及真实 Plan/cross/await/event 投影。文档校验 0 error、7 条真实 Stage 覆盖 warning；分类见 Problem Audit。无 UI/API 契约变化。整体 Backend 重构仍未完成。

# 2026-10-12 · cross 后续离开 switch 单次累积

`emitSeq()` 原先对每个 cross 都复制剩余兄弟数组，再递归查找第一个后续离开 switch；多个 cross 会重复扫描共同后缀。现从序列末尾逆序维护最近遇到的深度优先离开 switch，再按原顺序发射节点。对于每个兄弟序列，后继目标只需随序列遍历一次，不分配切片；await 自身续体的 switch 仍优先于同级后继。正式投影设计明确首个匹配和优先级；真实 Plan 测试检查 decision 仍位于 await 的回程消息之前。

本组 Backend `src` 11,538→11,541 行、Compiler 7,570→7,573 行（+3）；`emitRuntime.cjs` 1496→1499 行。没有源码搬移或净删除；用常数状态逆序累积换掉按 cross 重扫后缀的实现。Backend 全测 164/164、严格类型检查通过；全测含静态依赖无环。文档校验 0 error、7 条真实 Stage 覆盖 warning；分类见 Problem Audit。无 UI/API 契约变化。整体 Backend 重构仍未完成。

# 2026-10-12 · 退役 Link.Api request DSL

当前 `_docs` 和项目 controlled-flow 中没有 `request Link.Api(...)` 用法；Parser、judge 与 emitter 仍保留完整的旧 request AST 与 Link API 发射链。按 Controlled Flow 设计退役该语法：Parser 给出明确迁移 warning，将文本留作非执行步骤，不再生成 request 节点；emitter、异步帧遍历及两处语义遍历不再处理 request。`~>` 的独立位置诊断同步改为要求位于 cross 下。旧语法测试同时确认不会生成 FlowIR request 节点或 wire message。当前 cross 的 requestType/result 续体语义保留，Link 声明继续用于推导 cross 对端 Environment。

相对本组开工 HEAD，Backend `src` 11,670→11,538 行，Compiler 7,702→7,570 行；净减少 132 行（emitRuntime -119、judge -6、shared -7；parse 行数不变），无迁移代码。新增退役诊断与解析回归测试，未更改 Domain、UI 或 HTTP/MCP/App Bridge 契约。定向解析测试 6/6、Backend 全测 164/164、严格类型检查通过；全测含静态依赖无环。文档校验 0 error、7 条真实 Stage 覆盖 warning，分类见 Problem Audit；`git diff --check` 通过。整体 Backend 重构仍未完成。

# 2026-10-12 · 页签投影移除重复深拷贝

`emitFromIr()` 原先深拷贝整个 `tabGroups` 与 `handlerGroups`；`runEmitRuntime()` 随后就地重映射 tab/group 的 Domain，组装返回值时又复制 group 和 tab。当前解析分组没有运行期标记，也没有运行时写入点，因此改为只读消费 IR：handlerGroup 与 tabGroup 索引直接引用解析产物，actor 映射和折叠锚点映射在返回投影时一次完成，并复制可变的 Domain/env 列表。blocks 仍保留深拷贝，因为投影会给其节点写入运行期标记。新增回归检查输入 groups 不变，且调用方修改 emitted tab 不会污染 IR；设计文档明确两类输入不同的隔离策略。

以本组修改前 HEAD 为准，Backend `src` 11,675→11,670 行，Compiler 7,707→7,702 行；实现删除 20 行、增加 15 行，净减 5 行，没有搬移代码。测试新增 6 行，正式设计新增 2 行。Backend 163/163 测试、严格类型检查通过；全测含静态模块依赖无环。文档校验 0 error、7 条原有 Stage 覆盖 warning：Workspace/Gateway 项目目录为按需 HTTP 能力，Gateway 三个批注接口为 Agent 按需能力，Context.showCatalog 为首屏展示，Review.runAnnotations 为真实 mount/unmount 但覆盖检测只统计 Call；具体清单见 Problem Audit。无 UI/API 契约变化，未运行 UI 检查。`git diff --check` 通过。整体 Backend 重构仍未完成。

# 2026-10-12 · 解析产物成为投影规范化权威

审计确认 `parseFlow()` 已完成 Stage 输出推导、Declared Event 展开、PortIn 注入、TabGroup 与 handlerGroup 生成；所有生产 `emitFromIr()` / `emitGraph()` 调用接收该解析结果。发射阶段此前又重跑 Event 展开与 PortIn 注入，并通过 `buildTabGroups()` 重算同一组分组。实测工作台 FlowIR 的 blocks 经发射前重复规范化后深比较完全相等，解析与投影 tabGroups 也完全相等。现让发射器克隆规范化 blocks 以隔离投影期标记，直接消费解析分组，只保留每次投影必需的 PortIn 索引；删除 emitWalk 中重复的 Domain/Environment 扫描、TabGroup 构建及 emit 中重复规范化逻辑。新增真实工作台回归验证 tabGroups 一致且 FlowIR 未被改写。

相对 `f7e3987`：Backend `src` 11,837→11,675 行，Compiler 7,869→7,707 行。`emitWalk.cjs` 减少 134 行、`emit.cjs` 减少 42 行；测试新增 8 行，设计新增 2 行。Backend 测试 163/163、严格类型检查通过；静态依赖无环；文档校验 0 error、7 条真实 Stage 覆盖 warning。HTTP/MCP/App Bridge/UI 契约未改。尚未提交或推送。

# 2026-10-12 · 解析与投影警告去重

用缺失 Event Domain 的最小受控流程确认重复扫描：`parseFlow()` 已报告 `event 找不到 Domain：Missing`，`emitFromIr()` 的第二次 AST 遍历又报告一次，`compileFlow()` 组合后返回两条相同警告。解析阶段已在事件展开、PortIn 注入后完成该项静态校验；投影不重复校验。删除 emitWalk 中整段重复 `walkAsyncFrames()`、emit 的导入和调用，在 parse.test 增加回归，验证解析结果与组合编译各只返回一条诊断。正式编译管线文档同步归属。

相对 `683b106`：Backend `src` 11,873→11,837 行，Compiler 7,905→7,869 行；发射辅助文件减少 32 行，发射器减少 4 行；测试新增 18 行。Backend 测试 162/162、严格类型检查通过；文档校验 0 error、7 条真实 Stage 覆盖 warning；依赖无环测试通过。无 UI/API 契约变化。尚未提交或推送。

# 2026-10-12 · 删除未使用的 Await Type 文案规范化

`bareTypeLabel()` 在 `emitRuntime` 内只有定义，没有调用点；await span 保存的是裁剪空白后的输入 Type，Type 展示文本由对应消息字段承载。删除这段无调用格式化实现，并在正式投影设计说明 span 与消息的职责，避免保留第二套没有消费者的 Type 文案转换。

相对 `b0aa83f`：Backend `src` 11,883→11,873 行，Compiler 7,915→7,905 行，`emitRuntime.cjs` 1,630→1,620 行。代码净删除 10 行，无迁移或新增实现。Backend 测试 161/161、严格类型检查通过；无 UI/API 契约改动。尚未提交或推送。

# 2026-10-12 · 删除未调用的折叠边界 AST 扫描

确认 `emitCollapsedBoundary()` 在源码内只有自递归，没有任何调用方；它描述的旧路线会扫描 AST 并再次发射边界 cross。当前 cross/await 已完整发射一次，随后由 SequenceModel 折叠适配替换端点并裁剪内部行。删除整段无消费者递归实现，并将相邻注释改为现行流程；正式投影设计明确禁止恢复第二次 AST 边界扫描。

相对 `9a2cafd`：Backend `src` 11,913→11,883 行，Compiler 7,945→7,915 行，`emitRuntime.cjs` 1,660→1,630 行。代码净删除 30 行，无迁移或新增实现。Backend 测试 161/161、严格类型检查通过，覆盖折叠、await 与依赖图；无 UI/API 契约改动。尚未提交或推送。

# 2026-10-12 · 删除序列播放器的冗余上下文参数

`emitOpsOfCallSite()` 的 `callerDomain` 参数没有读取点；`playSequenceOps()` 接收的 `opts.rootSiteId` 也没有读取点。根 callSite 已由 `emitOpsOfCallSite(siteId, ...)` 设置，嵌套身份由序列项的 `callSiteId` 更新，因此删除两个未使用参数及其传递对象，正式设计明确身份来源。无流程行为或契约变化。

相对 `51cbedb`：`emitRuntime.cjs` 1,663→1,660 行，Backend `src` 11,916→11,913 行，Compiler 7,948→7,945 行，净删除 3 行，无新增或迁移。Backend 测试 161/161、严格类型检查通过；文档结构与静态依赖检查由 Backend 全量测试覆盖。无 UI/API 契约改动。尚未提交或推送。

# 2026-10-12 · 统一 Event 接纳接口解析

审查 cross/await 接纳链后确认 AST 驱动路径与 CallStructure 序列路径仍各有职责；真实 Plan 路径依赖控制脊下的对端表面投影，不能删除。删除其中两处重复的 Event→Interface 解析：显式 Event 子调用优先、`declaredEventBind` 回退；完整 on 入站播放与 opaque 对端表面现在共用同一解析逻辑，次序和 fallback 行为不变。正式 Compiler 投影设计同步记录该规则。

相对 `4cd31f4`：`emitRuntime.cjs` 1,673→1,663 行，Backend `src` 11,926→11,916 行，Compiler 7,958→7,948 行。该组删除 23 行重复逻辑、新增 13 行共享判定，净减 10 行；无代码迁移。定向 Plan/await 投影测试 6/6、Backend 全量 161/161、严格类型检查通过；文档校验 0 error，7 条既有 Stage 覆盖 warning 原样保留。无 UI/API 契约改动。尚未提交或推送。

# 2026-10-12 · emitRuntime 删除无效调用标记分支

审查 `emitRuntime` 播放序列时发现并删除无效运行时状态与空分支：移除从未读写、仅在每个 Stage 清空的 PortIn Set；移除没有消费结果的入口 callSite 查询；移除 `enterSite` 上没有行为的条件，以及仅做空操作的 `enterSite` / `leaveSite` 分支。序列项的 `callSiteId` 仍在播放循环开头更新作用域，结构标记仍由 SequenceOps 产出。正式设计明确结构标记不单独发射流程行、PortIn 去重索引属于解析阶段。代码净删除 20 行，无迁移、合并或新增代码。

以本次修改前的 HEAD 逐个统计已跟踪源码并与当前工作树比较：Backend ENV/src 11,946→11,926 行；Compiler 7,978→7,958 行；`emitRuntime.cjs` 1,693→1,673 行。Backend 测试 161/161、严格类型检查通过；文档校验 0 error、7 条真实 Stage 覆盖 warning；Backend 静态依赖 DAG 测试通过。没有 UI/API 契约改动，因此未重跑 UI 构建。尚未提交或推送。本轮只清理 emitter 中已证实的无效复杂度，不代表整体 Backend 重构完成。

# 2026-10-12 · Compiler 语义行身份与激活投影

重新接续时确认 Git 工作区已有多组未提交修改，涉及 Backend Domain 收敛、Present 退役、Compiler 和测试文档；全部保留并以当前工作树继续。开工基线：Backend 170/170、UI 140/140，双方严格类型检查通过，UI 生产构建通过；文档 0 error、7 条 Stage 覆盖 warning。源码基线按 Backend ENV/src 下 `.ts/.tsx/.js/.jsx/.cjs/.mjs` 行计：Backend 12,816，Compiler 8,677，Workspace 265、ProjectDocuments 2,437、FileRules 685、DesignReview 227、Gateway 490、shared 35。

完成一组 Compiler 结构重构：消息、说明和决策在发射时获得 ID；接口说明直接写入 `interfaceTarget` / 角色，入站和出站事件直接写入事件角色与名称。折叠投影保留语义元数据，只对仍可见的消息压紧 ID，并同步决策锚点。激活投影现在消费结构行的 message ID、note role 和 switch ID，不再重新按行序分配三类身份，也不再用 `interface ` 正文前缀识别锚点。原说明文本用于展示的字段保持，HTTP/MCP/App Bridge 契约与 UI 几何未改；同步更新 Compiler 流程投影设计及语义单元测试。

本组前后 Backend 源码 12,816→12,795 行，Compiler 8,677→8,656 行；其余 Domain/Shared 行数不变。`emitRuntime.cjs` 1715→1732，`sequenceModel.cjs` 523→553，`deriveStayEdges.cjs` 249→181。删除 68 行、显式元数据与折叠 ID 同步新增 47 行，净减 21 行；没有文件搬移或代码迁入其他 Domain。还删除了没有生产调用方的消息列表旧算法，stay 推导只留结构模型路径。Backend 170/170、严格类型检查通过，文档 0 error、7 条 warning；依赖图无环由 Backend 架构测试覆盖。UI 140/140、类型检查与生产构建在本组改动前刚通过；本组未改 UI 契约。未提交或推送。整体 Backend 重构仍未完成。

# 2026-10-12 · Backend 结构化序列生成

本轮目标是优化 Backend 实现代码，保留既有文档分层。Compiler 之前把流程拼成 Mermaid 风格字符串，再由 `createSequenceRecorder` 正则解析回 `SequenceModel`；`emitRuntime` 又解析同一字符串来抽取消息身份，控制脊校验还序列化模型后搜索文本。现已改为直接写入参与者、消息、注释、Stage 和执行结构，按结构节点维护消息身份；控制脊检查直接校验结构字段。可读序列化器仍供既有测试断言使用，不再位于生产编译链路。同步修订 Compiler 流程投影设计，明确这条实现契约，没有压缩或移除文档层级。

Backend 运行时代码净减少 96 行（按本次修改文件统计，非搬移）：`emitRuntime.cjs` 1746→1699 行，`sequenceModel.cjs` 571→523 行，`validateControlSpine.cjs` 88→87 行，其余消息输出辅助代码一并迁移。该优化消除了运行时字符串构造与重复正则解析；未声称整体 Backend 重构完成。Backend 166/166 测试通过、严格类型检查通过；测试包含项目文档校验 0 error。未运行 UI 构建（无 UI 改动），未提交或推送。

# 2026-10-12 · Compiler 发射查询索引

基于 `emitRuntime` 的真实调用链，将 Environment 名称/顺序、bind 对端、Bridge rule 和事件 tab group 的只读索引限定在一次 `runEmitRuntime()` 内建立。参与者盒排序与 port cross 对端匹配不再在每个参与者或消息路径扫描全部 bind；Environment 查找和 same_party 检查也不再逐次扫描声明。tab group 只索引一次，保留原声明顺序和首个匹配规则，歧义仍通过完整候选集判定。索引不跨请求缓存，不改变协议、逻辑字段或 UI 几何职责。

本轮触及 `emitRuntime.cjs`：开工时 1692 行，完成后 1712 行，净新增 20 行；移动 0 行、删除 0 行、新增 20 行。代码总量没有下降，改善来自将重复的线性查询改为一次建表后的常数时间查询。Backend 当前源码计数 12813 行；开工时全量精确计数未采集，进展基线约 12860 行，不能把该差额归因于本轮。Compiler 当前 8674 行，进度基线约 8684 行，同样包含开始前已有的未提交改动，不能归为本轮删除。Backend 170/170 测试、严格类型检查通过；文档 0 error、7 条 Stage 覆盖 warning（逐条分类见 Problem Audit），依赖图测试通过，`git diff --check` 通过。没有 UI API/DTO 改动，未运行 UI 检查。未提交或推送；本轮不代表 Compiler 大文件及全部 Backend 问题已解决。

# 2026-10-12 · 清理项目根级 Agent 指路文件

按项目目录约定删除根目录 `AGENTS.md` 与仅转发到它的 `CLAUDE.md`。正式文件规则仍以 `_docs/_Backend-ENV/FileRules/FileRules.md` 为准；UI Environment 自己的 `AGENTS.md` 与 `CLAUDE.md` 保留为环境级入口。根目录没有活动 Markdown 链接依赖这两个文件。

# 2026-10-12 · 移除根级 npm 编排

删除根目录 `scripts/`、`package.json` 与空依赖 `package-lock.json`。原来根脚本只负责串起两个 Environment，却让 Backend/UI 的测试入口反向依赖根目录；现已分别新增 `Backend ENV/test/run-tests.mjs` 与 `UI ENV/test/run-tests.mjs`，各自独立运行。README、AGENTS、HANDOFF 和 FileRules 改为 Environment 内执行命令，根目录不再安装或编排 npm 项目；环境隔离测试检查这些根级产物不存在。

验证：Backend 166/166、UI 140/140 测试通过；两个 Environment 的严格类型检查通过；文档校验 0 error、9 条 Stage 覆盖 warning；根级 package、lockfile、scripts 均不存在。未重跑 UI 生产构建（本组没有 UI 运行时代码改动）。未提交或推送。

# 2026-10-12 · 过时文档入口与流程职责校准

移除空泛或重复的顶层入口 `diagram-contract.md`、`__Source-Layout.md`、`__Controlled-Flow-Spec.md`；其实际规则分别归入 UI Diagram 内部设计与 Backend FileRules。删除旧的 956 行 `__AI.verification.md` 汇总报告，日期化截图、日志和响应留在 `_AI-verification/` 作为历史证据；当前验证只由本文件记录，开放问题由 Problem Audit 记录。重写 `__Architecture.md`，校准 Project、Backend/UI Environment 简介、Diagram、StageMap、Control Flow、Overlay 与 Compiler 流程投影文档，明确 Backend 交付逻辑模型、UI 计算几何；移除 UI 类型文档中未被 UI 使用的 Present DTO，并修正 Problem Audit 的过时 Domain 名称与已不存在的跨 Environment 绘图依赖问题。README、Agent 指路已统一到 `_docs/`。

验证：`npm test` 306/306 通过；`validateWorkspaceDocs('./_docs')` 为 0 error、9 条真实 Stage 覆盖 warning；活动文档 86 篇的相对 Markdown 链接检查为 0 断链。此轮只改文档，未重跑类型检查或构建；上一个目录重命名组的严格类型检查与生产构建已通过。未提交或推送。

# 2026-10-12 · 文档目录统一前缀

项目的正式文档根目录已从 `docs/` 更名为 `_docs/`；Backend 文档模块测试目录改为 `Backend ENV/test/lib/_docs/`，仓库内不再保留名为 `docs` 的自有目录。同步更新文档路径规则、项目发现、编译入口、测试与当前导航链接。外部示例 T004 的 `docs/` 目录保持原样；历史日志保留其当时路径，不作为当前目录规则。

验证：306/306 自动测试通过（Backend 166、UI 140），严格类型检查与生产构建通过；文档校验由 Backend 测试覆盖，0 error。项目根目录与两个 Environment 的 `_docs` 路径均可用，外部 T004 仍通过旧目录名加载。

# 类型引用与浮动定义统一呈现 · 2026-10-12

正文类型保持原有斜体标记与悬停预览；点击引用后收起临时悬停层，并在浮动窗口定位同一类型，避免同屏重复呈现。悬停和浮动定义共用 TypeDefinitionContent 与旧三列字段样式。字段表现在正确保留 Markdown 转义的联合类型分隔符，所有三列均可见且长类型会折行。构建与严格类型检查通过，文档0错误、9条Stage覆盖警告；真实页面已核对点击定位和完整字段三列。截图 `_docs/_AI-verification/2026-10-11-review-summary/type-hover-unified.png`。未在此改动后重跑全量自动化测试。

# 浮动窗口与类型契约交互 · 2026-10-12

当前活动页签再次点击收起正文，去掉独立收起按钮；右下角指针手柄拖动调整窗口宽高并受视口约束。真实浏览器验证：Tab 可收起/恢复；拖动把窗口由460×520改为372.5×450；点击 WorkspaceProject 字段中的 TestDirectory 后，类型页签聚焦 UI ENV 并自动展开对应类型卡片。文档正文和字段中的已声明类型名可点击跳转，支持跨 Environment 目录搜索；显式未知类型与无引用类型为 error，通用语法占位符排除。Domain types.md 加入对应目录及阅读类型，过时伪类型保留为 OPEN 或移除。

严格类型检查、生产构建通过；文档0 error、9 warning。此轮最后的类型扫描改动后未重跑全量自动化测试。真实浏览截图 `_docs/_AI-verification/2026-10-11-review-summary/floating-types-navigation.png`。

# 类型结构与卡片标题修正 · 2026-10-12

类型卡片正文移除同名首标题。Backend/UI 的共用标题拆成独立类型；主要结构按现有源码列出字段、可选性、内嵌结构和结果分支，修正 AnnotationView.set、投影请求及 modelVersion4 契约；Domain 类型文件删除流程叙述与过时几何响应规则。Backend37/UI28/Agent4类型可独立读取。现有 ProjectPath 标量与 AppPayload/McpPayload 联合保留真实分类，结构统一问题 TYPE-01 OPEN；没有伪造包装字段或改变通信数据。

303/303测试、严格类型检查、生产构建通过；文档0error9warning。真实浏览确认 WorkspaceProject 只显示一个标题并展示字段表。证据：`_docs/_AI-verification/2026-10-11-review-summary/type-contracts.png`。未提交或推送。

# 浮动窗口页签与类型集合 · 2026-10-12

移除独立通知标题栏，页签栏作为拖动入口，保留内嵌收起按钮；移动阈值4px，拖动不触发页签切换。增加类型页，按项目全部Environment组织，当前Context Focus的Environment展开，类型叶可折叠渲染Markdown。实际页面确认Backend16/UI9/Agent4类型，文档Environment切换后类型列表同步；截图 `_docs/_AI-verification/2026-10-11-review-summary/floating-types.png`。303/303测试、严格类型检查、生产构建通过；文档0error9warning。浏览器已验证点击和Focus同步，未实测鼠标拖动手势。未提交或推送。

# 语义与几何边界修正 · 2026-10-12

后端 Projection 只交付 modelVersion4 逻辑视图：Control 的 sequenceModel/executionTree/展开归属，以及 StageMap 拓扑与父页面数据，不含 scene/layout。22个几何源码文件迁回 UI Diagram/geometry，后端 FlowViewModel 不再引用几何类型。前端直接消费逻辑身份和次序，计算尺寸、位置、配色、标签、Stage IO、Overlay 与绘制部件，不解释调用次序。正式设计与源码认领同步。

303/303 测试、严格类型检查、生产构建通过，文档0error9warning；删除／替换了旧服务端几何接纳专用断言，逻辑版本、缺失执行树检查及既有布局几何回归保留。生产 API 验证 Control 不含scene、StageMap不含layout；浏览器两种图及 Stage IO 均生成。截图 `_docs/_AI-verification/2026-10-11-review-summary/client-layout.png`。源码迁移不算删除；几何内部优化项仍OPEN。未提交或推送。

# Projection 设计审计与闭合 · 2026-10-12

逐项梳理 Projection 当前23个源码文件、3695行。重写简介、状态、输入输出、边界与实现限制；删除 Projection/** 总认领，改为查看请求、StageMap、Control Flow 三份内部设计的显式唯一认领。Control 设计说明实际几何处理顺序、21个文件职责、临时激活/最终激活用途、展开及浏览器边界。

识别多轮几何修正、标签反向解析、索引式障碍身份、展开与障碍快照时机、类型耦合，登记 PROJECTION-01 OPEN。本轮只完成审计与文档，不把上述实现问题标成已修复。307/307测试、严格类型检查通过，文档0错误9warning；实际浏览确认三份设计页签及正文，截图 `_docs/_AI-verification/2026-10-11-review-summary/projection-design.png`。未修改运行时源码，未提交或推送。

# 后端边界收敛 · 2026-10-12

完整校验迁入 Compiler.validateWorkspaceDocs：统一装配和编排 FileRules 规范检查及流程检查。FileRules.validateDocumentRules 只消费 workspace，不再依赖 Compiler、装配 source 或解析流程。Gateway 项目 POST 仅解码/编码 HTTP；阅读选择、展开目标与场景生成入口迁入 Projection.projectRequest，不依赖 NextRequest/NextResponse。现有 API 与诊断规则保持。307/307 测试、严格类型检查、生产构建通过，文档0错误、9 warning；生产项目快照、Control Flow、StageMap 与无效请求回归通过。未提交或推送。

# 后端 Domain 职责迁移 · 2026-10-12

后端分为 Catalog、ProjectDocuments、FileRules、Compiler、Projection、DesignReview、Gateway 与兼容 PresentStore。Domain 名称全项目唯一：ProjectDocuments/DesignReview 避免与 UI Documents/Review 冲突。文档读取与阅读模型、文件规范执行、图形场景布局、批注业务、HTTP/MCP/SSE 接入分别归属对应目录；shared 保存请求内文件快照。正式源码认领与当前文档同步，旧路径无转发壳。Compiler 保留语义编译与项目组合入口。

307/307 测试、严格类型检查、生产构建通过；文档 0 error、9 条覆盖 warning。生产快照和 Plan/Build/Start/Update/End 投影返回成功，MCP tools/list 与批注读取正常。Compiler 为31文件、8929行；ProjectDocuments 2457行、FileRules663行、Projection3634行、DesignReview231行、Gateway621行。目录迁移不算删除。

PresentStore 保留实际仍暴露的 API/MCP 兼容能力；未删除外部功能。完整校验入口暂保留 FileRules 对 Compiler 流程检查的组合调用，图表投影的 HTTP 参数与组合逻辑仍在 Gateway 内；后续需要进一步收敛边界。流程生成器缩减、跨请求编译缓存、身份索引与失效批注闭环不因本次目录迁移而标成完成。未提交或推送。

# 单一文档解析实现 · 2026-10-12

删除 parseDocParts.ts 的重复运行时解析、Environment 发现与 Project 读取，仅保留静态数据契约；生产解析统一到 loadWorkspaceDocs.cjs。Project/Interface 的 Phase 分段共享同一算法，解析回归测试改为直接覆盖生产实现。本组 Backend 源码净减少 324 行，未搬移到 UI。307/307 测试、严格类型检查与生产构建通过。后续仍需收敛流程生成器与跨请求编译缓存，本组不标记这些完成。

## 2026-10-12 · Backend 核心 Domain 收敛与旧问答退役

保留少量、职责完整且名称全局唯一的 Backend Domain：`Workspace`、`ProjectDocuments`、`FileRules`、`Compiler`、`DesignReview`、`Gateway`。`ProjectDocuments` 与 UI `Documents` 不重名，`DesignReview` 与 UI `Review` 不重名；FileRules 的跨 Environment 唯一性检查有回归测试。Compiler 不再反向读取 ProjectDocuments 的 Markdown Pending 语法，Pending 只由 ProjectDocuments 装配为显式标记；这消除了一个跨 Domain 依赖。

按用户已确定 Review 替代 Present，整体移除 PresentStore 会话、Backend `/api/present`、MCP `present` 工具、UI 代理路由及对应 Bridge / Domain 文档，共删除 452 行 Backend 运行时代码。MCP 与 App Bridge 当前只保留仍在用的项目、校验和批注能力。消息绘制身份保留 Environment 匹配键及具体 Domain 端点；同一请求经过多个 Backend Domain 时身份不再撞车，折叠后 morph 键仍稳定。Plan 图现在如实显示 `Gateway → Workspace → ProjectDocuments / FileRules / Compiler → Gateway` 调用链，不再沿用“Gateway 直连 Compiler”的旧断言。

验证：Backend 168/168、UI 140/140 测试通过；两侧严格类型检查和 UI 生产构建通过。产物中不再有 `/api/present`。文档校验 0 error，7 条 Stage 覆盖 warning，均按项目目录能力、MCP 按需批注、首屏目录与 Review 生命周期分类；未制造 Stage 消除 warning。Domain 依赖图无环，源码认领与链接检查通过。当前改动未提交或推送。后续仍需收敛 Compiler 内部大文件及 Workspace 对 Compiler/FileRules 私有实现的调用边界，不将本组视为整个 Backend 重构完成。

# 后端请求内编译复用 · 2026-10-12

第一组重构完成：compileProject 只装配并解析一次，WorkspaceDocs 复用已有 CallStructure，validateWorkspaceDocs 消费同次 source/ir/workspace。独立校验也只解析一次；控制脊逐 Stage 投影直接使用 IR，不再逐 Stage 重编译。请求内 UTF-8 文件内容按绝对路径复用，结束即释放，不跨请求缓存。

307/307 测试、严格类型检查、生产构建通过；文档 0 error、9 条既有 warning。新增检查确认完整独立校验一次 parse、Markdown 文件无重复磁盘读取，嵌套读取复用、下一次请求可读到新内容。生产 API 项目快照及六个 Stage 投影均返回成功，浏览器正常装载；这不等于对各 Stage 内容进行完整视觉验收。证据：`/tmp/compiler-context-tests.log`、`/tmp/compiler-context-types.log`、`/tmp/compiler-context-build.log`、`/tmp/compiler-context-docs.json`；画面 `_docs/_AI-verification/2026-10-11-review-summary/compiler-context.png`。

本组消除重复执行，未合并两份文档解析实现，也未提供跨请求快照缓存或重构 emitRuntime；这些属于后续优化。未提交或推送。

# 内部设计 Markdown 正文 · 2026-10-12

说明步骤与接口描述改用 MarkdownView，调用语法保持代码格式；主题正文恢复 Markdown 有序／无序列表标记。正式设计已同步。305/305 测试、严格类型检查与生产构建通过；文档 0 error、9 条既有 warning。实际页面确认主题列表显示圆点、说明步骤使用 Markdown 容器；截图：`_docs/_AI-verification/2026-10-11-review-summary/markdown-cards.png`。

# 内部设计标签圆形 · 2026-10-12

内部设计标签标记由三角形改为圆形，配色不变；Environment 五角星和 Domain 方形保持。正式设计同步，生产构建通过。

# 滚动条配色 · 2026-10-12

滚动条槽改为页面深灰，滑块改为低对比灰色，悬停略微提亮，保持尺寸与预留空间。正式规则记入 Layout/framework-entry，生产构建通过。

# 文档滚动边缘渐隐 · 2026-10-12

可滚动文档与浮动汇总正文仅在对应方向有隐藏内容时使用16px渐隐；滚到起点/终点取消相应边缘，无溢出不显示。滚动直接刷新单个容器，内容变更和尺寸变化观察刷新，卸载清理。类型检查与构建通过；文档零错误、9条既有警告。浏览器确认Domain概览scrollTop=0时上0/下16px，scrollTop=111终点时上16/下0px，再回顶部恢复。证据：`_docs/_AI-verification/2026-10-11-review-summary/scroll-fade-top.png` 与 `scroll-fade-bottom.png`。

# 文档滚动区稳定留白 · 2026-10-12

文档简介、状态、设计、源码、伪代码、表格、代码块、类型详情和浮动汇总的滚动容器预留 scrollbar-gutter: stable both-edges 与左右10px正文留白，保持 border-box，不改变外框贴边。生产构建通过；文档零错误、9 条既有警告。浏览器检查四个主要文档滚动区均具备稳定双侧占位，主题展开后内容高度608→814px，正文宽度仍513px。证据：`_docs/_AI-verification/2026-10-11-review-summary/docs-scroll-gutter.png`。

# 内部设计主题隐藏展开标记 · 2026-10-12

移除主题卡片标题前的展开/收起三角形，原生可折叠行为和键盘操作保留；导航层级的内部设计三角形标记保持。生产构建通过。

# 导航层级形状 · 2026-10-12

分布标签标记区分为 Environment 五角星、Domain 正方形、内部设计三角形，保留原配色与选择行为。生产构建通过。

# Domain 简介状态同栏 · 2026-10-12

按用户修正，简介与状态在同一概览栏内依次显示，保留标题，共用滚动，没有中间分隔条或独立高度。恢复概览44px下限；内部设计保持下方原区域。类型检查与生产构建通过。

# Domain 简介状态内部设计三栏 · 2026-10-12

简介与状态取消 Tab，和内部设计形成上下三栏；简介/状态同时显示、独立滚动，新增可拖动分隔条。两栏各保留44px，包含8px拖条的合计最小高度96px；合计比例继续使用原 Domain 保存值，换 Domain 内部默认均分。305/305 测试、类型检查与构建通过，文档零错误、9 条既有警告。浏览器确认两栏同时显示、无 Domain Tab，拖动后高度由均分变为73px/100px。证据：`_docs/_AI-verification/2026-10-11-review-summary/domain-three-panes.png`。

# 简介列表规范 · 2026-10-12

12 个 Domain 的维护状态改为编号列表；3 个 Environment 的依赖和通信改为编号详情列表，每项标题加详情，分工保留表格。UI 明确显示十进制编号，避免基础样式隐藏列表标记。305/305 测试、类型检查、构建通过；文档零错误、9 条既有警告。浏览器确认 Context 状态四项及 UI 通信三项显示编号。证据：`_docs/_AI-verification/2026-10-11-review-summary/intro-lists.png`。

# Domain 简介与维护状态 · 2026-10-11

Domain 概览改为左侧竖向简介/状态 Tab，切换 Domain 重置简介。状态展示正式主文件的维护状态及已有字段，区别于旧状态待办别名；12 个 Domain 补齐维护状态、持久化与边界说明，无跨调用状态明确标出。Context 包含共享 Focus/testId，不新增第二份导航状态。

305/305 测试、严格类型检查和生产构建通过；文档零错误、9 条既有警告。真实浏览确认 Catalog 无跨调用状态、Context 维护状态、Domain 切换重置。证据：`_docs/_AI-verification/2026-10-11-review-summary/domain-state-tabs.png`。

# 测试卡片折叠与共享 Focus · 2026-10-11

测试末端卡片恢复折叠但隐藏三角形。测试目录、卡片和文档使用 Context 的同一 Focus；测试侧选择定位文档，文档侧切换设计/接口同步打开对应测试路径。Focus 增加 testId 区分同接口多条测试及明确收起，内部设计默认接口选择提升到 Context。

305/305 测试、严格类型检查与生产构建通过；文档零错误、9 条原有警告。真实浏览双向验证 Catalog 项目发现/listProjects 与项目路径边界/resolveProject 的切换，卡片关闭时开放卡片数为零且无三角形，测试侧重新定位文档成功。证据：`_docs/_AI-verification/2026-10-11-review-summary/shared-focus.png`。

# 测试目录引导线与叶卡片 · 2026-10-11

测试树采用源码树同款竖向引导线；测试叶改为直接展示详情的卡片，没有折叠三角形，目录仍可折叠。类型检查与生产构建通过。

# 五页浮动汇总与测试目录 · 2026-10-11

浮动栏固定为项目概览、错误、警告、Pending、测试五页，无诊断也保持可用。项目概览迁入其中，项目选择移到 STAGES 上方，删除原右侧概览区与拖条。分布标签不再显示测试状态点。Backend 提供 testTree；目录按 Project/Environment/Domain/Interface 展示通过数/总数，叶显示通过、失败、未验证状态点并展开输入、预期与记录，支持来源定位。当前文档记录为 20/29，并非自动化测试实时运行结果；无记录接口显示 0/0。

305/305 自动化测试、严格类型检查、生产构建通过；文档零错误、9 条既有警告。真实浏览核对五页入口、空错误页、Pending 入口、项目选择位置、测试展开与 Compiler 来源定位；标签状态点数量为零。证据：`_docs/_AI-verification/2026-10-11-review-summary/`。页面与服务保留后台，未提交或推送。

# 分布导航多层标签 · 2026-10-11

Environment、Domain、内部设计的分布标签按可用宽度分行；选中所在整行移至最下方，其余行保持声明次序。移除横向隐藏滚动链路，保留键盘按声明顺序切换。严格类型检查、生产构建与全量测试通过，文档零错误、9 条原有警告。浏览器确认 Backend Domain 两行、Compiler 内部设计三行，点击阅读文档投影后所在行移到底部。证据：`_docs/_AI-verification/2026-10-11-design-cards/multirow-tabs.png`。

# Environment 简介侧边 Tab · 2026-10-11

依赖、通信、分工 Tab 改为简介左侧竖向排列，正文在右侧显示。生产构建通过。

# Environment 简介 Tab 与 Domain 高度下限 · 2026-10-11

Environment 简介提供依赖、通信、分工三个 Tab，一次展示一段，切换 Environment 重置为依赖；段内容由 Compiler 的概览解析提供。Domain 简介最小高度 88px 降为 44px，比例下限 18% 降为 9%。304/304 测试、类型检查、生产构建通过；文档零错误、9 条原有警告。浏览器确认三项切换、分工表格、44px 和 9% 下限。证据：`_docs/_AI-verification/2026-10-11-design-cards/environment-tabs.png`。

# Environment 简介统一 · 2026-10-11

Backend、UI、Agent 三份 Environment 简介统一为基础与依赖、外部沟通、Domain 职责三部分；职责使用简短表格。FileRules 同步定义此格式；controlled-flow 与验证记录保留。304/304 测试、严格类型检查通过，文档零错误、9 条原有警告。浏览器逐一确认三个 Environment 显示相同三段标题。截图：`_docs/_AI-verification/2026-10-11-design-cards/environment-intro.png`。

# 简介指路文字清理 · 2026-10-11

移除 Environment 与 Domain 简介中的类型文件、实现知识指路行；现有导航与文件保持。

# Domain 外框贴边 · 2026-10-11

移除 Environment 内容宿主的内边距，使 Domain 彩色边框贴合外层；Environment 简介的留白移入自身正文区域。Domain 与内部设计正文留白保留。生产构建通过。

# 文本正文留白 · 2026-10-11

Domain 简介与内部设计描述正文增加左右各 10px 内边距，导航和区域宿主仍贴合边缘。生产构建通过。

# 内部设计标题边框恢复 · 2026-10-11

恢复可折叠标题主题的细线圆角卡片外边框，保持透明背景及已调整的左右对齐布局。内部设计整体区域仍无外框。生产构建通过。

# 内部设计水平间距 · 2026-10-11

移除 Domain 内容宿主左 12px、右 2px 的不对称内边距，内部设计描述左右 10px 内边距改为零；导航和正文贴合两侧。生产构建通过。

# 术语清理 · 2026-10-11

清除语音误识别产生的非标准术语，文档展示统一使用“阅读界面”；Domain 继续使用正式名称。正式文档、源码注释、历史记录和文本验收资料同步更新，未改动流程或业务行为。

# Domain 边框配色 · 2026-10-11

Domain 整体区域边框使用当前 Domain 颜色；内部设计整体区域不绘制外框。生产构建通过；浏览器检查动态颜色与无框阅读界面。

# 内部设计主题去框 · 2026-10-11

可折叠标题保留展开、收起与键盘操作；移除主题外边框、独立背景及展开正文顶部分隔线。仅修改阅读界面样式，生产构建通过。

# 左侧外框补修 · 2026-10-11

上一轮漏掉 Documents 的最外层 Environment 容器边框；本轮移除该边框，内部 Domain 与设计区域边界保留。仅调整 CSS，生产构建通过，文档零错误、9 条原有警告。

# 左右区域去除外框 · 2026-10-11

移除工作台左右两大区域的边框与内阴影，内部卡片、背景和分隔拖动条保留。304/304 测试、严格类型检查、生产构建通过；文档零错误、9 条原有警告。浏览器确认两侧 border 为 0px、box-shadow 为 none；证据：`_docs/_AI-verification/2026-10-11-outer-frame/page.png`。服务与页面保持后台，未提交或推送。

# 内部设计简述与主题卡片 · 2026-10-11

内部设计开头使用无标题描述；后续标题成为独立的可展开/收起卡片，默认收起，小标题保留嵌套关系。Backend 统一输出描述与主题树，UI 直接展示；保留 Markdown 内容与旧“简要描述”标题读取兼容。42 份正式内部设计已规范化。源码树与接口伪代码区保持原有职责，Overlay 未合并到 Review。

验证：304/304 测试通过，严格类型检查和生产构建通过；文档零错误、9 条原有覆盖警告。真实浏览确认默认收起、独立展开、键盘 Enter 收起及切换设计重置；页面与服务保留在后台。证据：`_docs/_AI-verification/2026-10-11-design-cards/`。未提交或推送；其他 OPEN 不因本轮阅读界面修改关闭。

# Stage 包含目录增量 · 2026-10-10

开始前基线已提交并推送 GitHub main：`132495ea100c8bc0ae625d16ae5c9207541e5234`。本轮仅增加 `stage Child parent Parent` 的目录关系及校验、StageMap 子图入口与祖先导航；Start / Update / End 为根，Plan / Build 为 Update 子 Stage。原 Control Flow 调用、tab 身份和内部步骤保持一致；没有状态执行器、自动激活、并行区域或新增演示。

199/199 测试、类型检查、构建通过；文档 0 error、8 条原有 warning。浏览器确认根图只有 Start/Update/End，Update 子图只有 Plan/Build，Plan 原调用图仍包含 Plan/serveValidate/validatePlan/acceptProject。截图见 `_docs/_AI-verification/2026-10-10-stage-containment/`。新 Stage 改动留在本地供用户查看效果，未再次提交或推送。

# 内部伪代码阅读界面排版 · 2026-10-10

控制分隔符由三列 Grid 改为单行布局，修正标签和源码编号进入不同 Grid 行的额外留白。正文与控制行左侧对齐、间距收紧；长文本正常换行，源码编号对齐首行。没有修改语义分组和连接目标。

195/195 测试、类型与构建通过；文档零错误、8 条原有警告。浏览器验证 switch 标签与源码编号在同一 30px 高行内；证据 `_docs/_AI-verification/2026-10-10-pseudo-layout/`。

# Control Flow 点击抖动定位与修复 · 2026-10-10

连续画面证明：点击接口后、morph 开始前，旧图 x 从 637.890625 跳到 688.390625（50.5px），动画结束后返回。根因：新的 FlowDiagram effect 在投影请求期间 `lastScene` 为空，ResizeObserver 用空 StageRail 调整旧 SVG，清掉 101px 的右侧预留。

修复：新 Scene 未就绪时尺寸监听器保留旧 SVG 的 fit 和 IO padding，不重新调整旧图。服务已更新。相同浏览器中接口、Domain、再次接口点击共 70 帧，图的 x 范围最大仅 0.015625px（布局舍入），无原 50.5px 横跳；连续截图已查看。

195/195 测试、类型检查、生产构建通过；文档 0 error、8 条原有 warning。证据：`_docs/_AI-verification/2026-10-10-click-recording/`。此前两次验证结论由本次连续证据替代。

# Control Flow 点击抖动复查 · 2026-10-10

用户反馈上一轮仍有抖动，上一轮修复不作为完整解决的证据。进一步修正 morph 中的坐标单位：FLIP 位移和 Environment 开合位移从屏幕像素换算到元素父 SVG 坐标系，再应用 CSS transform。新增 0.25 / 0.61 / 1 / 2 缩放与旋转父变换的回归场景。

195/195 测试、类型检查、生产构建通过；文档 0 error、8 条原有 warning。浏览器复查 Plan 的接口与 Domain 点击，服务已更新。截图只能证明最终布局；尚未取得完整逐帧采样，不以截图宣称所有瞬时抖动均已消失。证据：`_docs/_AI-verification/2026-10-10-control-jitter2/`。

# Control Flow 点击抖动修复 · 2026-10-10

Domain / Interface 选择触发 morph 时，旧图改为绝对定位后的屏幕位置曾横向偏移约 50px。修正冻结后的实际定位误差；每张新图只在动画开始前测量一次 viewBox，后续 fit 复用它，避免测量动画中的元素。

验证：193/193 测试、类型检查、生产构建通过；文档 0 error、8 条原有 warning。仅修改视口与动画几何，不改变流程语义。

## 计划前记录

# Current Progress · 2026-10-09

## 本轮结果：Stage / Event / Interface 分离的首个场景

- 按用户确认先落实项目选择与快照接纳。新增 behavior 私有阶段行为声明与 Stage scope 根；Update 不再要求一个公开接口承载整个运行期。Start / End 和 Plan / Build 暂留兼容 in，不能据此认定全项目迁移完成。
- Compiler 输出 declaredInterfaces（公开）、declaredBehaviors（私有）、declaredCallables（实现兼容索引）、StageScope（阶段范围与独立 handlers）。CallStructure 私有根为 stageScope，执行树携带 scopeId / behavior，不把范围冒充一次公开调用。
- ProjectSelected / ProjectReloadRequested 为 trigger；ProjectSnapshot 为原 Bridge 请求 await 下的 result。StageScope 显式保存请求 Type、返回 Type 与 invocation 归属；result 不进入触发事件选择器。真实运行仍使用 Layout 共享 generation 的 latest-wins 与卸载撤销提交权；静态树不是运行轨迹。
- 门禁拒绝私有行为普通 Call / Event bind / in、scope 引用公开接口、私有与公开同名声明，以及无匹配 await 或绑定独立接口的 result。非法私有自调用先停止展开再拒绝，避免递归展开崩溃。
- UI 保留编译声明种类与阶段根 kind；阅读界面明确「阶段行为」，Control 标识「阶段作用域内的事件处理」。StageMap 仍是一个阶段根和转移，未把结果或独立 handler 伪造成多个阶段入口。
- 验证：193/193 测试、类型检查、生产构建通过；文档 0 error / 8 warning。真实生产页面 SCOPE-01 验证项目装载、两事件切换、阶段行为展开、StageMap 根 kind 以及服务端/浏览器执行树一致。证据在 _docs/_AI-verification/2026-10-09-scope/。
- 剩余工作：Start/End 阶段根迁移，其余事件 trigger/notification/result 分类，全部 Domain 公开边界审查与 Build 完成契约；见 Problem Audit STRUCT-11。原批注身份与门禁 OPEN 项未关闭。
- Runtime：9664 最新生产版本继续后台运行；已有修改保留，未提交或推送。

## History：前轮 Layout 项目请求与接纳收回内部

- 用户确认仅供同 Domain 自身使用的功能不应独立公开。Layout 删除 loadProject / acceptProject 声明及事件到这两个接口的绑定；项目选择和重载在 updateWorkspace 内内联处理，快照接纳是对应 await 续体。
- 私有 requestProjectSnapshot 继续复用现有请求、过期响应保护及 ViewState 恢复；源码与组件回调同步命名。项目处理源码认领统一归到 workbench，revealAnnotation 同步归到该文件，消除拆分认领冲突。Backend Compiler.loadProject 保留真实跨 Domain 请求边界。
- Spec 与 Layout 正式契约明确：功能需求、私有复用、异步回调和收到消息都不自动构成公开 Interface；边界判断先于连续调用规则。本轮修正具体边界，没有新增“全仓私有接口”自动证明检测器。
- 验证：188/188 测试通过，类型检查和生产构建通过；文档 0 error / 8 warning。新增回归验证两个 Layout 声明和 CallStructure 根不存在，项目选择/重载各有唯一请求与快照，内部接纳和 ViewState 步骤保留。
- 实际页面：项目装载成功，Update 两个事件投影可切换、接口展开和文档导航正常；公开方法页签无两个旧接口，Backend 真正公开接口仍在。证据目录：[_AI-verification/2026-10-09-boundary](./_AI-verification/2026-10-09-boundary/)。
- Runtime：9664 最新生产构建继续后台运行；原有修改保留，未提交或推送。

## History：前轮服务端编译执行树，前端按树播放

- 用户指出前轮仍由 UI 接续流程关系，边界不正确；本轮以服务端编译结果作为播放顺序的唯一来源。
- Compiler 根据实际 Invocation 调用栈、CallStructure 与明确分支作用域生成 executionTree，保留嵌套 Interface、步骤、消息、激活段及 choice / parallel 结构。顺序由 children 确定，不包含坐标。
- POST /api/project 在服务端重新读取文档并完成 L3 投影；浏览器只提交项目与阅读状态，不能提供展开步骤。UI 原样消费 FlowViewModel / executionTree，删除寻找根、接续下一段、按 Y 排序和推断因果路径的逻辑；缺少树直接拒绝，不回退到坐标推断。
- 验证：187/187 测试、类型检查、生产构建通过；文档 0 error / 8 warning。测试覆盖坐标/DOM 顺序改变不影响播放、树顺序改变影响播放、嵌套调用、显式分支与缺树拒绝。真实 HTTP 请求确认客户端伪造展开步骤被忽略；普通 Update 和 Compiler Interface 展开页面的树与服务端返回完全一致。Start / End 页面也有编译树且无页面 alert。
- 证据：Agent/evidence/2026-10-09-execution-tree/，包含服务端响应、浏览器树、等值核验、截图与检查日志。
- 限度：这证明播放顺序的归属和数据一致性；不代表全部生命周期语义已获用户认可，也没有穷尽逐帧视觉连续性。元素稳定身份、批注服务端校验、CallStructure 门禁与跨层渲染依赖仍见 Problem Audit。
- Runtime：9664 最新生产构建继续后台运行，页面保留；未提交或推送。

## History：前轮箭头方向与 lead 路径修复

- 原因：接口实际宽度未参与车道间距和 Environment 围界，箭头末段可能反向；Update 的 stay 使用默认路径，而消息使用所选 Event 路径，lead 无法读到完整链。
- 修复：布局先确定接口宽度再预留车道和边界；Backend stay 继承最终消息路径；UI 通过 fromAnchor/toAnchor ID 接续，取消有身份数据时的坐标猜测，禁止重复播放，光点止于实际箭头外缘。
- 验证：181/181 测试、类型检查、生产构建通过；文档 0 error / 8 warning。生产 Chrome DOM 重放 buildTourSteps，Start 两条调用各一次，Update 顺序为 Layout → Compiler → Catalog → Compiler → Layout；每个箭头方向与目标车道一致。证据：`Agent/evidence/2026-10-09-lead/`（包含身份修复前的失败 DOM、修复后 DOM、lead-trace.json、截图和检查日志）。
- 范围：修复可复现的布局和路径身份错误；没有据此认定整个生命周期设计已经符合用户意图，也未穷尽所有分支动画。
- Runtime：9664 已使用最新构建，继续后台运行；未提交或推送。

## History：前轮生命周期 Control Flow 修正

- Current stage: 完成用户授权的 Start / Update / End 语义修正；Plan / Build 不变。
- Design: Start 只注册空工作台与持续控制器；Update 为独立事件作用域；关闭事件进入 End，释放资源且保留持久化事实。
- Reading: 编译 handlerGroups，由 Control 的触发事件选择器一次投影一条流程；不增加 StageMap 入口。普通事件无 End 出口，关闭出口从真实事件离开。
- Implementation: 消除卸载后设置End的虚假状态；项目请求、答案和方案选择增加迟到响应保护。修复显式await接收器与自动入站注入冲突，以及回程接纳重复发射。
- Verification: 177/177测试；根类型检查和生产构建通过；文档0 error / 8 warning，检测规则未改变。构建保留动态文件系统tracing warning。日志在 `Agent/evidence/2026-10-09-lifecycle/`，图面证据目录：[_AI-verification/2026-10-09-lifecycle](./_AI-verification/2026-10-09-lifecycle/)。
- Runtime: 9664服务使用本轮生产构建，独立在后台运行，日志 `/tmp/my-ai-workspace-010-server.log`，PID文件 `/tmp/my-ai-workspace-010-server.pid`。
- Problems: STRUCT-05的基本事件投影已解决；STRUCT-01/02/03/04/06/07保持OPEN。未做全部迟到网络响应竞态的专项端到端测试。
- Delivery: 未提交或推送；原有工作区修改保留。

## History：前轮结构整理

# Current Progress · 2026-10-09

## 本轮结果

- Current stage: 已完成用户确认的结构与文档整理；未完成的功能不在本轮范围内。
- Confirmed decisions: 保留 Environment / Domain 架构；协作 Plan / Build 与生命 Start / Update / End 分层；运行期归属 Update，不新增 Runtime；不提交或推送。
- Changes: 统一概览、入口与生命周期设计；补 Annotation/AnnotationStore；Annotation 细节归回内部设计；14条Stage warning逐项分类；当前记录唯一、历史显式分区；根类型检查改用实际UI工程产物，补InterfaceBodyStep.stepId可选类型。
- Source ownership: 155个运行时源码均唯一认领，未认领/重复认领/跨域认领及src内测试为0；源码分布保持原架构。
- Evidence: 文档0 error / 14 warning；npm test 169/169；根/UI类型检查通过；生产构建通过并保留7条动态文件系统tracing warning。日志见 `Agent/evidence/2026-10-09-cleanup/`。
- Product verification: 独立9665生产预览完成文档导航、右键源码定位、两流程层、Start直接转Update、接口/流程元素批注、方案选反选、问答回程；测试资源已清理，用户9664状态未替换。截图与后端证据目录：[_AI-verification/2026-10-09-cleanup](./_AI-verification/2026-10-09-cleanup/)。
- Unsupported prerequisite or OPEN problem: STRUCT-01～07保持OPEN。CLEAN-08确认当前文档快照缺少stepId，真实步骤批注被拒绝；没有把该原有功能标成修复完成。
- Next action: 后续单独修复连续Interface误报，再处理元素/步骤身份与服务端校验，完善CallStructure和Update事件投影；跨层依赖隔离另行处理。唯一问题登记为 `_docs/__Problem-Audit.md`。

## History（历史记录，不作为当前验证结论）

### 2026-10-04 · 历史快照

### 当前产品基线

- Project 同时有两层 Stage：生命层 `Start / Update / End` 描述工作区生命周期；协作层 `Plan / Build` 描述 Agent 与项目协作。两层互不替代。
- docs 是唯一设计事实源；Project → Environment → Domain 实现契约 → 内部设计 → Type → test
  形成完整归属链。聊天记录、代码注释和 Progress 不代替正式设计。
- Compiler 对可机械判断的结构、Interface 映射、实现载体和运行时源码覆盖执行硬校验；Agent
  负责意图理解、设计完整性和文档先行流程。
- DocsPanel 是左卡片主体；右卡片为项目概览 / STAGES / CONTROL；Present 为正中浮层；图表作为文档目录。
- Diagram 产品主链为 `FlowIR → sequenceModel → FlowScene → SVG`，不使用 Mermaid/graph 双写。

### 本轮：激活控制脊

- Diagram Domain 新增正式 `ActivationAnchor` 契约，合法端点为 message、interface、switch。
- `deriveStayEdges` 在 L3 明确生成 `fromAnchor / toAnchor`；无合法起点不生成 lit，接收方可止于
  interface，全部立即离开的 switch 可作为末端。
- `buildLitTimelineSegments` 只按稳定 id 投影端点，不再按附近距离猜接口。
- lit 与 await 保持互斥；Plan 显示 Agent 根 lit + await、Compiler 两段 lit、Workspace 接收末段。
- Stage reveal 与 path spark 共用 StayEdge；光点逐帧更新 lit clip，await 随光点 Y 增长。
- 激活条契约已分别归入 Diagram 主文件、scene-layout、animation、types 和 UI 验收文件。

### 设计完整性收敛

- `documentation-contract.md` 新增设计完整性门禁，规定每类决定的正式归属。
- Agent Plan/Build 契约要求发现未记录决定时返回 Plan，不允许在 Build 中临时猜测。
- 删除 Progress 与 Problem Audit 中已经过时的“无 Agent / 四 Stage”等冲突叙事。
- 现有非测试运行时源码均由至少一份内部设计文件覆盖。

### 验证证据

```text
npm test                         98/98 pass
npm run build                    pass
validateWorkspaceDocs('./_docs')  0 errors / 0 warnings
Chrome                           Build → Plan 切换与最终激活布局通过目视检查
```

Build 仍保留 3 条既有 Turbopack 动态文件系统 tracing warning，不影响类型检查或产物生成。

### 2026-10-08 · Environment 源码归位

- 删除根级 `src/`；Next 页面与薄路由归入 `UI ENV/src/`，Backend HTTP 处理器归入 `Backend ENV/src/`。
- Compiler 动态扫描所有 `<Environment>/src/`，硬性拒绝根级源码、跨 Environment 认领、重复认领和无内部设计归属。
- MCP 路由拆为协议分发、Validate 工具、Present 工具三个唯一 owner，避免两份内部设计共享同一源码。
- 验证：`npm test` 135/135；`npm run build` 通过；文档校验 0 error / 0 warning；Chrome 页面与 Project API 正常打开。

### 2026-10-08 · Domain 源码归位

- 每个 Environment 的 `src/` 改为“根部公共文件 + Domain 同名目录”；移除横向 `lib/components/features/server/http` 一级目录。
- Backend 归为 `Catalog / Compiler / PresentStore / McpServer`；UI 归为 `Layout / Diagram / Floating`，仅保留 Next.js 必需的 `UI ENV/src/app/**` 公共薄入口。
- 清除 UI 中三个指向旧 Backend `lib` 的历史符号链接；跨 Environment 不再靠隐藏链接共享实现。
- Compiler 新增 Domain 目录硬校验：内部设计不能认领公共根文件、其他 Domain 或其他 Environment；未知首级目录直接报错。
- 验证：`npm test` 138/138；`npm run build` 通过；文档校验 0 error / 0 warning；Project API 200，Chrome 工作台正常显示新源码目录。

### 2026-10-08 · Agent 空间批注

- 新增 Backend AnnotationStore 与 MCP `annotate_workspace`：Agent 以 Environment / Domain / InternalFile / Interface / Stage 等语义身份原子提交一组批注，不提交像素坐标。
- 新增 UI Annotation Domain：顶部条保留全部批注；目标可见时自动出现方框、可拖动卡片和曲线，不可见时标签变暗，点击经唯一 Workspace Focus / Stage 导航。
- 右键标签只隐藏/恢复 Overlay；卡片保存相对目标偏移。全部卡片共享布局器与障碍快照，避开工具条、页签、关键图节点和彼此；箭头受工作台边界约束并按顺序分道。
- 浏览器实测：4 条 MCP 批注进入工具条；可见目标自动挂载；右键移除单条 Overlay 且标签保留；点击不可见 `Backend/Catalog` 批注完成文档导航并自动挂载；拖动卡片后箭头同步更新。
- 验证：`tsc` 通过；`npm test` 142/142；`npm run build` 通过；Chrome 完整交互链通过。

### 2026-10-08 · 批注目标揭示修复

- Annotation 点击不再分别写 Stage 与原始 Focus；Layout `revealAnnotation()` 统一把语义目标解析为真实 Stage/tab、Environment、Domain、内部设计与 Interface。
- 内部文档身份统一兼容短 id、路径、`__document__:` 前缀和 `.md` 后缀；同一标签重复点击也会生成新的导航 revision。
- 浏览器从 Backend/Catalog 点击“文档阅读界面”批注后，已同时切到 UI/Layout/文档阅读界面并自动挂载目标框、箭头和注释卡片。
- 验证：`tsc` 通过；`npm test` 143/143；文档检测 0 error / 0 warning。
# 2026-10-08 · Annotation 文档契约补全

- 将 Agent 空间批注补成端到端契约：MCP 完整提交、AnnotationStore 原子替换、App 只读轮询、UI 语义导航与空间 Overlay。
- 明确区分服务端批注事实、浏览器视图状态和瞬时几何投影，禁止像素与 DOM 路径进入跨 ENV Type。
- 记录顶部索引、红色稳定编号、左键揭示、右键隐藏、目标解析、拖动偏移、避障布局和几何更新规则。
- 增加输入输出示例、失败原子性与六类产品验收场景，使实现不再依赖聊天上下文。

### 2026-10-09 · 四项结构收敛

- **生命层**：保留协作层 `Plan / Build`，新增并实现独立的 `Start / Update / End`；入口分别是 `Layout.startWorkspace()`、`Layout.updateWorkspace()`、`Layout.endWorkspace()`，StageMap 已能切换显示。
- **阅读界面拆分**：`EnvironmentPanel` 只做层级与组合；源码树、Interface 伪代码、内部设计分布分别落到独立组件与独立内部设计文档，避免一个文档同时认领四套规则。
- **观察器失效机制**：Annotation 几何更新移除 32ms 永久扫描，改由 Resize / Mutation / Intersection Observer 触发，并用 animation frame 合并、稳定后停止。
- **样式迁回 Domain**：`app/globals.css` 只保留主题、根布局和全局滚动条共 67 行；Layout、Diagram、Floating、Annotation 样式分别归入自己的 Domain 文件。
- 顶部项目批注的第一项改为“生命层缺失”，明确它与 Plan / Build 不矛盾；其余三项保留用户选择。

验证证据：`validateWorkspaceDocs('./_docs')` 0 error / 0 warning；`npm test` 161/161；`npm run build` 通过；Chrome 目视确认生命层 StageMap 与拆分后的文档阅读界面正常显示。

### 2026-10-09 · 问题注释与描述注释

- Annotation 新增 `kind = problem | description`：问题注释保持红色问题 + 方案选择；描述注释为蓝色纯说明，不显示方案或“未选”。
- Backend 拒绝 description 携带 solutions，也拒绝对 description 写入方案选择；MCP schema 与只读选择投影同步携带 kind。
- 完成前一轮四项修改后，已把顶部旧问题集合整体替换为四条蓝色“本轮修改说明”。
- 验证：文档校验 0 error / 0 warning；`npm test` 163/163；`npm run build` 通过；Chrome 实测 4 个蓝色描述标签、0 个方案区、0 个“未选”。

### 2026-10-09 · 内部设计分布独立与后缀筛选

- Domain 内容改为“概览 / 内部设计分布 / 内部设计正文”三个同级纵向区域；统计图不再嵌入概览四段 Type。
- 统计区顶部枚举当前 Domain 的全部源码后缀，支持多选；未选后缀同时退出内圆行数和外弧文件数统计，默认全选。
- Chrome 实测 Layout Domain 显示 `.css / .ts / .tsx`，分别取消 `.css` 与 `.ts` 后统计即时变化，且两项可同时保持未选；验收结束已恢复全选。

### 2026-10-09 · Stage 公开 Interface 覆盖与生命流程重构

- 文档契约新增 Stage 覆盖门禁：每个 Environment / Domain 的公开 Interface 必须作为 Stage 入口或真实调用 / Event 链的一部分出现；遗漏逐条 warning，不阻断编译，也禁止靠无因果调用消警告。
- 检测器首次列出 18 个游离 Interface，证明原生命层只画 Layout，项目装载、Diagram、Floating、Annotation、PresentStore、AnnotationStore 与多数 MCP 协作均未进入产品流程。
- Start 改为双根 Stage 森林：`Catalog.listProjects()` 提供项目目录，`Layout.startWorkspace()` 启动 Diagram、Floating、Annotation；其 App 链继续抵达 PresentStore / AnnotationStore。
- Update 改为真实更新森林：项目选择经 Compiler/Catalog 生成 ProjectSnapshot；Layout 接纳后由生命周期编排 Diagram，文档阅读界面与批注定位保持独立入口。
- Plan 按协作需要表达提问、发布批注、读取选择、清理批注与文档检测，不把每次 Plan 伪装成必然执行全部工具。
- 修复 judge 把同一 Stage 的第二个显式 `in` 误判为顺序外部调用的问题；每个 `in` 现在是 Stage 森林的一棵独立根。
- 验证：`validateWorkspaceDocs('./_docs')` 0 error / 0 warning；`npm test` 164/164；`npm run build` 通过；Chrome 刷新后无多入口错误，生命层 Start 显示 `listProjects` 与 `startWorkspace` 两个入口，Control Flow 出现四个 UI Domain 的真实链路。

### 2026-10-09 · StageMap Start 身份碰撞修复

- 根因：StageMap 曾用字符串 `Start` 同时表示虚拟 entry 与真实 `Start` Stage，导致 `Start → Update` 被错误投影为 `entry → Update`；真实 output 圆因此没有连线。
- 契约：虚拟 entry 在拓扑中使用 `null` source，在 ELK 中使用保留 node id；任何业务 Stage 名都不能与它共享身份。
- 回归：新增“真实 Start Stage 不得与虚拟 entry 身份碰撞”测试，断言边的 `fromId` 与首点坐标都来自真实 output。
- 验证：StageMap 数据中 `Start.updateWorkspace → Update.updateWorkspace` 已闭合；`npm test` 165/165；`npm run build` 通过；Chrome 目视确认连线从 Start 卡片右侧出发并进入 Update 左侧端口。

### 2026-10-09 · Stage 与 Control Flow 语义纠偏

- 撤回“为了覆盖公开 Interface 而给 Stage 增加多个 in”的错误设计。StageMap 只表达阶段之间的进入与离开，不是公开 Interface 或 MCP 工具目录。
- 强制现代 controlled-flow 中每个 Stage 恰好一个 `in`；它是阶段契约。额外的独立外部入口必须由人设计为另一个 Stage，不能附加在已有 Stage 上。
- Plan 恢复为文档规划、检测与 Plan/Build 分支；Present、Annotation、Selection、Clear 不再伪装成每次 Plan 固定执行的步骤。
- Start / Update / End 恢复为 `startWorkspace / updateWorkspace / endWorkspace` 单入口。具体 Domain 调用只在 Control Flow 中表达。
- Stage 覆盖检测保留 10 条 warning。这些 warning 是尚未完成的流程/公开边界设计问题，不再通过污染 StageMap 消除；前一条记录中的“0 warning”不再代表当前正确目标。
- 验证：`npm test` 166/166；`npm run build` 通过；Chrome 中生命层 StageMap 的 Start 只剩一个阶段入口，未覆盖项作为 warning 明示。

### 2026-10-09 · 统一诊断面板

- 右上角 errors / warnings 从逐条 toast 卡片改为一个诊断框；顶部“错误 / 警告”标签各带圆形数量标记，下方共享一个可滚动列表。
- 首次默认打开有内容的类别；允许切到数量为 0 的类别并显示明确空态，不强制跳回。
- 验证：`npm test` 166/166；`npm run build` 通过；Chrome 实测显示“错误 0 / 警告 10”，警告为同框列表，点击错误后显示“没有错误”。

### 2026-10-10 · 父 Stage 外框与展开动画

- 点击 Update 卡片展开子目录时，保留包住 Plan / Build 的 Update 外框；外框显示真实入口 updateWorkspace 与出口 endWorkspace。
- 卡片到外框使用 320ms 展开动画，子图随后淡入；选择 Plan 后外框与父级 IO 仍保留，Control Flow 沿用原投影。
- 验证：199/199 测试、类型检查、生产构建通过；文档 0 error / 8 条原有覆盖 warning。Chrome 连续画面记录外框宽度从 365.52 增长至 535.91px，证明实际动画发生。证据目录：[_AI-verification/2026-10-10-stage-frame](./_AI-verification/2026-10-10-stage-frame/)。

### 2026-10-10 · Update 初始子状态 Idle

- Update 子图改为 Idle / Plan / Build，Idle 为真实私有阶段行为 waitForPlan 的状态；规划请求触发 Idle → Plan。父框内取消额外虚拟 entry，根图保留 entry。Plan / Build 原有流程保持不变。
- 199/199 测试、类型检查和生产构建通过；文档 0 error / 8 原有 warning。真实浏览核对三个状态、Idle → Plan 及父框 IO，证据见 STAGE-IDLE-01。

### 2026-10-10 · Pending 渐进设计

- 新增整份文件 `<!-- pending -->` 与局部 pending 围栏；Environment、Domain、内部设计可只有 Markdown，Stage / Control Flow 可保留待确定说明。
- 后端保留 pending 元数据，Pending Stage 无虚构入口或转移；UI 各层统一斜线背景与标签。Pending 不豁免重复身份、包含错误、源码唯一认领或正式部分的错误；引用 Pending 接口实现时报告未闭合边界。
- 撤回上一轮给 Idle 添加的 waitForPlan / PlanningRequested：它们偏离状态语义。Idle 的具体进入、退出和转移契约保持 Pending。此前 STAGE-IDLE-01 的等待接口验收仅是已撤回版本的历史记录，不代表当前设计成立。
- 验证：207/207 测试、类型检查、生产构建通过；文档 0 error / 8 原有覆盖 warning。真实浏览验收纯 Markdown 各层、嵌套 Pending 片段、任意名称 Pending Stage、Idle 卡片与说明、切回正式 Plan。临时样例已清理，源码与截图保存在 STAGE-PENDING-01 证据中。后台服务保持运行，未提交或推送本轮修改。

## 2026-10-10 · 文件规则唯一归属

Backend 新增 FileRules 知识 Domain，统一文档格式、源码布局、Controlled Flow 与 Pending；旧规范路径仅作兼容入口，Compiler 文档保留检查执行机制。当前 warning 分类迁入 Problem Audit。没有新增运行时 Interface 或修改业务调用。

验证：207/207 测试通过，类型检查及生产构建通过；文档 0 error / 8 原有 warning。真实页面可从 Backend 打开 FileRules 四份规则文件，证据见 FILE-RULES-01；后台服务保持运行。

## 2026-10-10 · 统一通知栏

右上角通知栏集中显示错误、警告和设计 Pending 数量；Pending 文件与 Stage 条目可点击定位，顶端把手可拖动整个浮层。位置夹紧在窗口内，分类切换保留位置；不改流程语义。
验证：207/207 测试通过，类型检查与生产构建通过，文档 0 error / 8 原有 warning。实际浏览 NOTICE-01/02 通过，后台生产服务已更新。

## 2026-10-10 · 分布纳入概览

Domain 独立内部设计分布区域改为概览“分布”页签；Environment 按 Domain、Project 按 Environment 汇总源码统计，包含 Domain 主文件认领的源码。保留后缀筛选，提供可展开文件行数明细。
验证：207/207 测试通过，类型检查与生产构建通过，文档零错误/8 原有 warning；真实三层浏览及 Catalog 明细核对通过，见 DISTRIBUTION-01。后台生产服务保持运行。

## 2026-10-10 · UI Domain 职责重组

UI 现为 Layout / Diagram / Present / Review。Floating 目录迁为 Present，并拆出真实问答控制器与问题/结果表面；Annotation 目录迁入 Review，连同原 Layout 内的通知、Pending 目标解析和拖动汇总为评审入口。Layout 只提供宿主快照及导航端口，保持唯一 Focus/Stage；Diagram 的流程绘制和动画不变。源码、样式、测试与正式文档同步迁移，旧 UI 目标与 ViewState 在唯一映射时兼容。

验证：211/211 自动化测试通过，类型检查与生产构建通过；文档 0 error / 8 原有覆盖 warning（名称同步到 Present/Review）。UI-DOMAIN-01/02/03 真实页面、问答提交、批注选择与 Pending 导航通过。临时验收会话/批注均恢复为空；后台生产服务保持运行。原身份校验、CallStructure、跨 Environment 依赖等 OPEN 项未关闭。没有自动提交或推送。

## 2026-10-10 · Context 与 Layout 实际拆分

UI 现为 Layout / Context / Documents / Diagram / Review。Context 统一项目选择、请求与快照、阅读状态、Stage 目录、Focus 和跨页面揭示；Documents 的 Environment / Domain / Interface / 内部文件导航不再维护私有状态副本，只消费 Context 投影并提交意图。修复真实刷新验收中发现的默认 Domain 覆盖已恢复 Focus。Layout 只保留组合与分栏；Stage 与 Control 面板归 Diagram，文档和各域样式已同步迁移。工作台壳由约400行缩至197行。

独立 Present UI、控制器、轮询、目录与两个专属测试已删除；Review 保留通知、批注与方案选择。Backend PresentStore、MCP/Bridge/API 暂保留兼容，完整清理仍 OPEN。测试净增1项：移除2项弃用测试，新增3项 Context 导航回归。

验证：212/212 自动化测试、类型检查、生产构建通过；文档0 error / 9条分类 warning。真实 CONTEXT-01/02/03 核对 Interface 与文档联动、刷新恢复、Pending 子图及父 IO、Review 跨页批注与选择、Documents 分布；临时批注创建前后为空。证据目录 `_AI-verification/2026-10-10-context/`，后台9664生产服务保持运行。没有提交或推送。

限制：Plan 原有成功投影仍硬编码 Layout.acceptProject，本轮实际发现并登记 UI-PROJECTION-LEGACY 为 OPEN；没有把导航重构宣称为全项目流程语义修复。浏览器工具不提供资源请求清单，Present 不轮询的证据为运行源码可达检查和入口移除，未取得网络抓包。

## 2026-10-10 · 内部设计源码归属检查

检查 12 个 Domain、47 份内部设计：168 个运行时文件均有唯一内部 owner，Domain 主文件源码认领为零。迁移 Catalog、Compiler、McpServer、Layout、Diagram 的主文件认领；拆分 Compiler 解析/调用/投影，以及 Diagram 空间布局/绘制/曲线路由。Context 选择器文档只描述它实际认领的控件。门禁拒绝任何主文件认领，包括 Pending 和公共/框架入口；分布仅汇总内部设计。

验证：213/213 测试，类型与生产构建通过；文档零错误，9 条既有分类 warning 保留。真实浏览确认内部导航、空间布局源码树与 Diagram 分布 61 文件/11409 行。证据见 `_AI-verification/2026-10-10-source-ownership/`。本轮修正文档与归属，不据此宣称原有流程语义 OPEN 问题已修复。

## 2026-10-11 · Domain 目录收口

Backend 根出口已移到 Catalog/projects.ts、Compiler/flow.cjs；src/app 已撤出，Next 工程根 app 仅保留直接转发与静态配置。页面、根布局、全局样式归 Layout/framework。src 只允许声明的 Domain 或 shared，内部 owner 只能认领自己目录或同 Environment/shared；共享文件仍唯一认领。纯规则与 Skill Domain 不制造空运行时实现。

162/162 Domain 运行时文件唯一覆盖；工程根路由清单另有薄入口门禁，不计入 Domain 源码数量。215/215 测试，类型检查、生产构建通过；文档零错误，9条原有 warning 保留。构建前清理已失效的 Next dev 类型缓存后重建，页面实际加载、Layout 源码树、Start/Control 显示已核对。证据 `_AI-verification/2026-10-11-domain-folders/`。

## 2026-10-11 · Diagram 三部分边界

内部设计8份收为3份：Control Flow、StageMap、Overlay。移除148行旧时序文本解析器及前端note分类、步骤ID解码、Environment排序副本；后端明确交付role/displayText/interfaceStepId/environmentOrder。浏览器请求与SVG绘制从Compiler归回Diagram，Compiler不再依赖UI。重复basename改为机制名称保证伪代码源码定位。

当前Diagram62文件/11325行（原61文件/11409行；部分浏览器代码归回造成文件数增加），不宣称体量已大幅压缩。分组计算与部分身份问题继续OPEN，见Problem Audit。215/215测试通过，类型/构建通过，文档零错误、9条既有warning。真实页面三项导航、Start两种图、startWorkspace展开和overlay锚点已核对。证据 `_AI-verification/2026-10-11-diagram-boundaries/`。

## 2026-10-11 · 展开分组服务端统一

Documents 与 Diagram 不再引用 Compiler 内部 projectNoteSegments/projectNoteSteps。WorkspaceDocs 与 InterfaceExpansion 都交付 segmentation；投影API从本次WorkspaceDocs读取完整步骤，忽略客户端steps，不存在目标拒绝。发现并修复Start展开遗漏mount/状态出口造成左栏两组、图上一组的问题。现在4步、2组、2分隔符一致，真实页面2锚点/2引线对应。缺少分组或分组失败显式报错，不猜测。元素序号身份缺口仍OPEN。

216/216测试通过，类型与构建通过，文档零错误、9warning。实际API提交伪造步骤后仍返回真实文档4步；真实浏览核对左栏2组/图中2锚点/2引线。证据 `_AI-verification/2026-10-11-expansion-contract/`。

## 2026-10-11 · 图形连接目标收回后端

后端SequenceModel交付图元素id、interfaceTarget/interfaceLabel、message role/kind/selfLoop、callSiteId及targetInterfaceNoteId。UI删除标签导航解析和几何连接归属猜测；颜色工具仅消费role。executionTree引用SequenceModel身份，不再次编号。218/218测试、类型、构建通过；文档零错误、9条已分类warning。真实Start两种图、左侧两组说明与两条引线可见，证据 `_AI-verification/2026-10-11-diagram-targets/`。

本轮id仍为后端投影局部兼容编号，未解决持久稳定身份；展开外框仍含消息区间/高度回退推断，后续继续收回后端。不将Diagram重构标记整体完成。

## 2026-10-11 · 展开归属契约

InterfaceExpansion.membership由后端调用路径/祖先与显式回链交付messageIds/stepMessageIds。UI展开外框删除消息序号区间吞并、后续消息回退和按Y推断归属；只映射ID到几何。该文件本次约删除120行，保留说明组与引线。

219/219测试、类型、构建通过；文档0错误/9既有warning。真实Start展开仍为2说明组/2锚点/2引线；空成员不吞后续独立消息，嵌套请求/返回通过归属回归。证据 `_AI-verification/2026-10-11-expansion-membership/`。Plan旧投影仍缺少具体op回链（根归属存在、stepMessageIds为空），与旧投影问题一起保持OPEN，不用位置补造。Diagram总体重构仍在继续。

## 2026-10-11 · 兼容AST调用身份修复

根因是独立复制的Interface声明体与CallStructure失去原AST引用关系，加上外部入口使用旧灌入体。改为同次复制保留引用、外部入口读取正式声明，兼容节点按当前实例的AST索引绑定op/childCallSiteId并恢复父作用域。Plan四条真实请求/返回现在回链同一Mcp.cross步骤；重复投影不改源FlowIR。

220/220测试、类型、构建通过；文档零错误/9warning。真实Start保留2说明组/2锚点/2引线。证据 `_AI-verification/2026-10-11-ast-call-links/`。Plan成功路径伪造Layout.acceptProject仍OPEN，与本次步骤回链分开；未完成总体Diagram简化及稳定身份。

## 2026-10-11 · 移除成功路径伪造与重复步骤适配

删除emitLeavingSwitchPassPath中根据Build/通过标签补造ProjectSnapshot与默认Layout.acceptProject的逻辑。真实Plan保留4条Agent/McpServer/Compiler请求返回，不制造UI接纳接口。真实浏览发现重复正文步骤匹配同一op导致展开拒绝；改为按出现次数消费匹配项，当前全部公开接口展开分组通过唯一性回归。

221/221测试、类型、构建通过；文档0错误/9既有warning。真实Update子图进入Plan正常渲染，4个可点击Interface目标（含Stage rail）均为真实声明，未见图渲染失败。证据 `_AI-verification/2026-10-11-no-fake-success/`。压缩对端的正式通知尚未完整投影，不能用移除假调用宣称完整通知链完成；总体Diagram简化与稳定身份仍继续。

## 2026-10-11 · 协程外框契约与小层级清理

SequenceModel后端标注asyncFrame(kind/domain/label/closeNoteId)并以同Domain嵌套栈配对，mountBoundary明确交付；UI去除标签解析和按Y找最近结束节点，以明确端点绘制。删除只剩布尔转发的noteGeometry文件。Diagram当前61文件/10937行，不宣称已大幅压缩。

223/223测试、类型、构建通过；文档0错误/9既有warning。嵌套协程与误导标签/更近独立结束节点有编译和几何回归；真实Plan阅读界面无渲染失败、3说明组和真实Interface目标保留。真实项目当前不产生该旧async标记场景，协程配对证据来自独立构造模型，不据Plan截图宣称真实协程业务验收完成。证据 `_AI-verification/2026-10-11-async-frame-contract/`。人类范围部分仍按布局边界求范围、持久稳定身份及完整通知投影继续OPEN。

## 2026-10-11 · 外框几何去重

协程/人类外框合为frameGeometry，共用环境横向裁剪与范围累积器，保留各自纵向范围和留白；删除frames/async与frames/human两份分散实现（替换为一个文件）。Diagram当前60文件/10906行。224/224测试、类型、生产构建通过；文档零错误/9既有warning。新增几何回归确认人类外框环境裁剪与精确盒子尺寸，协程端点回归保留。没有改变流程归属或扩展本轮状态模型。证据 `_AI-verification/2026-10-11-frame-geometry/`。整体重构尚未完成。

## 2026-10-11 · 光点形状推断清理

绘制层提供data-self-loop，光点直接消费编译selfLoop，不再凭SVG path/端点猜自环。删除未消费的isReturn虚线判断，不增添无消费者的数据字段。执行树顺序、箭头端点及并行分枝消费保持原契约。

226/226测试、类型、构建通过；文档0错误/9既有warning。新增装饰path不改变调用动作、无特殊绘制形状的显式自环仍pulse回归；已有DOM/Y逆序、嵌套、并行、choice与stay顺序回归通过。证据 `_AI-verification/2026-10-11-spark-contract/`。本轮证据为自动化投影/动作回归，未获取浏览器动画逐帧证据；不宣称完整动画或总体重构完成。

## 2026-10-11 · 揭示动画定位索引

morph揭示不再逐执行叶扫描全部元素，不再为了排序测量未使用的box。一次建立data-id/data-stay-id的多目标索引，按编译树给序号；消息与激活段分开命名空间，重复图面目标同时命中。227/227测试、类型与构建通过；文档0错误/9既有warning。回归证明4目标仅读取8次身份属性，次序与树一致。证据 `_AI-verification/2026-10-11-reveal-index/`。没有真实性能录制，不据算法变化声称卡顿问题全部解决；整体重构继续。

## 2026-10-11 · 揭示批次与无效布局清理

动画揭示按rank一次分组，播放回调与装饰兜底复用同一分组，不再逐次全图查找。删除已交给光点的元素在普通动画分支中无效forceReflow，删除continue之后不可达的替代动画。228/228测试、类型、构建通过；文档0错误/9既有warning。批次回归覆盖同rank多目标及无rank装饰，不改变树顺序。证据 `_AI-verification/2026-10-11-reveal-batches/`。尚无逐帧性能采集，不把此重构当作用户抖动/卡顿完整验收；总体重构继续。

## 2026-10-11 · 执行路径身份统一

SequenceModel消息pathId由后端executionScope经stayPathId生成，与执行树和激活段共用定义。UI光点、消息绘制与lit不再解析morph来重建路径，删除litPathKey文件及三处消费者解码。230/230测试、类型、构建通过；文档0错误/9既有warning。回归验证任意Stage/Event路径及动画文本不能补造缺失路径。证据 `_AI-verification/2026-10-11-message-path-id/`。这是执行路径归属收口，不代表持久元素稳定身份已完成；整体重构继续。

## 2026-10-11 · Stage IO目标身份

Stage rail输入使用编译interfaceTarget同时匹配Domain/Interface，不再解析note文案或找不到时挂到第一个接口；事件出口使用编译eventName，不从in-event文本解析。231/231测试、类型、构建通过；文档0错误/9既有warning。回归使用误导文案与不同Domain同名Interface确认连接，关闭事件出口位置保持；证据 `_AI-verification/2026-10-11-rail-identity/`。继续路径/最终出口几何仍待进一步收口，不宣称所有Stage IO语义已完全迁到后端。整体重构继续。

## 2026-10-11 · 决策续行端点收回后端

SequenceModel决策continuationAnchor由同执行路径的后续可见序列给出；前端映射身份，不再对决策下方note/message按Y排序取得最后元素。独立Event排除，空续行只绘制决策边界。233/233测试、类型、构建通过；文档0错误/9既有warning。回归覆盖独立Event与更低位置无关Interface。证据 `_AI-verification/2026-10-11-continuation-anchor/`。普通无决策出口的终止锚点仍待后端收口，元素持久稳定身份仍OPEN；整体重构继续。

## 2026-10-11 · 普通Stage终止锚点

后端SequenceModel保留每条pathTerminals，stageIO出口交付anchor；关闭事件明确定位事件节点。UI普通出口不再匹配转移目标Interface或默认最后一个Interface，缺少anchor不画连接但保留孔。235/235测试、类型、构建通过；文档0错误/9warning。真实API Start输出note-1，Update关闭输出note-26，当前Plan图无渲染失败。证据 `_AI-verification/2026-10-11-terminal-anchor/`。浏览发现Plan焦点下点击Stages目录仍回到Update子图，导航意图被恢复逻辑覆盖，登记后继续修；整体重构未完成。

## 2026-10-11 · 通知遮挡与目录复核

纠正上次CONTEXT-STAGE-DIRECTORY的原因判断：展开警告浮层覆盖Stages按钮，命中的是警告li。通知提供显式收起/展开，保留类别计数与拖动，类别点击重新展开。真实浏览收起后根目录显示Start/Update/End，Control保持Plan。Context目录同步只依赖Stage、父级值和项目名，避免无关对象替换引起同步。235/235测试、类型、生产构建通过；文档零错误/9既有warning。证据 `_AI-verification/2026-10-11-context-directory/`。整体Diagram重构尚未完成，身份与通知投影等OPEN项不因本次通过而关闭。

## 2026-10-11 · Stage决策出口收回后端

Stage IO决策端点由后端基于显式目标Stage的输入契约、分支条件、当前Stage作用域给出。前端删除首个决策/出口标签/数组序号配对，按decisionAnchor定位；歧义不交付端点。普通同源多出口只错开孔位，源端点固定。238/238测试、类型、构建通过；文档0错误/9既有warning。真实Plan API：有错误为switch-0立即离开，通过为switch-0续行并使用msg-3终点；实际画面保持原样。证据 `_AI-verification/2026-10-11-decision-binding/`。整体重构未完成，稳定身份、通知投影等问题继续OPEN。

## 2026-10-11 · 事件出口执行路径

实际Stage out保留后端生成的pathId；同目标不同事件分别保留，普通出口只读取自己的路径终止元素。无显式路径时仅允许唯一终止路径，不再取首条或直接拿事件入口当完成点；决策匹配同时受源路径约束。239/239测试、类型与生产构建通过；文档0错误/9既有warning。真实API覆盖Start、全部Update事件、单独关闭与Plan；全部与单独关闭的元素序号不同，但均正确连接各自关闭路径终点。证据 `_AI-verification/2026-10-11-output-path/`。本次是后端投影证据，无新增浏览器逐帧验收；整体重构与持久稳定身份继续未完成。

## 2026-10-11 · 输入端点收回后端

Stage输入anchor由后端当前Stage进入路径及Domain/Interface契约唯一定位；排除同名事件与其他Stage，歧义不选首个。UI删去Interface名称搜索，输入孔只映射anchor；缺失保留孔不画连接。241/241测试、类型、构建通过；文档0错误/9既有warning。五个实际Stage API入口均为各自note-0；真实Plan图有输入曲线且原样式保持。证据 `_AI-verification/2026-10-11-input-anchor/`。元素note序号仍非持久稳定身份，整体重构继续。

## 2026-10-11 · Scene选择适配

SceneMeta删除按tabGroups首项生成默认事件的逻辑。后端未提供选择时保持空集，明确事件选择原样传递。242/242测试、类型、构建通过；文档0错误/9既有warning。真实Plan投影仍正常，读取两个Agent.Plan图面对象。证据 `_AI-verification/2026-10-11-scene-selection/`。缺省选择回归来自独立模型，未把当前Plan截图当作所有事件切换验证；整体重构继续。

## 2026-10-11 · 删除导出中转层

删除diagramExports、sceneExports、layoutExports三份只转发导出的文件，render/request/FlowDiagram直接引用实际布局、绘制与类型定义。文档伪代码源码指向fromGraph与renderScene，不再跳到中转文件。源码认领回归以真实palette文件验证重复认领规则。Diagram当前56文件；没有声称代码量大幅压缩。242/242测试、类型、构建通过；文档0错误/9既有warning。实际Plan与Update子图可绘制，证据 `_AI-verification/2026-10-11-direct-render/`。整体重构未完成。

## 2026-10-11 · 跨Domain展示工具归入shared

Environment显示名格式化从Diagram内部移入src/shared/environmentDisplay。Documents不再引用Diagram内部工具，布局与绘制消费相同shared规则；唯一认领仍为Control Flow内部设计。Diagram当前55文件，这是移动职责而非删除九行功能。242测试、类型、构建通过，文档0错误/9warning；生产Plan图与Environment标题正常。证据 `_AI-verification/2026-10-11-shared-display/`。整体重构未完成。

## 2026-10-11 · 清理导出层旧设计

Control Flow正式文档删除已不存在的index.ts汇集出口叙述，明确renderControlFlow直接调用buildMeta/fromGraph/renderScene，源码模块不构成公开Interface，功能设计统一为Control Flow/StageMap/Overlay。242测试、类型检查通过；文档0错误/9warning。仅文档修改，不重跑未变化代码的生产构建，也不将上轮截图作为本轮新UI证据。证据 `_AI-verification/2026-10-11-render-docs/`。整体重构继续。

## 2026-10-11 · 刷新通知事实校正

核对mcpValidateTool、projectUpdatesRoute与Context SSE接收：成功验证仅广播携带项目名的project-update，UI重新请求快照。移除Compiler直接App.out ProjectSnapshot和Agent等待UI同步完成的已实现叙述；McpServer内部设计明确真实通知。当前无UI渲染完成确认协议，完整跨事件通知投影继续OPEN。242测试、类型检查通过，文档0错误/9warning；真实Plan API仍为四条请求/返回消息，无补造UI调用。仅文档修正，构建沿用未变化实现的上轮通过结果。证据 `_AI-verification/2026-10-11-refresh-contract/`。整体重构继续。

## 2026-10-11 · 重构整体交付核对

- 目录与唯一认领：当前UI为Layout、Context、Documents、Diagram、Review及shared；文档检查0错误证明源码布局与认领契约通过。
- Layout拆分：当前Context管理快照/Focus，Documents管理阅读，Review管理通知/批注；未把仅分文件当成业务验收。
- Diagram功能设计：Control Flow、StageMap、Overlay三份正式设计；Diagram现55文件，共用显示工具移入shared。代码量尚未大幅减少。
- Control Flow边界：浏览器请求/几何已回UI，后端提供执行树、分组、消息归属与输入输出端点；UI无Compiler内部算法引用。
- 未完成：StageMap旧Call入口推断与短名称拓扑配对仍在UI；STAGEMAP-PROJECTION已登记，作为下一项具体改造。持久身份、批注服务端闭合及完整通知投影仍按原OPEN记录处理。
- 证据范围：242测试、类型检查与文档0错误/9warning；真实生产浏览证据证明当前Plan与目录可绘制，不证明全部动画和跨项目验收。整体目标仍未达成。

架构总览已更正已移除的Backend绘制依赖旧叙述，不重新引入导出中转层或分散功能设计。

## 2026-10-11 · StageMap服务端拓扑

Backend解析快照交付stageMapTopologies，包含全量、根、各父目录、单Stage外框及旧层页面；旧Call入口和线性兼容在后端完成。UI删除collectStageIO、ownerOfEvent与语义buildTopology，仅转换集合/尺寸/ELK，并显式报告缺失投影。转移目标按完整Domain/Interface定位。244测试、类型、构建通过；文档0错误/9warning。真实API交付根和子目录，浏览根Start/Update/End、子Update/Idle/Plan/Build且无报错。证据 `_AI-verification/2026-10-11-stage-topology/`。短标签孔ID与同Stage同名端口身份仍待收口，整体重构未完成。

## 2026-10-11 · 端口顺序不能改写语义集合

Control端口顺序由覆盖集合改为重排已有编译端口；未匹配建议忽略，未提及入口/出口保留，条件和switchExpression原样保留。245测试、类型、构建通过；文档0错误/9warning。回归使用invented建议确认不补造口、不删除first或真实finish出口；真实Update子图正常且无alert。证据 `_AI-verification/2026-10-11-port-order/`。短标签端口身份问题仍待收口，整体重构继续。

## 2026-10-11 · StageMap展示身份后端生成

后端交付节点/入口/出口ID映射，边ID改用完整元组JSON编码，删除符号替换和边序号；UI只查找后端身份。246测试、类型、构建通过；文档0错误/9warning。回归验证A-B/A_B不碰撞与无关Stage插入后边ID不变；真实API交付身份，实际子图正常且无alert。证据 `_AI-verification/2026-10-11-stage-identity/`。同Stage不同Domain同名端口仍被短标签折叠，完整契约身份继续待修；不能宣称全项目持久ID完成。

## 2026-10-11 · 同Stage端口契约区分

后端输入按Domain/Interface去重，短名冲突才显示Domain.Interface；ID编码完整契约，不因显示资格变化改变。边ID不再依赖展示标签，同名新增后保持原端口/边身份。特殊Stage名字典采用无原型对象。248测试、类型、构建通过；文档0错误/9warning。独立模型验证A.run/B.run两孔及稳定性，真实项目入口文字保持，子图正常且无alert。证据 `_AI-verification/2026-10-11-port-contract/`。导航仍有tab标签适配，需要核对完整契约目标；总体持久身份与批注服务端闭合未据此完成。

## 2026-10-11 · 端口完整契约导航

后端navigation交付Domain/Interface与唯一tabId；UI端口不解析显示标签、不回退首个Tab，Context完整目标直接定位所属设计。删除UI entryTabForStage/tabFor旧适配。249测试、类型、构建通过；文档0错误/9warning。独立多入口模型B.run定位b，歧义不提供tabId；真实Start入口右键定位UI/Context/项目上下文与统一Focus/startWorkspace。证据 `_AI-verification/2026-10-11-port-navigation/`。当前真实项目无同名多入口，不能以Start浏览代替全部跨项目导航验收；整体重构继续。

## 2026-10-11 · 阶段标记分类收口

Control Flow布局不再比较note正文与Stage名称来隐藏说明；后端提供stage角色，UI只消费角色。250测试、类型、生产构建通过，文档0错误/9既有warning。实际Start图显示Context.startWorkspace、Review挂载及Update出口，根StageMap仍为Start/Update/End，无可见错误；证据 `_AI-verification/2026-10-11-stage-marker/`。这项修改没有改变样式，也没有解决持久元素身份或完整通知投影。

## 2026-10-11 · 参与者分类后端收口

后端交付actor.kind及归属；折叠端口依据真实collapsedStubs记录，Human依据声明，公开出口依据exportNames。UI删除双下划线端口猜测及Human标签补判；Environment排序在归属归一化后计算。251测试、类型、生产构建通过，文档0错误/9warning；真实Start显示Context与Review及Start/Update/End，无可见alert，后台保持运行。证据 `_AI-verification/2026-10-11-actor-role/`。独立回归证明普通Export__Name不是端口且plain-port可为端口；真实Start不替代跨环境折叠全场景验收。

## 2026-10-11 · 共用配色移出Diagram内部

palette与domainColors移至src/shared，由Control Flow内部设计唯一认领；Documents直接消费shared，删除对Diagram布局颜色模块的依赖。配色算法与数值不变，Diagram减少两份源码至53文件，属于边界移动而非代码删除。251测试、类型、生产构建通过，文档0错误/9warning；实际Start文档与图表配色正常，无可见alert。证据 `_AI-verification/2026-10-11-shared-colors/`。未据此宣称整体重构完成。

## 2026-10-11 · 标签与展开锚点共享契约

Environment标签配色工具和interface展开锚点常量归入shared，由Control Flow设计唯一认领。Documents不再依赖Diagram标签工具或SVG绘制内部模块；仅保留Overlay曲线避让能力调用。251测试、类型、生产构建通过；文档0错误/9warning。真实Start保留两个伪代码分段和两个展开锚点，文档引线可见，无可见alert；证据 `_AI-verification/2026-10-11-shared-display-contract/`。Diagram当前52文件，此轮为归属移动，不宣称代码删减或整体完成。

## 2026-10-11 · Layout不持有图间协调状态

ControlFlowPanel提供useDiagramPortOrder，持有完整端口顺序去重及项目隔离；Layout只消费接线，页面组件197行降至170行。251测试、类型、生产构建通过，文档0错误/9warning。真实切至T001（暂无Stage）后无遗留端口，返回本项目恢复Start及三个入口端口，无可见alert。证据 `_AI-verification/2026-10-11-diagram-coordination/`。此场景不证明两个不同多端口项目全部组合；整体重构尚需完整验收。

## 2026-10-11 · 重构后导航场景实测

生产页面实际打开Update：父外框保留updateWorkspace输入及endWorkspace输出，子图为Idle/Plan/Build。Plan显示Agent.Plan、McpServer.serveValidate、Compiler.validatePlan；Build显示Agent.Build，文档对应所属内部设计。Idle显示Pending文字且无补造调用。返回Stages恢复Start/Update/End；Start入口右键定位UI/Context/项目上下文与统一Focus/startWorkspace。各场景无可见alert，证据 `_AI-verification/2026-10-11-refactor-navigation/`。本轮只验证页面，没有修改实现或重跑未变化生产构建；动画帧率、所有跨项目组合及批注全路径尚未验收，不能据此宣称完整完成。

## 2026-10-11 · Pending揭示按身份匹配

Review移除正文片段查找；状态按data-pending-stage、文件按Environment/Domain/内部设计身份定位。同身份嵌套包装合并为外层区域，多个独立目标不猜测。252测试、类型、构建通过，文档0错误/9warning。真实通知点击Idle跳转Update/Idle Pending，点击idle.md定位Agent/空闲子状态，未改变Stage，截图显示两侧正确Pending。证据 `_AI-verification/2026-10-11-pending-identity/`。这不是批注持久身份或服务端校验完成证明。

## 2026-10-11 · Pending文件按快照归属导航

内部文件优先匹配真实document.path，直接使用快照Environment/Domain/文档身份；重复归属不猜测。Environment概览使用真实file目录，缺少file的旧快照保留历史适配。253测试、类型、构建通过，文档0错误/9warning。中文Environment且文件位于任意目录的回归通过；实际idle.md通知定位Agent/空闲子状态，无可见alert。证据 `_AI-verification/2026-10-11-pending-owner/`。这不代表后端所有文档语义索引完成。

## 2026-10-11 · 三层设计分布实测与磁盘核对

项目、UI Environment、Diagram Domain分布页签实际同时打开；页面308条文件记录逐条对照磁盘行数，零差异，各层路径无重复。UI总94文件/17912行，Diagram认领57文件/10572行（含5个shared文件，源码目录52文件）；项目157文件/31339行，Agent为0源码。Diagram只显示Control Flow/StageMap/Overlay三组。证据 `_AI-verification/2026-10-11-distribution-audit/`。这澄清此前源码目录数量与分布认领数量的不同，不把shared移动称为代码删减。实现未改动，生产构建沿用上轮通过；整体重构仍需检查动画与实际冗余。

## 2026-10-11 · 删除无调用方绘图残留

删除expandObstaclesInHost空返回兼容、stubCaption旧绘制、railOverlayWidth旧包装，以及未使用Rect导入/高度变量；源码与测试全局搜索无调用方，非公开文档接口。253测试、类型、构建通过，文档0错误/9warning。真实Plan仍显示Plan/serveValidate/validatePlan及3个展开锚点，StageMap父框与子状态正常，无可见alert。证据 `_AI-verification/2026-10-11-dead-render/`。小规模实际代码删除，不将其宣称总代码量问题已解决。

## 2026-10-11 · Web Animations减少逐元素强制布局

morphSvg删除现代动画路径启动前的三处forceReflow；CSS transition回退保留必要刷新，宿主切换保留一次整体刷新。253测试、类型、生产构建通过，文档0错误/9warning。真实Plan折叠Backend后只见Plan，恢复后显示Plan/serveValidate/validatePlan，无可见alert；证据 `_AI-verification/2026-10-11-morph-batch/`。没有采集帧率/长任务，不能宣称抖动或性能完全修复。

## 2026-10-11 · 动画等待共用并释放监听

FLIP和光点重复wait合并为animationWait；正常结束及取消均释放abort监听与定时器，已取消不注册资源。新增三项资源清理回归。256测试、类型、构建通过，文档0错误/9warning。真实Plan折叠后恢复三个接口，无可见alert；证据 `_AI-verification/2026-10-11-animation-wait/`。不把监听释放当作帧率测量或抖动全部解决。

## 2026-10-11 · 展开Overlay不解析接口标题

删除interfaceNameOf正文解析，展开框及引线锚点data-interface/env/domain统一消费编译interfaceTarget，缺失目标不生成可导航对象。256测试、类型、构建通过，文档0错误/9warning。真实Plan选择定位Agent/单次规划迭代/Plan，展开框和3锚点均为Agent ENV/Agent/Plan，引线正常，无可见alert。证据 `_AI-verification/2026-10-11-expand-identity/`。不将局部身份字段统一当作持久全局ID完成。

## 2026-10-11 · 展开匹配完整编译归属

findExpandedInterfaceNote按interfaceTarget的Environment/Domain/Interface匹配，actor只验证可见模块几何。新增别名、跨Environment同名和错误Domain回归。257测试、类型、构建通过，文档0错误/9warning；真实Plan可折叠再展开，恢复3锚点，无可见alert。证据 `_AI-verification/2026-10-11-full-expand/`。多调用实例持久身份仍未据此完成。

## 2026-10-11 · UI未使用声明清理

Documents删除旧测试表导入、未消费Focus解构、InterfaceBodyStep类型导入及phases局部；Review删除旧SVG常量。对外参数契约保持。257测试、类型、构建通过，文档0错误/9warning。额外noUnused检查UI零提示，根检查仍因Backend mcpRoute未使用req返回失败，未将它写作全项目严格检查通过。真实Plan文档、展开和图表正常，证据 `_AI-verification/2026-10-11-ui-unused/`。

## 2026-10-11 · MCP单消息分发参数收口

handleOne仅接收JSON-RPC消息，不再接收未使用Request；外层HTTP正文与响应职责保持。257测试、生产构建、全项目noUnused严格类型检查通过（零提示），文档0错误/9warning。生产tools/list返回HTTP200且保留五个现有工具，未调用业务或修改批注。证据 `_AI-verification/2026-10-11-mcp-dispatch/`。此前严格检查仅Backend req失败的记录为历史事实，本轮已修正；不把此项作为全部业务债务关闭证明。

## 2026-10-11 · 投影接收结构校验

acceptFlowProjection显式验证actors/rows及执行树children数组，拒绝缺失结构而不补空；FlowDiagram错误区域标记alert。新增损坏模型回归。258测试、严格类型、构建通过，文档0错误/9warning。真实Plan正常绘制三个接口及展开，无可见alert，证据 `_AI-verification/2026-10-11-projection-guard/`。损坏模型拒绝由单元测试证明，没有在生产注入损坏响应。

## 2026-10-11 · 投影失败清除旧图

当前代请求失败后解除光点绑定、清空SVG/Overlay和可见接口/端口顺序，scene置空防resize使用旧模型；过期/取消请求仍受generation保护。258测试、严格类型、构建通过，文档0错误/9warning。生产断连验收：停自有服务后折叠触发Failed to fetch，宿主SVG=0/接口=0；立即恢复服务与页面，Plan/serveValidate/validatePlan恢复且错误消失。后台已恢复，证据 `_AI-verification/2026-10-11-projection-failure/`。此验收覆盖网络失败，不代替所有编译错误及并发取消组合。

### 2026-10-11 · 根据用户纠正改为实际代码优化

本次只合并重复实现，不移动源码：morph 准备／播放共用一次变换计划，文字反向缩放不再重复计算；主图和 IO 共用光点图元及逐帧取消生命周期。源码统计覆盖 UI/src 的全部文件（含 shared、样式），95 文件 / 17871 行 → 95 文件 / 17747 行，净减少 124 行；Diagram 实际目录 53 文件 / 10293 行 → 53 文件 / 10169 行。文件数没有减少，不以此宣称整个重构完成。基线／结果见 `_AI-verification/2026-10-11-animation-consolidation/before.json` 与 `after.json`。

260 项测试通过、严格类型检查及生产构建通过，文档 0 error / 9 warning。生产页已更新并保持后台；Plan 与 Environment 折叠截图见 AI verification。此前投影取消也已包含在生产构建中，但此次截图不单独证明取消网络请求。Diagram 大模块和分层仍需继续实质收敛，保持 OPEN；未提交或推送。

### 2026-10-11 · SceneMeta 与旧空层收敛

删除双重逐字段复制和无消费者字段（source、callOwners、selfEvents、collapsedEnvs、tabLabels 等场景副本），SceneMeta 的 await/stay/Stage IO 类型复用后端公共契约；布局 Environment 归属直接来自 actor.envId，删除原文 declare 扫描。原文查看功能继续保留在 FlowDiagram。删除 reserveEventChipSpace 空模块及调用，事件入口不变。

UI/src 94 文件 / 17580 行，本组净减少 167 行、1 文件；与动画收敛前同口径 95 文件 / 17871 行相比累计净减少 291 行、1 文件。没有把迁移到 shared 当减少。260 测试、严格类型、生产构建通过，文档 0 error / 9 warning；生产页已后台更新，Plan 与折叠截图见 DIAGRAM-SCENE-META。Diagram 简化仍 OPEN，下一组需要继续消除布局流水线中的重复重建，先确认几何依赖再删除。

### 2026-10-11 · Control Flow 整体流水线与浏览器边界收敛

本批先更新 Compiler、Context、Diagram 正式内部设计，再整体收敛布局与投影：await 几何生成由四轮减为初始框架及最终端点两轮，lit 由两轮减为最终一轮；保留压缩后必需的接口框尺寸校正。折叠身份、区域锚点和显示标记由 Backend 投影提供，UI 不再推断；事件目录不再进入不可见框的布局。删除未消费的前端接口步骤获取链及 Context 对整个 Flow 编译器的运行时依赖，展开仍由服务器读取正式文档。删除没有生产者和调用方的旧 Control Flow Substage 控件链；真正 StageMap 层级关系保留。

本批 UI/src 94 文件 / 17580 行 → 92 文件 / 17280 行，净减少 300 行、2 文件；相比动画收敛前 95 文件 / 17871 行，累计减少 591 行、3 文件。统计包含所有 UI/src 文件，未将迁移 shared 算减少。浏览器 7 个 JavaScript 包合计 2496702 → 2366542 字节，减少 130160 字节；同方法 gzip 743880 → 705125 字节，减少 38755 字节。不将包体积当作帧率证明。

280 测试、严格类型与生产构建通过，文档 0 error / 9 warning，原有覆盖分类保留。新增 20 个真实 project→layout 集成场景与 UI 编译器边界检查；移除仅验证已删除无调用方 predicate 的旧测试，真实可见性测试保留。生产页已重启并实查 Plan、Environment 折叠／恢复、Compiler.validatePlan 展开及三段文档连线，无 alert；证据 `_AI-verification/2026-10-11-layout-pipeline/`。初期低层 compileFlow 几何对照不含完整公开投影，不能作为全部场景像素一致证明。未提交或推送，现有开放问题仍按 Problem Audit 管理。

### 2026-10-11 · StageMap / Control Flow 服务端场景生成

按用户指出的职责问题改造两种图的整条生成链。Compiler.presentation 在服务器生成 JSON FlowScene，包括车道、端点、激活／等待、框、Stage IO、展开范围及锚点；StageMap 布局与 ELK 路由也由服务器生成。UI 不导入这些运行时算法，仅绘制、交互、缩放和按执行树播放。API modelVersion=3，缺少 scene／过时版本拒绝；StageMap 请求只提交项目与查看选择，非法页面或错误父级拒绝，不上传权威 IR。共享纯色板／尺寸不含服务器布局依赖。删除激活条按附近接口、Event 文字及消息坐标补关系的旧路径，保持明确锚点投影。

本批全部运行时源码：UI/src 92 文件 / 17280 行 → 80 文件 / 13590 行（减少 3690 行）；Backend/src 63 文件 / 13438 行 → 83 文件 / 16978 行（增加 3540 行）。两者合计 30718 → 30568 行，实际净删除 150 行；迁移到服务器不算净删除。Diagram 现有 38 文件 / 6186 行，仍有 SVG 绘制及动画等浏览器代码，不能宣称已成为极小 renderer。浏览器 JavaScript 2366542 → 879320 字节（减少 1487222，约 63%）；gzip 705125 → 265317 字节。包体积不是帧率测量。

283 测试、严格类型和生产构建通过；文档 0 error / 9 warning。20 个真实投影 JSON 往返保持同一场景；缺少场景及几何补关系的负向测试通过，UI 导入边界检查通过。实际 API Plan 和 Update 子图 200，非法页面／父级 422。生产实查 Build、Plan 折叠恢复和 validatePlan 展开，最终构建 Plan 三接口／三锚点／三分段，无 alert；Update 外框与输入输出、Idle/Plan/Build 保留。截图与日志在 `_AI-verification/2026-10-11-server-scenes/`；Build／折叠截图为迁移构建，最终 Plan 截图另标 final-plan（包含删除激活猜测的最终构建）。后台服务保持，未提交／推送。稳定语义 ID 和历史其他未完成项继续 OPEN。

### 2026-10-11 · 分布图作为三层阅读导航

按用户要求，将分布从概览的分布页签拿出，直接替代 Environment、Domain、内部设计名称标签栏。三层 DesignDistribution 图例名称作为可选择 tab 控制下方内容；保留行数／文件比例、后缀筛选、选中源码明细与状态点，使用原 Context Focus。零源码及 Pending 设计仍可选择；筛选不修改当前文档；外部 Flow 点击同步三层高亮，选中项只在自己的列表中滚到可见位置，不滚动整页。简介／to do／历史及方法页签保持，项目概览不重复分布。

283 测试、严格类型和构建通过，文档 0 error / 9 warning。生产实查 UI ENV → Diagram → StageMap 文件设计；键盘下移切 Overlay；Agent 零源码入口可打开；取消 .ts 筛选仍保持 StageMap 与三设计入口，恢复后点击 validatePlan，同步 Backend／Compiler／语义与文档校验以及三分段锚点，旧分布 tab 为零，无 alert。源码明细仅由主动展开查看，导航正文空间使用现有分栏调整。截图与状态在 `_AI-verification/2026-10-11-distribution-navigation/`；diagram 与 zero-source 为中间导航构建截图，最终 focus 截图含紧凑行距。服务保持后台，未提交或推送。

### 2026-10-11 · 删除分布导航源码明细

按用户要求，三层分布导航删除“查看选中项的源码文件”折叠区域及专用样式；比例、统计、后缀筛选和名称切换保留。正式分布设计同步更新。283 测试、类型及构建通过，文档零错误／九警告。生产页面三个分布导航、零明细折叠区、该文字不存在、无 alert；截图 `_AI-verification/2026-10-11-distribution-trim/page.png`。后台服务保持，未提交推送。

### 2026-10-11 · 分布圆盘矢量扇区与选中态

内圆由 CSS conic-gradient 改为 SVG 扇区，使用 geometricPrecision，圆弧及斜边由浏览器矢量抗锯齿；删除旧渐变函数及内圆 DIV 样式。扇区按中心角向外偏移 3 viewBox 单位，选中偏移 5；角度仍按真实行数。满圆 circle、零总量空圆。内圆／外弧同步 activeId，选中 opacity=1 并轻微提亮，其余 opacity=0.35；无合法选中时不压暗全部，减弱动态设置下禁用渐变动画。283 测试、类型、构建通过，文档零错误九警告。生产切 UI ENV／Diagram／StageMap 后三层选中及外弧同步，截图已打开检查，斜边及分隔为矢量边缘，无 alert。证据 `_AI-verification/2026-10-11-distribution-sectors/`，未做跨浏览器／各缩放倍率像素误差测试，后台保持。

## 2026-10-11 · 概览只保留简介

Project、Environment、Domain 概览已移除简介 / To-Do / 历史标签栏及标签内容框，直接显示简介；分布导航保留。Pending 与 Review 承担未完成设计和评审反馈。兼容解析旧记录，不再要求新概览包含 To-Do 与历史。清理无调用的 DocTabs 组件。

验收：283/283 测试通过，严格类型检查与生产构建通过；文档 0 error、9 warning。真实浏览确认三个概览均无标签、三层分布导航保留，页面已更新并在后台保留。[证据](./_AI-verification/2026-10-11-intro-only/page.png)。

## 2026-10-11 · 分布导航左右布局

三层分布导航改为左侧圆盘、右侧信息栏与名称列表。总文件／行数和后缀筛选不再横跨圆盘，单行名称时导航高度由圆盘决定；多行名称保留限高滚动。保留筛选、选中高亮和导航。283/283 测试通过，类型检查与生产构建通过，文档 0 error、9 warning。真实浏览已核对三层的左右对齐。[画面](./_AI-verification/2026-10-11-distribution-layout/page.png)。

## 2026-10-11 · 分布名称页签框

三层名称选择区改为带浅边框的页签框，各名称具备独立边框、顶部圆角和底色。选中项以所属颜色突出顶部边线和文字。左右布局、筛选与导航身份保持。283/283 测试、类型检查、生产构建通过；文档 0 error、9 warning。真实浏览确认每层一个选中项与可见页签框。[画面](./_AI-verification/2026-10-11-distribution-tabs/page.png)。

## 2026-10-11 · 分布页签与正文融合

取代前一轮独立选择框：Environment、Domain、内部设计各使用一个统一外框，圆盘与筛选融入顶部，名称页签直接贴在正文边缘；选中页签底边开放，与正文同色。名称单行横向滚动并保持键盘切换与选中项揭示。真实浏览三层选中页签底部到正文顶部间距均为 0px，正文无重复边框；End 切到 Review 并滚动揭示，点击恢复 Diagram。283/283 测试、类型检查与生产构建通过；文档 0 error、9 warning。[画面](./_AI-verification/2026-10-11-integrated-tabs/page.png)。

## 2026-10-11 · 选中页签统计上移

页签仅保留名称和状态，移除各项下方的行数／文件数。信息栏总量之后间隔 20px 显示当前选中项名称及其行数／文件数，统计沿用后缀筛选结果。三层页签与正文仍无缝连接。实际切换 Context 后显示 990 行、9 文件，返回 Diagram 显示 6282 行、43 文件。283/283 测试、类型检查和生产构建通过，文档 0 error、9 warning。[画面](./_AI-verification/2026-10-11-selected-stats/page.png)。

## 2026-10-11 · 导航纵向压紧

缩小统计导航顶部内距、统计与页签间距及页签上下内距，圆盘从 76px 调整为 60px，文字字号保留。浏览器当前视口中 Environment / Domain 高度从 83px 降至 64px，内部设计从 83px 降至约 69.5px；三层选中页签与正文间距仍为 0px。283/283 测试、类型检查、构建通过；文档 0 error、9 warning。[画面](./_AI-verification/2026-10-11-compact-navigation/page.png)。

## 2026-10-11 · Control Flow 绘制去重

Diagram 认领源码由 43 文件 / 6282 行降至 42 文件 / 5830 行，净减少 452 行（约 7.2%）；Control Flow 从 5513 行降至 5061 行。未搬迁源码到其他 Domain。删除后端不再产出的主 SVG StageRail 绘制分支（182 行），统一 57 处 SVG 图元创建（377 个属性），合并 Overlay 坐标转换和输入／输出标签公共绘制，删除零值废弃常量。行数下降部分来自声明式属性替代重复调用，不等同于删掉同等数量的业务逻辑。

285/285 测试、严格类型检查和构建通过，文档 0 error、9 warning。Plan 主 SVG 的 46 个元素几何、文本、颜色与箭头属性前后完全一致；Backend 折叠与恢复、validatePlan 展开后的 3 个锚点验证通过。Build 切换未得到可见结果，已在 Problem Audit 登记 OPEN，不能宣称全场景通过。[画面](./_AI-verification/2026-10-11-control-render-cleanup/page.png)。

## 2026-10-11 · Diagram 整体优化

按完整功能链完成后集中验证：后端交付绘制部件身份、角色、Environment 配色与消息文字坐标；前端绘制时建立一次场景索引，变形与光点复用该索引和后端执行路径。动画会话按宿主隔离，统一请求取消、帧等待、Web Animations 和播放清理。输入／输出 IO 共用管线，两个 Overlay 共用映射快照，尺寸变化保留图元并更新几何；接口展开的消息屏幕尺寸每次布局只测一次。九个小绘制模块收为参与者、调用、范围三组，删除单次转发层、无生产者事件芯片／Substage 绘制入口和无人消费的 graph 返回链。Focus 不在投影 effect 的依赖中；真实 Domain 选择前后 viewBox 完全相同。

跨项目验证发现两项问题并修复：旧平面 Stage 的空入口占位与真实入口并存导致身份缺失；重复跨 Environment 消息的动画身份碰撞。消息现在按编译调用路径、步骤与分支区分，删除事件内序号计数链。原调用位置身份稳定性债务仍 OPEN，不把绘制实例唯一性等同于文档稳定身份全面解决。

以本轮开始的源文件快照统计（不是包含早前工作的 Git diff）：Diagram 含五个 shared 认领文件，42 文件／5830 行 → 35 文件／5482 行，净减348行。UI 新增1276／删除1624，净减348；Backend 新增123／删除18，净增105；两端运行时源码合计净减243。消息标签定位的46行后移计入后端新增，不计作全仓删除；未保存整个仓库的基线，不能给出含文档、测试、证据的全仓净行数。

296/296 测试、严格类型与生产构建通过。三组文档（本项目、UI 示例、T004）逐 Stage 投影验证后端执行树保持原样、绘制身份唯一、消息标签位置有效。五个 Stage × 四种 Environment 折叠组合的主图几何与原布局结果一致。光点重复播放测试：旧实现每次3次整图扫描及1次执行树读取；新实现首次1次／1次，重复0次／0次。此数据只证明重复工作消除，不是帧率测量。

生产实查 Plan／Build／Start／Update／End 均显示对应调用且无 alert；T004 StageMap 缺身份错误消失。validatePlan 展开有一个展开 Overlay，尺寸调整后一个主图、一个 Stage IO Overlay；快速折叠展开结束后无遗留主图。已有截图、日志与扫描基线保存在 `_AI-verification/2026-10-11-diagram-overall/`。跨项目真实浏览及减少动画偏好等未闭合项见 Problem Audit，不能据局部通过宣称完整验收。服务与页面保留后台，未提交／推送。

## 2026-10-11 · Control Flow 三份内部设计

将原445行《Control Flow 展示》和22行《Overlay 曲线避让》重写为《绘制与交互》（62行）、《Flow 动画》（60行）、《视口与 Overlay》（59行）；StageMap独立。去掉重复的修改追加段、已迁往后端的布局伪代码和过时的伪造快照调用叙述；正式架构、Domain入口和源码认领同步。原renderSequence／acceptFlowProjection边界保留，动画与几何辅助能力没有变成公开接口。

源码同步清理：范围绘制函数归回ranges（132行移动，不计净删除）；删除无人消费的formatHopLine及专用旧测试。Stage IO元数据只保留一个真实panel，删除left/right重复别名、逐高度揭示死分支和逐曲线扫描节点；后端显式提供socketId，接收端拒绝缺失或错侧绑定，绘制阶段一次绑定附属节点。Intro／Outro共用曲线播放，面板只出现一次，出口不再重复淡入已显示的面板。动画等待统一清理finish／cancel／abort监听与已结束的fill动画；主图与IO粒子用async/finally保证异常或取消时清理。变形的路径、Environment折叠和揭示候选查找也复用场景索引。

本轮源码基线：Diagram含shared仍35文件，5482→5395行，UI净减87（新增343／删除430，含移动）；Backend为socketId契约净增2，两端运行时源码净减85。Diagram文档657→376行，净减281。没有把拆文件、移动132行或删测试计作源码净减少。

301/301测试、严格类型、生产构建通过；文档0错误、9条原覆盖警告。真实浏览确认Diagram有绘制与交互／动画／视口与Overlay／StageMap四个设计，Flow动画独立认领4文件1330行；Plan／Build切换完成后一个主图、一个IO Overlay，孔无残留隐藏；validatePlan展开与尺寸调整保持一个Overlay，无alert。截图与日志位于`_AI-verification/2026-10-11-diagram-three-parts/`。上一轮跨项目、减少动画和逐帧验收OPEN不因本次通过关闭。服务与页面保留后台，未提交或推送。

## 2026-10-12 · UI 与 Backend 依赖隔离

移除根目录中的 Next.js 工程配置、旧 `.next` 类型入口和共享 `node_modules` 依赖入口；根 `package.json` 仅保留跨 Environment 的协调脚本，不声明产品依赖。UI ENV 与 Backend ENV 各有自己的 package、lockfile、`node_modules` 和 TypeScript 配置。UI 使用 Next／React 等依赖；Backend 仅使用 Node HTTP API 与自己的 `tsx` 运行器，不依赖 Next／React。UI 与 Backend 通过 HTTP/JSON/SSE App Bridge 通信，UI 不导入 Backend 运行时代码；共享 wire DTO 归 UI Bridge 所有。旧回退目录已由用户删除，本仓不保留副本或失效入口。

验证：Backend 与 UI 类型检查通过，生产构建通过；完整测试 306/306 通过（Backend 166、UI 140）；隔离架构测试确认根无产品依赖、两环境有独立锁文件且 UI 源码不导入 Backend 实现。回退目录路径在代码和文档中均无残留引用。尚未推送。

## 2026-10-12 · Backend Domain 单向重构

修正此前只搬目录、职责仍缠在一起的问题。项目发现、路径保护、快照加载、流程请求、完整校验与响应组合统一进入 Workspace；Catalog 和 Projection 不再作为 Domain。Compiler 被收敛为纯流程编译与逻辑投影，不再读磁盘或组装 ProjectSnapshot。ProjectDocuments 合并 source 装配与阅读模型为一个 `readProject()`；抽出共享的 Controlled Flow 围栏／缩进识别，避免 Compiler 与文档层各维护一份。Gateway 承担 HTTP/MCP 适配，MCP 校验调用 Workspace `validateProject()`，再在 Gateway 组合 iterationId 与 ValidationResult。FileRules 执行完整跨 Environment Domain 名称唯一规则；保留既有全项目名称，并避免与 UI 的 Documents / Review 重名。

源码迁移后用静态依赖回归验证 Backend 模块无循环；ProjectDocuments 不导入 Compiler/FileRules，Compiler 不导入文档读取层，Workspace 是用例编排入口。PresentStore 仍作为旧兼容能力保留，本轮没有删除其外部接口。文档与源码认领同步更新，旧 Catalog/Projection 设计文件及旧源码路径已移除。

验证：Backend 168/168 测试通过，严格类型检查通过，文档 0 error、10 条 Stage 覆盖 warning。10 条 warning 均为真实按需能力或事件驱动入口：项目列表、兼容 Present、MCP 批注读写与方案读取、UI 目录事件和 Review 观察器；没有为消除 warning 伪造 Stage。未修改 UI、未提交或推送。

## 2026-10-12 · Backend Domain 入口收口与 Present 退役

前一条记录是重构中途状态，当前结论以本节为准。Backend Domain 名称保持全局唯一：Backend 使用 Workspace、ProjectDocuments、FileRules、Compiler、DesignReview、Gateway，不与 UI 的 Documents / Review 重名。Present 已按用户此前确认整体退役，移除其 Store、HTTP 路由、MCP 工具和 UI 代理；Review 是唯一批注与交付评审入口。

继续收回跨域内部引用：Workspace 通过 `ProjectDocuments.readProject()` 统一取得 source 与文档模型；文件规则、流程校验和 Interface 阅读投影分别经 FileRules / Compiler 入口调用。新增静态回归，禁止 Workspace 导入 ProjectDocuments、Compiler 或 FileRules 的实现内部，并检查 Backend 静态依赖无循环。未新增 Domain，也未用搬目录伪造代码精简。

另外移除 Compiler 通用校验中对本项目 `Plan`、`Gateway`、`Workspace` 调用链的硬编码；通用规则只验证每个 Stage 的逻辑投影非空，本项目关键调用链仍由自己的集成测试核对。Backend 运行时源码按当前工作树统计为 7 个 Domain/Shared 目录、12,860 行；相对本轮开始时的 HEAD 13,470 行，净减少 610 行。Compiler 仍为 8,684 行，因此本轮只关闭了职责方向与循环依赖，不把 Compiler 体量问题标成完成。

最终验证：Backend 170/170 测试、UI 140/140 测试、双方严格类型检查通过；UI 生产构建通过。文档校验 0 error、7 条 Stage 覆盖 warning，逐条仍属于按需能力或事件驱动入口；`git diff --check` 通过。旧 Present warning 已从当前分类移除。未提交或推送。

## 2026-10-12 · Compiler 未使用兼容代码清理

从 Compiler 折叠投影移除弃用的单行 graph 消息改写器，以及只被定义和导出的 Stage 输出键收集器；同时移除折叠入口不再使用的 graph 字符串参数。折叠仍只投影 SequenceModel，消息、await 与 stay 的既有投影语义不变。仓内搜索确认三个旧名称无残留调用；没有删除仍供 Compiler 生产链、测试或序列化断言使用的代码。

本组删除 2 个未使用辅助函数及其导出，调用入口减少无用参数；正式流程投影设计已先记明结构模型是唯一折叠输入。Backend 170/170 测试、严格类型检查通过，测试内含文档校验；`git diff --check` 通过。未改 UI 契约，未提交或推送。

## 2026-10-12 · Compiler 校验器死代码清理

复查 `judge.cjs` 后删除未接入编译入口的旧 Project 文档目录扫描器、类型提取器、重复 Interface/调用一致性检查、空结果兼容包装、未调用的边检查器和空 builtin Type 表。实际校验入口由 `compileFlow()` 调用的 `validatePlanIR()` 及三项流程语义检查组成；Project/Domain/Type 与源码归属文档规则由 FileRules 执行。保留这两条现行路径，没有改变诊断行为或产品调用链。

`judge.cjs` 从 449 行降至 191 行，删除 258 行；所有被删符号在源码和测试中都没有外部调用，文件仅经内部装配导出。Semantic Validation 设计先更新了校验职责边界。Backend 170/170 测试、严格类型检查和 `git diff --check` 通过；测试内含文档校验。未改 UI 契约，未提交或推送。

## 2026-10-12 · 旧文档格式与流程兼容入口清理

按用户确认删除本轮已识别的旧输入及投影路径：Environment 不再读取平铺文件；Environment 正文中的内嵌 Domain 不再解析；`module`、旧 Stage `link`、旧事件缩进处理体不再被接受；`认领 Interface`、状态标题和旧概览标题不再充当正式元数据；StageMap 不再从产品 Stage 名称、Stage 顺序或顶层调用合成入口与线性转移；UI 不再提供产品专属流程层；StayEdge 只消费权威锚点，不保留重复旧消息 ID。旧 T004 专用流程 fixture 与依赖该 fixture 的测试已从本仓验证入口移除。

先更新 ProjectDocuments、FileRules、Compiler、UI Context/Diagram/Review 的正式设计，再同步实现、类型与测试。删除的废弃流程层实现共 114 行；StayTree 从 146 行收敛到 7 行，仅保留现行 `stayPathId`；UI 不再把持久化的旧 `Annotation` Domain 或旧页签 ID 映射到 `Review`；其余主要变化是删除解析回退并让无声明拓扑保持为空。旧平铺 Environment 项目必须迁移到 `_X-ENV/_X-ENV.md`，其余被删除的输入格式也不再受本仓解析器支持；本轮没有修改 `/home/zlh/projects` 下其他项目。

验证：Backend 160/160、UI 135/135；双方严格类型检查通过，UI 生产构建通过；静态依赖图无环；文档校验 0 error / 7 warnings。7 条 Stage 覆盖 warning 逐条分类为：Backend 项目列表读取与 HTTP/MCP 入口 5 条（`Workspace.listProjects`、`Gateway.serveProjects`、三项批注读写/选择查询），UI 目录显示事件 1 条（`Context.showCatalog`），Review 用户操作事件 1 条（`Review.runAnnotations`）；它们由外部请求或 UI 事件驱动，不构成 Stage 流程调用，因此保留告警且未伪造调用。生产源码当前实测 11,949 行，Compiler 7,981 行；此前 12,860 / 8,684 是较早重构记录，因本轮开始时工作树已有大量修改，不能把两个快照之差全归入本次旧兼容删除，也不把迁移文档和被移除 fixture 计作生产源码删除。`git diff --check` 通过。未提交或推送。

## 2026-10-12 · Compiler Stage 出口投影通用化

移除 `emitRuntime` 对 `Build`、分支“成功/ready”文案及 `ValidationResult` 的特殊处理。离开 switch 的出口时序现在只由 Stage 目标关系决定：回到当前 Stage 时锚在决策点，转向其他 Stage 时使用该执行路径的后续可见锚点；带限定名的表达式按通用 Type 语法缩短。当前 Plan→Plan 与 Plan→Build 的 UI 行为保持一致，任意 Stage 名和分支文案也得到同一语义。

Compiler 投影设计先明确该规则。新增回归把 Plan / Build 改为 ReviewDocs / Publish、把分支文案换成无业务含义标签，并使用新的 Type 限定表达式，验证结果不依赖产品名称。Backend 161/161、UI 135/135 测试通过；双方严格类型检查、UI 生产构建通过；文档 0 error / 7 条真实 Stage 覆盖 warning，依赖图无环，`git diff --check` 通过。未改变 HTTP、MCP 或 App Bridge 结构。

## 2026-10-12 · Bridge 契约交叉核对

对照 Gateway 路由注册、DesignReview handler、MCP 工具、SSE 发送端与 UI 消费端，补齐 App Bridge 的 `/api/project/updates` 路径、`project-update` 事件和 `{project}` 载荷；区分 Control Flow 与 StageMap 响应；补全 MCP 批注草稿、清除回执和方案查询分支。Backend Environment Types 集中维护共享批注与通知字段，删除 DesignReview 中重复的响应类型定义；UI 消费 Domain 镜像与 Bridge 名称同步。Gateway 路由地图标出批注 DELETE 当前没有 UI 调用方，并记录 `flowElementId` 目标存在性校验与稳定 stepId 的现有差距；修正 `validate_project` 实际委托 Workspace 的描述。未改运行时代码或协议行为。

DSH Agent 只读审计提出 SSE 文档缺口及 MCP 类型核对结论；已独立对照源码验证并采纳。Backend 167/167 测试通过，严格类型检查通过；项目原生文档校验 0 error、7 条真实 Stage 覆盖 warning；Markdown 相对链接 0 断链，`git diff --check` 通过。通用 document-validation 脚本要求 `docs/`，本项目正式文档目录为 `_docs/`，因此以仓库原生校验作为文档验收依据。本轮未改 UI 运行时契约，无需 UI 构建。
