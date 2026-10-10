# Current Problem Audit

2026-10-10：按用户要求撤回层级改造，恢复以下计划前问题状态。本轮 v2 的关闭结论不再适用于当前代码；原有 OPEN 项保持 OPEN。

## 当前开放问题 · 2026-10-09

前轮整理结构、文档、配置与必要类型；本轮根据用户要求修正生命周期 Control Flow。以下问题已确认存在；各条保留当前状态，不因文档、源码认领或全量测试通过而关闭，也未获得 ACCEPTED_RISK。运行期统一归入 Update，不新增 Runtime Stage。

### STRUCT-01 · flowElementId 服务端存在性验证缺失

- Status: OPEN
- Owner: Backend AnnotationStore / Compiler，McpServer 为写入边界。
- Expected: `annotate_workspace` 拒绝目标 Stage 中不存在的 Control Flow 元素；整组失败时保留上一集合。
- Actual / Evidence: `Backend ENV/src/AnnotationStore/targetValidation.ts` 只要求同时指定 Stage，没有编译元素索引；`Backend ENV/test/annotation/targetValidation.test.mjs` 在没有索引的 fixture 中仍断言 `msg-1` 通过。
- Repair: 先与 STRUCT-02 统一身份契约，再由编译产物建立 Stage 到合法元素 ID 的索引，写入时验证归属。本轮不修改验证器。
- Recheck: 真实消息、决策与激活目标通过；不存在 ID、跨 Stage ID 拒绝；失败不替换旧集合。

### STRUCT-02 · 图元素身份仍按 UI 序号生成

- Status: OPEN
- Owner: Compiler 投影 / UI Diagram；Annotation 为消费方。
- Expected: 语义身份由编译层产出，UI 与服务端消费同一身份；视图变化不重新定义目标。
- Actual / Evidence: `UI ENV/src/Diagram/scene/layout/fromGraph.ts` 生成 `msg-${idx}`、`switch-${decisions.length}`；`UI ENV/src/Diagram/scene/litTimeline.ts` 用 `litIndex` 生成激活 ID。前置插入可能改变原目标编号，跨版本稳定性尚未验证。
- Repair: 设计 Invocation/步骤来源到元素身份的映射，覆盖消息、决策、激活及不同投影视图，与 STRUCT-01 同轮处理。
- Recheck: 插入前置元素、切换 tab/Stage、折叠和重载后，既有批注仍指向相同语义目标；合法 ID 与实际 SVG 标识一致。

### STRUCT-03 · 连续 Interface 门禁误判共享被调用接口

- Status: OPEN
- Owner: Backend Compiler。
- Expected: 固定且独占调用才要求合并；多个独立调用者共享一个能力不应判为独占。
- Actual / Evidence: `Backend ENV/src/Compiler/flow/internal/validatePlan.cjs` 的 uses 只保存 prev/next，不保存调用者。只读复现：同 Domain 的 `first()`、`third()` 各有独立 Event，二者各自只调用 `second()`；检测同时返回“first 固定调用且独占 second”“third 固定调用且独占 second”。
- Repair: 优先纠正独占证明，保留真正不可分接口的拒绝规则；本轮保留原实现。
- Recheck: 共享 second 的多调用者反例通过；单调用者固定独占仍拒绝；独立 Event/Stage、分支、中间步骤及跨 Domain 的既有反例不误报。

### STRUCT-04 · 连续调用检查尚无完整 CallStructure 证明

- Status: OPEN
- Owner: Backend Compiler。
- Expected: 基于 resolve 后的 Invocation / CallStructure 判断所有调用点，只有能够证明永远连续才要求合并。
- Actual / Evidence: `validatePlan.cjs` 中扫描 `declaredInterfaceBodies`，`callKey` 仅处理 call/sub；尚未对包装、Event 展开与跨层调用提供完整证明。具体漏报需要逐项构造，不把推测当已复现故障。
- Repair: 在 STRUCT-03 修复后保留 AST 快速检查，增加深层结构证明，统一合并错误。
- Recheck: 构造包装、Event、嵌套调用正反例；未能证明的关系不得强制合并。

### STRUCT-05 · Update 运行期事件链投影不完整

- Status: RESOLVED（2026-10-09，生命周期基本事件投影）
- Owner: UI Layout / Floating / Annotation，Backend Compiler / Store。
- Expected: Start 只注册；项目装载、Present 轮询/回答、Annotation 读取/揭示/方案选择在 Update 有真实事件归属，只有关闭进入 End。
- Previous evidence: 仅有文字回调说明，Update 为 runtime 二选一，14条覆盖 warning；End 是卸载时 setState 标记。
- Repair: 正式文档用 mount/handle/unmount 分离注册、独立回调和 cleanup；编译 handlerGroups 供单事件阅读；项目请求回程接纳只发射一次；补实际方案选择的服务端边界。Control 只显示当前事件的真实出口，关闭出口锚到关闭事件；StageMap 仍只有唯一入口与全部阶段转移。卸载撤销项目/答案/方案响应提交权。
- Evidence: 177项测试通过，其中生命周期编译、所有事件独立投影、回程无冲突、普通事件无End出口、关闭事件锚点、阅读状态恢复均有回归；浏览器 LIFE-01/02/03 证据见 `__AI.verification.md`。文档0 error / 8 warning，覆盖规则未改。
- Limits: 该结论针对生命周期语义与阅读投影。批注身份/服务端校验、CallStructure门禁与跨层依赖仍是独立OPEN问题；没有宣称这些能力完成。未专门注入每种卸载时的延迟网络响应做端到端竞态测试。

### STRUCT-06 · 跨 Environment 兼容依赖尚未隔离

- Status: OPEN
- Owner: Backend Compiler / UI Diagram / Layout。
- Expected: Backend 不引用浏览器 SVG 实现；UI 通过公开模型与明确投影边界消费能力。
- Actual / Evidence: `Backend ENV/src/Compiler/flow/render.ts` 引用 `@/Diagram/scene` 并使用 document/SVG；`present.ts` 组合 project/render；UI FlowDiagram 通过 Backend flow 入口消费该链，InterfaceExplanation 直接引用 Compiler 内部分组工具。源码唯一认领通过不证明依赖隔离通过。
- Repair: 后续明确共享纯模型/投影的公开边界，将浏览器渲染组合归回 UI；本轮不搬迁整条链或改变行为。
- Recheck: 导入图无 Backend → UI/DOM 渲染依赖，UI 不依赖未公开服务端内部机制；两层图、伪代码分组与批注行为保持。

### STRUCT-07 · 当前文档快照没有 stepId

- Status: OPEN
- Owner: Backend Compiler 文档投影 / AnnotationStore；UI Layout 为消费方。
- Expected: ProjectSnapshot 的 Interface 原始步骤携带编译语义 stepId，服务端与读面消费同一身份。
- Actual / Evidence: CLEAN-08 原有能力复核失败。本轮独立生产预览 GET `/api/project?name=010-my-ai-workspace` 的 `UI ENV/Layout.loadProject().steps` 没有 stepId；保留响应于 `docs/_AI-verification/2026-10-09-cleanup/backend-initial.json`。`callStructure.cjs` 会生成步骤身份，但当前文档模型未保留；实际 `targetValidation` 只在文档步骤中检查，不能验证这种缺失的细粒度目标。
- Repair: 后续将真实步骤身份贯通文档快照、写入校验与 UI；随 STRUCT-02/01 核对，不在本轮修改编译语义。
- Recheck: 真实步骤 target 可提交且跨页面揭示；不存在/其他 Interface 步骤拒绝；每个分隔符和正文步骤的 DOM 标识与快照一致。


## 后续修复顺序

STRUCT-03 → STRUCT-02/01/07 → STRUCT-04；STRUCT-06 在明确投影公开边界后单独整理。当前8条覆盖 warning有明确分类；包括首屏/按需能力以及mount/unmount覆盖检测限制，不通过伪造调用消除。

STRUCT-07 为本轮真实验收新增发现，后续与 STRUCT-02/01 一并修复。

## History

### 历史已关闭：激活控制脊缺少权威端点

旧实现只在 `stayEdges` 中保存 message id，根 interface、接收末端 interface 与 switch 末端需要
L4 按附近几何猜测，导致缺段、提前显示以及光点与 lit 不同步。

当前设计由 Diagram Domain 正式拥有：L3 生成 `ActivationAnchor`，L4 只映射稳定 id；lit 与
path spark 共用 StayEdge 和逐帧进度，awaitSpans 单独表达等待。验证见 `docs/test/_UI-ENV.md`。


### STRUCT-08 · 箭头反向与 lead 路径不连贯

- Status: RESOLVED（2026-10-09，仅已复现的几何与路径身份错误）。
- 预期：箭头始终从发送方进入接收方接口外缘；lead 根据同一顶层 Event 身份和语义端点逐条行进，不根据 Y 距离补连线。
- 原因证据：宽 mount 接口盖住调用车道；Layout 的返回接口伸过 ENV 端口，stub 90 → 99.55 向右反折；Update stay 的 pathId 为 `Update\x1f_`，消息为 `Update\x1fUpdate|Layout.ProjectSelected`。实际 DOM 交给 buildTourSteps 得到空消息 tour。
- 处理：先 fit Interface，再为相邻车道与 Environment 围界预留宽度；Backend deriveStayEdges 继承消息路径；lit DOM 保留端点 ID，lead 以 ID 接续和去重，实际接口边界为消息运动终点。
- 复查：Start 两条 mount 调用各一次，Update 请求/内部调用/回程/快照顺序与 sequenceModel 一致；实际 Chrome DOM 的箭头方向检查与 tour 重放通过。证据见 `Agent/evidence/2026-10-09-lead/`。
- 限度：尚未穷尽所有分支、折叠组合和逐帧视觉连续性；本条关闭不代表生命周期设计获得用户认可。


### STRUCT-09 · 播放顺序仍由前端重建

- Status: RESOLVED（2026-10-09，执行树与服务端投影边界）。
- Owner: Backend Compiler / UI Diagram。
- Expected: Control Flow 与 Interface 展开由服务端编译为有序执行树；前端只按节点身份映射图形，坐标不能决定下一步。
- Previous evidence: STRUCT-08 只修复几何和路径身份；pathSpark 仍存在 rootsOf / childrenOf、展开因果推断，morph 揭示仍按 Y 排序；L3 project 也仍在浏览器执行。
- Repair: Compiler 输出 executionTree，使用实际调用栈与明确分支作用域；服务端 POST 完成文档编译及 L3，忽略客户端步骤。UI 只遍历 children，删除流程接续和几何排序；缺树拒绝播放。
- Evidence: 187 项测试通过；真实服务端与浏览器普通/展开树完全相同；伪造展开步骤未进入响应，非法请求被拒绝。证据见 Agent/evidence/2026-10-09-execution-tree/。
- Limits: 尚未穷尽逐帧动画和所有产品语义；本条不关闭 STRUCT-01/02/04/06/07。STRUCT-06 中浏览器渲染组合的文件归属仍待隔离，L3 已改为服务端执行。


### STRUCT-10 · Layout 内部项目处理被声明为公开 Interface

- Status: RESOLVED（2026-10-09，Layout loadProject / acceptProject 边界）。
- Owner: UI Layout 文档与运行期状态。
- Expected: 仅供 Layout 自己调用的请求和接纳属于 updateWorkspace 的内部步骤；异步续体不自动建立公开能力。
- Previous evidence: updateWorkspace 的 ProjectSelected / ProjectReloadRequested 调用 Layout.loadProject，回程再调用 Layout.acceptProject；UI Environment 同时把这些绑定声明为独立入口，形成没有外部需求的接口节点。
- Repair: 删除两个公开声明与绑定，在 updateWorkspace 内内联事件和 await 接纳步骤；私有代码复用为 requestProjectSnapshot。调整源码唯一认领、相关测试和图形契约。
- Evidence: 188项测试、类型与构建通过；文档0 error / 8 warning；实际 BOUNDARY-01 项目加载、两事件投影及接口展开证据通过。
- Limits: 本条解决这两个具体边界；未审计全部 Domain 的公开理由，未新增完整私有边界自动证明。STRUCT-04 的完整 CallStructure 合并门禁仍 OPEN。


### STRUCT-11 · Stage / Event / Interface 语义迁移尚未覆盖全项目

- Status: OPEN（2026-10-09，项目请求首个场景已落地）。
- Owner: Project 契约 / Backend Compiler / 各 Domain。
- Expected: Stage 定义进入、有效行为和离开；内部阶段行为不自动公开。独立 trigger、notification 与原请求 result 有不同归属；公开 Interface 有明确外部使用方。
- Current evidence: Update 已使用私有 behavior + scope，项目选择/重载两个 trigger 的 result 保留在各自 await 中，CS 与执行树区分 stageScope 和公开调用。193项测试及 SCOPE-01 生产页面验证通过。
- Remaining: Start/End 与协作根仍保留旧 in；其余 Update 事件仍为 legacy。公开接口列表尚未逐项提供使用方证据，Diagram.acceptFlowProjection 等仍待审查；Build 完成契约尚未明确。不能把首个场景通过当作全项目语义正确。
- Repair: 按首个场景模型逐域迁移，先明确进入/有效事件/退出和公开使用方，再更新正式文档与编译契约；避免为消警告制造 Stage 或调用。
- Recheck: 全部阶段根与事件均有明确语义；并行事件不被当作总顺序；退出撤销等待；每个公开 Interface 有真实外部使用方；两层图消费同一编译事实。

## UI-CLICK-JITTER · RESOLVED · 2026-10-10

用户确认第一轮视口及冻结位置修复后仍有点击抖动。现已补正屏幕位移到 SVG 局部单位的换算，195 项测试通过；复查场景为不同窗口尺寸下反复选择 Domain 与 Interface。未完成完整逐帧采样，保持 OPEN，不能仅凭动画结束后的截图关闭问题。

UI-CLICK-JITTER 复查结论：连续采样确认投影等待期间的空 Scene resize 清除旧图 IO padding，造成 50.5px 横跳。修复后 Interface、Domain、再次 Interface 操作连续 70 帧无横跳，最大差 0.015625px。原截图与单次最终位置不足以证明通过，本次以连续记录替代。证据见 `__AI.verification.md` 的 CLICK-01 / CLICK-02。
