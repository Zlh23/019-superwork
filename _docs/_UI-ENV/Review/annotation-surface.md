# 批注工具条与空间层

实现 Interface：`runAnnotations()`、`readAnnotations()`、`revealAnnotation()`、`chooseAnnotation()`

实现文件：`UI ENV/src/Review/components/AnnotationWorkspace.tsx`、`UI ENV/src/Review/annotationLayout.ts`、`UI ENV/src/Review/annotation.css`

建立长期 Annotation 观察器，并在运行期读取 AnnotationView、呈现标签和 overlay。`runAnnotations()` 在 Start 中只负责让观察器就绪；后续读取与揭示不阻塞 Start 初始化完成。

## 状态

`selectedId` 与揭示 revision 是瞬时浏览器状态；只有 `manualOffsets` 按项目保存于 `localStorage`。这些视图状态不回写 AnnotationSet；服务端 AnnotationSet 是批注事实。`targetAvailable` 每次由真实 DOM/SVG 目标解析得出。Annotation 没有 hidden 状态。

## 显示状态

| 目标 | 工具条 | Overlay |
| --- | --- | --- |
| 不可见 | 保留并变暗 | 不显示 |
| 可见 | 高亮或正常 | 始终显示 |

左键点击任意标签都会发起揭示。目标随后消失时 Overlay 必须随之消失，但批注和标签不会被删除；产品不提供手动隐藏。

批注可落到 Control Flow 的真实消息、switch、激活段等元素，也可落到内部设计中的单条原始步骤。揭示时先完成 Stage / 文档 / Interface 导航，再解析 `flowElementId` 或 `stepId`；不得因为 target 同时含有 Stage 就退化为框住 StageMap 卡片。

## 目标规范化与揭示

Interface 名忽略声明前缀及参数；InternalFile 忽略 `__document__:` 前缀、目录和 `.md` 后缀；Environment 忽略末尾 `ENV` 与相邻空白。导航解析和 DOM 目标匹配共用规范化规则。多个候选并存时，选择满足完整语义链且面积最小的可见元素；当前没有命中只表示目标暂不可见。

左键先设置 `selectedId`，再把 AnnotationTarget 交给 Context 统一更新所需 Stage、Environment、Domain、内部设计与 Interface。相同 Focus 的重复请求仍增加揭示 revision；页面完成切换后重新解析真实目标，目标出现才挂载 Overlay。集合替换时按 annotation id 保留仍存在条目的视图偏移，移除已不存在条目的影响；不产生隐藏状态。

## 统一布局约束

所有可见卡片在同一布局批次内放置。`placement` 是偏好，避碰与工作台可视边界优先；卡片避开工具条、页签、目标和关键节点，所有箭头复用同一障碍快照并按集合顺序分道。拖动保存卡片相对目标中心的 offset，目标移动时卡片跟随。卡片与路径都不得越过工作台可视边界。

## 几何更新

组件使用 `ResizeObserver`、`MutationObserver` 与 `IntersectionObserver` 监听宿主、目标和卡片失效；回调只合并请求一次 animation frame。每次 frame 比较目标矩形和工作台尺寸的几何签名，变化才更新布局版本；观察器触发后持续到几何连续稳定，覆盖抽屉拖动、SVG fit 与动画，而不再按 32ms 永久轮询整个页面。

同一布局版本中先收集全部目标与障碍，再一次放置全部卡片，最后为每条箭头复用该快照。任何一条箭头都不得使用上一帧卡片位置。

卡片不得固定高度。首次布局使用按文案长度计算的保守高度；HTML 卡片以 `height:auto` 渲染完整正文，布局 effect 读取真实 `getBoundingClientRect()`，尺寸变化后只更新对应 annotation id 的测量值并重新布局。箭头与其他卡片必须使用测量后的真实矩形。

Debug 注释的卡片正文分为“问题”与“可选方案”。方案使用可反选的单选语义：点击其他方案会改选，再次点击当前方案会清除选择；点击方案不得触发卡片拖动。写入成功后使用 Backend 返回的 AnnotationView 更新当前集合；顶部未选择时显示“未选”，已选择时只显示方案标题。

描述注释只显示标题与说明正文，没有方案区，也不显示“未选”。Debug 注释的标签、菱形、目标框、箭头和卡片边框统一为红色；描述注释的同一组视觉元素统一为蓝色。severity 不参与颜色计算。

Annotation 调用路由器时设置局部最大绕行距离。只有进入“起终点包围盒向外扩展该距离”范围的障碍参与走廊边界计算；更远障碍仍不能把中间控制点拉走。双曲线候选穿过中间点时，前段末控制点与后段首控制点分居中间点两侧并共线，避免零切线和 V 形尖角。

组件以 annotation id 保存 `routeCandidateId`。每次几何更新仍重算该候选的端点与控制点，但不重新任意选择拓扑；路由器使用滞回比较决定是否保留候选：同一碰撞等级且长度劣化仍在阈值内时保留上一候选；只有真实碰撞或明显变差才切换，避免亚像素移动引发逐帧跳变。该状态只稳定动画帧，不进入 AnnotationSet，也不持久化。

目标元素矩形先向四周扩展 4px，形成 `rx=7` 的类型配色虚线圆角高亮框。箭头路由前，以卡片中心与高亮框中心形成方向向量，并分别对 `radius=8` 的卡片和 `radius=7` 的高亮框做射线—圆角矩形边界求交。每个锚点同时输出坐标与外法向；直边使用轴向外法向，圆角使用圆心到交点的径向外法向；首控制点沿卡片法向离开，末控制点位于目标框法向一侧，使曲线沿正确切线进入圆角边界。箭头端点圆落在虚线框边缘，不能落在真实元素边缘、普通矩形角点或中心。

## 伪代码

```pseudo
runAnnotations()
  $ 注册按项目读取集合的 timer；首次检查作为独立 AnnotationPollRequested 事件发起 : AnnotationWorkspace.tsx
  $ 注册目标 Mutation/Resize/Intersection 观察器，几何变化合并为 animation frame : AnnotationWorkspace.tsx
  $ 注册 cleanup：清 timer、断开观察器、取消 frame，项目变化或卸载后忽略迟到结果 : AnnotationWorkspace.tsx

readAnnotations()
  $ 没有选中项目时清空当前集合，不发送读取请求 : AnnotationWorkspace.tsx
  App.out AnnotationPoll : AnnotationWorkspace.tsx
  await AnnotationView : AnnotationWorkspace.tsx
    $ 仍属于当前项目且未卸载才接纳集合；读取失败留待下一轮重试 : AnnotationWorkspace.tsx
    $ 可见目标投影 overlay，不可见目标保留暗标签；几何更新不重编译项目 : AnnotationWorkspace.tsx

revealAnnotation()
  $ Human 点击标签；记录 selectedId 并取得语义目标 : AnnotationWorkspace.tsx
  Context.revealAnnotation({{AnnotationTarget}}) : AnnotationWorkspace.tsx
  $ 导航提交后由目标观察器重新解析；目标出现才投影卡片、目标框与箭头 : AnnotationWorkspace.tsx

chooseAnnotation()
  $ Human 选择或反选 Debug 方案；记录请求所属项目和集合 : AnnotationWorkspace.tsx
  App.out AnnotationSelection : AnnotationWorkspace.tsx
  await AnnotationView : AnnotationWorkspace.tsx
    $ 仅在项目、集合和请求仍有效时用返回值更新选择；失败保留原集合 : AnnotationWorkspace.tsx
```

细粒度定位消费 Backend 编译快照提供的 `stepId` 与 `flowElementId`。服务端拒绝不存在或归属不符的目标；UI 只在当前文档或流程元素实际出现时绘制 Overlay。

整理未使用的导入、局部变量与常量，不保留旧阅读界面占位；现有对外参数契约保持，不将未使用声明清理当作新业务行为。

浏览器批注状态的字段契约为 {{AnnotationViewState}}；布局器返回 {{AnnotationCardLayout}}，连接计算返回 {{AnnotationEdgeEndpoints}}。导航结果使用 {{AnnotationNavigation}}，由 Context 解析，Review 只消费结果。

## 重构目标与实现迁移

该设计承担：完整登记旧批注内部设计的能力、状态与认领到新设计的迁移，核对来源文档与旧归属收口。

### 目标契约

逐项梳理旧设计的读取/方案选择/揭示、观察器、布局与瞬时状态契约，形成到 [annotation-workflow](../Annotations/annotation-workflow.md) 的迁移映射。[annotation-workflow](../Annotations/annotation-workflow.md) 承担新实现；本卡维护旧设计迁移说明、有效链接及退役状态，核对旧认领/旧接口没有残余或丢失行为。若保留 Review 而不拆分，本卡直接承担原设计的完整调整，并记录 [annotation-workflow](../Annotations/annotation-workflow.md) 不新增的结论。

### 审查基线与实现差距

Backend target validation、Context 导航和 UI DOM 查找的大小写/参数/`·`/basename 规范化不一致；`revealRevision` 文档存在但具体由 Context Focus revision 驱动；route candidate map 未按 project/set 生命周期重置；MutationObserver 未监听 step/flow identity attributes；Review 组件生命周期测试未归入 UI test tree。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[Review](Review.md)→[Annotations](../Annotations/Annotations.md) 的归属映射、[call-structure](../../_Backend-ENV/Compiler/call-structure.md)/[annotation-session](../../_Backend-ENV/DesignReview/annotation-session.md) 身份与 [project-context](../Context/project-context.md) 导航契约先明确；本卡收口依赖 [annotation-workflow](../Annotations/annotation-workflow.md) 接纳后的实际证据。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

原每项行为、类型、测试和源码都有目标 owner；无重复认领/死链接；旧文档保留或退役有独立结论。迁移后的用户行为由 [annotation-workflow](../Annotations/annotation-workflow.md) 测试与主 Agent整体验收证明。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 源码变更计划

来源设计记录待移动动作，目标 [批注工作流](../Annotations/annotation-workflow.md)已提前认领新路径。旧源码目前仍存在；以下都是 pending，没有发生文件系统移动。目标实现和来源退役协作，不重复执行同一移动。

```source-changes
- id: annotations-workspace-move
  action: move
  status: pending
  path: UI ENV/src/Review/components/AnnotationWorkspace.tsx
  target: UI ENV/src/Annotations/components/AnnotationWorkspace.tsx
  targetDesign: _docs/_UI-ENV/Annotations/annotation-workflow.md
  reason: 批注工作流归入 Annotations
  verification: [批注读写与揭示行为, Context 公开导航, 唯一 owner]
- id: annotations-layout-move
  action: move
  status: pending
  path: UI ENV/src/Review/annotationLayout.ts
  target: UI ENV/src/Annotations/annotationLayout.ts
  targetDesign: _docs/_UI-ENV/Annotations/annotation-workflow.md
  reason: 批注卡片几何属于同一工作流
  verification: [几何测试, 导入更新, 唯一 owner]
- id: annotations-style-move
  action: move
  status: pending
  path: UI ENV/src/Review/annotation.css
  target: UI ENV/src/Annotations/annotation.css
  targetDesign: _docs/_UI-ENV/Annotations/annotation-workflow.md
  reason: 样式随批注能力迁移
  verification: [样式挂载更新, 真实空间层阅读, 唯一 owner]
```
