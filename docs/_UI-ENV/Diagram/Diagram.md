# Domain Diagram

实现文件：`UI ENV/src/Diagram/index.ts`

## 简介

Diagram 只回答一件事：**自制流程图怎么画**——StageMap、控制脊时序 SVG、Stage IO overlay、
Interface 展开框/锚点、伪代码引线 overlay、morph 与光点。它不负责整页怎么摆（Layout），也不负责问答浮层（Floating）。

图放在 Layout 右卡片的 STAGES / CONTROL 槽位里；选择结果只回写 Layout 的文档焦点。

## to do

不拥有业务状态；读取 FlowIR + WorkspaceViewState，并向服务端请求 FlowViewModel。组件只保存 render generation、宿主滚动、动画清理与 StageMap 异步 layout 结果。

## 历史

（暂无）

## 边界

消费服务端 L3 投影，负责 L4 几何、SVG、overlay 曲线与动画；不读 docs 文件、不改 FlowIR、不持有项目选择、不管分栏比例。

## 源码归属

源码由本 Domain 的内部设计文件分别认领；本主文件不重复列源码。

## 实现契约

### 目标与不变量

- StageMap 与时序图共享 FlowIR，但分别算几何。
- sequenceModel 是 CONTROL 唯一输入；坐标不能反向决定调用。
- Stage IO 与伪代码引线都是 **overlay**：关心如何锚到 scene、如何绕障画贝塞尔虚线（见 `overlayRouter`）。
- Interface 展开只增虚线框与 expand 锚点；不画 exit 假注释；伪代码正文在 Layout 左栏。

### Overlay 路由契约

Control Flow 布局完成后，Diagram 必须保留最终的 `overlayObstacles` 快照，供所有后绘制 overlay 使用。快照只包含真实占位元素：Domain/Interface 节点、标签、activation 与消息线；Environment、Frame、Interface 展开括号是容器边界，不得把它们当成封闭障碍。

所有 overlay 曲线统一经过 `routeOverlayCurve`：

- 起点必须从所属元素边缘向外法线离开；伪代码卡片优先从右边缘向右离开。
- 跨栏伪代码线只能在卡片右缘与目标 `interface-expand-anchor` 之间的局部范围内弯曲，不得绕到目标背面或整张图外围。
- Stage input/output 与伪代码线均受宿主可视边界限制，不得越出页面。
- 已绘制曲线的采样点会加入后续障碍，曲线之间不得重叠或复用同一通道。
- 输出必须是连续三次贝塞尔路径；不能退化成直角折线，也不能用曲线越界来“绕开”布局冲突。

这套契约属于 Diagram 的内部实现契约，不由组件自行发明避让规则。

### 关注点

| 关心 | 不关心 |
| --- | --- |
| 自制流程图元素、activation、Stage rail、overlay 曲线怎么画 | 左右卡片如何分割、项目如何加载 |
| morph / 光点 / reveal 时间轴 | Floating 问答浮层 |

### Interface 落地

`acceptFlowProjection()` 接收 `App.In.FlowProjection`，只验证并返回服务端 FlowViewModel，缺少模型或 executionTree 时明确报错；不能调用浏览器编译器补齐。
