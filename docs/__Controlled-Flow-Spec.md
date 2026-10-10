# Controlled-Flow Spec · Workspace 使用子集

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
| Stage | 有进入、有效行为范围和离开条件的阶段，不等同于一次调用；`scope` 引用私有阶段行为，兼容 `in` 引用真实公开能力；`out` 指向后继阶段入口。可归入某一 **流程层**（StageMap 顶层标签下的独立 Stage 森林）。 |
| FlowLayer | StageMap 顶层标签对应的一层 Stage 森林；层间无 Stage 转移边；ViewState 选择当前层。 |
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

Stage 尾代码只声明入口或作用域。`behavior name()` 在 Environment 中声明私有阶段行为，其实现归内部设计的「实现 Stage Behavior」；`stage Update / scope Layout.updateWorkspace()` 引用它，不把它升级为公开 Interface。StageMap 右侧 out 由入口 Interface 体内带 `=> <Stage>` 的离开 switch 推导；不在 Project stage 里重复写 `switch/case/out`。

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
5. 跨 ENV 只经 Bridge Message；Event 绑定接收 Interface，不伪装为直接 Call。
6. UI 展开、折叠、动画和布局只投影既有 IR，不创造调用或返回。
7. `$`/内部动作只进入左栏 Interface 文档伪代码；图上不挂旁注卡片，不作为新的业务节点重排时间线。
8. 检测器拒绝歧义，渲染器不替文档圆场。
9. 需要循环的业务必须由多次有身份、有返回值的 Interface Invocation 表达；Stage 的自分支连接回自己的输入口，表示下一次调用，而不是当前 Invocation 内部回跳。
10. 当前项目伪代码统一使用 `switch/case`，不使用 `if/else`、`alt/else` 或 `opt` 表达条件。
11. 带 `=>` 离开目标的 Domain Interface `switch` 同时供给 StageMap 出口拓扑与下栏 Control Flow 菱形；StageMap 只画目标入口名，不画 case 原因。纯本地 case 不进主流程图。
12. Domain **不得**为「接着干完自己的活」而 Call 本 Domain 另一个 Interface。本 Interface 未写清的内部步骤用 `$`（或内联说明）写在自己体内；需要对外可调用能力时，把那个 Interface 的职责写明白并作为**入口**被 Event/Stage/外 Domain 触发，而不是被同 Domain 链式 Call。跨 Environment / 跨 Domain 的真实协作才用 Call / Bridge。
13. `handle Domain.Event` 可以在所属 Interface 内直接缩进内部步骤、Bridge 消息和 await 续体，不要求为每个回调另建公开 Interface。功能需求、私有复用、异步回调或消息接收都不自动建立公开边界；仅供本 Domain 内部使用的实现必须收回所属 Interface。这个边界判断先于连续调用检测；不连续也不构成公开理由。UI 的响应式更新必须表达真实因果。Stage 仍只有一个 `in`；运行期独立入口用接口体中的 `handle Domain.Event -> interface()` 表达。`handle` 描述该 Stage 作用域内的事件回调，不是当场调用，也不因书写顺序构成连续调用。一次回调完成后仍留在本 Stage；只有真实关闭等离开事件才使用 `out`。项目请求、快照接纳、宿主投影、问答和批注不得被伪装成一次顺序命令链。`mount Domain.interface as coroutine` 注册持续控制器，`unmount` 表示所有者 cleanup；注册体不展开后续事件业务。
14. StageMap 可有多个 **流程层**（顶层标签）。每层是独立 Stage 森林；禁止跨层 Stage out。协作层（Plan/Build）与生命层（Start/Update/End）各自管各自的转移；「须先启动项目才能协作」是产品叙述，不是跨层边。
15. 同一 Domain 的两个公开 Interface 必须拥有可独立成立的调用边界。若在全部已声明调用点中 `A()` 每次都紧邻 `B()`、`B()` 也从不脱离 `A()` 出现，则编译失败并要求合并；中间出现任何可执行步骤、分支或其他调用都不算连续。该规则同时检查“某 Interface 的无条件体内固定调用另一个 Interface”与“第三方连续调用 A、B”两种写法。只要任一 Interface 另有 Event、Stage 或非配对调用入口，就不是“永远连续”，不得误报。
15. Environment 文件只声明 Domain、Event 与公开 Interface 签名，不写 Interface 体。Interface 体只存在于认领该 Interface 的内部设计文件 `## 伪代码` 中；每个代码块以 Interface 签名开头。
16. 每个公开 Interface 必须至少归属于一个 Stage：作为该 Stage 的唯一 `in`，或位于该入口可达的真实 Call / Event 链中。未覆盖项由文档检测器逐条 warning；warning 用于暴露流程或公开边界尚未设计完整，绝不能通过追加 Stage `in` 或无因果调用消除。
17. 内部设计伪代码中的每一条体语句（`$`、Call、Message、`switch/case`、`return` 等）必须以 ` : <文件名>` 标明最终实现文件。只写 basename，不写目录；文件名必须来自该内部设计认领的源码，编译时元数据与可执行语句分离。

## 文档边界

本文件只定义 controlled-flow 的可执行语法与语义。项目文件的目录、章节、Interface 实现映射和测试格式统一由 Backend Compiler 的[项目文档契约](./_Backend-ENV/Compiler/documentation-contract.md)定义。

## ViewState

ViewState 只包含 `openStages`、`activeTabs`、`activeFlowLayer`、`collapsedEnvs` 和全局唯一 `focus`。
它可以改变“看哪一部分”，不能修改 FlowIR 的 Domain、Call、Message 或 Type。
浏览器可按项目持久化 ViewState；重载后须相对当前 FlowIR 消毒，不得把失效身份当成语义源。


## 第一条落地场景：Update 项目请求

- `handle trigger Layout.ProjectSelected` 和 `handle trigger Layout.ProjectReloadRequested` 是独立外部触发；不能按定义顺序串行执行。
- `handle result Layout.App.In.ProjectSnapshot` 只允许位于相同 Type 的 await 续体中；这是原请求的返回，不绑定公开接纳接口，也不加入 Stage 触发事件目录。
- `handle notification Domain.Event` 表达事实通知；公开调用仍通过原有 `handle Domain.Event -> interface()`，兼容旧语法，本轮只迁移项目事件。
- 请求运行策略为 Layout 实例共享 generation 的 latest-wins；旧响应及卸载后的响应不得提交。编译模型保留行为种类和 await 所属关系；真实响应身份由运行期 generation 负责，静态编译树不是实际执行记录。
- 编译 StageScope 保留 owner / behavior / handlers；每个 handler 是独立执行路径，不对不同触发事件规定总顺序。阶段转移由真实 out / switch 推导，仍独立于事件阅读选择。
