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
- layout/stageRailGeometry.ts：Stage IO 占位、端口、接口锚点连接及给 StageMap 的端口阅读顺序。
- layout/expandInterfaceInScene.ts：按接口目标和 membership 找到调用消息范围，把非调用说明组安排在其间；提供展开框与分组锚点，不添加业务消息。
- layout/overlayGeometry.ts：保存最终节点、激活和连线的占位矩形，供浏览器 Overlay 路由使用。
- messageLabelPlace.ts：根据消息端点及 Interface 框安排标签主图位置。
- drawingElements.ts：为场景绘制部件提供身份、角色和归属，UI 直接登记。
- domainColors.ts、palette.ts：Domain 配色分配与固定语义配色，不决定业务分支。
- metrics.ts：文字宽度估计和参与者标签尺寸策略，不读取浏览器字体测量。
- environmentDisplay.ts：只处理显示名称，内部语义名称保留。

## 展开与浏览器边界

展开依赖真实步骤、segmentation 与 membership；分组或归属缺失时报错。找到的接口当前不可见时返回空展开目标，不改挂到相邻接口。步骤文字仍在左侧，图中仅展示展开空间及连接锚点。浏览器可做屏幕变换和宿主 Overlay 避让，不得重新解释执行树。

## 当前限制与优化依据

projectScene 仍从 hop 标签文本提取载荷／事件显示长度；结构化显示字段尚未完全闭合。overlayGeometry 的 activation 障碍 ID 按数组位置生成，不能当稳定语义身份。finalizeScene 存在重复 fit 和 realign，以及临时／最终 await 计算。展开发生在障碍快照之后，需要复查展开范围是否应进入避让。逻辑 FlowViewModel 不包含浏览器场景类型，几何结果由 UI 单独持有。以上保持 OPEN，不以现有测试通过宣称消失。

## 验收场景

Plan、Build 与生命周期页面；多个 Environment 折叠与接口展开；异步等待、Human 范围、分支、长标签、Stage IO、Overlay 障碍与源码连接。应比较消息方向、文字位置、激活范围和布局边界；单纯请求成功不能代替画面验证。后续优化每次移除一条重复计算链，保留这些场景的几何证据。
