# Current Problem Audit

2026-10-10：按用户要求撤回层级改造，恢复以下计划前问题状态。本轮 v2 的关闭结论不再适用于当前代码；原有 OPEN 项保持 OPEN。

## 当前开放问题 · 2026-10-09

前轮整理结构、文档、配置与必要类型；本轮根据用户要求修正生命周期 Control Flow。以下问题已确认存在；各条保留当前状态，不因文档、源码认领或全量测试通过而关闭，也未获得 ACCEPTED_RISK。运行期统一归入 Update，不新增 Runtime Stage。

### STRUCT-01 · flowElementId 服务端存在性验证缺失

- Status: OPEN
- Owner: Backend DesignReview / Compiler；Gateway 是 MCP 写入边界。
- Expected: `annotate_workspace` 拒绝目标 Stage 中不存在的 Control Flow 元素；整组失败时保留上一集合。
- Actual / Evidence: `Backend ENV/src/DesignReview/targetValidation.ts` 只要求同时指定 Stage，没有编译元素索引；`Backend ENV/test/annotation/targetValidation.test.mjs` 在没有索引的 fixture 中仍断言 `msg-1` 通过。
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

- Status: RESOLVED（2026-10-12，共享调用者误判）。更广的 CallStructure 完整证明仍由 STRUCT-04 跟踪。
- Owner: Backend Compiler。
- Expected: 固定且独占调用才要求合并；多个独立调用者共享一个能力不应判为独占。
- Actual / Evidence: 原实现只保存每个被调接口的前后邻接，丢失调用者。三条独立 Event 路径分别由 `first()`、`third()`、`fourth()` 调用 `second()` 时，会错误产生三条“固定且独占”错误。
- Repair: `validatePlan.cjs` 逐个记录 AST 调用点及所属 `Domain.Interface`；只有目标的全部调用点都由当前 Interface 发起且处于固定位置时，才判为独占。连续相邻调用规则与入口绑定检查保持不变。
- Recheck: `Backend ENV/test/lib/flow/validatePlan.test.mjs` 的三调用者共享反例通过；单调用者固定独占仍拒绝；既有连续调用、独立 Event 入口反例通过。Backend 167 项测试、严格类型检查通过；文档 0 error / 7 条 Stage coverage warning。

### STRUCT-04 · 连续调用检查尚无完整 CallStructure 证明

- Status: OPEN
- Owner: Backend Compiler。
- Expected: 基于 resolve 后的 Invocation / CallStructure 判断所有调用点，只有能够证明永远连续才要求合并。
- Actual / Evidence: `validatePlan.cjs` 中扫描 `declaredInterfaceBodies`，`callKey` 仅处理 call/sub；尚未对包装、Event 展开与跨层调用提供完整证明。具体漏报需要逐项构造，不把推测当已复现故障。
- Repair: 在 STRUCT-03 修复后保留 AST 快速检查，增加深层结构证明，统一合并错误。
- Recheck: 构造包装、Event、嵌套调用正反例；未能证明的关系不得强制合并。

### STRUCT-05 · Update 运行期事件链投影不完整

- Status: RESOLVED（2026-10-09，生命周期基本事件投影）
- Owner: UI Layout / Present / Review，Backend Compiler / Store。
- Expected: Start 只注册；项目装载、Present 轮询/回答、Annotation 读取/揭示/方案选择在 Update 有真实事件归属，只有关闭进入 End。
- Previous evidence: 仅有文字回调说明，Update 为 runtime 二选一，14条覆盖 warning；End 是卸载时 setState 标记。
- Repair: 正式文档用 mount/handle/unmount 分离注册、独立回调和 cleanup；编译 handlerGroups 供单事件阅读；项目请求回程接纳只发射一次；补实际方案选择的服务端边界。Control 只显示当前事件的真实出口，关闭出口锚到关闭事件；StageMap 仍只有唯一入口与全部阶段转移。卸载撤销项目/答案/方案响应提交权。
- Evidence: 177项测试通过，其中生命周期编译、所有事件独立投影、回程无冲突、普通事件无End出口、关闭事件锚点、阅读状态恢复均有回归；浏览器证据保存在 [_AI-verification/2026-10-09-lifecycle](./_AI-verification/2026-10-09-lifecycle/)。文档0 error / 8 warning，覆盖规则未改。
- Limits: 该结论针对生命周期语义与阅读投影。批注身份/服务端校验、CallStructure门禁与跨层依赖仍是独立OPEN问题；没有宣称这些能力完成。未专门注入每种卸载时的延迟网络响应做端到端竞态测试。

### STRUCT-06 · 跨 Environment 兼容依赖隔离

- Status: RESOLVED（2026-10-12，旧编译器绘图实现已移除）。
- Expected: Backend 不引用浏览器 SVG 实现；UI 通过自己的 Bridge 类型消费 Backend 的逻辑模型。
- Evidence: 旧 `Compiler/flow/render.ts` 与 `present.ts` 已不存在；Backend 源码没有 UI Diagram、DOM 或 SVG 导入；UI 的接口步骤分组消费 Backend Bridge DTO，不导入 Backend 运行时代码。独立依赖与 HTTP 进程边界由 Environment 测试覆盖。
- Limits: 此结论只关闭此前记录的跨 Environment 源码依赖问题，不代表几何实现已完成整体简化；剩余性能与布局问题仍按各自审计项跟踪。

### STRUCT-07 · 当前文档快照没有 stepId

- Status: OPEN
- Owner: Backend Compiler 文档投影 / DesignReview；UI Documents 为消费方。
- Expected: ProjectSnapshot 的 Interface 原始步骤携带编译语义 stepId，服务端与阅读界面消费同一身份。
- Actual / Evidence: CLEAN-08 原有能力复核失败。本轮独立生产预览 GET `/api/project?name=010-my-ai-workspace` 的 `UI ENV/Layout.loadProject().steps` 没有 stepId；保留响应于 `_docs/_AI-verification/2026-10-09-cleanup/backend-initial.json`。`callStructure.cjs` 会生成步骤身份，但当前文档模型未保留；实际 `targetValidation` 只在文档步骤中检查，不能验证这种缺失的细粒度目标。
- Repair: 后续将真实步骤身份贯通文档快照、写入校验与 UI；随 STRUCT-02/01 核对，不在本轮修改编译语义。
- Recheck: 真实步骤 target 可提交且跨页面揭示；不存在/其他 Interface 步骤拒绝；每个分隔符和正文步骤的 DOM 标识与快照一致。


## 后续修复顺序

STRUCT-03 的共享调用者误判已关闭；后续顺序为 STRUCT-02/01/07 → STRUCT-04。STRUCT-06 已关闭。当前 7 条覆盖 warning 分类为：项目列表读取与 HTTP 入口 2 条、Gateway 批注外部请求入口 3 条、UI 目录事件 1 条、Review 用户操作事件 1 条；均为按需或事件驱动能力，不通过伪造调用消除。

STRUCT-07 为本轮真实验收新增发现，后续与 STRUCT-02/01 一并修复。

## History

### 历史已关闭：激活控制脊缺少权威端点

旧实现只在 `stayEdges` 中保存 message id，根 interface、接收末端 interface 与 switch 末端需要
L4 按附近几何猜测，导致缺段、提前显示以及光点与 lit 不同步。

当前设计由 Diagram Domain 正式拥有：L3 生成 `ActivationAnchor`，L4 只映射稳定 id；lit 与
path spark 共用 StayEdge 和逐帧进度，awaitSpans 单独表达等待。验证见 `_docs/test/_UI-ENV.md`。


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

UI-CLICK-JITTER 复查结论：连续采样确认投影等待期间的空 Scene resize 清除旧图 IO padding，造成 50.5px 横跳。修复后 Interface、Domain、再次 Interface 操作连续 70 帧无横跳，最大差 0.015625px。原截图与单次最终位置不足以证明通过，本次以连续记录替代。证据保存在 [_AI-verification/2026-10-10-click-recording](./_AI-verification/2026-10-10-click-recording/)。

## Stage 覆盖 warning 分类（2026-10-12，Backend Domain 收敛后）

当前 7 条 warning；不修改覆盖规则，不制造调用。

- **Workspace.listProjects()**：首屏 ServerRender / GET /api/projects 的按需目录能力，不属于浏览器 Start 同步调用。
- **Gateway.serveProjects()**：项目目录 HTTP 适配能力，按 UI 请求触发，不属于固定生命周期调用。
- **Context.showCatalog()**：首屏 props 的目录呈现能力，责任 Context；没有人为添加生命周期调用。
- **Gateway.serveAnnotations() / serveClearAnnotations() / serveAnnotationSelections()**：外部 Agent 按需提交、清理与读取选择，不是固定 Plan 步骤。
- **Review.runAnnotations()**：真实 Start mount / End unmount；检测器只统计 Call，属于覆盖检测限制，不改成同步调用。

## UI-PRESENT-COMPAT · RESOLVED · 2026-10-12

用户已确认 Review 取代 Present。Backend 的 PresentStore 会话、`/api/present`、MCP `present` 工具与对应 Bridge 类型已整体移除；未知旧调用现在按普通 404 / 未知工具错误处理。当前人机评审入口统一由 Review 通知与批注承担。

## UI-PROJECTION-LEGACY · OPEN

- Owner: Backend Compiler / Project 流程契约。
- Expected: 图面只显示文档声明的接收者与接口；不因特定 Plan 成功分支补造公开边界。
- Current evidence: Context 拆分验收中，Plan 图仍出现 Layout.acceptProject；`emitRuntime.cjs` 的 emitLeavingSwitchPassPath 在没有 App.In.ProjectSnapshot 公开绑定时硬编码 Layout 与 acceptProject。本轮没有修改该编译器代码；这是此前遗留的投影补语义，与真实 Context 快照接纳不一致。
- Impact: Plan 成功路径的 UI 接收边界不可信；不能以本轮导航与类型检查通过宣称全项目流程语义已正确。
- Repair: 先明确通知和请求续体的真实契约，再删除固定名称推断，依文档解析接收者；不得仅把硬编码 Layout 改成 Context 或虚构 acceptProject。
- Recheck: Plan / 普通请求项目在无公开接纳接口时不出现伪造接口；缺少明确接收契约时给出诊断。当前截图见 CONTEXT-02 的 plan.png。

## DIAGRAM-SIMPLIFY · OPEN · 2026-10-11

Diagram 已归并为 Control Flow / StageMap / Overlay，移除旧文本解析、UI 元素分类与重复 Environment 排序。2026-10-11 后续已解决浏览器分组：WorkspaceDocs 与展开投影由后端交付相同 segmentation，浏览器不再引用内部算法；Start 缺失 mount/出口导致分组不同也已修复。仍有进一步简化空间：元素几何 ID 部分仍使用序号（原身份问题继续 OPEN）。统一展开分组已交付；剩余预期为后端提供稳定元素与组身份，UI 只处理绘制与宿主几何。2026-10-11 服务端 scene 已交付，两种图不再在浏览器布局，UI 减少 3690 行，前后端实际净删除 150 行；稳定 ID 与进一步绘制简化仍未完成。复查场景：多次调用同一接口、展开/折叠、无关步骤插入、左栏分组与图上锚点一致。没有把这轮边界收口标为全部布局与语义债务解决，也没有声称一万行已大幅减少。

2026-10-11 展开归属复查：后端已交付显式消息清单，UI不再按消息相邻/高度推断范围。实际Plan旧路径仍仅有根executionScope，message.callSiteId为空，因此Mcp.cross的stepMessageIds为空；完整根消息归属存在。这是旧投影步骤回链未闭合的证据，与UI-PROJECTION-LEGACY及身份问题继续OPEN。复查需验证Plan跨Environment调用、返回与每个具体调用步骤的回链，不以Start展开通过替代。

2026-10-11 后续：Plan请求/返回具体op回链已修复，并验证重复投影不修改源IR。先前stepMessageIds为空的复现不再成立；UI-PROJECTION-LEGACY仍因emitLeavingSwitchPassPath硬编码Layout/acceptProject而OPEN。稳定身份与未声明成功路径不由本次回链修复解决。

2026-10-11 UI-PROJECTION-LEGACY 更新：硬编码emitLeavingSwitchPassPath已删除，真实Plan没有Layout.acceptProject；重复正文适配复用op身份导致展开失败已修复。此问题的假调用部分已解决，但压缩对端跳过正式通知drive，快照通知完整投影仍OPEN。后续必须依据真实事件接收归属交付通知，不从成功标签反推调用。旧截图/上方历史证据保留，仅描述当时版本。

## CONTEXT-STAGE-DIRECTORY · RESOLVED · 2026-10-11

Owner: UI Review / Context。先前点击Stages仍显示子图，直接归因于Focus恢复的判断不成立。重新检查按钮中心命中元素为浮动警告栏的li；切至空错误页后，根目录正常显示Start/Update/End，Control仍是Plan。通知栏现提供显式收起/展开按钮，分类计数与拖动保留；收起后点击Stages已实际验证。Context同步依赖收敛为activeStage、父级值与项目名，避免同值快照对象更新触发目录同步，这是防护修改，不能据此声称原复现证明了快照问题。证据：context-directory/collapsed-root.png；全量235测试、类型与构建通过。持久Focus恢复与批注全路径验收不属于本条结论。

2026-10-11 UI-PROJECTION-LEGACY 事实校正：实际mcpValidateTool在ok时publishProjectUpdate(project)，SSE只携带项目名；Context再requestProjectSnapshot。Compiler不直接App.out ProjectSnapshot，旧正式叙述已移除。通知与重新请求尚未形成跨事件的完整投影，保持OPEN；不能依据旧叙述补造接纳Interface或UI同步完成确认。

## STAGEMAP-PROJECTION · PARTIAL · 2026-10-11

Owner: Backend Compiler / UI Diagram。当前stageMapModel.collectStageIO在没有inputs时从block.children顶层call补入口，并通过缩短的Interface名称配对端口；这仍是UI拓扑适配。预期后端明确交付Stage端口及转移的目标身份，UI只计算ELK位置与绘制，旧语法适配也在后端完成。复查：任意Stage名、跨Domain同名Interface、没有入口的Pending、父目录/子目录及跨边界转移，不因折叠或名称格式改变语义。

2026-10-11 StageMap后续：入口/出口与转移页面已迁入Backend stageTopology，UI删除旧Call与线性补入口逻辑；目标按完整Domain/Interface，跨Domain同名回归通过。实际根/子目录及父框正常。仍有短显示标签构成孔ID和同Stage多同名端口的身份问题，不能将全部StageMap身份闭合标为完成。

2026-10-11 STAGEMAP-PROJECTION 更新：同Stage不同Domain同名入口已按完整契约分别保留；短名冲突只改变显示标签，ID及边身份稳定。仍需验证多入口源码揭示/Tab导航是否使用完整契约，不能按显示标签回退到首个Tab。

2026-10-11 STAGEMAP-PROJECTION 导航更新：端口完整契约和唯一Tab映射由后端交付，UI标签/首Tab导航兜底删除；Context按目标Domain/Interface定位。多入口模型与真实Start右键设计揭示通过。跨项目完整导航、端口批注服务端索引仍需验收，本条不以此标全部完成。

## 已复查 · StageMap Build 切换验收误判（2026-10-11）

本轮真实浏览点击 Update 子图的 Build 卡片及 Build 输入端口后，下方仍显示 Plan / serveValidate / validatePlan，未显示 Build 调用图；浏览器错误与页面 alert 均为空。预期是选择 Build 后切换对应 Control Flow。影响：无法据此完成 Build 的浏览器验收。尚未确认成因及是否早于本轮；本轮仅改 SVG 图元构建、旧 StageRail 分支与 Overlay 几何复用，未修改 StageMap 或 Context 选择逻辑。复查：加载本项目，打开 Update 子图，点击 Build 输入端口，核对 Context.openStages、网络投影请求和 Control Flow 的调用身份。[当次画面](./_AI-verification/2026-10-11-control-render-cleanup/build-page.png)。


2026-10-11 整体优化复查：展开的通知列表遮挡了 Stage 卡片，实际命中为通知列表项。收起通知后，Plan 与 Build 标题点击均切换对应接口图。旧记录保留为当次观察，不再据此判定 Stage 切换有缺陷；通知遮挡须在操作前确认。绘制身份、Overlay 与取消的整体验收继续记录于本轮证据。

## DIAGRAM-OVERALL-ACCEPTANCE · OPEN · 2026-10-11

Owner: UI Diagram / Backend Compiler。整体重构的自动检查及本项目五阶段实查通过，仍不满足所有跨项目、取消与视觉验收条件。

- 本项目、UI 示例、T004 的逐 Stage 服务端投影通过；实际浏览本项目和 T004 通过。T001／T002／Template 的旧文档错误阻止图投影，T003 无流程可测，因此不能计作第三个浏览器成功项目。本轮不补造这些项目的设计。复查：提供第三份可装载的正式项目，在实际浏览器验证消息、IO、展开、源码跳转。
- 快速折叠展开、尺寸调整和项目切换已实查；帧等待隔离与取消有自动测试。减少动画偏好、实际卸载时正在播放的全部视觉资源、网络取消的逐请求计数尚无浏览器证据；不标为通过。复查：在减少动画环境及长等待／播放中切换项目、卸载并核对临时层、监听和旧请求。
- Domain Focus 前后主 SVG viewBox 相同；依赖中无 Focus。浏览器没有采集逐请求投影计数，尚不能凭画面不动宣称完全没有请求。复查：以网络证据比较单纯选择与实际展开。
- 本轮不修改主图布局算法，20种布局组合对原函数结果一致；消息文字算法原样迁入后端，Stage IO 与展开更新保留节点。尚未做全量逐帧像素／几何误差对比，不将保持绘制主体等同于全部视觉差异证明。
- 稳定身份仍受旧编译调用位置声明的限制，详见原身份 OPEN 项；本轮明确绘制部件和调用路径，拒绝重复，而非完成任意无关文档增删的稳定性证明。

T004 的空入口占位身份错误和重复消息绘制身份冲突已修复并有回归，不再列为当前失败。旧记录和中间截图只描述当时版本。

2026-10-11 Control Flow三份设计整理：正常完成、外部cancel、abort及预先取消的Web Animation释放有回归；IO双面板别名和未使用逐Y出口揭示已移除，现有前后缀顺序保留。DIAGRAM-OVERALL-ACCEPTANCE的跨项目浏览器、减少动画和完整卸载场景仍OPEN，本次设计拆分和301项测试不作为关闭依据。


## BACKEND-REFACTOR-01 · RESOLVED · Backend Domain 边界与调用方向 · 2026-10-12

Catalog 和 Projection 不再是 Domain：项目发现与安全路径进入 Workspace，流程查看请求也由 Workspace 编排；Compiler 只消费 source 编译 FlowIR / CallStructure，并将其投影为逻辑流程数据。ProjectDocuments 提供单一 `readProject()`，包含 source 与文档阅读模型；不再导入 Compiler 或 FileRules。MCP 校验由 Gateway 适配 Workspace 的 `validateProject()`，校验结果与 iterationId 的协议组合留在 Gateway。

跨 Domain 静态依赖图已增加无环回归；当前方向为 Gateway → Workspace → 文档、规则与编译，Gateway 单独委托 DesignReview。Workspace 只经 `ProjectDocuments.readProject()`、`FileRules` 校验入口和 `Compiler` 编译／投影入口调用，不穿透到其他 Domain 的 `internal` 文件。Compiler 与 ProjectDocuments 共用 Backend/shared 纯文本函数。Compiler 的通用投影检查不再特判本项目的 `Plan`、`Gateway` 或 `Workspace`，本项目关键调用链由本项目集成测试检查。运行时源码均按新 Domain 唯一认领，同一 Project 的 Environment 共享全局 Domain 名称空间，Backend 未重用 UI 的 Documents / Review 名称。Present 兼容链路于 2026-10-12 整体移除。独立检查、MCP/HTTP 入口与跨项目装配已由 Backend 全量测试覆盖；UI 场景几何与身份闭合问题仍由 PROJECTION-01 单独跟踪。


## PROJECTION-01 · OPEN · 场景投影复杂度与身份闭合

证据：layout/fromGraph.finalizeScene 多轮 fitInterfaceNoteBoxes/realignLaneAnchors，并分临时与最终 await 激活；projectScene 解析 hop 显示标签计算宽度；overlayGeometry 为 activation 使用数组序号；展开在 Overlay 障碍快照之后；Compiler 类型引用 Projection 场景类型。影响分别为重复计算、显示语义脆弱、障碍身份不稳定、展开避让待核对和类型耦合。

2026-10-12 复查修复一项：消息 morph 身份此前把实际 Domain 端点提前归并成 Environment 名，导致一条 MCP 请求经过多个 Backend Domain 时身份重复。身份键现在保留真实 Domain 端点，Environment 折叠只改变绘制端点；Plan、Build 及本仓、UI 示例、请求响应样例的身份回归通过。该修复不关闭本问题中的几何重复计算、Overlay 快照时序与其余稳定身份债务。

后续顺序：结构化标签字段与身份 → 场景处理依赖分析 → 合并重复几何修正 → 展开与障碍快照一致性 → 类型边界。每项须比较折叠/展开、长标签、异步、人类范围和 Stage IO 的几何结果，不直接删除看似重复的计算。当前仅完成审计与设计归属，不标记实现已修复。

## TYPE-01 · 标量与联合别名尚未统一结构化 · 2026-10-12

- Status: OPEN
- Owner: Backend Workspace / Gateway 与 Environment 通信契约。
- Expected: 业务数据以可核对的字段结构定义；类型目录不以流程说明替代字段。
- Evidence: `ProjectPath` 标量项已从公开类型目录移除，作为 Workspace 内部路径事实使用；AppPayload/McpPayload 是传输联合，并不存在独立包装结构。FlowIR 的 AST 字段仍为 unknown[]，不能声称完整字段校验已实现。
- Repair: 根据真实使用决定保留明确分类的传输联合或设计统一信封，再同步调用者与通信格式；本轮未伪造字段或修改载荷。
- Recheck: 标量路径调用、各 MCP 工具的成功/失败分支与 AST 的实际节点定义。结构体字段表和标题修正已完成，不等于此项关闭。

## BACKEND-EMIT-LOOKUPS · RESOLVED · 发射时重复扫描静态声明 · 2026-10-12

- Owner: Backend Compiler / `runEmitRuntime()`。
- Evidence: Environment box、export/port 朝向计算、port cross 对端匹配、Bridge `same_party` 判断和 Stage event tab 选择均在一次发射中重复查找不变声明；部分 bind 扫描嵌套于参与者循环，Bridge 查找每次还重新创建 rule Set。
- Change: 每次发射开头建立只读、请求内 Environment、bind/export、Bridge rule 与 tab group 索引。保留原数组遍历顺序、重复候选判断和首个 group 兼容行为；不增加跨请求状态。
- Verification: Backend 170/170、严格类型检查通过；依赖图无环；文档 0 error、Stage coverage 7 warnings 逐条分类于“Stage 覆盖 warning 分类”。
- Limit: `emitRuntime.cjs` 1692→1712 行，净新增 20 行；本项以减少重复工作为目标，没有减少源代码行数。Compiler 的 `emitRuntime.cjs`（1712 行）、`parse.cjs`（1197 行）与 `shared.cjs`（1198 行）仍是大文件，职责及结构化简化仍需基于后续代码证据单独审计，不能标记为已完成。

## BACKEND-SEQUENCE-METADATA · RESOLVED · 结构化流程身份重复推断 · 2026-10-12

- Owner: Backend Compiler / SequenceModel 与 stay 投影。
- Evidence: 结构化行在发射后才由 `annotateSequencePresentation()` 从说明正文推断角色、接口目标和 ID；`deriveStayEdges()` 又独立重建 message/note/switch ID，并用正文正则识别 Interface 端点。
- Change: 发射时写入消息、说明和决策身份；接口目标、接口角色及事件角色在产生对应行时写入。折叠只对可见消息压紧身份并同步引用；stay 投影直接读取结构化字段。仓内生产调用全部使用 SequenceModel，因此删除未被使用的消息列表旧算法与 `extractMessages()`；展示文字仍保留为显示值。
- Verification: Backend 170/170，严格类型检查通过；静态 Domain 依赖图无环，文档 0 error。7 条真实 Stage 覆盖 warning 保持并分类于“Stage 覆盖 warning 分类”。UI 140/140、严格类型和生产构建在本组改动前刚通过；本组未改变通信契约或 UI 输入。
- Limit: Backend 源码 12,816→12,795 行，Compiler 8,677→8,656 行；删除 68 行、显式元数据与 ID 同步新增 47 行，净减 21 行，无代码搬移。`emitRuntime.cjs`（1,732 行）与 Compiler 其他大文件仍需后续独立审查；本项不代表整体后端重构完成。
