# 语义与文档校验

实现 Interface：`validatePlan() → {{ValidationResult}}`

实现文件：`Backend ENV/src/Compiler/flow/internal/**`

## 简要描述

编译完成前必须通过硬性语义检查。检测器只报告文档事实之间的矛盾，不在 renderer 或 layout 中替文档补救。

## 检查层次

分文档规则与投影规则都必须过；只保证“文件写得合法”不够，还要保证交给 UI 的 Stage 数据仍是连续控制脊。

1. **controlled-flow 文档规则**：调用、Event、返回值、分支、变量时间轴和孤立 Interface。
2. **Type 规则**：每个引用必须在所属 Environment 的 `types.md` 中闭合。
3. **Domain / 内部设计规则**：字段类型、Interface↔实现设计一一对应、源码/Skill 载体存在。
4. **源码覆盖规则**：每个非测试运行时源文件由所属 Environment 内恰好一份 Domain 主文档或内部设计认领；UI 组件须从 `UI ENV/src/app` 可达。目录覆盖不证明依赖隔离已完成。
5. **控制脊投影规则（交给 UI 前）**：对每个 Stage 实际 `compileFlow`，核对投影是否忠实于已声明结构（例如文档写了 `McpServer` 调 `validatePlan`，图上就不能丢掉该调用）。  
   **是否需要调用回程由 Domain 设计决定**（`Call() → {{Type}}` 才投影回程）；Compiler 不得用包装逻辑强行补箭头。设计规矩见 Skill `document-first-change`。

## 诊断原则

结构歧义是 error；表达方式可改善但不改变语义时才是 warning。UI 必须展示 diagnostics，不能把失败快照包装成成功项目。控制脊断裂与文档错误同级，不得只靠人工看图发现。

## 检测通过后的 UI 更新

`validatePlan()` 与 `/api/project` 共用 `compileProject`。errors 为空才发布 project-update；浏览器通过 SSE 收到当前项目名后重新装载 ProjectSnapshot。失败结果只返回调用方，不触发 UI 使用无效文档。MCP 工具参数与传输面见 `McpServer/json-rpc-surface.md`。

## 伪代码

```pseudo
validatePlan() → {{ValidationResult}}
  $ 从 {{ValidationRequest}} 取得项目名与 iterationId : validatePlan.cjs
  $ 重新读取磁盘中的 docs，不复用旧 ProjectSnapshot : validatePlan.cjs
  $ 执行与 loadProject 相同的 parse、resolve、validatePlanIR 和文档契约检测 : validatePlan.cjs
  switch errors.length : validatePlan.cjs
    case 大于 0 · 文档有错误 : validatePlan.cjs
      $ 组装 ok=false 的 {{ValidationResult}} 与 diagnostics : validatePlan.cjs
      $ return {{ValidationResult}} : validatePlan.cjs
    case 等于 0 · 文档通过 : validatePlan.cjs
      $ 组装 ok=true 的 {{ValidationResult}} 与最新 {{ProjectSnapshot}} : validatePlan.cjs
      App.out ProjectSnapshot : validatePlan.cjs
      $ return {{ValidationResult}} : validatePlan.cjs
```

## Stage 内独立事件的阅读投影

从 Stage 唯一入口接口体的直接 `handle` 节点生成 `handlerGroups`。它与 `tabGroups` 分开：前者选择本阶段要阅读的运行期事件，后者仍表达 Stage 入口；不得因此给 StageMap 增加入口或端口。身份为 Stage + Domain + Event，不使用绘图顺序。

L3 仅在提供 ViewState 时选择一个独立事件（没有有效选择默认第一项）；完整编译和覆盖校验仍保留全部事件。选中事件内部的 Bridge 入站处理不得再次被阅读过滤截断。切换事件只改变投影，不触发真实请求或改变生命周期。

回归验证：Update 两个不同事件分别只发射自己的请求，并保留各自回程；StageMap inputs 数量不变；handlerGroups 不进入图形页签几何。

显式 await 回程内已经声明同 Environment/Bridge/Type 的 handle 接收时，不再自动注入同一入站处理器。否则一次请求会同时具有 await 与常驻 on，产生冲突并重复呈现接纳。检查必须匹配接收 Environment、Bridge 和 Type，不豁免其他消息处理器。

sequenceOps 的 cross drive 只保留 await 下 Event 的回程标签，不重复执行 Event 体；接纳体由已展开的 CallStructure 操作发射一次。

## 动画路径身份契约

`deriveStayEdges` 必须继承最终投影消息的 Stage / 顶层 Event 身份。以消息作为任一端点的 stay，其 pathId 与该消息 messageMorphKeys 的因果路径一致；Interface 末段继承入站消息路径。不能对含 Event 的消息输出默认 `_` 路径，否则 UI 无法构造完整动画。UI 仅按端点 ID 与此路径连接，不负责修补编译身份。


## Control Flow 执行树

编译器在 Interface / CallStructure 展开时记录 Stage、顶层 Event 和 callSite 作用域；L3 在可见性投影后产出 `executionTree`。树的 sequence children 数组是唯一播放顺序，Interface invocation 节点保留 callSite 身份与嵌套。叶节点仅引用 message、note、switch、stay 的语义 ID，不含坐标。消息、Interface 展开、await 回程都按同一编译轨迹排序；独立 Event 保留独立路径，不自动视为并行。

stay 叶在它的 toAnchor 所属步骤前推进；Interface 末段在所属接口揭示后完成。折叠只裁剪可见步骤，不能重排剩余步骤。不存在 executionTree 时 UI 不得回退到坐标、标签或 DOM 排序生成执行顺序。

执行树的 callSite 链使用编译时实际嵌套的调用作用域，包括 Bridge 引出的对端 Invocation；不能只用各 Domain 独立声明根拼成目录。step 节点保留伪代码顺序且不制造绘图行。choice / parallel 来自显式 AST 分支作用域，选择来自投影视图，不从相同起点推断并行。


## StageScope / Event 分类编译

Environment 的 `behavior name()` 声明私有阶段行为；Project 的 `scope Domain.name()` 引用它。Compiler 保留 declaredCallables 作为全部实现索引，declaredInterfaces 仅包含公开能力，declaredBehaviors 仅包含私有阶段行为。Stage scope 与兼容 in 均由一个根投影，StageScope 是有效行为范围，不能被普通 Call 或 Event bind 使用。

trigger / notification 是阶段内独立事件；result 仅位于匹配 Bridge 与 Type 的 await 续体中。无 await、Type 不匹配和公开 Event 绑定 result 均拒绝。StageScope.handlers 只列阶段直接 handler，不把嵌套 result 列成可独立触发入口。执行树注明 stageScope，分路径表达各事件；不把文档排列当作运行期先后顺序。


CallStructure 私有根种类为 stageScope，并在 scopeRoots 中索引；执行树的范围节点携带 scopeId / behavior，不用 callSiteId / interface 冒充一次公开调用。interfaceRoots 兼容索引保留全部实现供旧读面寻址，是否公开只能读取 declaredInterfaces，不能由该兼容索引推定。
