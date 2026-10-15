environment UI ENV
  pretest 浏览器能打开工作台
  pretest SVG 与 ResizeObserver 可用

  domain Layout

  domain Context
    showCatalog()
      [x] 显示项目列表
        in: ProjectCatalog
        out: selector options
        note: 列表错误可见；直接 node 测试验证标记语义与回调，未运行浏览器/辅助技术验证
    updateWorkspace()
      [x] 请求并处理项目
        in: selected project name
        out: WorkspaceProject
        note: loading、URL、失败与成功状态闭合
      [x] 接纳快照并恢复 ViewState
        in: ProjectSnapshot
        out: 同名重载恢复折叠/展开/焦点；换项目或无存档时默认首 Stage/tab
        note: 相对当前 FlowIR 消毒；localStorage 键按项目名
      [x] 接纳后工作台重绘
        in: WorkspaceProject + ViewState
        out: 左卡片文档 + 右卡片概览/图槽读同一快照
        note: 内部接纳步骤只写状态；不 Call Diagram.render* / Present.runPresent
      [x] 刷新或 SSE 后视图仍在
        in: 已折叠 ENV / 展开 Interface / 已调分栏比例
        out: 重载后同一 ViewState；左右卡片与右三层比例保留
        note: 项目 loading 中壳不消失
    renderDocs()
      [x] 渲染 Environment/Domain 知识
        in: EnvironmentDoc + DomainDoc + Types
        out: 左卡片可导航面板
        note: Project 正文在右上概览；伪代码虚线指 expand 锚点
        implementation: EnvironmentPanel consumes Context DocumentNavigation projection (activeName/sectionId/ifaceSig/designTab); all navigation clicks submit FocusInput via reportFocus callback to Context; no private active state copies
        tests: UI ENV/test/features/documents/docs-surface.test.mjs (8/8 passed); TestsTree default-first-test rule (testId undefined → open index 0, testId "" → explicit close), PhaseTestsTable status rendering and empty/error prompts verified via React 19 SSR renderToStaticMarkup; callback test invokes test case summary handler directly. UI typecheck and git diff --check pass; browser/observer behavior remains unverified.

  domain Diagram
    renderStageMap()
      [ ] 渲染 Stage 拓扑
        in: FlowIR
        out: StageMap SVG
        note: ELK 只做几何；宿主为 Layout 右卡片 STAGES
      [ ] 端口重排后边端点与正交路径一致
        in: ControlPortOrder 重排输入/输出顺序
        out: 边端点与最终端口坐标一致；正交折线不偏离
        note: enforceSideOrder 后重新计算正交路径；stageMapModel.test.mjs 直接回归测试待主 Agent 独立验收
      [ ] 跨页边省略不生成 UI 消息
        in: 子页拓扑仅含子页内部边
        out: 无跨页边；无警告或错误消息
        note: 设计决定：子页布局仅显示该页内部拓扑
      [ ] 同短名端口跨 Domain 使用精确 canonical 事件身份
        in: 不同 Domain 有相同短名接口
        out: 边路由到正确 Domain 的端口；事件身份使用完整 canonical 标签
        note: stageMapModel.test.mjs 直接回归测试待主 Agent 独立验收
      [ ] 编译边身份确定性
        in: 同一拓扑不同布局重排
        out: 编译边 ID、fromId、toPortId、eventLabel、targetStage 保持不变
        note: stageMapModel.test.mjs 直接回归测试待主 Agent 独立验收
    renderSequence()
      [x] 渲染当前时序与 overlay
        in: FlowIR + ViewState
        out: sequence SVG + Stage IO / 展开锚点 overlay
        note: 只关心怎么画自制图；折叠、展开、morph、fit 不改变语义
      [x] Plan 激活控制脊
        in: Agent interface → Request → Result；Compiler Request → Result → Snapshot；Layout Update 请求的 Snapshot 回程
        out: Agent 根 lit + await、Compiler 两段 lit；Layout 回程使用真实调用者端点
        note: L3 明确端点；L4 不按距离猜测，也不为内部接纳创建接口
      [x] 激活 reveal 与光点同步
        in: Build → Plan Stage 切换
        out: lit 由光点进度逐帧拉开，await 随光点 Y 增长

## UI-COMPILER-BOUNDARY

浏览器 UI 模块不得运行时导入 Compiler 的 Flow 解析、投影或装配入口；公共类型可使用 type import。接口展开只提交目标身份，服务端生成展开步骤；实际点击 validatePlan 时左侧设计、三个分组锚点和连线必须保留。生产包不得包含旧 Compiler 主入口的 controlled-flow 编译诊断实现。

## LOGICAL-MODEL-AND-UI-GEOMETRY

Backend 提供逻辑投影与语义身份，UI 计算浏览器场景、布局、路由、激活与接口展开几何。缺少或版本过时的逻辑模型必须拒绝，不能运行浏览器 Compiler 补语义。导航与绘图使用同一语义身份，像素坐标不跨 Environment 作为权威语义。此边界按真实生产载荷与页面另行验收。

## 文档驱动重构验证（尚未运行）

以下是目标契约场景，不能将文档更新或静态审查标为通过。实现单元须补充实际输入、断言与命令，并按类型/接口/源码归属和真实用户旅程分别记录结果。

### Layout / framework-entry

- [x] 以 [framework-entry](../_UI-ENV/Layout/framework-entry.md) 的正式输入与当前入口核对 Next page/layout/API 薄入口、共享代理与全局样式装配；确认 root entries re-export Domain framework 实现，root layout imports global CSS，API route 仅 re-export U-03 的同源 HTTP proxy。
- [x] 直接测试覆盖 BACKEND_ORIGIN/default target URL、GET/POST/body、响应 status/Header/body、SSE、503、no-cross-env-import 和 root thin re-export。`UI ENV/test/layout/framework-entry.test.mjs` 9/9 从 UI ENV 与 repo root 运行通过，且在 BACKEND_ORIGIN 未设置/预设时均通过；`UI ENV/test/contracts/appBridge.contract.test.mjs` 2/2、UI `npm run typecheck`、`git diff --check` 通过。未运行 UI 全套、Next production build 或浏览器/真实产品验收。
- [x] 唯一认领：U-01 拥有 `UI ENV/src/Layout/framework/**` 与新增 `UI ENV/test/layout/framework-entry.test.mjs`；`src/shared/bridge/backendProxy.ts` 仍由 U-03 唯一拥有，无 Backend 源码导入或跨 Environment 重复 owner。

### Layout / workbench

- [ ] 以 [workbench](../_UI-ENV/Layout/workbench.md) 的正式输入与当前生产入口验证：组合工作台各 Domain 能力，维护分栏、拖动、比例持久化与框架生命周期，不拥有项目或 Focus。
- [ ] 主 Agent直接验证 `test/layout/workbench.test.mjs` 与 `test/features/workspace/persistWorkspace.test.mjs` 共 10/10：public Annotations/ProjectInspector 接口分别由其 Domain 测试覆盖；生产分隔条的键盘/ARIA、指针中心几何、localStorage v2 旧比例归一化、恢复前无回写、Documents 比例保留与持久化往返通过。UI typecheck、U-02 scoped ESLint、`git diff --check` 通过。未运行 UI 全量、build、浏览器/真实工作台旅程，产品验收保持未验证。
### Bridge / app-bridge（G-02 StageMap wire-contract increment）

- [x] legacy `controlPortOrder` request（inputs string[] / outputs {eventLabel,condition}[]）通过 OpenAPI schema 验证
- [x] sibling `controlPortOrderByIdentity` request（inputs {domain,interface}[] / outputs {domain,interface,condition}[]）通过 OpenAPI schema 验证
- [x] StageMap response fixture 的 topology 含 `stageInContracts` 并通过 OpenAPI schema；response 同时要求 `controlPortOrderByIdentity` 字段。
- [ ] 同时非空的两个字段被 OpenAPI schema 拒绝
- [ ] 无效 variant（extra field/missing required field/wrong type）被 OpenAPI schema 拒绝
- [ ] 正常、失败/空态与迁移边界分别核对；预期：组合组件没有业务语义状态；ratio 加载/拖动/保存/恢复及键盘/ARIA 行为有组件级验证；旧算法去留有引用证据。运行 Workbench tests、UI typecheck 和 lint。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Context / project-context

- [ ] 以 [project-context](../_UI-ENV/Context/project-context.md) 的正式输入与当前生产入口验证：维护当前项目/快照、阅读位置、Stage 目录与唯一 Focus，提供公开导航并处理异步请求、更新及恢复。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：Project change、Focus、reveal revision、异步事件取消、localStorage restore 和同名项目选择优先级都有明确测试/文档；consumer 通过公开 Context interface。运行 `cd UI ENV && TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/features/context/context-unit.test.mjs`（20 项）、`cd UI ENV && TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/features/context/documentNavigation.test.mjs`（3 项）、`cd UI ENV && TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/features/context/stale-refresh.test.mjs`（2 项）；UI typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；appBridge.ts wire DTO 为唯一 source，不导入 Backend 或 Documents 组件类型；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Context / project-selection

- [x] 以 [project-selection](../_UI-ENV/Context/project-selection.md) 的正式输入与当前生产入口核对：目录由 Next server page 读取并作为 props 传入，选择器向 Context 转发项目名。
- [x] 直接组件测试覆盖原生 select、选项、当前值、空列表、loading/error、group/status/alert/aria-busy 语义及 onSelect 回调；9/9 通过。UI typecheck 与 `git diff --check` 通过。
- [x] `showCatalog()` 已从 Layout 测试树迁入 Context。未执行浏览器键盘/辅助技术验收、UI 全套或生产构建；这些场景保持未验证。
- [x] 确认 selector 不持有项目状态或请求逻辑，不新增跨 Domain owner；U-03 Context 继续负责快照请求、加载失败和 Focus。

### Documents / design-distribution

- [x] 以 [design-distribution](../_UI-ENV/Documents/design-distribution.md) 的正式输入与当前生产入口核对：Environment/Domain/内部设计从 resolvedImplementationFileStats 汇总真实源码行数/文件数，pending claims/plans 独立呈现；组件消费 Context 当前 id 并通过回调提交导航 intent，不推导新归属。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：三层路径和键盘可操作性经组件测试；源码/设计入口的链接可解析；禁用状态无死参数/样式；UI typecheck/test/lint 通过。
- [x] 确认 Type、公开 Interface 与真实源码 owner 一致：U-05 用 UI App Bridge 的 EnvDomain DTO；未新增或重定义 Context/Bridge 类型，无 sibling owner 迁移。

### Documents / docs-surface

- [x] 以 [docs-surface](../_UI-ENV/Documents/docs-surface.md) 的正式输入与当前生产入口核对：EnvironmentPanel 消费 Context DocumentNavigation 投影（activeName/sectionId/ifaceSig/designTab），导航点击通过 reportFocus 回调提交 FocusInput 给 Context，不维护私有 active 状态副本。Interface 展开/Focus 清理由 Context ifaceSig 单一路径驱动；TestsTree 默认首项规则（testId undefined → 展开 index 0，testId "" → 明确收起）由 8/8 直接测试覆盖。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：Domain 切换、Focus/展开状态、空文档、目录选择和观察器清理有组件行为测试；TestsTree 规则与测试树/设计相符。运行 Documents tests/typecheck/lint。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Documents / interface-pseudocode

- [ ] 以 [interface-pseudocode](../_UI-ENV/Documents/interface-pseudocode.md) 的正式输入与当前生产入口验证：呈现接口原始步骤、来源编号与分段，在可见接口与图形 anchor 之间绘制文档连接。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：同 basename、多 Interface step、折叠展开和 connector 渲染有真实 DOM/组件测试；source path 可追溯，轮询/观察器停用条件有测试。运行 UI Documents tests/typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

U-07 主 Agent 代码验收记录（2026-10-15）：测试直接证据为 `interface-pseudocode.test.mjs`（SSR step/source 身份 7 项）、`interface-pseudocode-connectors.test.mjs`（精确身份/订阅生命周期 stub 6 项）、`interface-pseudocode-dom.test.mjs`（JSDOM connector 匹配、失效与卸载 5 项），合计 18/18；UI typecheck 与 `git diff --check` 通过。以上不覆盖真实浏览器动画、滚动、前后台切换；本节产品验收勾选保持未完成。

### Documents / source-tree

- [ ] 以 [source-tree](../_UI-ENV/Documents/source-tree.md) 的正式输入与当前生产入口验证：把真实源码路径/行数列表投影为可折叠目录树，负责展示排序、编号保留与比例背景。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：多同名/同路径 tie-break、折叠压缩、空节点和缩放在组件测试中稳定；前后端排序输入一致。运行 UI SourceTree tests/typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

U-08 主 Agent 独立验收（2026-10-15）：`buildSourceTree()` 在构建时排序（目录按后代总行数降序 + 名称，文件按行数降序 + 名称，pending 排最后）；`SourceTree` 渲染时执行单分支压缩（仅当前层无文件且仅一个子目录）；文件索引捕获输入顺序不变；`--source-share` 背景比例相对 `maxLines` 计算。`sourcePlans.test.mjs` 从 2 个既有测试扩展至 12 个，新增 10 个覆盖排序 tie-break、压缩语义、索引稳定性、背景比例（含 maxLines=0）、空根节点、pending/零行区分。测试使用 React 19 SSR 验证；未运行浏览器验收。

### Diagram / flow-animation

- [x] U-09 专属直接测试覆盖：morphFlowSvg 进入有初始 SVG 的 morph 路径（prev!==null）、按宿主串行化、快速切换 abort 前代仅保留最新 SVG、外部 signal 取消（onMorphPlay 内触发、临时态已建立后）、完成恢复 host.dataset/临时样式；playStageRevealTour 带执行树 fixture、signal abort、完成清理 spark layer；await-bar 生产路径 fixture（timeline-lit + stay ID 匹配），验证启动后 await rect 收缩到 height=0、光点推进中至少一帧高度严格在 0 与 80 之间、完成/abort 时 finally 恢复 full height=80、spark layer/particle 清理、所有 spark Y 值有限；animationWait 完成/取消/预取消资源释放（AbortSignal listener 计数）、RAF/timer 释放、动画 finish 后 cancel 不留 fill。`UI ENV/test/lib/diagram/flow-animation.test.mjs` 16/16 通过；既有 animationWait 10 项、morphGeometry 4 项、animationFrames 2 项合计 30 项通过。`cd UI ENV && npm run typecheck` 通过；`git diff --check` 通过。浏览器/真实产品验收未运行。
- [ ] 以 [flow-animation](../_UI-ENV/Diagram/flow-animation.md) 的正式输入与当前生产入口验证：驱动图实例的 SVG morph/reveal/光点/await/Stage IO 动画，处理并发代次、取消和终态资源清理。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：每个生命周期终态（完成、取消、宿主卸载、reduced motion、异常）有可重复测试并检查最终 DOM/样式及 listener/timer 清理；运行动画/Diagram tests 和 UI typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Diagram / geometry-control-scene

- [x] 以 [geometry-control-scene](../_UI-ENV/Diagram/geometry-control-scene.md) 的正式输入与当前生产入口验证：将 Backend Control Flow 模型转换为浏览器场景，完成空间布局、展开与最终几何输出。
- [x] 正常、失败/空态与迁移边界分别核对；预期：scene metadata/invalid id/filter/await 范围有固定测试；所有 route obstacle 由明确的几何接口传入。运行 Control scene/Diagram tests 和 UI typecheck。
- [x] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

U-10 主 Agent 独立验收通过（2026-10-15）。专属直接测试 `UI ENV/test/lib/diagram/scene/layout/sceneContract.test.mjs` 覆盖 12 项契约：projectScene 缺少 sequenceModel fail-fast；openStages null/undefined 默认全部 stages、显式空数组表示无；activeTabs 显式选择语义；tab 首个默认与显式选择；interface 展开精确身份与非 module 排除；segmentation/membership 缺失 fail-fast；overlayObstacles 跟踪最终 labelPlacement（含 hop payload/port）与 StageRail 曲线边界、排除容器；StageRail 曲线包围盒对所有控制点的 maxY 累积正确（含对抗性顺序回归）；selfLoop 消息标签 obstacle 匹配 renderer start-anchored 几何（x=actor.centerX+22, y=msg.y+1）；不匹配接口目标无展开；StageRail sockets preserve exact domain/interface identity across same-short-name inputs and outputs from different Domains. 验证命令：`cd "UI ENV" && TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/lib/diagram/scene/layout/sceneContract.test.mjs test/lib/diagram/scene/layout/fromGraph.test.mjs test/lib/diagram/scene/layout/pipeline.test.mjs test/lib/diagram/scene/layout/expandInterfaceInScene.test.mjs test/lib/diagram/scene/layout/stageRail.test.mjs test/lib/diagram/scene/awaitBars.test.mjs`；`cd "UI ENV" && npm run typecheck`；`git diff --check`。UI 全套/build、文档 validator、浏览器 SVG 视觉和 overlay 碰撞未运行。

### Diagram / geometry-stage-map

- [ ] 以 [geometry-stage-map](../_UI-ENV/Diagram/geometry-stage-map.md) 的正式输入与当前生产入口验证：布局 StageMap 状态、入口/出口和转移几何，消费明确 topology/端口顺序并保证路径与端点一致。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：改变 ControlPortOrder/ControlPortOrderByIdentity 的端点、bendPoints 与排序顺序均通过几何测试；identity 输入经 stageInContracts 唯一映射 canonical eventLabel、0/多匹配或重复身份保留声明顺序；限定名/重名事件匹配有 Backend/UI contract fixture；跨页边结果可预期。运行 StageMap geometry tests/typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Diagram / overlay-routing

- [ ] 以 [overlay-routing](../_UI-ENV/Diagram/overlay-routing.md) 的正式输入与当前生产入口验证：提供坐标映射、最终占位快照、Stage IO/展开 anchor 与共用曲线避让，保持几何职责统一。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：多条 Stage IO curve 不穿越先画曲线；label 参与避让；展开范围框按既有契约处理；同名跨域锚点不误配；候选全部失败有稳定结果。运行 overlay routing tests/typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

U-12 overlay routing scenario details:
- [ ] Multiple Stage IO curves do not overlap; each routed curve becomes an obstacle for subsequent curves
- [ ] Label rectangles participate in obstacle avoidance; input labels anchored left, output labels anchored right
- [ ] Curve segment obstacles computed from actual path geometry (not huge bounding boxes)
- [ ] Second curve routes around first curve's segment obstacles (verified via sampled collision check)
- [ ] Interface expansion brackets render only top/bottom arcs, not vertical sides
- [ ] Overlay nodes retain stable keys across geometry updates; obsolete nodes removed
- [ ] Endpoint geometry comparison drives overlay redraw (Documents-owned PseudoDiagramConnectors tracker)
- [ ] U-12 emits pseudo-diagram-connectors invalidation event after overlay updates

### Diagram / sequence-flow

- [ ] 以 [sequence-flow](../_UI-ENV/Diagram/sequence-flow.md) 的正式输入与当前生产入口验证：接纳 Control Flow 逻辑投影，组合场景/绘制/交互，把用户图形选择交给 Context。
- [ ] 跨 Environment hop 消息方向：箭头指向目标 Domain（调用 drawMessages 验证 line x1/x2 几何）
- [ ] hop 标签坐标：由 UI 几何计算（labelPlacement），非服务器提供（验证 payload/port 标签 x/y 坐标）
- [ ] 消息缺少 labelPlacement：抛出 UI 几何错误（断言错误文本）
- [ ] 接口源码 reveal：点击发出精确 envName/domain/interface 目标（调用 drawNotes 并触发 onInterfaceSelect）
- [ ] 正常、失败/空态与迁移边界分别核对；预期：视图顺序/消息方向/跨项目交互与 Backend projection 一致；源码跳转可测试；重命名有兼容 re-export 依据或仓外确认。运行 Sequence tests/typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

U-13 直接测试命令：`cd "UI ENV" && TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/lib/diagram/sequenceFlow.test.mjs`（主 Agent 7/7 通过）；`cd "UI ENV" && npm run typecheck` 与 `git diff --check` 通过。UI 全量测试、build、文档验证器和浏览器视觉验收未运行。

### Diagram / stage-map

- [ ] 以 [stage-map](../_UI-ENV/Diagram/stage-map.md) 的正式输入与当前生产入口验证：呈现 StageMap 页面/父子目录与状态交互，消费生产 topology 和布局，不从 IR/文字补造语义。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：从真实 App Bridge response 到 StageMap DOM 的端到端 test 证明 scope/in；交互 tests 覆盖父主体/展开 control/出口；framed/unframed 布局不含隐藏图元空白；ControlOrder 曲线连接正确；无无关 IR 更新重排。运行 StageMap model/component tests 和 UI typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

## U-14 implementation status (2026-10-15)

U-14 implemented: semantic identity port order from StageRail sockets via `stageRailPortOrderByIdentity`; `requestStageMap` sends `controlPortOrderByIdentity` (preferred) or `controlPortOrder` (legacy), exactly one non-null; response projection applies production `topology.inputKinds` by exact compiled port ID; unique exact exit navigation from `topology.stageOuts` (no tab guessing, omitted when ambiguous); `useDiagramPortOrder` clears stale order on project change and keeps only one current order; FlowDiagram error cleanup under active request generation guard; StageMap fetch effect depends on primitive keys not IR object identity; edge click/contextmenu resolves destination port from exact `toPortId`; main and framed-parent exits carry stable IDs and resolve only unique exact output contracts.

U-14 sole test ownership: `UI ENV/test/lib/diagram/stageMap.test.mjs` — 16 direct tests covering:
- `stageRailPortOrderByIdentity` derives semantic identity from sockets
- Empty rail returns null
- Same short-name interfaces across Domains distinguished by identity
- Output condition preserved exactly (not trimmed)
- `requestStageMap` sends identity order (preferred over legacy)
- `requestStageMap` sends legacy order (when identity not provided)
- Both provided: identity wins
- `requestStageMap` consumes echoed identity order via geometry
- `requestStageMap` applies production inputKinds by port ID
- `requestStageMap` builds unique exact exit navigation
- `requestStageMap` omits exit navigation for ambiguous output identity
- `useDiagramPortOrder` keeps exactly one order field set
- Project-scoped reducer clears order on project switch and ignores delayed stale-project actions
- Edge click resolves destination port navigation from exact toPortId
- Parent port click resolves compiled navigation by port ID
- Exit click resolves unique exact exit navigation
- Framed parent SVG renders compiled port/exit IDs and resolves them with production resolvers

U-11 geometry tests (`stageMapModel.test.mjs`, 25 items) remain independent and unmodified. U-11 `stageMapLayout.ts` unchanged. App Bridge/OpenAPI/Backend contract unchanged. Main-Agent direct checks: U-14 16/16, U-11 25/25, UI typecheck and `git diff --check` pass. No U-14 product scenarios marked passed; browser acceptance and full UI suite/build remain unrun.

### Diagram / view（U-15 退役记录）

- [ ] 以 [Diagram Domain 索引](../_UI-ENV/Diagram/Diagram.md) 为唯一正式入口：核对旧 `view.md` 已删除、有效子设计链接均由 Domain 索引承接，且没有任何文档或加载器仍把它称作权威入口。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：全仓没有指向已删除 `view.md` 的活动链接；文档 validator 和 ProjectDocuments Loader 测试通过；没有第二个自称权威的 Diagram index；退役结论与 source projection 规则一致。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Review / annotation-surface

- [x] 以 [annotation-surface](../_UI-ENV/Review/annotation-surface.md) 的迁移表核对旧行为：源码 `annotationKey` 身份、document target 与唯一可见 Flow 引用、Context 导航、源码选择写回、409/读取失败语义、瞬时几何与清理均映射到 U-19；legacy AnnotationSet/target、Stage fallback、step/flow ID 身份和定时 polling 明确废弃。
- [x] 正常、失败/空态与迁移边界分别核对；Review 批注源码与重复几何测试已删除，旧设计只保留迁移记录，无源码/测试重复 owner。主 Agent 串行复验：`cd "UI ENV" && NODE_OPTIONS=--max-old-space-size=512 node --import ./node_modules/tsx/dist/loader.mjs --test test/features/annotations/annotation-layout.test.mjs`（7/7），再运行 `... --test --test-concurrency=1 test/features/annotations/annotation-workflow.test.mjs`（17/17），均退出 0。
- [x] 确认 Annotations 类型、`renderAnnotations(AnnotationWorkspaceInput)` 公共 Interface 与 U-19 源码 owner 一致；旧 Review 批注样式导入已从 `Layout/framework/layout.tsx` 删除，目标样式由 `Layout/layout.css` 引入；U-17 已移除 ReviewWorkspace 的旧批注组件引用。UI `npm run typecheck` 退出 0。

### Review / notification-surface

- [x] 以 [notification-surface](../_UI-ENV/Review/notification-surface.md) 与生产 Layout 核对：检查面归 ProjectInspector、批注归 Annotations、唯一组合方为 Layout；U-21/U-19 public renderer 已由 U-02 接线，ReviewWorkspace 已从活动工作台卸载。
- [x] 迁移映射和源码退役记录已完成：旧 ReviewNotifications、ProjectTypes、notifications.css 与 ReviewWorkspace 源码已删除；overview/diagnostics/tests/types、类型揭示和窗口交互由 U-21 接纳，批注由 U-19 接纳；目标直接测试映射分别由 ProjectInspector 13 项、Annotations 24 项覆盖。U-21 直接测试 13/13 通过；没有运行浏览器/完整产品场景验收。
- [x] U-17 源路径已撤销旧 owner，ProjectInspector 目标路径及测试继续由 U-21 唯一认领，批注目标由 U-19 唯一认领。主 Agent已移除共享 shell 中的两条旧 Review CSS 导入；目标样式继续由 `Layout/layout.css` 引入。UI `npm run typecheck` 退出 0，`git diff --check` 通过；未运行 UI 全量测试/build。

### Annotations / annotation-workflow

- [ ] 以 [annotation-workflow](../_UI-ENV/Annotations/annotation-workflow.md) 的正式输入与当前生产入口验证：公开 `renderAnnotations(AnnotationWorkspaceInput)` 将 Layout 输入委托给目标组件；U-19 消费 SourceAnnotationView、按 sourceRevision 写回选择、通过 Context 揭示源码目标，并只对唯一可见 Flow 引用生成 overlay。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：ready/empty/read error/retry/write error/409/cancel/reveal/ambiguous target/race/cleanup 均有方法-测试映射；视图替换清空 route candidate cache 并按新目标重新路由；`annotation-layout.test.mjs` 直接覆盖边界/避让、手动偏移、实测卡片尺寸及直线/斜线/重合/圆角/highlight 端点；真实浏览器与源码持久化场景仍需主 Agent验收。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。
- 独立验收：主 Agent 重跑工作流与布局测试合计 24/24、UI typecheck、仓库根 `git diff --check` 均通过；新增 public renderer 测试覆盖 Layout 调用入口。UI 全量测试、build、浏览器验收及源码写回持久性未验证。

### ProjectInspector / inspection-surface

- [x] 以 [inspection-surface](../_UI-ENV/ProjectInspector/inspection-surface.md) 的正式输入核对：ProjectInspector 目标组件实现概览/诊断/测试/类型检查面、idle/loading/error 与 Context 阅读回调；主 Agent已独立验收。
- [x] 直接测试 `UI ENV/test/features/project-inspector/inspection-surface.test.mjs`：主 Agent独立重跑 13/13 通过，首项经 `@/ProjectInspector` public renderer 验证；其余覆盖 snapshot 概览/errors/warnings/testTree/types 映射、idle/loading/error、空态、类型揭示身份规范、Environment/测试导航、页签交互、4px 拖动阈值与误点抑制、拖动边界、resize 最小/最大视口边界、独立 pointerId、pointercancel 和卸载监听清理、活跃 selector。命令：`cd "UI ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/features/project-inspector/inspection-surface.test.mjs`。
- [x] 类型与源码归属：ProjectInspector 源码、public `index.ts` 和直接测试由本设计唯一认领；U-17 已完成 Review 旧检查面 owner handoff 与源码退役；Documents 下无生产消费者的 ProjectOverviewCard/TestsTree 副本已删除。UI `npm run typecheck` 与 `git diff --check` 均通过。U-02 已接入目标 CSS 与 public renderer，旧 Review 样式入口已收口。未运行 UI 全量测试、build、lint、文档 validator、浏览器场景。

## pending 源码实施进度（未实现、未运行）

- [ ] 未存在但被认领的目标路径显示 pending，进度条待实现段为虚线；文档/设计仍可导航。
- [ ] 不虚构行数，不将 pending 混同测试结果或正在运行的 Agent；存在文件不自动标记验收通过。
- [ ] 文件创建后反映实际统计；缺文件 error 原样可读；空文件与未存在文件显示不同状态。

## 动态文件计划场景（尚未实现/运行）

- [ ] 文档保留 action 与 status；标记 delete/move/deprecate 不执行文件系统操作，不改现有 owner。
- [ ] move 完整保留源→目标路径与目标设计；重复条目/路径冲突可定位，完成后实际引用/类型/测试/owner 一致。
- [ ] pending 虚线、动作标签与真实文件/测试状态有明确区别；有真实回合才显示 in-progress。
- [ ] delete 的前置消费者/兼容检查未完成时仍为 pending/blocked，不伪造 completed；执行与独立复核结果回写。
