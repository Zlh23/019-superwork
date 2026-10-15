# Domain Diagram


## 简介

Diagram 负责把已编译的流程模型呈现为 StageMap 与 Control Flow，包括浏览器端几何、SVG、Interface 展开、Overlay 与动画。它不负责整页怎么摆（Layout），也不负责诊断和批注（Review）。

图放在 Layout 右卡片的 STAGES / CONTROL 槽位里；选择结果交给 Context 管理统一 Focus。

## 维护状态

1. 每个图实例的场景索引与绘制代次。

2. 宿主几何与 StageMap 异步布局结果。

3. 动画会话与清理资源；均为瞬时显示状态，不是业务流程状态。

4. Focus 由 Context 提供，不在 Diagram 独立保存。

## 边界

消费 Backend 的逻辑流程模型，负责浏览器端几何、StageMap 布局、SVG、Overlay 曲线与动画；不读文档、不改 FlowIR、不持有项目选择、不管分栏比例。Backend 不提供浏览器尺寸或像素几何。

## 源码归属

源码由本 Domain 的内部设计文件分别认领；本主文件不重复列源码。

## 实现契约

### 目标与不变量

- StageMap 与 Control Flow 消费编译后的逻辑关系，并分别在浏览器计算几何。
- Backend FlowViewModel 交付 sequenceModel、executionTree、流程关系与语义身份；UI Diagram 据此生成绘制场景。几何坐标不能反向决定调用或流程顺序。
- Stage IO 与伪代码引线都是 **overlay**：关心如何锚到 scene、如何绕障画贝塞尔虚线（见 `overlayRouter`）。
- Interface 展开只增虚线框与 expand 锚点；不画 exit 假注释；伪代码正文在 Documents 阅读界面。

### Overlay 依赖

布局提供最终占位快照，Documents 引线与 Stage IO 共用 [曲线避让内部设计](overlay-routing.md)。具体候选、端点和碰撞算法不在 Domain 主文件重复。

### 关注点

| 关心 | 不关心 |
| --- | --- |
| 自制流程图元素、activation、Stage rail、overlay 曲线怎么画 | 左右卡片如何分割、项目如何加载 |
| morph / 光点 / reveal 时间轴 | Present 问答浮层 |

### Interface 落地

`acceptFlowProjection()` 接收 `App.In.FlowProjection`，只验证并返回服务端 FlowViewModel，缺少模型或 executionTree 时明确报错；不能调用浏览器编译器补齐。目标重构将 `routeOverlayCurvePlan(from, to, obstacles, options)` 收敛为 Diagram 向 Documents/Annotations 提供的公开通用曲线路由能力；调用方提供终点和最终布局障碍，Diagram 返回路径计划，不接管调用方的目标解析或批注语义。目标接口在其实现设计验收前不提前启用。

### 内部功能单位

- [Control Flow 绘制与交互](sequence-flow.md)：场景接收、SVG、身份登记与交互。
- [Flow 动画](flow-animation.md)：变形、揭示、光点和取消。
- [StageMap](stage-map.md)：状态目录、包含关系与转移的展示。
- [视口与 Overlay](overlay-routing.md)：缩放、IO、展开锚点和跨面板曲线避让。

Control Flow 拆为三个相互协作的内部设计，StageMap 保持独立；不新增 Domain 或公开 Interface。源码数量不能代替边界判断；UI 不再次解释编译文案。

### 重构目标结构与职责

逻辑语义来自 Backend，明确 StageMap 模型/布局、Control scene、routing、绘制/交互、动画所有权；Documents 与 Annotations 只消费声明的 overlay 路由能力，不深导入私有实现。此文件是 Diagram 唯一正式索引；历史导航页 `view.md` 已退役，不承担源码归属。

### 内部设计归属

[flow-animation](flow-animation.md)、[geometry-control-scene](geometry-control-scene.md)、[geometry-stage-map](geometry-stage-map.md)、[overlay-routing](overlay-routing.md)、[sequence-flow](sequence-flow.md)、[stage-map](stage-map.md)。

### 当前实现与迁移

UI ENV/src/Diagram/StageMap.tsx、stageMapModel.ts、geometry/stageMapLayout.ts、FlowDiagram.tsx、scene/**、overlayRouter.ts、morphSvg.ts、pathSpark.ts。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### U-15 导航页退役

`Diagram.md` 是 Diagram Domain 的唯一正式入口和内部设计索引。旧 `view.md` 只重复该索引，没有独立设计契约或源码 owner，现已删除；其有效子设计链接集中保留在本页的[内部设计归属](#内部设计归属)目录。ProjectDocuments 对历史 `view.md` 文件名的通用排除属于读取/源码投影兼容规则，不表示 Diagram 仍有第二个入口；该 loader 归属由 Backend ProjectDocuments 设计维护。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
