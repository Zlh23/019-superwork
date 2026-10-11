# Domain Diagram


## 简介

Diagram 负责把已编译的流程模型呈现为 StageMap 与 Control Flow，包括浏览器端几何、SVG、Interface 展开、Overlay 与动画。它不负责整页怎么摆（Layout），也不负责诊断和批注（Review）。

图放在 Layout 右卡片的 STAGES / CONTROL 槽位里；选择结果交给 Context 管理统一 Focus。

## 维护状态

1. 每个图实例的场景索引与绘制代次。

2. 宿主几何与 StageMap 异步布局结果。

3. 动画会话与清理资源；均为瞬时显示状态，不是业务流程状态。

4. Focus 由 Context 提供，不在 Diagram 独立保存。

## to do

不拥有业务状态；读取 Context 提供的查看状态并消费 Backend 的逻辑流程模型。组件只保存 render generation、宿主滚动、动画清理和浏览器端布局结果。

## 历史

（暂无）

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

`acceptFlowProjection()` 接收 `App.In.FlowProjection`，只验证并返回服务端 FlowViewModel，缺少模型或 executionTree 时明确报错；不能调用浏览器编译器补齐。

### 内部功能单位

- [Control Flow 绘制与交互](sequence-flow.md)：场景接收、SVG、身份登记与交互。
- [Flow 动画](flow-animation.md)：变形、揭示、光点和取消。
- [StageMap](stage-map.md)：状态目录、包含关系与转移的展示。
- [视口与 Overlay](overlay-routing.md)：缩放、IO、展开锚点和跨面板曲线避让。

Control Flow 拆为三个相互协作的内部设计，StageMap 保持独立；不新增 Domain 或公开 Interface。源码数量不能代替边界判断；UI 不再次解释编译文案。所有身份稳定性和旧语义缺口以 Problem Audit 为准。
