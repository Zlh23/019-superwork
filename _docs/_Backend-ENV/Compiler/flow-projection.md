# 控制流执行投影

实现 Interface：`project() → {{FlowViewModel}}`、`projectSourceAnnotations() → {{FlowAnnotationTarget[]}}`

实现文件：`Backend ENV/src/Compiler/flow/project.ts`、`Backend ENV/src/Compiler/flow/emit.ts`、`Backend ENV/src/Compiler/flow/index.ts`、`Backend ENV/src/Compiler/flow/types.ts`、`Backend ENV/src/Compiler/flow/internal/stageTopology.cjs`、`Backend ENV/src/Compiler/flow/internal/collapse.cjs`、`Backend ENV/src/Compiler/flow/internal/deriveStayEdges.cjs`、`Backend ENV/src/Compiler/flow/internal/emit.cjs`、`Backend ENV/src/Compiler/flow/internal/emitAsyncFrames.cjs`、`Backend ENV/src/Compiler/flow/internal/emitRuntime.cjs`、`Backend ENV/src/Compiler/flow/internal/emitWalk.cjs`、`Backend ENV/src/Compiler/flow/internal/emitWires.cjs`、`Backend ENV/src/Compiler/flow/internal/envVisualOrder.cjs`、`Backend ENV/src/Compiler/flow/internal/executionTree.cjs`、`Backend ENV/src/Compiler/flow/internal/index.cjs`、`Backend ENV/src/Compiler/flow/internal/projectNoteSegments.cjs`、`Backend ENV/src/Compiler/flow/internal/sequenceModel.cjs`、`Backend ENV/src/Compiler/flow/internal/sequenceOps.cjs`、`Backend ENV/src/Compiler/flow/internal/sourceAnnotationProjection.cjs`、`Backend ENV/src/Compiler/flow/internal/stayTree.cjs`


从解析后的调用结构生成消息、等待、激活端点、执行树及可见性投影；顺序和因果属于 Compiler，不属于 UI 几何。

## 伪代码

```pseudo
project() → {{FlowViewModel}}
  $ 校验 Stage、Event、Environment 折叠与 Interface 展开选择 : project.ts
  $ 依据 FlowIR 与 CallStructure 生成 sequenceModel、stayEdges 和 executionTree : project.ts
  $ 输出逻辑流程数据；不读取屏幕尺寸或计算几何 : project.ts

projectSourceAnnotations(sequenceModel, sourceMap, records) → {{FlowAnnotationTarget[]}}
  $ 将 anchorRange 映射进唯一等长 sourceMap segment，再要求恰好一个实际发射的 message/note/switch 行完整包含该编译范围 : sourceAnnotationProjection.cjs
  $ 仅输出源码 annotationKey 与当前行 annotationId；零匹配或歧义不产生 Flow target : sourceAnnotationProjection.cjs
```

## 结构化序列产出

`SequenceModel` 是 Control Flow 的唯一流程表示。L3 必须直接写入具型别的参与者、消息、注释、决策、阶段边界和执行步骤；不能先拼接 Mermaid 文本，再用正则把文本解析回 `SequenceModel`。消息身份、调用位置、执行作用域与路径身份在创建对应结构节点时写入。测试可以为断言生成可读文本，但运行时不依赖序列图文本格式，外部响应也不提供第二份文本图。

`emitRuntime` 负责按 CallStructure 的调用与事件顺序驱动结构化写入；`sequenceModel` 只负责创建、投影与裁剪结构数据。Gateway 和 UI 的字段契约保持不变，UI 继续根据逻辑序列计算几何。Stage 非空检查只验证投影是否包含逻辑行，不检查项目特定的 Domain 路径；每个产品的关键链路由其集成测试验证。

SequenceOps 的 `drive` 在当前位置即时消费对应 AST 语义；cross 消息依序写入当前 SequenceModel。运行时不收集 deferredWires 队列：队列没有消费者，跨调用传递的仅是空值，不能作为另一条排序或补发路径保留。

SequenceOps 的 `enterSite` / `leaveSite` 是结构边界标记，不单独发射流程行；播放器在处理每个序列项时按其 `callSiteId` 更新调用作用域。PortIn 重复接纳索引只属于解析与索引阶段，运行时发射器不维护一份无消费者的副本。

CallSite 播放身份由被播放根 `siteId` 和序列项携带的 `callSiteId` 建立；不要另传未参与决策的 caller Domain 或重复 root id。

事件接纳的接口身份优先取 Event 子树显式调用的 Interface，否则取 `declaredEventBind` 声明。完整入站播放与 opaque 对端表面投影必须使用同一解析规则，避免两条投影路径对同一接纳事件得出不同接口身份。

### 序列身份与语义角色

消息、说明和决策在写入 SequenceModel 时即分配行身份；说明同时写入明确的语义角色（如 `interface`、`event-in`、`mount` 或 `plain`）。Interface 目标、入站事件名称和显示文字在对应语义节点创建时提供，后续投影不得通过解析说明正文来重新分类，也不得再次按数组遍历顺序重建同一组 ID。已退役的 `tag.out` 不生成序列角色或事件出口说明。

`deriveStayEdges()` 只消费最终 SequenceModel 中的消息 ID、说明角色和决策 ID；消息索引、接口锚点身份与执行顺序来自同一组结构化行。折叠投影保留存活行的身份和元数据；若折叠移除消息，折叠适配同步重映射消息 ID 与 await 端点。消息列表独立入口没有仓内调用方，不保留第二套兼容算法。

运行时先完整发射一次 cross / await 流程，再由 SequenceModel 折叠适配替换边界端点并裁剪内部行；不再递归扫描原 AST 补画折叠边界 cross，以免重复同一通信或截断人机 await。

离开 `switch` 的分支行为只根据已声明的 Stage 目标关系投影：目标为当前 Stage 时，出口锚在决策点；目标为其他 Stage 时，出口沿用该执行路径的后续可见锚点，若不存在则使用决策后的中性落点。Compiler 不解析分支文案、Type 名或产品 Stage 名来推断延后行为。带类型限定的 switch 表达式只按通用限定名语法缩短显示，不绑定特定 Type。

跨端 `cross.await` 后的离开 switch 取后续同级序列中深度优先遇到的第一个离开 switch；若 await 自身续体内已有离开 switch，则优先使用续体内的声明。生成 sibling continuation 时按序列逆序累积后继目标，不为每个 cross 复制并重扫剩余后缀；遍历顺序与选中的 switch 必须保持不变。

## Stage 内独立事件的阅读投影

从 Stage 唯一入口接口体的直接 `handle` 节点生成 `handlerGroups`。它与 `tabGroups` 分开：前者选择本阶段要阅读的运行期事件，后者仍表达 Stage 入口；不得因此给 StageMap 增加入口或端口。身份为 Stage + Domain + Event，不使用绘图顺序。

L3 仅在提供 ViewState 时选择一个独立事件（没有有效选择默认第一项）；完整编译和覆盖校验仍保留全部事件。选中事件内部的 Bridge 入站处理不得再次被阅读过滤截断。切换事件只改变投影，不触发真实请求或改变生命周期。

回归验证：Update 两个不同事件分别只发射自己的请求，并保留各自回程；StageMap inputs 数量不变；handlerGroups 不进入图形页签几何。

显式 await 回程内已经声明同 Environment/Bridge/Type 的 handle 接收时，不再自动注入同一入站处理器。否则一次请求会同时具有 await 与常驻 on，产生冲突并重复呈现接纳。检查必须匹配接收 Environment、Bridge 和 Type，不豁免其他消息处理器。

sequenceOps 的 cross drive 只保留 await 下 Event 的回程标签，不重复执行 Event 体；接纳体由已展开的 CallStructure 操作发射一次。

`awaitSpans` 仅记录等待方、起止消息 ID 与裁剪空白后的输入 Type；消息 Type 的显示文本由消息本身提供，不在 await span 中再次规范化。

## 动画路径身份契约

`deriveStayEdges` 必须继承最终投影消息的 Stage / 顶层 Event 身份。以消息作为任一端点的 stay，其 pathId 与该消息 messageMorphKeys 的因果路径一致；Interface 末段继承入站消息路径。不能对含 Event 的消息输出默认 `_` 路径，否则 UI 无法构造完整动画。UI 仅按端点 ID 与此路径连接，不负责修补编译身份。


## Control Flow 执行树

编译器在 Interface / CallStructure 展开时记录 Stage、顶层 Event 和 callSite 作用域；L3 在可见性投影后产出 `executionTree`。树的 sequence children 数组是唯一播放顺序，Interface invocation 节点保留 callSite 身份与嵌套。叶节点仅引用 message、note、switch、stay 的语义 ID，不含坐标。消息、Interface 展开、await 回程都按同一编译轨迹排序；独立 Event 保留独立路径，不自动视为并行。

stay 叶在它的 toAnchor 所属步骤前推进；Interface 末段在所属接口揭示后完成。折叠只裁剪可见步骤，不能重排剩余步骤。不存在 executionTree 时 UI 不得回退到坐标、标签或 DOM 排序生成执行顺序。

执行树的 callSite 链使用编译时实际嵌套的调用作用域，包括 Bridge 引出的对端 Invocation；不能只用各 Domain 独立声明根拼成目录。step 节点保留伪代码顺序且不制造绘图行。choice / parallel 来自显式 AST 分支作用域，选择来自投影视图，不从相同起点推断并行。


## StageScope / Event 分类编译

Environment 的 `behavior name()` 声明私有阶段行为；Project 的 `scope Domain.name()` 引用它。Compiler 保留 declaredCallables 作为全部实现索引，declaredInterfaces 仅包含公开能力，declaredBehaviors 仅包含私有阶段行为。Stage scope 与兼容 in 均由一个根投影，StageScope 是有效行为范围，不能被普通 Call 或 Event bind 使用。

trigger / notification 是阶段内独立事件；result 仅位于匹配 Bridge 与 Type 的 await 续体中。无 await、Type 不匹配和公开 Event 绑定 result 均拒绝。StageScope.handlers 只列阶段直接 handler，不把嵌套 result 列成可独立触发入口。执行树注明 stageScope，分路径表达各事件；不把文档排列当作运行期先后顺序。


CallStructure 私有根种类为 stageScope，并在 scopeRoots 中索引；执行树的范围节点携带 scopeId / behavior，不用 callSiteId / interface 冒充一次公开调用。interfaceRoots 兼容索引保留全部实现供旧阅读界面寻址，是否公开只能读取 declaredInterfaces，不能由该兼容索引推定。

## Stage 包含目录

解析 `stage Child parent Parent` 为原 Stage label 和独立 parent 属性，向 FlowIR 输出 stageParents；校验父级存在、名称唯一和无包含环。包含目录不参与 CallStructure 或生成新调用。

## 激活端点契约

本节是激活语义的权威契约。`deriveStayEdges` 实现 L3 语义，`buildLitTimelineSegments`
只把稳定端点投影为几何；二者冲突时视为实现错误。

### lit（细亮条）

- **含义**：控制权正在该 Domain 生命线上推进（该 Domain 是当前因果主线的执行方）。
- **形态**：与生命线同轴的细亮段；颜色 = Domain 色。
- **不是**：不是「曾经参与过消息」就整段亮；不是 Stage IO 外栏线；不是 switch case 文案的一部分。

### await bar（宽条）

- **含义**：该 Domain 已发出请求并在等待回程（`.await`）；等待期间**不用** lit 表示推进。
- **形态**：同轴宽条；覆盖从等待起点消息到回程消息的区间。
- **互斥**：同一 Domain 同一时刻 lit 与 await 互斥——await 区间内只画 await bar。

### 合法端点

可作为 lit/await 端点的可见物（按控制脊时间序）：

1. 跨 Domain 消息（call / hop / return）
2. 该 Domain 上的 `interface` 注记
3. 该 Domain 上的离开 `switch` 菱形（占时序行）

纯 `$` 步骤、Interface 展开框、Stage IO 孔**不**作为端点。

### L3 端点契约

`StayEdge` 必须携带 `fromAnchor / toAnchor`，端点类型只能是 `message`、`interface` 或
`switch`，并引用同一份 SequenceModel 中的元素 ID。当前 message / switch ID 由投影顺序编号，属单次投影内部引用，不承诺跨文档修改稳定，也不是持久批注身份。持久批注身份来自项目源码中的锚点标记及其批注记录；Compiler 将源码位置投影到当前可见元素，消息端点仍只通过这组权威 Anchor 字段表达。

- 根段只有在 L3 看见明确的 interface 时生成；缺少合法起点就不点亮。
- 收到消息但没有后续出站时，只有后方存在对应 interface 才生成末段。
- 全部分支都立即离开的 switch 可以成为末端；存在继续分支时，lit 穿过菱形接到后续出站。
- L4 找不到端点 id 时跳过该段并暴露实现错误，不得搜索“附近的 note”补救。

### lit 起止规则

按 Domain、按时间序：

| 情况 | lit 行为 |
|------|----------|
| 入口 Domain 从本 Stage 的 interface 开始工作 | 自 **interface 外包围顶边** 亮到其第一条出站消息（根段；不用框中心） |
| 收到入站后开始工作 | 自 **入站消息** 亮到下一条结束本段工作的出站（return 或续跑出站） |
| 出站后继续在本 Domain 推进（线性续跑） | 自上一条出站亮到下一条出站 |
| 进入 await | 出站消息处结束 lit；其后到回程由 await bar 覆盖 |
| await 结束且还有本 Domain 后续推进 | 自回程消息起重新点 lit |
| 只收不发（存在真实公开接收 Interface 时） | 自入站消息亮到该 Domain 上对应 **interface 外包围底边**（若无 interface 则不点 lit） |
| 离开 switch：立刻离开 | lit 在菱形处结束（不再向下续跑） |
| 离开 switch：继续 | lit 穿过菱形向下，接到后续续跑出站 |

控制脊是否压缩对端**不得**改变规则：图上出现了哪些端点，就按上表点亮。禁止按 Domain 名或「是否 opaque」特判。Human 默认不点 Domain 色 lit。

无满足规则的 lit 区间时不点亮；无 `awaitSpans` 时不画等待条。不得用布局 Y 在缺 L3 端点时猜激活。


## UI 展示字段

完成折叠投影后，为每条 note 提供 role、displayText、interfaceStepId；使用同一后端 Environment 排序函数提供 environmentOrder。保留原始 text 供现有编译消费者使用，UI 不重新解析这些展示字段。字段补齐发生在最终投影之后，避免折叠丢失。

## 展开分组交付

InterfaceExpansion 在服务端过滤合法步骤后，使用 projectNoteSegments 一次计算 segmentation（groups、separators、errors）。WorkspaceDocs 的 Interface 使用同一函数生成同形 segmentation；浏览器不能引用内部函数，也不能从伪代码重新分段。group.stepIndexes 是当前步骤数组的寻址位置，不作为持久语义身份。缺少 segmentation 的投影不得猜测分组，应显示明确诊断。

## 图形目标与连接契约

最终 SequenceModel 的 note/message/decision 带当前投影行 `id` 与可选源码批注关联；note 明确 interfaceTarget 与 interfaceLabel；message 明确 role、callSiteId 和 targetInterfaceNoteId。投影行 `id` 用于同一响应内的箭头、stay 与 executionTree 关联；可选批注关联回指源码锚点，不由投影顺序或 CallNode ID 生成。投影与执行树共同使用同一组行 ID。

执行树引用同一 SequenceModel 的消息、接口与决策身份，不重新分配图元素身份；旧版未标注的中间模型仅保留显式兼容编号。

### 展开消息归属

InterfaceExpansion.membership 明确提供 messageIds 与按 stepId 分组的 stepMessageIds。后端依据编译 executionScope 的调用路径、CallStructure 祖先关系与显式步骤回链计算；返回和子调用保留所属根。不同独立入口的消息不得因相邻或高度重叠被纳入。UI只从这些ID读取几何范围；空成员只显示接口和说明锚点，不吞并后续消息。

### 兼容AST路径回链

兼容投影仍需驱动原AST的节点时，从当前CallStructure调用实例中的原AST引用索引取得op身份；不得按显示文本或消息位置匹配。进入嵌套调用优先采用该op声明的childCallSiteId，退出后恢复父调用与父步骤。无对应op的原语保留根归属，不伪造步骤。

投影上下文对Interface声明与CallStructure作同一次保留引用关系的复制；外部Interface入口读取正式声明体，避免使用旧灌入副本丢失op身份。重复投影不得修改源FlowIR。

### 成功路径不得补造通知

离开 switch 只投影正式声明的分支与目标。分支目标和文案不能用来合成 Message、调用或通知；跨 Environment 通知必须来自已解析的 cross 及其明确接收者。压缩对端未投影的通知作为投影限制登记，不把语义注释当调用声明。

旧步骤读取适配按出现次数一对一匹配相同kind/text的CallStructure操作；已匹配操作不得重复分配。此兼容映射不是持久稳定身份，重复正文仍必须对应不同调用位置。

### 协程外框与挂载边界

后端为async-open交付asyncFrame的kind/domain/label/closeNoteId；按编译顺序在同一Domain内以嵌套栈配对，未闭合不补造结束。mountBoundary标明人类范围绘制的真实边界。UI不解析标签、不按Y寻找匹配close；端点ID映射后只计算盒子。

消息pathId由后端executionScope使用统一stayPathId生成，与执行树/激活段一致。前端不从morph字符串解码Stage/Event，也不通过该字符串重建路径；缺少路径身份的消息不进入光点播放。

Stage IO 定位 Interface 采用编译 `interfaceTarget` 的 Domain 与 Interface；入站事件锚点采用编译 `eventName`。UI 不解析 note 正文来取得身份，文案可改变而不改变连接对象。事件出口标签已退役；Stage 离开锚点来自已声明的转移语义。

决策的continuationAnchor由后端同一执行路径的后续可见消息/接口序列给出；其他Event的元素不能作为续行端点。UI映射该ID到几何，不按决策下方元素Y排序。没有后续可见元素时只绘制决策边界端点。

普通Stage出口的anchor由后端选择当前执行路径的终止可见元素；明确关闭事件使用该事件节点。转移目标Interface不是源流程终点。UI仅映射anchor身份；缺少契约不画伪造连接，输出孔仍显示。

每个实际Stage out保留源执行pathId。同目标的不同事件出口分别投影，不能合并为首个事件。普通出口从其pathId读取终止anchor；缺少显式路径时仅在当前Stage恰好只有一个终止路径时提供端点，否则保持未连接，不使用首个路径或事件入口替代完成点。决策出口同样限制源路径。

StageMap拓扑在服务端生成：页面按Stage目录关系预先投影，包含显式入口、出口及可解析转移；目标按完整Domain/Interface契约定位，不按短名称选择首个状态。Compiler 不从顶层 Call、产品 Stage 名称或 Stage 顺序合成拓扑。UI消费拓扑，只测量、排序孔位和ELK排版；缺少页面投影不能在浏览器重建。

StageMap节点、端口、出口与边的展示身份由服务端用完整元组JSON编码生成，不用替换符号的字符串拼接或边数组序号。UI仅查找交付的身份；无关Stage插入不改变已有元组的身份。同Stage同名契约的短标签区分另行校验，不宣称编码代替契约闭合。

Stage输入按Domain/Interface去重，不按短名称合并。短名称冲突时显示Domain.Interface；仍冲突时显示完整契约元组。ID始终编码Stage与完整契约，因此添加同名端口只改变必要显示文字，不改变已有端口和转移的身份。

Stage输入导航交付完整Domain/Interface及唯一对应tabId。匹配同时验证接口与Domain归属，不以显示标签回退到首个Tab；无法唯一对应时不提供tabId，仍可交付真实文档契约。

阶段标记 note 由后端提供 role=stage；它属于阶段边界，不作为普通说明绘制。UI不得用 note 正文与Stage名称相等来推断分类。既有文本适配仅在后端最终投影完成。

参与者在最终投影提供kind（human、port、export、module、unknown）。折叠端口使用collapsedStubs真实集合识别，不依赖名称中的双下划线；Human按声明识别。UI消费kind与envName，不按标签猜角色。

## 折叠投影归属

编译后的 SequenceModel 为折叠参与者显式声明 collapsed=true；UI 不再根据 Environment 名称或演员别名猜测 stub。投影交付的 tabGroups.anchorDomain 已映射到对应折叠参与者身份，客户端不再二次投影页签归属。数据语义与别名适配留在 Compiler；UI 折叠层只落实框尺寸、颜色和边界端点。

折叠投影只消费 SequenceModel，不提供旧 graph 单行解析适配。Stage 输出键只在有实际调用的流程中按需计算，不保留独立的未使用查询导出。

tabGroups 投影包含 displayFrame：事件目录继续提供导航与选择，只有可视区域参与场景范围框布局。

删除 emit 兼容产物中始终为空的 substages/activeSubstages/substageLabels；真正的 Stage 包含关系仍使用 FlowIR.stageParents 和 StageMap 页面拓扑，不影响父子状态查看。

## 逻辑查看模型边界

Backend 返回调用、消息、参与者、激活语义、展开归属、执行树、Stage 拓扑和语义身份；不返回车道坐标、端点坐标、宽高、文字位置、绘图颜色、障碍矩形或浏览器场景。UI Diagram 用这些逻辑关系计算 StageMap 与 Control Flow 的几何并绘制。几何只决定如何呈现，不能参与调用归属、控制流顺序或身份生成。

### 激活条无推断投影

激活语义只记录明确的 fromAnchor/toAnchor（兼容明确 message ID），坐标映射由 UI 完成。不得按附近 Interface、Event 文字或折叠消息距离补起点；缺少端点时不生成激活段，不得用几何顺序补控制权关系，折叠同样遵循已有 stay。

## 绘制身份边界

逻辑模型可提供明确的元素 kind、局部语义 ID、所属 Environment 与动画所需角色；同一调用的不同语义部件应有可区分身份。身份不能由标签文字、数组位置或当前折叠状态推断。UI 将语义身份绑定到浏览器生成的 SVG 元素；绘制元素和几何坐标不是新的 Backend 流程事实。

### 发射查询索引

一次 `runEmitRuntime()` 投影先从已解析的 Environment、bind、Bridge 与 tab group 声明建立局部查询索引。参与者排序、port cross 对端匹配、same_party 规则判断及事件页签选择共用这些索引，不在消息或参与者循环中反复遍历声明数组。索引只读且作用域限于本次发射；原声明顺序仍用于输出排序，候选多解诊断仍按完整候选集判定。索引不得缓存到请求之外，也不得用名称短化或首项选择消除歧义。


### 空 graph 兼容字段清理

旧 emitGraph 名称仍是内部调用入口，但产物中的 graph 已长期固定为空字符串，没有浏览器或服务端消费者。删除 emit 结果、FlowViewModel 和项目投影返回中的该字段；执行序列与调用结构仍由同一条编译链产生。公开项目读取与投影入口保持，不恢复图文本双写。


### StageMap 只投影显式流程

StageMap 的输入身份来自 Stage `in`，转移来自 `out`。缺少声明时输出空拓扑；不从标签、顶层 Call、顺序或产品 Stage 名称补造入口与边。

每个 Stage 输入根的语义类型由其 `StageInput.kind` 决定。Backend `StageMapTopology` 必须提供 `inputKinds: Record<inputPortId, "scope" | "in">`，以真实声明的 Stage 输入根为定义域：每个根对应 `ids.inputs` 中的端口 ID，且恰有一个 kind；无声明根的合成空 Start 孔仍可存在于兼容 `ids.inputs`，但不进入 `inputKinds`。StageMap 生产接口不得只发送标签后让 UI 从 FlowIR blocks、测试包装器或默认值重建类型。G-02 将此字段纳入 Alpha 1.0.002 OpenAPI 与真实投影 DTO；UI 按端口 ID 读取，不推断。

### ControlPortOrder 输入身份增量（Alpha 1.0.002）

StageMapTopology 增加 `stageInContracts: Record<stage, Array<{eventLabel, domain, interface}>>`，每阶段真实输入与 `stageIns` 一一对应；合成空 Start 孔不产生记录。该映射使 UI 可以用请求中的 `{domain, interface}` 唯一解析 canonical `eventLabel`，不解析端口 ID、不匹配显示文本，也不依显示顺序猜测。该项是本设计的后续增量，G-02 同步 OpenAPI/UI DTO。

重复消息的 morph 身份使用编译调用路径、具体步骤、分支归属和实际 Domain 端点区分；不以事件内消息序号区分。它与 SequenceModel 的行 ID 是不同契约。Environment 折叠只替换绘制端点，不能把多个 Domain 端点压成相同的 morph 身份键。

### 源码批注的 Flow 目标投影

`projectSourceAnnotations(sequenceModel, sourceMap, records) → FlowAnnotationTarget[]` 是 Compiler 的独立投影操作，由 Workspace 调用；Compiler 不读文件、不解析批注 YAML、不调用 ProjectDocuments。ProjectDocuments 拥有 `SourceAnnotationInput[]` 的原始 sourceFile/anchorRange 与 `CompiledSourceSegment[]` 权威形状，Parser 提供相对于 `compileFlow()` 原始 UTF-8 输入的语义 `sourceRange`。Compiler 只用这些字节范围将一个源码 key 关联到当前逻辑投影元素。

投影消费当前投影后的 SequenceModel、其私有 range sidecar、sourceMap segment 与批注记录。先要求 anchorRange 完整落在唯一 sourceMap segment 内，再按等长线性平移为编译输入字节范围；只有当该范围被恰一个「直接来源且实际发射」的 message/note/switch 行的 sourceRange 完整包含时才返回 `{annotationKey, elementRef}`，`elementRef` 取该行现有的 `annotationId` 引用。零个或多个匹配都不产出 Flow target；未进入编译输入的文档正文同样不产出，Workspace 仍为每条有效批注保留由原始 sourceFile/anchorRange 形成的 document target。`annotationKey` 始终来自源码，`elementRef` 只用于当前快照显示和跳转，重编译后可变，绝不作为持久身份或写回依据。禁止 fuzzy text search、按显示顺序猜测、复用同内容兄弟节点身份或用 UI 的 CallNode/DOM ID 代替源码范围。

sourceRange 通过发射链以私有 sidecar 传递：内部发射行用可枚举 Symbol 键属性携带来源范围，折叠行的展开复制必须保留该 Symbol，JSON 序列化必须忽略它。该 sidecar 只对 Compiler 内部可见，公开 SequenceModel 行不得出现 `sourceRange` 属性，也不新增公开 FlowViewModel 字段。

C-06 负责给解析语义节点提供精确 UTF-8 sourceRange；C-04 负责把范围通过 sourceMap 转换为当前 Flow target。两者都不得把这些临时范围/elementRef 升格为批注身份或外部 wire 字段。本增量不含 Workspace 接线，接线留给其所属设计。

## IO 曲线与孔绑定

StageRailCurve 显式携带 socketId，指向同一 rail 的真实输入或输出孔；UI 不从 curve ID 前缀反解孔身份。该字段只补充绘制绑定，不改变端点、路由或执行顺序。

## 重构目标与实现迁移

该设计承担：从 FlowIR/CallStructure 构造 Control Flow、StageMap topology、执行树/语义行等权威逻辑投影，不生成浏览器几何。

### 目标契约

在本单元内定义 Stage topology 的权威 producer DTO，新增 `inputKinds: Record<inputPortId, "scope" | "in">`，仅对真实声明的 Stage 输入根与其 `ids.inputs` 端口 ID 一一对应；无根的合成空 Start 孔不制造 kind。与 Stage/transition/input/output/navigation 一并由 Backend 生产，不得由 UI 猜测或通过测试 wrapper 注入。同步实际仍存在的 graph 占位字段契约，删除字段必须经过所有消费者核查。

### 审查基线与实现差距

文档声明空 `graph` 字段已移除，但 `collapse.cjs:88-97,149-158` 及兼容 `index.cjs:18-28` 仍返回 `graph: ""`；Stage topology 的输入类型在 Backend `stageTopology.cjs:109-117` 中没有为 root kind 生成可供 UI 生产链消费的语义字段，构成 UI `stage-map.md` 阻塞发现的提供方。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

StageMap 的 `scope/in` 行为按已确认 Domain 目标保留。主 Agent已决定将 `inputKinds` producer 字段纳入 Alpha 1.0.002；C-04 交付 Backend producer/type/direct tests，不修改 OpenAPI、Gateway 或 UI。随后 G-02 更新 wire schema/serialization，UI Diagram 按 register 中的 U 卡消费。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

Backend 真实生产 topology 能表达根类型；本设计输出与 Compiler types 一致；OpenAPI/wire 映射由 [app-bridge](../Gateway/app-bridge.md)、Workspace 接纳由 [project-workflows](../Workspace/project-workflows.md)、全链验收由主 Agent完成；graph 现状文档不再谎报已删。运行 `stageTopology`/projection tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

### C-04 交付记录（2026-10-14）

- 实现：`Backend ENV/src/Compiler/flow/internal/stageTopology.cjs` 在 `inputContracts()` 保留解析 `StageInput.kind`，`buildTopology()` 按 `ids.inputs` 生成的端口 ID 输出 `inputKinds`；仅真实声明根有条目，合成空 Start 孔不伪造 kind。
- 类型：`Backend ENV/src/Compiler/flow/types.ts` 的 `StageMapTopology` 新增 `inputKinds: Record<string,"scope" | "in">`。
- 直接测试：`Backend ENV/test/lib/flow/internal/stageTopology.test.mjs` 使用真实 `parseFlow` → `buildStageTopologyPages()` 生产路径，覆盖 `in`/`scope` 根、key 与端口 ID 一一对应及合成空 Start 边界；未注入 UI FlowIR blocks。
- Cursor 实际运行命令：一次只读诊断脚本确认 producer 输出；未运行测试或 typecheck。
- 主 Agent独立验证：`node --test "Backend ENV/test/lib/flow/internal/stageTopology.test.mjs"` 4/4、Backend typecheck、`git diff --check` 均退出码 0。Backend 全量测试 274 项，259 pass、15 fail；这 15 项与 C-04 前的 Backend 全量结果失败名称完全相同，新增 4 项均通过，未引入新的全量失败。全量仍不标通过；跨设计失败见 `_docs/__Progress.md` 与 ProjectDocuments 交付记录。

### C-04 源码批注 Flow 投影增量交付记录（2026-10-15）

- 实现：`Backend ENV/src/Compiler/flow/internal/sourceAnnotationProjection.cjs` 新增 `projectSourceAnnotations(sequenceModel, sourceMap, records)`，按「anchorRange 完整落在唯一等长 segment 内 → 等长线性平移到编译字节坐标 → 恰一个直接来源且实际发射的 message/note/switch 行 sidecar 完整包含」产出 `{annotationKey, elementRef=行现有 annotationId}`；零或多匹配不产出。
- 私有 sidecar：`Backend ENV/src/Compiler/flow/internal/sequenceModel.cjs` 用 `Symbol.for` 键属性携带发射期 sourceRange，折叠展开复制保留该 Symbol，JSON 序列化忽略；公开行不出现 `sourceRange` 属性，不新增公开 FlowViewModel 字段。`emitRuntime.cjs` 经发射链把 Parser 的 sourceRange 落到 message/note/switch 行。
- 类型/导出：`Backend ENV/src/Compiler/flow/types.ts` 定义 `FlowAnnotationTarget`；`Backend ENV/src/Compiler/flow/index.ts` 经内部实现暴露 `projectSourceAnnotations`。
- 直接测试：`Backend ENV/test/lib/flow/sourceAnnotationProjection.test.mjs` 覆盖唯一映射（message/note/switch）、零匹配/仅文档、一个来源节点发射多行的歧义、Unicode UTF-8 字节偏移、重编译后 annotationKey 稳定而 elementRef 可变、折叠保留 Symbol 且 JSON 不泄漏；含真实 `parseFlow` → `emitGraph` 生产路径。
- Cursor 实际运行命令：窄范围诊断脚本逐一复现各测试场景（唯一映射、零匹配、歧义、Unicode、折叠保留、生产路径映射与 elementRef 可变），均符合预期；未运行测试/typecheck/lint/build。
- 主 Agent独立验收：`node --test test/lib/flow/sourceAnnotationProjection.test.mjs` 8/8 通过；`npm run typecheck` 退出码 0；`git diff --check` 与 staged diff check 通过。未运行 Backend 全量；最近全量仍为 314 项中 300 通过、14 失败，不宣称全量通过。

### C-04 StageInContracts 增量交付记录（2026-10-15）

- 实现：`Backend ENV/src/Compiler/flow/internal/stageTopology.cjs` 的 `collectStageIO()` 保留 `inputContracts()` 结果，`buildTopology()` 按 `stages` 顺序为每阶段输出 `stageInContracts`（无声明输入为 `[]`）。
- 类型：`Backend ENV/src/Compiler/flow/types.ts` 的 `StageMapTopology` 新增 `stageInContracts: Record<string,Array<{eventLabel:string;domain:string;interface:string}>>`。
- 直接测试：`Backend ENV/test/lib/flow/internal/stageTopology.test.mjs` 新增 `stageInContracts` 一一对应与语义身份、合成空 Start 孔无记录、同短名跨 Domain 可区分三个场景，均基于真实 `parseFlow` → `buildStageTopologyPages()` 生产路径。
- Cursor 实际运行命令：无；未运行测试、typecheck、lint、build。
- 主 Agent独立验收：`cd "Backend ENV" && node --test test/lib/flow/internal/stageTopology.test.mjs` 6/6；`cd "Backend ENV" && npm run typecheck` 退出码 0；`git diff --check` 退出码 0。未运行 Backend 全量或文档 validator，不声称通过。
