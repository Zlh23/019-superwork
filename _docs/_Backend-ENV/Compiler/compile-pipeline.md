# 项目编译管线

实现文件：`Backend ENV/src/Compiler/flow/parse.ts`

测试文件：`Backend ENV/test/lib/flow/compilePipeline.test.mjs`

本设计只实现 Compiler 内部的 TypeScript L2 parser adapter；生产 `compileFlow() → CompiledFlow` public facade 由 C-05 唯一实现与认领，本卡通过 parity test 对齐两者 IR。

当前编译 facade `Backend ENV/src/Compiler/compileFlow.cjs` 由 `semantic-validation.md` / C-05 唯一认领其诊断输出边界；共享 Flow 类型 `Backend ENV/src/Compiler/flow/types.ts` 由 `flow-projection.md` / C-04 唯一认领 StageMap 与投影模型类型。本设计记录这些入口/类型的管线关系，但不认领或修改其源码文件。若本设计实现确需改动，须先由主 Agent协调并记录 owner 转移。

### CJS 生产门面与 TypeScript L2 adapter（主 Agent 定界）

Workspace 当前生产路径调用 `compileFlow.cjs`，接收 `{ ir, errors, warnings }`；`flow/parse.ts` 是独立的 TypeScript 服务端 L2 adapter，返回完整 `FlowIR`（含 StageMap topology），不承担严格语义校验或诊断 envelope，也不替换 Workspace 的生产门面。C-02 不转移 C-05 的 facade owner、不重写 C-06 Parser 或 C-04 类型；验证 `parse.ts` adapter 与生产 facade 的 `ir` 保持一致。若当前实现已满足，无需改动 parse.ts 运行时代码；其余兼容 API 关系留给 C-03。

Compiler 接收 Workspace 提供的受控流程源，负责 FlowIR 解析、名称解析、严格检测及逻辑投影。项目路径、源装配、完整文档校验和 ProjectSnapshot 由 Workspace 协调；`/api/project` 是 Gateway 的 HTTP 适配面。

## 管线顺序

1. 接收 Workspace 提供的唯一 controlled-flow source。
2. 解析 ProjectDocuments 装配的 source；Compiler 不识别 Markdown 语法。
3. 展开用于结构检查的 Interface/Event 体副本。
4. 从 FlowIR 构造 CallStructure 和调用位置身份；这不等于稳定序列行或批注身份。
5. 校验声明、返回值、分支、入口和变量时间轴。
6. 返回 FlowIR、流程错误与警告；图表逻辑模型由 Compiler 的 `project(ir, viewState)` 按阅读选择生成。

解析阶段负责报告 AST 中的 Event、Environment 与异步帧声明警告。`emitFromIr()` 消费已有 FlowIR，只报告逻辑投影诊断，不重复遍历并重报解析警告；组合编译结果时同一诊断只出现一次。

`parseFlow()` 返回的 FlowIR 已完成 Stage 输出推导、Declared Event 展开、PortIn 注入、TabGroup 与 handlerGroup 生成。`emitFromIr()` 为隔离投影期运行标记而克隆 blocks，并消费解析阶段生成的分组；不得重复运行同一规范化流程。每次投影仍需从克隆后的 blocks 构建独立 PortIn 匹配索引。

TabGroup 与 handlerGroup 是投影输入，只读消费，不在发射过程中改写 FlowIR。运行时索引直接引用解析分组；返回值只在输出边界复制组、页签及需要 actor 映射的 Domain 列表，并在那里应用 Human/折叠锚点映射。不得先深拷贝整组、改写副本，再为输出二次复制。blocks 与分组的隔离策略不同：blocks 会携带本次投影运行标记，仍须克隆；分组不带运行标记，只需构造独立的投影输出。

## 失败语义

流程语法与语义错误由 Compiler 返回诊断，不读取路径或构造快照。路径非法、Project 缺失和文档装配失败由 Workspace 分别处理为 400、404 或带诊断的失败快照。

## L2 adapter 行为

`flow/parse.ts` 导出 `parse(source) → FlowIR`：通过现有 UMD Flow parser 建立语法/声明 FlowIR，并在本适配层补充 StageMap topology，返回完整 IR。它不运行 C-05 严格语义诊断，不产生 `{ir, errors, warnings}` 的 `CompiledFlow` envelope，也不取代生产 facade。C-02 的直接测试比较同一 fixture 的 adapter FlowIR 与 C-05 `compileFlow.cjs` `.ir`，验证跨入口的一致性。

后续逻辑投影由 `flow/project.ts` 的 `project(ir, viewState)` 消费。

## Control 事件出口

含 handlerGroups 的 Stage 在 Control 中只展示当前选中事件实际发射的 stage-out。L3 输出 projectedStageOutputs（stage/domain/interface/sourceDomain/sourceEvent）；project 根据此索引过滤本次 Control 的出口。完整 StageMap 仍读取 L2 全部 outputs，不能把 End 出口绑到普通轮询的最后一步。没有运行期阅读分组的既有 Stage 保持原有出口投影。

## 执行树交付

FlowViewModel 必须交付后端生成的 executionTree，与 sequenceModel、stayEdges 和 Interface 展开来自同一编译结果。树穿过 render / SceneMeta 原样交给 UI。Tree 缺失是未提供动画语义，不能让 UI 从画面重建。


## 服务端流程投影

`POST /api/project` 接收 FlowProjectionRequest（项目名、ViewState 的 Stage/Event/折叠选择与 Interface 展开目标）。Gateway 交给 Workspace；Workspace 在本次请求内读取 docs、调用 `compileFlow()`，再调用 Compiler `project(ir, viewState)` 生成 FlowViewModel 与 executionTree，并组装 FlowProjection 响应。UI 根据逻辑数据生成 FlowScene；客户端不能上传 IR、source 或展开步骤替换编译事实。请求失败返回显式诊断，不回退到浏览器编译。

## 浏览器边界

浏览器请求和 SVG render 已归 UI Diagram；Compiler 不再导出浏览器 render/present，也不引用 UI 源码或 DOM；场景布局与 SVG 绘制均归 UI Diagram。

## 展开说明的权威输入

Workspace 的 `projectFlow()` 先通过 `loadProject()` 取得 ProjectSnapshot 与文档模型，再按 Environment/Domain/Interface 从模型中解析完整 steps，作为 `project(ir, viewState)` 的服务端展开输入；客户端不能提供 steps。目标不存在则拒绝，不回退为另一组步骤。CallStructure 的 ops 只用于关联调用实例，不能代替完整文档步骤（包括 mount、状态出口与控制结构）。

Stage输出投影明确交付decisionAnchor（决策id、是否立即离开、分支标签）。只匹配当前Stage内显式target与出口Interface一致、且声明条件一致的唯一分支；有歧义时不提供端点，不按数组顺序兜底。普通终止anchor与决策端点互斥。

Stage输入投影交付唯一interface anchor：候选必须属于当前Stage的进入执行路径，并拥有输入Domain/Interface契约；同名事件处理接口不能代替进入接口。候选不存在或不唯一时保持未连接，不能采用第一个同名元素。

投影响应优先使用 emitted.tabGroups，而不是未折叠的 IR.tabGroups；折叠参与者与页签锚点使用同一份已投影数据，不由 UI 再投影。

## 请求内编译上下文

一次编译的文件读取在请求内按绝对路径复用 UTF-8 内容；作用域结束即释放，不跨请求缓存，不改写 fs。源装配与解析各执行一次，文档投影消费该 IR 的 CallStructure，校验接收已有 workspace/source/ir。独立校验入口自行建立相同作用域。Stage 非空检查逐 Stage 投影，但直接消费已有 IR，不再逐 Stage parse；覆盖检查也消费该 IR 的投影。Compiler 不硬编码特定项目的 Stage、Domain 或调用链名称；项目专属链路由项目集成测试负责。

HTTP 的 App Bridge 返回与请求形状校验由 Gateway 适配；上述入口伪代码描述组合契约，具体协议实现见 Gateway 内部设计。

## 校验编排

Workspace.validateProject 统一装配 source/ir/workspace，组合 FileRules.validateDocumentRules 与 Compiler 流程检查。`compileFlow.cjs` 门面提供 `validateFlowProjection(ir)`，返回通用 Stage 非空诊断与单次逻辑投影；Workspace 不直接调用 `flow/internal/`。`projectInterfaceReadModel(ir, domain, interface, steps)` 统一返回伪代码分段与调用树摘要。FileRules 不装配流程、不依赖 Compiler。HTTP/MCP 复用同一完整校验；Stage 非空检查与覆盖告警保持。

## 重构目标与实现迁移

该设计承担：协调语法/引用/结构/语义校验阶段，提供编译结果与失败数据，区分生产门面与兼容组合入口。

### 目标契约

以真实生产路径重写编译阶段图，分别标出正式门面和兼容入口，不把兼容行为泛化。依据已确认诊断契约定义每阶段输出、部分 source/IR 是否保留及 warning/error 转换；只在确认目标后统一重复诊断来源。把请求内文件复用承诺限定到确实实现的入口。

### 审查基线与实现差距

伪代码把 CallStructure/引用解析放在不准确实现步骤且顺序与 Parser 实际构建相反；正式与兼容编译入口的警告合并不同，重复 PortIn warning 只在兼容路径有证据；Workspace 编译失败和 Compiler projection failure 的诊断保留程度不同。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

先由 `syntax-resolution.md`、`call-structure.md`、`semantic-validation.md` 给出输入/输出和错误语义；行为决定由主 Agent 确认。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

文档伪代码每一步映射到生产模块；不同入口差异显式且无矛盾；失败/重复告警用已有或新增测试保护。运行 Compiler pipeline/parse/Workspace tests 与 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

### C-02 交付记录（2026-10-14）

- 真实入口边界核对：Workspace 生产路径调用 `Backend ENV/src/Compiler/compileFlow.cjs`，返回 `{ ir, errors, warnings }` 诊断 envelope；`Backend ENV/src/Compiler/flow/parse.ts` 是独立 TypeScript L2 adapter，经 `flow.cjs`（UMD 包装 `flow/internal/index.cjs`）调用 `parseFlow` 后追加 `buildStageTopologyPages(ir)`，返回完整 `FlowIR`，不承担严格校验或诊断 envelope。审查确认二者调用链与主 Agent 定界一致，未发现失配。
- 实现：`parse.ts` 运行时代码无改动（对照测试证明已符合上述边界）；未改 `compileFlow.cjs`、`flow/types.ts`、`flow/internal/parse.cjs`、`flow.cjs`、`flow/index.ts` 与既有共享 `parse.test.mjs`。
- 新增直接测试：`Backend ENV/test/lib/flow/compilePipeline.test.mjs` 用同一有效 fixture 直接比较 adapter 返回的 FlowIR 与 `compileFlow.cjs` 的 `.ir`（含 C-04 `inputKinds` 拓扑字段与干净 fixture 下的解析警告形状）；测试内经 `tsx/esm/api` `register()` 加载 `parse.ts`，在纯 `node --test` 与 `run-tests.mjs` 下均可运行，未改 `run-tests.mjs`。
- Cursor 实际运行命令：无（未运行测试、typecheck、全量套件或自检）。
- 主 Agent独立验证：`node --test "Backend ENV/test/lib/flow/compilePipeline.test.mjs"` 3/3、Backend typecheck、`git diff --check` 均退出码 0。Backend 全量测试 277 项，262 pass、15 fail；15 个失败测试名称与 C-04 前两次结果相同，新增 3 项均通过，未引入新失败；全量仍不标通过。

### 主 Agent 接口归属核对（2026-10-16）

C-02 只拥有内部 `parse.ts` L2 adapter 与 parity test，不认领或伪代码实现生产 `compileFlow()` public facade；该 facade 唯一归 C-05。改为记录 adapter behavior 后，直接测试 3/3 通过，实时文档 validator 中 C-02 的 facade 来源误归属诊断已消失。
