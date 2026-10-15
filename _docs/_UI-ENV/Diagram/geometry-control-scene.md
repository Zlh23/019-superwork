# Control Flow 场景与空间布局

实现文件：`UI ENV/src/Diagram/geometry/awaitBars.ts`、`UI ENV/src/Diagram/geometry/buildMeta.ts`、`UI ENV/src/Diagram/geometry/domainColors.ts`、`UI ENV/src/Diagram/geometry/drawingElements.ts`、`UI ENV/src/Diagram/geometry/environmentDisplay.ts`、`UI ENV/src/Diagram/geometry/layout/expandInterfaceInScene.ts`、`UI ENV/src/Diagram/geometry/layout/extract/tabs.ts`、`UI ENV/src/Diagram/geometry/layout/frameGeometry.ts`、`UI ENV/src/Diagram/geometry/layout/fromGraph.ts`、`UI ENV/src/Diagram/geometry/layout/overlayGeometry.ts`、`UI ENV/src/Diagram/geometry/layout/reserveEnvLabelSpace.ts`、`UI ENV/src/Diagram/geometry/layout/rhythm.ts`、`UI ENV/src/Diagram/geometry/layout/stageRailGeometry.ts`、`UI ENV/src/Diagram/geometry/layout/tightenActors.ts`、`UI ENV/src/Diagram/geometry/litTimeline.ts`、`UI ENV/src/Diagram/geometry/materialize/materializeScene.ts`、`UI ENV/src/Diagram/geometry/messageLabelPlace.ts`、`UI ENV/src/Diagram/geometry/metrics.ts`、`UI ENV/src/Diagram/geometry/palette.ts`、`UI ENV/src/Diagram/geometry/projectScene.ts`、`UI ENV/src/Diagram/geometry/types.ts`

本管线把 Compiler sequenceModel 的有序行及显式元数据变成 FlowScene。伪代码正文保留在 Documents 阅读面；图上的 Interface 展开只提供范围与连接锚点，不把说明文字变成跨 Domain 调用。

## 主链与数据契约

浏览器 projectScene 要求 sequenceModel 存在。buildSceneMeta 把编译视图里的集合转换成场景元数据，layoutSceneFromSequence 依次执行 buildRawScene 与 finalizeScene；可选接口展开之后，补齐 Environment 配色、消息标签位置和 drawingElements，再返回带 scene 的原视图。

sequenceModel 决定行顺序，meta 提供模块归属、折叠占位、awaitSpans、stayEdges 和 Stage IO。FlowScene 保存 actors/environments/messages/notes/stages/decisions/frames/activations/tabGroups、边界尺寸及后续绘制数据。types.ts 是这个输出契约；坐标属于布局，不能作为批注身份或执行顺序来源。

## 原始场景建立

layout/fromGraph.ts 的 buildRawScene 创建参与者车道和初始纵向行位置，将消息、接口说明、状态及决策转为几何对象。初始位置只是种子布局，不是最终绘制坐标。角色、接口目标和调用归属尽量直接携带上游字段；代码仍有缺省锚点等容错路径，不能把它们写成严格身份校验。

## 最终几何处理顺序

1. 标记折叠 Environment 占位。计算临时 await 激活范围，供异步框和 Human 范围框使用。
2. 建立范围框与 tabs 几何，移除已经被范围框吸收的开／闭说明节点。
3. 预留 Stage IO 刚性占位；统一垂直节奏，适配 Interface 框宽，收紧横向车道。
4. 物化折叠、预留 Environment 标签高度，再次适配 Interface 框宽与 Environment 边界。
5. 将 hop 消息钉到 Environment 边界，重新对齐车道，将调用／回程钉到 Interface 框外缘。
6. 使用最终端点计算 stay 光点轨迹激活段及 await 激活段，重新对齐锚点并连接 Stage IO。
7. 固化 Overlay 障碍矩形，扩展场景尺寸。随后 projectScene 添加展开说明、标签位置与绘制部件身份。

这是真实的多轮修正管线，不是一次直接布局。临时 await 激活和最终激活用途不同，是否可以共用计算应在保证范围框和最终端点正确的前提下验证。

## 文件职责与相互关系

- projectScene.ts：主图结果组合，缺少执行序列时报错；最后计算配色、标签位置和绘制索引。
- buildMeta.ts：从 FlowViewModel 提取 SceneMeta，不生成新的语义。
- types.ts：参与者、消息、范围、激活和完整场景的输出类型。
- layout/fromGraph.ts：原始场景建立与最终几何处理顺序，是管线协调点。
- layout/tightenActors.ts：标签框、横向压缩、车道锚点重对齐与 Environment 外框重算。
- layout/rhythm.ts：统一行间距，并同步相关几何对象。
- layout/reserveEnvLabelSpace.ts：为 Environment 标签预留垂直空间。
- materialize/materializeScene.ts：折叠占位与跨 Environment 消息端点钉边；不决定是否折叠。
- awaitBars.ts：把显式 awaitSpans 与消息位置对应，计算 await 激活矩形。
- litTimeline.ts：把显式 stayEdges 锚点转为可绘制激活段，不按距离选下一段流程。
- layout/frameGeometry.ts：计算异步和 Human 范围框，输入包括消息、说明与临时激活范围。
- layout/extract/tabs.ts：把编译提供的页签分组转换成范围与位置。
- `layout/stageRailGeometry.ts`：Stage IO 占位、端口、接口锚点连接及给 StageMap 的端口阅读顺序。每个 {{StageRailSocket}} 携带 `domain`/`interface` 精确接口身份（从 stageIO 复制），`label` 仅为呈现文本；同短名跨 Domain 接口必须可区分。
- layout/expandInterfaceInScene.ts：按接口目标和 membership 找到调用消息范围，把非调用说明组安排在其间；提供展开框与分组锚点，不添加业务消息。
- layout/overlayGeometry.ts：保存最终节点、激活和连线的占位矩形，供浏览器 Overlay 路由使用。
- messageLabelPlace.ts：根据消息端点及 Interface 框安排标签主图位置。
- drawingElements.ts：为场景绘制部件提供身份、角色和归属，UI 直接登记。
- domainColors.ts、palette.ts：Domain 配色分配与固定语义配色，不决定业务分支。
- metrics.ts：文字宽度估计和参与者标签尺寸策略，不读取浏览器字体测量。
- environmentDisplay.ts：只处理显示名称，内部语义名称保留。

## 展开与浏览器边界

展开依赖真实步骤、segmentation 与 membership；分组或归属缺失时报错。找到的接口当前不可见时返回空展开目标，不改挂到相邻接口。步骤文字仍在左侧，图中仅展示展开空间及连接锚点。浏览器可做屏幕变换和宿主 Overlay 避让，不得重新解释执行树。

## 几何与语义边界

Control Flow 标签由后端提供的显示文本决定；UI 按标签宽度估算布局，不把显示文本用作流程身份。Overlay 障碍身份只在一次场景布局中使用，不作为批注或跨编辑身份。临时 await 范围服务于范围框计算，最终激活范围服务于绘制。接口展开在基础场景布局完成后加入独立锚点；它不改变执行序列。FlowViewModel 保持逻辑投影，FlowScene 与几何结果由 UI 持有。

## 验收场景

Plan、Build 与生命周期页面；多个 Environment 折叠与接口展开；异步等待、Human 范围、分支、长标签、Stage IO、Overlay 障碍与源码连接。应比较消息方向、文字位置、激活范围和布局边界；单纯请求成功不能代替画面验证。

## 重构目标与实现迁移

该设计承担：将 Backend Control Flow 模型转换为浏览器场景，完成空间布局、展开与最终几何输出。

### 目标契约

仅消费 Backend Control Flow 逻辑模型并把几何容错限定为 presentation fallback；写明 active/default 语义、invalid ID 的 fail-fast 所在层、module actor 筛选与 await 临时/最终范围差异；保持展开范围框不作为 obstacle 的约定，其他 obstacle 生产归属按主 Agent确认的几何契约落实。

### 审查基线与实现差距

已按 U-10 契约完成所有实现差距：

- `buildSceneMeta`：openStages null/undefined 默认全部 stages，显式空数组表示无 stage；activeTabs null/undefined 默认首个 tab，显式空数组表示无 tab。
- `projectScene`：缺少 sequenceModel 时 fail-fast 抛出明确错误。
- `expandInterfaceInScene`：要求精确 (envName, domain, interface) 模块身份；segmentation/membership 缺失时 fail-fast；不匹配目标返回 null；仅对 module kind 展开。
- `retainOverlayGeometry`：最终布局后固化 overlayObstacles 快照，包含 node（actor/notes/decisions）、label（消息文本）、activation（call/await/lit）、wire（消息线 + 已连接 StageRail 曲线）；Environment/Frame/Interface-expansion 容器不作为 obstacle。
- 临时 await 范围（frame 计算用）与最终 await 激活（绘制用）保持分离。

### 测试与验证

U-10 专属直接测试：`UI ENV/test/lib/diagram/scene/layout/sceneContract.test.mjs`（12 tests）
- projectScene 缺少 sequenceModel fail-fast
- openStages 默认/显式空/显式值 3 种语义
- activeTabs 默认/显式空/显式值 3 种语义
- interface 展开身份匹配、segmentation/membership fail-fast
- overlayObstacles 包含 labels/activations/wires/StageRail 曲线、排除容器
- 不匹配接口目标无展开
- StageRail socket 身份：同短名输入/输出跨 Domain 必须保留精确 domain/interface，label 仅为呈现

测试命令：`cd "UI ENV" && node --test test/lib/diagram/scene/layout/sceneContract.test.mjs`

### 浏览器限制

本设计不直接产生浏览器行为；几何计算为纯函数，浏览器仅负责 SVG 渲染与屏幕变换。未验证场景：实际 SVG 布局视觉、overlay 路由曲线碰撞、浏览器字体度量差异。

### 依赖与责任

[flow-projection](../../_Backend-ENV/Compiler/flow-projection.md) projection semantics、主 Agent先确定的 [overlay-routing](overlay-routing.md) overlay routing obstacle interface（契约先定，不等待 [overlay-routing](overlay-routing.md) 实现）；不能用坐标反推调用语义。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

scene metadata/invalid id/filter/await 范围有固定测试；所有 route obstacle 由明确的几何接口传入。运行 Control scene/Diagram tests 和 UI typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
