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

renderScene 分别调用参与者与车道 participants、调用与接口 calls、范围与分支 ranges。基础图元与颜色不解释业务语义；只用于范围绘制的辅助函数留在 ranges，而非基础图元集合。无生产者的历史格式化函数与兼容占位不保留。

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

单纯 Domain Focus 不触发投影或整图动画。Stage、事件、Environment 折叠和 Interface 展开改变查看范围，才请求新投影。端口顺序协调只重排后端声明的孔，按项目隔离，切项目不提供旧项目顺序；未选择事件不能擅自执行首项。Pending 区域使用 data-pending-stage 定位，不匹配正文。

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

检查五个 Stage、不同 Environment 折叠、跨项目消息方向、标签位置、展开与源码跳转。选择不改变既有视口；执行树和场景经传输不被重新解释。测试位于 UI ENV/test；当前证据只记录在 Progress，未闭合身份与浏览器场景只记录在 Problem Audit。
