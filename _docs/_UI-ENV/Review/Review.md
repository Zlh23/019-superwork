# Domain Review

> **Domain 退役状态（U-16/U-17）**：Review 已不再承载活动 UI、公开 Interface、类型或源码 owner。本文下方的实现契约是旧设计历史，仅用于解释迁移来源，不构成当前运行时要求。批注由 [Annotations](../Annotations/Annotations.md) 与 [annotation-workflow](../Annotations/annotation-workflow.md) 负责；检查面由 [ProjectInspector](../ProjectInspector/ProjectInspector.md) 与 [inspection-surface](../ProjectInspector/inspection-surface.md) 负责；Layout 通过二者公开 renderer 组合。逐项迁移/退役记录见 [annotation-surface](annotation-surface.md) 与 [notification-surface](notification-surface.md)。

## 简介

Review 负责项目评审交互：统一错误、警告与批注入口，读取批注和提交方案选择。批注是其中一种评审材料。Agent 只说明批注内容和目标的语义身份；UI 把它投影为顶部索引标签、目标高亮框、说明卡片与指向目标的曲线。

它不是普通消息列表：一条批注只有在其目标真实出现在当前页面时才形成 Overlay；目标尚未出现时，标签仍然保留并可作为导航入口。

## 维护状态

1. 浮动栏当前 Tab、展开状态与拖动位置。

2. 批注显示偏移与目标观察资源。

3. 测试关注位置由 Context Focus 提供；批注集合与方案选择由 Backend Review 保存。

## 边界

负责轮询 AnnotationView、解析 DOM/SVG 目标、统一布局批注卡片与曲线。它不创造第二套文档导航状态，不保存项目语义，也不允许 Agent 指定绝对像素。

## 源码归属

源码由内部设计文件认领；本主文件不重复列源码。

## 实现契约

### 产品结构

Annotation 只有两个阅读界面，二者共享同一个有序 AnnotationSet：

1. **顶部工具条**：始终列出集合中的全部批注，是批注目录和导航入口。
2. **空间 Overlay**：仅为当前真实可见且可解析的批注绘制目标框、箭头和卡片。

批注分为两种。**Debug 注释**使用红色，卡片上半部分显示待调试问题、下半部分显示候选方案，Human 的选择立即写回 Backend。**描述注释**使用蓝色，只显示说明正文，没有候选方案和选择状态。两者共享目标定位、空间布局、导航和稳定编号机制。

工具条不是 Overlay 的开关集合。目标暂不可见或页面尚未切换时，标签仍必须存在。

### 三层状态

- **服务端事实**：AnnotationSet、批注文案、顺序和语义目标，由 Backend 提供，浏览器不得改写。
- **浏览器视图状态**：`selectedId` 与揭示 revision 是瞬时状态；只有 `manualOffsets` 按项目保存在浏览器。它们不改变批注事实。产品不存在隐藏状态，目标可见时 Overlay 必须显示。
- **瞬时几何投影**：目标框、障碍物、卡片位置和箭头路径，由当前 DOM/SVG 每帧派生，不持久化。

集合被新 set 原子替换后，UI 以 annotation id 为键保留仍存在条目的本地选中与拖动偏移；已经不存在的 id 不得继续影响新集合。

### 语义目标与导航

批注只使用语义目标身份；最细身份优先，当前页面找不到目标只表示暂不可见。左键标签请求揭示目标，由 Context 统一解析并更新 Workspace Focus 与 Stage；Annotation 不建立第二套导航状态。同一目标的重复点击也必须触发新的揭示请求。

产品没有隐藏操作。右键不得改变批注状态；目标可见时 Overlay 必须显示。目标规范化与匹配、几何观察、统一避障布局、端点和路由细节由 [批注工具条与空间层](./annotation-surface.md) 唯一维护；数据形状见 [types.md](./types.md)。方案选择请求使用 `{{AnnotationChoiceRequest}}`。

### 视觉语言

- Debug 注释统一为红色，描述注释统一为蓝色；severity 只表达语义，不参与颜色计算。
- 每条批注按 AnnotationSet 原始顺序获得从 1 开始的稳定序号。
- 工具条标签与卡片标题前显示同一个类型配色菱形序号。
- 只有 Debug 注释显示“未选”或已选方案标题；描述注释不显示选择状态。
- 不可见和选中状态只能用透明度、虚线、明暗及背景强调表达，不得换成 severity 配色。
- 导航、拖动、滚动以及目标可见性变化均不得重新编号。

### 目标与不变量

- 顶部工具条始终保留集合内全部标签；目标可见时标签高亮并显示 Overlay，目标不可见时标签变暗。
- 点击任意标签时先用 ProjectSnapshot 解析完整可达位置：Interface 反查所属内部设计与 Stage/tab，内部设计 id 规范化为文档页签身份；随后一次性更新唯一 Workspace Focus 与 Stage。目标真正出现后 Overlay 才自动挂载。
- 同一标签重复点击仍产生新的导航 revision，不能因为 Focus 字段表面相同而跳过重新揭示。
- 左键点击标签明确表示“揭示这条批注”；页面切换后必须使用规范化语义身份重新解析目标并自动挂载 Overlay。
- 卡片可拖动；保存的是相对目标的 offset，不是页面绝对坐标。
- 所有可见卡片由一个布局器统一放置；卡片不互相重叠，不越过视口，并避开目标、工具条、页签与图中关键节点；箭头复用同一障碍快照并按批注顺序分道。
- 方框、箭头和卡片订阅目标几何；滚动、分栏、fit 和 morph 只作为位置变化来源。
- 工具条标签、高亮框、箭头、端点和卡片边框只按 kind 分色：debug 红色，description 蓝色，不得按 severity 分色。`note / suggestion / warning` 只保留语义；不可见状态只通过透明度和明暗区分。
- 每条批注按 AnnotationSet 中的稳定顺序获得从 1 开始的序号。顶部标签与浮动卡片标题前必须显示同一个类型配色小菱形序号；导航、拖动和目标可见性变化不得重新编号。

### Interface 落地

`runAnnotations()` 只注册与释放观察器；`readAnnotations()`、`revealAnnotation()`、`chooseAnnotation()` 分别由读取、标签点击、方案选择事件独立触发，属于 Update。

跨 Domain 调用只有 `Context.revealAnnotation({{AnnotationTarget}})`。Annotation 负责提出“揭示目标”的意图，Context 负责把语义目标转换成全局 Workspace Focus 和 Stage 状态。

### 验收场景

1. 当前页面已有目标：标签高亮，自动显示与 kind 一致的目标框、箭头与卡片。
2. 当前页面没有目标：标签变暗且没有 Overlay；左键后切换到正确阅读界面，并在目标出现后显示 Overlay。
3. 对标签执行右键或其他非导航操作：批注不隐藏，目标可见时 Overlay 保持显示。
4. 用户滚动、拖动分栏、切换文档或图发生 morph：Overlay 跟随目标，不滞留在旧坐标。
5. 同时存在多条批注：编号稳定，卡片不重叠，曲线不完全重合，全部保持在工作台内。
6. Agent 提交新集合：旧集合被整体替换，不与新一轮混合；同 id 的本地视图偏移可以继续保留。

## 汇总入口与导航端口

ReviewWorkspace 组合通知与批注两种阅读界面，拥有通知分类与拖动。Context 只提供项目快照、宿主和导航回调，保持唯一 Workspace Focus/Stage；Review 不修改其私有状态。批注事实与编译诊断分别来自 Backend，不混写为同一集合。Diagram 仅提供通用曲线路由，评审内容与目标观察归 Review。

### 重构目标结构与职责

逐项把能力/状态/接口/类型/源码/测试映射到 Annotations、ProjectInspector、Layout；两边接纳后退役 Review 主入口及旧归属，不把旧卡合并消失。

### 内部设计归属

[annotation-surface](annotation-surface.md)、[notification-surface](notification-surface.md)（分别保留独立迁移/退役卡）。

### 当前实现与迁移

U-16 与 U-17 已完成来源核对和旧源码退役。`UI ENV/src/Review/` 不再是活动实现目录；Review 不声明公开 Interface，也不认领运行时源码。当前责任以本页顶部的 Annotations、ProjectInspector、Layout 映射为准；`types.md` 仅保留历史类型说明。

### 执行责任

本Domain的来源退役由 U-16、U-17 分别记录并经主 Agent独立验收。后续跨Domain执行编排见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。

### 退役条件

已满足：两个旧内部设计分别核对有效能力、类型、源码、测试与引用的迁出；Annotations/ProjectInspector 已接受，Layout 已经公开 renderer 接线；Review 运行时源文件已退役。历史实现契约仅供迁移追溯。
