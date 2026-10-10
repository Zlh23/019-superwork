# Scene 几何布局

实现文件：`UI ENV/src/Diagram/scene/layout/**`、`UI ENV/src/Diagram/scene/awaitBars.ts`、`UI ENV/src/Diagram/scene/buildMeta.ts`、`UI ENV/src/Diagram/scene/types.ts`、`UI ENV/src/Diagram/scene/visibleInterfaces.ts`、`UI ENV/src/Diagram/overlayRouter.ts`

## 简要描述

`sequenceModel → FlowScene` 负责空间投影。Environment 外框、Domain 车道、Message、frame、Stage rail 与 Interface 展开框/锚点必须参与同一套几何约束，不能在主图完成后再把某个元素当装饰叠上去。

布局先建立 actor 与时序行，再计算刚性组和预留通道，最后绑定真实锚点。所有位置来自语义身份与显式约束，不按距离猜归属。

## Environment 与 Domain

- Environment 外框始终包住自己的成员 Domain，并以成员车道为中心。
- 从左到右阅读序固定为 **UI → Backend → Agent**（Human 仍在更左）；不跟文档声明顺序漂移。
- 折叠 stub 原位替换成员车道，不改变其他 Environment 顺序。
- frame、标签和 Interface 展开几何必须计入外框与相邻刚性组的防碰撞范围。相邻 Domain 车道间距不得小于两侧 Interface 实际半宽之和加消息通道；水平压缩不能让接口框盖住调用方。
- 端口只在最终几何稳定后贴边，但其所需空间必须提前预留。Interface 实际宽度必须先确定并计入 Environment 围界，避免接口外缘越过端口导致箭头反向折返。

## Stage rail（右侧 overlay）

Stage IO 是**宿主像素 overlay**，不进入主 SVG 的 contain-fit；输入与输出**同在宿主最右侧一栏**；主图在右侧预留后居中。

- 右栏贴宿主最右边，与右卡片 CONTROL 宿主一体，不是主图旁的悬浮卡片；不再使用左侧 input 栏。
- 侧栏底板高度跟 sock 内容；全高只保留内侧描边。chrome 在主图之下、曲线在主图之上，不得挡住主图左上角 frame kind 标签。
- 均为 1:1 宿主像素，不随主图缩放；主图只在中间剩余区域 contain-fit。
- 连线同属曲线层：主图侧锚点经 CTM 映射到宿主坐标，再与对应侧孔以三次贝塞尔虚线+箭头相连（始终有弓度）。
- **input → interface 右上角外侧**；**output ← 匹配的 out interface 右下角外侧**（角外留小间隙）；无匹配则落到本 Stage 最后一个 interface。与同行普通消息的左右中线端点错开，不得叠在同一点。时序图**不**再画 Stage-out「exit」假注释。
- 指向 interface 的 Message 标签不得画进框内：竖直在框顶/框底外侧，水平取埠↔外缘的开阔中段。
- 多条进出线按终点 Y 排序后分道（固定水平间距），不得交叉重叠。
- 离开 `switch` 菱形占独立时序行，落在主图 value 生产 Domain 车道（如 Compiler），并参与 `uniformVerticalRhythm`；不在右侧 IO 外栏。
- `reserveStageRailSpace` 只登记右侧宽度，`connectStageRail` 只绑定 scene 锚点。
- Stage 展开粒子树把 IO 编进去：先 input 孔与入边，再主图 lit/消息，output 随光点 Y 依次出现（见 animation.md）。

## 激活条

激活线回答控制脊的阅读问题，不回答 StageMap 拓扑。读者要看出：**谁正在推进**（lit）、**谁在等回程**（await bar）；光点/动画只能沿上述真实区间走。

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
`switch`，并引用 sequenceModel 投影后仍稳定的元素 id。兼容字段 `fromMessageId /
toMessageId` 只服务旧消费者，不能成为新的语义源。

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

### Interface 伪代码组锚点

左栏普通伪代码组只解释“上一个已画结构之后、下一个已画结构之前”的内部执行。Interface 展开时，每组从卡片右缘拉真实虚线，终点是该组对应的 **`interface-expand-anchor`**（展开 overlay 上的分组锚点），不得指向 Message、Interface 标题框、switch/case、`await` bar 或任意空白。多个组按 `data-group` 序与锚点一一对应；找不到匹配锚点时不画线，不得吸附到最近节点或任意坐标补救。图中已画的 Message、Interface、switch/case、`return` 等只用于夹定分组区间；**不再**用图上「exit」假注释夹定。

### Overlay 占位快照与避让

Control Flow 完成全部 refit、pin、activation 与 Stage IO 连接后，必须保留一份 `overlayObstacles` 最终布局快照。快照记录节点、标签块、激活条和消息线的实际矩形；Environment、Frame 与 Interface 展开范围框只是容器边界，不作为封死内部空间的实心障碍。

后绘制的 Interface 伪代码引线和 Stage input/output 引线必须共用同一个曲线路由器。路由器只输出连续的三次贝塞尔段，依据快照对候选曲线采样碰撞并选择可行走廊；不得由两种 overlay 各自猜布局，也不得退化成直角折线。端点所属元素允许接触，途中已有元素必须参与避让。跨栏说明线另受 `localOnly` 约束，只能在起终点的局部水平跨度中选路。

左栏伪代码分组的引线优先从卡片右边缘出发，起始切线必须严格沿该边缘向外法线；避障候选不得先向左回折。跨栏说明线使用局部路由：所有控制点必须位于卡片右缘与目标锚点形成的水平跨度内，不得绕到目标背后或整图外围。路由同时以工作台可视矩形为硬边界，不得越出页面；每条已画引线会采样成为后续引线的障碍，因此多条曲线不得复用或重叠同一路径。Interface 展开范围只画上下两条横向圆角括号，保留四角的短圆弧端部，但不画左右两条长竖边。

Overlay 的更新源是**连接元素的实际几何位置**，不是造成位置变化的某一种输入事件。实现必须持续比较源伪代码组与目标 `interface-expand-anchor` 的视口矩形；任一端点的位置或尺寸变化时才重画。滚动、分栏拖动、内容展开、SVG morph 和 fit 都只是可能改变几何的原因，不得分别维护一组易遗漏的事件订阅，也不得依赖固定的滚动容器名单。

### 验收：Plan Stage

可见序列：

`Agent.interface Plan` → `Agent→Compiler Request`（与 `Compiler.interface validatePlan` 同行）→ `switch` → `Compiler→Agent Result` → `Compiler→Workspace Snapshot`（不创建 Layout.acceptProject 接口；项目接纳属于 Update 内部回程）

期望：

- **Agent**：interface → Request 为 lit；Request → Result 为 await；Result 之后若无本 Domain 后续则不再 lit
- **Compiler**：Request → Result 为一段 lit（含 validatePlan 与菱形）；Result → Snapshot 为下一段 lit
- **Layout**：不得为快照接纳伪造公开接口端点；Update 请求的回程按该调用者的真实 await / stay 端点绘制，Plan 不凭空展开 Update 私有续体
- 「有错误」立刻离开时：Compiler lit 止于菱形，不出现 Result 之后的 Snapshot 段（与投影分支一致）

## Domain switch 文案

- 立刻离开（如「有错误」）：文案挂在 Stage **输出**虚线上，靠近菱形一端，颜色同输出琥珀。
- 继续（如「通过」）：文案贴 Domain **时间线**上、菱形下端本侧，颜色同 Domain。

## Interface 展开对照

- 展开只增加虚线范围框与分组锚点（`interface-expand-anchor`），不移动原始 Message 和 activation。
- 伪代码正文在左栏（Layout 文档读面）；从分组卡片拉真实虚线指向对应 expand 锚点，见 [docs-surface.md](../Layout/docs-surface.md)。
- 分段规则仍按相邻真实 Message / 跨域调用边界，左右共用同一分组序。
- 不再预留左侧旁注栏宽；不用角标编号；不画 Stage-out「exit」假注释。

## 伪代码

```pseudo
scene = placeActorsAndTimelineRows(sequenceModel)
stayEdges = deriveStayEdges(sequenceModel, awaitSpans)
lit = projectAnchorsByStableId(stayEdges, scene)
reserveStageRailSpace(scene, stageMeta)
placeFramesAndInterfaceNotes(scene)
refitEnvironmentBoxes(scene)
pinPortsToFinalBorders(scene)
connectStageRail(scene, stageMeta)
assertNoRigidGroupCollision(scene)
```

## 事件结束锚点

L3 的 Stage output 可携带 sourceDomain/sourceEvent。存在时出口线必须从匹配事件标签的右下方离开，不能退回阶段入口或最后一个无关 Interface；匹配目标缺失时保留未连接端口。没有事件来源的既有确定性出口沿用 Interface 锚点。
