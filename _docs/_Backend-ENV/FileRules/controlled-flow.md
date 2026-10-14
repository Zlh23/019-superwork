# Controlled Flow 语言

受支持的语法与语义约束统一供 Compiler、文档作者和视图消费。下述规则保留当前实现子集。

## 语义对象

| 对象 | 责任 |
| --- | --- |
| Project | 连接 Environment、Bridge 与 Stage。 |
| Environment | 运行时和生命周期边界。 |
| Domain | 一组同责任能力，同时拥有公共 Interface 与内部实现知识。 |
| Interface | 可被 Stage、Event 或同 ENV Call 触发的公共能力。 |
| Bridge | 跨 ENV Message 的载荷与连接契约。 |
| Event | 有来源、所属阶段和生效范围的触发或通知；请求 result 只属于原请求的 await 续体，不建立独立公开入口。 |
| StageBehavior | Domain 内部的阶段行为，只允许作为 Stage scope；不允许普通 Call 或 Event 绑定。 |
| Stage | 有进入、有效行为范围和离开条件的阶段，不等同于一次调用；`scope` 引用私有阶段行为，兼容 `in` 引用真实公开能力；`out` 指向后继阶段入口。可通过 `parent` 归入父 Stage 的子目录，包含关系不等同于转移。 |
| Step | 内部设计文件为其所实现 Interface 提供的内部动作；进入左栏文档伪代码，图上仅提供展开范围框与分组锚点。 |
| CallStructure | 由真实 Call 生成的调用实例树。 |
| FlowIR | parse / resolve / validate 后的唯一语义模型。 |
| sequenceModel | FlowIR 在当前 Stage/ViewState 下的时序投影。 |

## 当前语法

```text
declare environment <name>
  import bridge <Bridge> [[path]]
  domain <Domain>
    event <Bridge>.In.<Type> → <interface>()
    <interface>() [<Bridge>.out <Type>, <Bridge>.in <Type>]
      <Domain>.<interface>() → {{Type}}
      <Bridge>.out <Type>
      await <Type>
      ask Human {{Question}}.await({{Answer}})
          <Step> : <implementation-file-name>

stage <name>
  in <Domain>.<interface>()
```

Interface 体按当前 Flow 语句与内部 Step 解析。旧 `phase` / `pretest` 包装块和 `ai` / `human` 角色标题是退役语法：当它们出现在 Controlled Flow 围栏的实际解析输入中时，Parser 必须报错并产出解析诊断，不得再静默跳过。该拒绝范围仅限 Controlled Flow 的实际解析输入，不扩大为普通 Markdown、代码样例或测试元数据的全局禁词。`_docs/test` 中的 `pretest ...` 行是测试场景元数据，不属于 Controlled Flow 输入，不受此拒绝规则约束，也不应改动。测试前置条件只写在 `_docs/test`，Human 参与者通过 `declare human` 声明。

Stage 尾代码只声明入口或作用域。`behavior name()` 在 Environment 中声明私有阶段行为，其实现归内部设计的「实现 Stage Behavior」；`stage Update / scope Layout.updateWorkspace()` 引用它，不把它升级为公开 Interface。StageMap 右侧 out 由入口 Interface 体内带 `=> <Stage>` 的离开 switch 推导；不在 Project stage 里重复写 `switch/case/out`。

跨 Environment 请求使用当前 Bridge/Port 语法 `Bridge.out Type`（或其等价 `Bridge.cross({{Type}})`），接收端由 bind 与 `~>` 订阅解析。旧 `request Link.Api(Type)` 不再有专门语法分支或发射语义；若文本仍出现在接口体中，只按普通非执行 Step 处理，不会创建请求节点或消息。`Link` 声明仍用于在 cross 未显式指定目标时解析连接方向，不能据此恢复旧 API 请求语义。

Validator 的 `ALLOWED_BODY_KINDS` 仍保留 `request` 枚举，但 Parser 已无对应解析路径，现有测试也确认遗留 `request Link.Api` 文本不生成 request 节点或消息。该枚举属不可达实现细节，其清理须由 Compiler [syntax-resolution](../Compiler/syntax-resolution.md) 搜索调用点与兼容消费者后判定；本卡只记录证据，不删除源码，也不声称已清理。

`tag.out Name [=> Actor]` 已退役，不再是受支持的 controlled-flow 语法，也不生成序列说明或事件出口锚点。事件只通过 `event` / `handle` 声明和接纳；Stage 离开仍由 Interface 的 `out` 转移语义表达。遗留文本按普通非执行 Step 处理。

`export` 继续表示跨 Environment 可见的 Domain 边界，但不再是独立的传输通道。旧 `cross ExportName {{Type}}` 加 `~> ExportName.Interface(...)` 的 Export→Export 发射路线已退役；当前 cross 必须命名本 Environment 声明的 Bridge port，运行时通过 bind、port-facing Domain 与接收 Event/Interface 解析对端。旧 Export cross 会得到迁移诊断且不发射消息；迁移到 `declare bridge` / `import bridge`、`Bridge.out Type` 与接收端 `on`。

## 编译管道

```text
extract controlled-flow
  → parse declarations and bodies
  → resolve direct Call / Bridge / Event target
  → validate signatures, returns, branches and reachability
  → build CallStructure and stable callSite/step ids
  → project sequenceOps
  → emit sequenceModel
```

## 强制规则

1. `declare` 只声明；嵌套只来自 Interface 体中的 Call。
2. 未声明或歧义的 Environment、Domain、Interface、Bridge、Event、Type 必须拒绝。
3. 非空返回值不能被调用方静默丢弃；等待必须有可解析回程。
4. 每个 Stage 必须且只能有一个阶段根：`in` 引用真实公开 Interface，或 `scope` 引用声明的私有 StageBehavior；二者不能同时出现。Stage 根不意味着阶段内只有一种触发行为。它表示“进入该阶段”的阶段契约，不是本阶段会用到的功能列表。StageMap out 由 Domain Interface 中的直接 `out TargetDomain.TargetInterface()` 或真实离开 switch（`case … => Stage`）推导。确定性成功不得伪装成只有一个 case 的 switch；失败即报错且无出口。Project stage 尾代码不得重复声明去向。一个额外的外部入口若确实能独立进入流程，必须由人把它设计成另一个 Stage，不能给现有 Stage 追加 `in`。
5. 跨 ENV 只经 Bridge Message；Event 绑定接收 Interface，不伪装为直接 Call。`event Name` 只声明事件，映射写作 `event Name → interface()`；处理逻辑放在 Interface 的 `handle Domain.Event` 中，事件声明下不允许缩进处理体。
6. UI 展开、折叠、动画和布局只投影既有 IR，不创造调用或返回。
7. `$`/内部动作只进入左栏 Interface 文档伪代码；图上不挂旁注卡片，不作为新的业务节点重排时间线。
8. 检测器拒绝歧义，渲染器不替文档圆场。
9. 需要循环的业务必须由多次有身份、有返回值的 Interface Invocation 表达；Stage 的自分支连接回自己的输入口，表示下一次调用，而不是当前 Invocation 内部回跳。
10. `switch/case` 是本项目的文档与伪代码书写约定：项目文档统一用它表达条件，不使用 `if/else`。该约定不改变语法支持面——`alt` / `else` / `opt` 仍是 Parser 继续支持的通用语法，不得由本条推导出编译器机械拒绝它们，也不得据此删除其 AST/IR/序列投影或相关测试。
11. 带 `=>` 离开目标的 Domain Interface `switch` 同时供给 StageMap 出口拓扑与下栏 Control Flow 菱形；StageMap 只画目标入口名，不画 case 原因。纯本地 case 不进主流程图。
12. Domain **不得**为「接着干完自己的活」而 Call 本 Domain 另一个 Interface。本 Interface 未写清的内部步骤用 `$`（或内联说明）写在自己体内；需要对外可调用能力时，把那个 Interface 的职责写明白并作为**入口**被 Event/Stage/外 Domain 触发，而不是被同 Domain 链式 Call。跨 Environment / 跨 Domain 的真实协作才用 Call / Bridge。
13. `handle Domain.Event` 可以在所属 Interface 内直接缩进内部步骤、Bridge 消息和 await 续体，不要求为每个回调另建公开 Interface。功能需求、私有复用、异步回调或消息接收都不自动建立公开边界；仅供本 Domain 内部使用的实现必须收回所属 Interface。这个边界判断先于连续调用检测；不连续也不构成公开理由。UI 的响应式更新必须表达真实因果。Stage 仍只有一个 `in`；运行期独立入口用接口体中的 `handle Domain.Event -> interface()` 表达。`handle` 描述该 Stage 作用域内的事件回调，不是当场调用，也不因书写顺序构成连续调用。一次回调完成后仍留在本 Stage；只有真实关闭等离开事件才使用 `out`。项目请求、快照接纳、宿主投影、问答和批注不得被伪装成一次顺序命令链。`mount Domain.interface as coroutine` 注册持续控制器，`unmount` 表示所有者 cleanup；注册体不展开后续事件业务。
14. StageMap 按显式 Stage 包含关系逐层查看。根页与子页都沿用已有的入口、出口及同级转移；不把父子关系画成调用或转移。每个 Stage 的入口和出口都必须显式声明；Compiler 不从顶层 Call 或 Stage 顺序推导入口与线性转移。
15. 同一 Domain 的两个公开 Interface 必须拥有可独立成立的调用边界。连续关系按每一个调用点及其所属调用者判定，不得只按被调用 Interface 的前后邻接归并。若 `A()` 的所有调用点都紧邻 `B()`，且 `B()` 的所有调用点也都紧邻 `A()`，才判为永远连续；中间出现任何可执行步骤、分支或其他调用都不算连续。固定且独占调用也要求被调用 Interface 的全部调用点都归属于同一个调用者；多个不同 Interface 共享调用 `B()` 时，`B()` 不独占于其中任何一个。被调用 Interface 若另有 Event 或 Stage 入口，同样不得要求与某个调用者合并。该规则同时检查“某 Interface 的无条件体内固定调用另一个 Interface”与“第三方连续调用 A、B”两种写法。
16. 每个公开 Interface 必须至少归属于一个 Stage：作为该 Stage 的唯一 `in`，或位于该入口可达的真实 Call / Event 链中。未覆盖项由文档检测器逐条 warning；warning 用于暴露流程或公开边界尚未设计完整，绝不能通过追加 Stage `in` 或无因果调用消除。

## 文档边界

本文件只定义 controlled-flow 的可执行语法与语义。项目文件的目录、章节、Interface 实现映射和测试格式统一由 [文档格式契约](document-format.md)定义。

## ViewState

ViewState 只包含 `openStages`、`activeTabs`、`collapsedEnvs` 和全局唯一 `focus`。
它可以改变“看哪一部分”，不能修改 FlowIR 的 Domain、Call、Message 或 Type。
浏览器可按项目持久化 ViewState；重载后须相对当前 FlowIR 消毒，不得把失效身份当成语义源。


## Stage 包含关系（增量语法）

`stage Name parent ParentName` 明确声明 Sub Stage 的父 Stage；普通 `stage Name` 为顶层 Stage。每个 Stage 最多一个父级，父级必须存在，不允许重复名称、自包含或循环包含。声明顺序不影响关系。FlowIR 的 `stageParents` 保存子到父映射；Stage 的入口、出口、调用和身份保持原值。

本轮只增加 Stage 目录包含关系和逐层查看，不新增执行器、并行区域、状态激活推演或转移的自动传播。父子关系不是一条转移边。StageMap 每页显示一个父级的直接子 Stage 和这一层已有合法边；父 Stage 可以打开子图，子图通过祖先目录返回。普通 Stage 不需要虚构子 Stage。

## 重构目标与实现迁移

该设计承担：维护 Controlled Flow 语言对象、受支持语法和拒绝规则的唯一说明，供 Compiler 落实，不自己拥有解析器。

### 目标契约

用户已确认语言决策：Controlled Flow 实际解析输入中的旧 `phase` / `pretest` / `ai` / `human` 行为退役语法，Parser 必须报错并产出解析诊断；`alt` / `else` / `opt` 继续作为通用语法受 Parser 支持，`switch/case` 仅是本项目文档/伪代码书写约定。本卡只把上述决策落实为 FileRules 唯一语言规范与验收场景，不新增另一套语言语义；生产实现（解析诊断）由 Compiler [syntax-resolution](../Compiler/syntax-resolution.md)（C-06）后续落实，不新增跨域私有 parser import。ProjectionViewState 与 UI Focus 文档归属差异仍是主 Agent的跨设计协调项，由目标设计或单独卡处理，本卡不改 Compiler types、Context 契约、App Bridge/OpenAPI 或任何 wire shape，也不视其为已解决。对退役 `request` 枚举只给出证据结论，清理判定归 C-06。

### 审查基线与实现差距

Parser `parse.cjs:164-170` 仍静默跳过 `phase`/`pretest`/`ai`/`human` 行，与 FileRules 的退役拒绝规则冲突，诊断落实归 C-06；ViewState 把 UI Focus 混入 Compiler projection 类型，归属由主 Agent跨设计协调；Validator 还保留无解析路径的 `request` 枚举，清理判定归 C-06；`alt/else/opt` 已由用户确认为继续支持的通用语法，规则 10 已按项目书写约定改写。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

语言决策已由用户确认并写入本规范：旧行拒绝、`alt/else/opt` 保留支持、`switch/case` 为书写约定。本卡只定规范与验收场景；行为实现（解析诊断、相关测试自动化）由 Compiler [syntax-resolution](../Compiler/syntax-resolution.md)（C-06）随后实施。依赖已满足：ProjectDocuments、FileRules/document-format 与 Domain 总体目标均已设计/验收。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

本节是最终目标验收条件，不表示当前实现已逐项一致：文档样例、Parser 识别、validator 规则和 ViewState 类型逐项一致；已确认支持/拒绝行为有正反例。旧语法诊断需 C-06 实现后验证；ViewState/Focus 归属仍待主 Agent 跨设计协调。本卡当前文档交付不关闭这些依赖。

### 交付记录

case `a69d6475-2043-4db5-9e93-e43fd2f5505d`：本轮只修改本正式规范与 `_docs/test/_Backend-ENV.md` 场景，未改生产源码与自动化测试。主 Agent 独立实际运行 `npm --prefix "Backend ENV" test` 200/200、Backend typecheck 与 `git diff --check` 均通过；这些命令只证明现有代码未被本轮文档修改破坏，不验证新 parser 诊断。文档校验真实状态仍为 `ok=false`，14 条错误全部为合法 pending-source 缺文件、0 其他错误、7 warnings。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
