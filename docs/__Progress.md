# 内部伪代码读面排版 · 2026-10-10

控制分隔符由三列 Grid 改为单行布局，修正标签和源码编号进入不同 Grid 行的额外留白。正文与控制行左侧对齐、间距收紧；长文本正常换行，源码编号对齐首行。没有修改语义分组和连接目标。

195/195 测试、类型与构建通过；文档零错误、8 条原有警告。浏览器验证 switch 标签与源码编号在同一 30px 高行内；证据 `docs/_AI-verification/2026-10-10-pseudo-layout/`。

# Control Flow 点击抖动定位与修复 · 2026-10-10

连续画面证明：点击接口后、morph 开始前，旧图 x 从 637.890625 跳到 688.390625（50.5px），动画结束后返回。根因：新的 FlowDiagram effect 在投影请求期间 `lastScene` 为空，ResizeObserver 用空 StageRail 调整旧 SVG，清掉 101px 的右侧预留。

修复：新 Scene 未就绪时尺寸监听器保留旧 SVG 的 fit 和 IO padding，不重新调整旧图。服务已更新。相同浏览器中接口、Domain、再次接口点击共 70 帧，图的 x 范围最大仅 0.015625px（布局舍入），无原 50.5px 横跳；连续截图已查看。

195/195 测试、类型检查、生产构建通过；文档 0 error、8 条原有 warning。证据：`docs/_AI-verification/2026-10-10-click-recording/`。此前两次验证结论由本次连续证据替代。

# Control Flow 点击抖动复查 · 2026-10-10

用户反馈上一轮仍有抖动，上一轮修复不作为完整解决的证据。进一步修正 morph 中的坐标单位：FLIP 位移和 Environment 开合位移从屏幕像素换算到元素父 SVG 坐标系，再应用 CSS transform。新增 0.25 / 0.61 / 1 / 2 缩放与旋转父变换的回归场景。

195/195 测试、类型检查、生产构建通过；文档 0 error、8 条原有 warning。浏览器复查 Plan 的接口与 Domain 点击，服务已更新。截图只能证明最终布局；尚未取得完整逐帧采样，不以截图宣称所有瞬时抖动均已消失。证据：`docs/_AI-verification/2026-10-10-control-jitter2/`。

# Control Flow 点击抖动修复 · 2026-10-10

Domain / Interface 选择触发 morph 时，旧图改为绝对定位后的屏幕位置曾横向偏移约 50px。修正冻结后的实际定位误差；每张新图只在动画开始前测量一次 viewBox，后续 fit 复用它，避免测量动画中的元素。

验证：193/193 测试、类型检查、生产构建通过；文档 0 error、8 条原有 warning。仅修改视口与动画几何，不改变流程语义。

# Current Progress · 2026-10-10 回退

- 用户要求撤回“层级 Stage 与事件、调用、数据流完整改造计划”及其后续修改，恢复 2026-10-09 16:13:47 UTC 前的工作台。
- 已恢复原两层 StageMap、自制 Control Flow、左侧内部设计及接口展开、原执行树动画；撤除 v2 状态模型、语义/数据图与新增界面。保留此前 StageScope、项目请求私有边界和生命周期修正。
- 从修改记录与计划前 SCOPE-01 快照恢复；规范化后的文档编译源与该快照完全一致。没有该时点的 Git 提交，因此不声称逐字节还原整个工作区；保留备份与恢复记录供复查。
- 验证：193/193 原有测试通过，类型检查通过，生产构建通过；文档 0 error / 8 warning。证据：docs/_AI-verification/2026-10-10-rollback/。
- 原有 OPEN 问题随旧模型恢复，见 Problem Audit；此次回退不表示修复这些问题。9664 服务继续后台运行；没有提交或推送。
- 回退前完整工作区备份位于 /home/zlh/projects/010-rollback-safety-20261010/workspace-before-rollback.tar.gz；取消方案的样例与证据保留在该备份目录内。

浏览器复查：协作层 Plan 能打开原有调用图（Plan / serveValidate / validatePlan）；生命层显示 Start / Update / End，Start 调用图正常。截图位于 `docs/_AI-verification/2026-10-10-rollback/restored-plan.png` 与 `restored-start.png`。卡顿是否完全消失尚未做量化对比，不将其写为已证实结论。

## 计划前记录

# Current Progress · 2026-10-09

## 本轮结果：Stage / Event / Interface 分离的首个场景

- 按用户确认先落实项目选择与快照接纳。新增 behavior 私有阶段行为声明与 Stage scope 根；Update 不再要求一个公开接口承载整个运行期。Start / End 和 Plan / Build 暂留兼容 in，不能据此认定全项目迁移完成。
- Compiler 输出 declaredInterfaces（公开）、declaredBehaviors（私有）、declaredCallables（实现兼容索引）、StageScope（阶段范围与独立 handlers）。CallStructure 私有根为 stageScope，执行树携带 scopeId / behavior，不把范围冒充一次公开调用。
- ProjectSelected / ProjectReloadRequested 为 trigger；ProjectSnapshot 为原 Bridge 请求 await 下的 result。StageScope 显式保存请求 Type、返回 Type 与 invocation 归属；result 不进入触发事件选择器。真实运行仍使用 Layout 共享 generation 的 latest-wins 与卸载撤销提交权；静态树不是运行轨迹。
- 门禁拒绝私有行为普通 Call / Event bind / in、scope 引用公开接口、私有与公开同名声明，以及无匹配 await 或绑定独立接口的 result。非法私有自调用先停止展开再拒绝，避免递归展开崩溃。
- UI 保留编译声明种类与阶段根 kind；读面明确「阶段行为」，Control 标识「阶段作用域内的事件处理」。StageMap 仍是一个阶段根和转移，未把结果或独立 handler 伪造成多个阶段入口。
- 验证：193/193 测试、类型检查、生产构建通过；文档 0 error / 8 warning。真实生产页面 SCOPE-01 验证项目装载、两事件切换、阶段行为展开、StageMap 根 kind 以及服务端/浏览器执行树一致。证据在 docs/_AI-verification/2026-10-09-scope/。
- 剩余工作：Start/End 阶段根迁移，其余事件 trigger/notification/result 分类，全部 Domain 公开边界审查与 Build 完成契约；见 Problem Audit STRUCT-11。原批注身份与门禁 OPEN 项未关闭。
- Runtime：9664 最新生产版本继续后台运行；已有修改保留，未提交或推送。

## History：前轮 Layout 项目请求与接纳收回内部

- 用户确认仅供同 Domain 自身使用的功能不应独立公开。Layout 删除 loadProject / acceptProject 声明及事件到这两个接口的绑定；项目选择和重载在 updateWorkspace 内内联处理，快照接纳是对应 await 续体。
- 私有 requestProjectSnapshot 继续复用现有请求、过期响应保护及 ViewState 恢复；源码与组件回调同步命名。项目处理源码认领统一归到 workbench，revealAnnotation 同步归到该文件，消除拆分认领冲突。Backend Compiler.loadProject 保留真实跨 Domain 请求边界。
- Spec 与 Layout 正式契约明确：功能需求、私有复用、异步回调和收到消息都不自动构成公开 Interface；边界判断先于连续调用规则。本轮修正具体边界，没有新增“全仓私有接口”自动证明检测器。
- 验证：188/188 测试通过，类型检查和生产构建通过；文档 0 error / 8 warning。新增回归验证两个 Layout 声明和 CallStructure 根不存在，项目选择/重载各有唯一请求与快照，内部接纳和 ViewState 步骤保留。
- 实际页面：项目装载成功，Update 两个事件投影可切换、接口展开和文档导航正常；公开方法页签无两个旧接口，Backend 真正公开接口仍在。证据见 __AI.verification.md 的 BOUNDARY-01 与 docs/_AI-verification/2026-10-09-boundary/。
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
- Verification: 177/177测试；根类型检查和生产构建通过；文档0 error / 8 warning，检测规则未改变。构建保留动态文件系统tracing warning。日志在 `Agent/evidence/2026-10-09-lifecycle/`，图面证据见 `__AI.verification.md` LIFE系列。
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
- Product verification: 独立9665生产预览完成文档导航、右键源码定位、两流程层、Start直接转Update、接口/流程元素批注、方案选反选、问答回程；测试资源已清理，用户9664状态未替换。截图与后端证据见 `docs/__AI.verification.md`。
- Unsupported prerequisite or OPEN problem: STRUCT-01～07保持OPEN。CLEAN-08确认当前文档快照缺少stepId，真实步骤批注被拒绝；没有把该原有功能标成修复完成。
- Next action: 后续单独修复连续Interface误报，再处理元素/步骤身份与服务端校验，完善CallStructure和Update事件投影；跨层依赖隔离另行处理。唯一问题登记为 `docs/__Problem-Audit.md`。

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
validateWorkspaceDocs('./docs')  0 errors / 0 warnings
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
- 浏览器从 Backend/Catalog 点击“文档读面”批注后，已同时切到 UI/Layout/文档读面并自动挂载目标框、箭头和注释卡片。
- 验证：`tsc` 通过；`npm test` 143/143；文档检测 0 error / 0 warning。
# 2026-10-08 · Annotation 文档契约补全

- 将 Agent 空间批注补成端到端契约：MCP 完整提交、AnnotationStore 原子替换、App 只读轮询、UI 语义导航与空间 Overlay。
- 明确区分服务端批注事实、浏览器视图状态和瞬时几何投影，禁止像素与 DOM 路径进入跨 ENV Type。
- 记录顶部索引、红色稳定编号、左键揭示、右键隐藏、目标解析、拖动偏移、避障布局和几何更新规则。
- 增加输入输出示例、失败原子性与六类产品验收场景，使实现不再依赖聊天上下文。

### 2026-10-09 · 四项结构收敛

- **生命层**：保留协作层 `Plan / Build`，新增并实现独立的 `Start / Update / End`；入口分别是 `Layout.startWorkspace()`、`Layout.updateWorkspace()`、`Layout.endWorkspace()`，StageMap 已能切换显示。
- **读面拆分**：`EnvironmentPanel` 只做层级与组合；源码树、Interface 伪代码、内部设计分布分别落到独立组件与独立内部设计文档，避免一个文档同时认领四套规则。
- **观察器失效机制**：Annotation 几何更新移除 32ms 永久扫描，改由 Resize / Mutation / Intersection Observer 触发，并用 animation frame 合并、稳定后停止。
- **样式迁回 Domain**：`app/globals.css` 只保留主题、根布局和全局滚动条共 67 行；Layout、Diagram、Floating、Annotation 样式分别归入自己的 Domain 文件。
- 顶部项目批注的第一项改为“生命层缺失”，明确它与 Plan / Build 不矛盾；其余三项保留用户选择。

验证证据：`validateWorkspaceDocs('./docs')` 0 error / 0 warning；`npm test` 161/161；`npm run build` 通过；Chrome 目视确认生命层 StageMap 与拆分后的文档读面正常显示。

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
- Update 改为真实更新森林：项目选择经 Compiler/Catalog 生成 ProjectSnapshot；Layout 接纳后由生命周期编排 Diagram，文档读面与批注定位保持独立入口。
- Plan 按协作需要表达提问、发布批注、读取选择、清理批注与文档检测，不把每次 Plan 伪装成必然执行全部工具。
- 修复 judge 把同一 Stage 的第二个显式 `in` 误判为顺序外部调用的问题；每个 `in` 现在是 Stage 森林的一棵独立根。
- 验证：`validateWorkspaceDocs('./docs')` 0 error / 0 warning；`npm test` 164/164；`npm run build` 通过；Chrome 刷新后无多入口错误，生命层 Start 显示 `listProjects` 与 `startWorkspace` 两个入口，Control Flow 出现四个 UI Domain 的真实链路。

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
