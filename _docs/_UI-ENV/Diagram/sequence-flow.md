# Control Flow 绘制与交互

实现 Interface：`renderSequence()`、`acceptFlowProjection()`

实现文件：`UI ENV/src/Diagram/requestControlFlow.ts`、`UI ENV/src/Diagram/ControlFlowPanel.tsx`、`UI ENV/src/Diagram/FlowDiagram.tsx`、`UI ENV/src/Diagram/acceptFlowProjection.ts`、`UI ENV/src/Diagram/scene/types.ts`、`UI ENV/src/Diagram/scene/visibleInterfaces.ts`、`UI ENV/src/Diagram/scene/render/renderScene.ts`、`UI ENV/src/Diagram/scene/render/element.ts`、`UI ENV/src/Diagram/scene/render/handlers.ts`、`UI ENV/src/Diagram/scene/render/sceneIndex.ts`、`UI ENV/src/Diagram/scene/render/primitives.ts`、`UI ENV/src/Diagram/scene/render/layers/**`、`UI ENV/src/Diagram/messageColors.ts`、`UI ENV/src/Diagram/diagram.css`、`UI ENV/src/shared/palette.ts`、`UI ENV/src/shared/domainColors.ts`、`UI ENV/src/shared/envLabelStyle.ts`、`UI ENV/src/shared/diagramAnchors.ts`、`UI ENV/src/shared/environmentDisplay.ts`

接收服务端逻辑 FlowViewModel，在浏览器计算几何并绘制当前 Stage 的调用、跨 Environment 消息、返回、分支和激活区间，将选择与展开意图交给 Context。内部算法和普通伪代码正文留在 Documents；图中仅增加展开范围与分组锚点。

[Flow 动画](flow-animation.md)负责变形和执行顺序的视觉表现；[视口与 Overlay](overlay-routing.md)负责宿主缩放、IO 和跨面板几何。三份设计共同实现 Control Flow，StageMap 独立表达包含关系和转移，不新增公开 Interface。

## 逻辑数据与布局边界

- 主链为文档 → Compiler → sequenceModel / executionTree → UI 几何布局 → SVG。UI 不调用 project、emit 或 parse；浏览器负责布局。
- 接收模型版本 4、sequenceModel actors/rows、executionTree sequence/children。服务端不交付浏览器场景、尺寸、颜色或消息坐标；缺少逻辑契约明确报错，不重编译。
- 调用归属、Interface 目标、消息角色、selfLoop、actor.kind、展开 membership 和 segmentation 均由后端交付；不从文案、DOM 顺序或坐标推导。
- 每代请求使用 AbortSignal 与 generation。取消或过期响应不提交，不报为当前错误；当前请求失败清除旧 SVG/Overlay、可见接口和端口顺序后显示 alert。取消浏览器等待不承诺中断服务端同步编译。

## 绘制与身份登记

renderScene 分别调用参与者与车道 participants、调用与接口 calls、范围与分支 ranges。基础图元与颜色不解释业务语义；只用于范围绘制的辅助函数留在 ranges，而非基础图元集合。

绘制使用逻辑模型中的语义身份（如 callSite、message、interface、step）；SVG 图元身份和绘制部件由 UI 场景索引管理，不能反向用来解释流程。不同图元不得依靠同标签数组次序配对。主 SVG 保存原样 executionTree，首次布局建立元素、类型、绘制对象和执行路径索引，动画与 Overlay 共用；尺寸变化不重建语义身份和执行关系。

共享色板、Environment 展示名、标签样式和跨面板锚点常量由本设计唯一认领，Documents 直接消费 shared，不导入 Diagram 私有绘制模块。Environment 成员与最终主图配色直接读取 scene。

## 图形与阅读契约

- StageMap 回答状态如何转移；Control Flow 回答选定入口或事件的调用和数据如何推进；左栏解释 Interface 的内部步骤。三者不互相补造语义。
- 消息箭头读取最终端点，指向 Interface 外缘；标签读取 UI 布局坐标，载荷在上、端口在下，不覆盖接口框。消息角色只决定视觉颜色。
- lit 表示推进，await 表示等待回程；二者区间和稳定端点由 Compiler 决定。关闭或异步范围使用显式逻辑范围生成的 UI frame，UI 不寻找正文中的配对结束。
- Environment 框包住成员，折叠 stub 位于原槽位；主图不为 Stage 标题另留空行。参与者头尾、车道和范围框保留原有形状。
- 离开 switch 的菱形位于结果生产 Domain；立即离开 case 文案由 IO 曲线展示，继续 case 留在 Domain 车道。确定性转移不生成 switch。
- Interface 展开只增加范围和锚点，不在图内复制普通步骤或伪造 exit 注释；分组必须来自服务端，不能根据相邻消息重新划分。

## Context 与交互

面板消费 Context 快照、Stage 目录、查看状态、Focus 和导航回调；Diagram 不管理项目生命周期，Layout 只组合页面。Update 阶段行为与公开调用分开阅读；独立 handler 由事件选择器查看，异步 result 保持原请求续体。

单纯 Domain Focus 不触发投影或整图动画。Stage、事件、Environment 折叠和 Interface 展开改变查看范围，才请求新投影。端口顺序协调只重排后端声明的孔，按项目隔离，切项目不提供旧项目顺序；未选择事件不能擅自执行首项。

## 伪代码

```pseudo
renderSequence()
  App.out FlowProjectionRequest : FlowDiagram.tsx
  await FlowProjection : FlowDiagram.tsx
    handle Diagram.App.In.FlowProjection -> acceptFlowProjection() : acceptFlowProjection.ts
  $ 检查当前请求代次与必要逻辑数据；缺少数据直接报错 : FlowDiagram.tsx
  $ 由 UI 计算布局场景并绘制为 SVG，登记绘制与执行路径索引 : renderScene.ts
  $ 调用视口／Overlay 与动画能力提交图，完成后恢复滚动 : FlowDiagram.tsx
  $ 选择与展开通过 Context 回调更新查看范围；失败清理旧图并显示 alert : FlowDiagram.tsx

acceptFlowProjection()
  $ 验证模型版本、序列、执行树和逻辑身份 : acceptFlowProjection.ts
  $ 返回服务端模型原对象；不补语义或重新编译 : acceptFlowProjection.ts
```

## 验证边界

检查五个 Stage、不同 Environment 折叠、跨项目消息方向、标签位置、展开与源码跳转。选择不改变既有视口；执行树和场景经传输不被重新解释。自动化回归位于 UI ENV/test；页面行为由对应的项目验证场景覆盖。

## 重构目标与实现迁移

该设计承担：接纳 Control Flow 逻辑投影，组合场景/绘制/交互，把用户图形选择交给 Context。

### 目标契约

明确 Sequence Flow 是 Control Flow 视图的产品能力而非已退役 Present；在不破坏外部入口前提下统一函数/事件命名；修正文案归因；补跨项目 hop/消息方向和源码 reveal 行为测试。shared forwarding export 先核对消费者再决定移位/保留。

### 审查基线与实现差距

审查基线（2026-10-15）已落实：`present` 存活入口已重命名为 `requestControlFlow`，`PresentResult` 重命名为 `RequestControlFlowResult`；label position 文案已修正为 UI 布局坐标；calls.ts 两处"消息缺少服务端标签坐标"已修正为"消息缺少 UI 计算的标签布局几何"。shared forwarding export 已核对消费者：Documents 通过 `@/shared/environmentDisplay`、`@/shared/domainColors`、`@/shared/diagramAnchors` 直接消费；Diagram 通过 `@/shared/palette`、`@/shared/envLabelStyle` 直接消费。U-10 geometry 实现所有权不变，共享入口保留。

直接行为测试位于 `UI ENV/test/lib/diagram/sequenceFlow.test.mjs`（7 项），使用生产 `drawMessages`/`drawNotes` 函数覆盖跨 Environment hop 方向/箭头几何、hop 标签 UI 几何坐标、缺 labelPlacement 错误文本、接口源码 reveal 的精确 envName/domain/interface 目标。主 Agent 独立验证：上述直接测试 7/7 通过，`cd "UI ENV" && npm run typecheck` 通过，`git diff --check` 通过。UI 全量测试、build、文档验证器和浏览器视觉验收未运行。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[app-bridge](../../_Backend-ENV/Gateway/app-bridge.md) FlowProjection contract、[project-context](../Context/project-context.md) Context navigation interface；不能搬动 Documents consumer 到 Diagram private implementation。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

视图顺序/消息方向/跨项目交互与 Backend projection 一致；源码跳转可测试；重命名有兼容 re-export 依据或仓外确认。运行 Sequence tests/typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
