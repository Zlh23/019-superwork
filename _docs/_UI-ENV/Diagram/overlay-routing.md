# 视口与 Overlay

实现文件：`UI ENV/src/Diagram/fitSvg.ts`、`UI ENV/src/Diagram/overlayRouter.ts`、`UI ENV/src/Diagram/scene/render/viewport.ts`、`UI ENV/src/Diagram/scene/render/overlayNodes.ts`、`UI ENV/src/Diagram/scene/render/interfaceExpandOverlay.ts`、`UI ENV/src/Diagram/scene/render/stageRailOverlay.ts`

基于 UI 生成的浏览器场景与宿主尺寸，绘制 Stage IO、Interface 展开范围与锚点，并为 Documents 引线提供曲线避让。只计算浏览器空间几何，不生成流程身份、顺序、调用或转移。

## 视口与屏幕快照

新 SVG 在变形前测量一次最终内容边界，后续 fit 复用 viewBox，按宿主尺寸与右侧 IO 留白缩放；比例不超过 1，恢复原滚动。不能读取正在变形的元素盒子重设镜头。

投影等待期间保留旧图和其 IO 留白；lastScene 就绪后才应用新图预留。ResizeObserver 在变形中不重算 fit，失败后不使用旧 scene。分栏和窗口尺寸变化只更新几何，不重新请求投影或解释执行树。

每次布局共用一次 SVG CTM 和宿主矩形 mapper。Stage IO 和展开框使用同一坐标系；消息屏幕范围在展开布局中只测一次。更新通过稳定部件键复用节点、移除失效图元，并将 IO 元数据重映射到保留节点；匿名装饰的结构复用不成为语义身份。

## Stage IO

输入和输出都位于宿主右侧同一栏，使用宿主像素，不随主 SVG 缩放。底板在主图下，曲线与光点在上，主图在预留后居中。栏体跟 socket 内容高度，全高仅保留内侧描边。

- 只消费后端输入／输出 anchor 和 decisionAnchor；Interface 使用完整 interfaceTarget，事件使用显式 eventName。找不到目标保留孔，不连接附近或同名节点。
- 输入指向 Interface 右上角外侧；输出从编译终点右下角外侧离开，与普通消息的中线端点错开。后续消息或决策续行端点读取后端 continuationAnchor，不按 Y 选择。
- 同源多出口只错开孔位，不移动真实源端；同目标不同事件保留各自孔。离开 switch 位于结果生产 Domain，case 标签位于曲线菱形端。
- 两侧曲线共用绘制和播放管线，以方向、颜色、端点和时长配置区别；按端点 Y 分道只用于空间避让，不决定执行顺序。
- 已绘制的 curve 与 socket 节点建立一次绑定，播放不解析显示标签或逐次筛选整侧节点。统一恢复面板、节点和曲线可见性及虚线样式。
- IO 使用同一个真实 panel，不维护旧左栏／右栏重复引用。主图不保留第二套 StageRail 绘制分支。

IO 播放前后缀与取消契约见[Flow 动画](flow-animation.md)，此设计负责其曲线、标签与孔的几何实现。

## Interface 展开与左栏引线

展开只添加上下圆角括号和分组锚点，不移动主图时序元素。伪代码正文在 Documents；每组卡片连接对应 interface-expand-anchor，不指向消息、标题、switch 或空白。分组次序来自后端 segmentation；不存在对应锚点时不画线。

展开节点的 data-interface/data-env/data-domain 来自编译 interfaceTarget。membership 的 messageIds 与 stepMessageIds 决定消息归属，空成员不吞并邻近消息；展示名字和位置不作为身份。

### Overlay 占位快照与避让

Control Flow 完成全部 refit、pin、activation 与 Stage IO 连接后，必须保留一份 `overlayObstacles` 最终布局快照。快照记录节点、标签块、激活条和消息线的实际矩形；Environment、Frame 与 Interface 展开范围框只是容器边界，不作为封死内部空间的实心障碍。

后绘制的 Interface 伪代码引线和 Stage input/output 引线必须共用同一个曲线路由器。路由器只输出连续的三次贝塞尔段，依据快照对候选曲线采样碰撞并选择可行走廊；不得由两种 overlay 各自猜布局，也不得退化成直角折线。端点所属元素允许接触，途中已有元素必须参与避让。跨栏说明线另受 `localOnly` 约束，只能在起终点的局部水平跨度中选路。

左栏伪代码分组的引线优先从卡片右边缘出发，起始切线必须严格沿该边缘向外法线；避障候选不得先向左回折。跨栏说明线使用局部路由：所有控制点必须位于卡片右缘与目标锚点形成的水平跨度内，不得绕到目标背后或整图外围。路由同时以工作台可视矩形为硬边界，不得越出页面；每条已画引线会采样成为后续引线的障碍，因此多条曲线不得复用或重叠同一路径。Interface 展开范围只画上下两条横向圆角括号，保留四角的短圆弧端部，但不画左右两条长竖边。

Overlay 的更新源是**连接元素的实际几何位置**，不是造成位置变化的某一种输入事件。实现必须持续比较源伪代码组与目标 `interface-expand-anchor` 的视口矩形；任一端点的位置或尺寸变化时才重画。滚动、分栏拖动、内容展开、SVG morph 和 fit 都只是可能改变几何的原因，不得分别维护一组易遗漏的事件订阅，也不得依赖固定的滚动容器名单。

## 执行说明

```pseudo
fitFinalViewportWithoutRemeasuringMorph()
map = captureSceneMapper(svg, host)
updateIoAndExpansionLayers(scene, map)
  bindDeclaredAnchorsToHostCoordinates()
  routeCurvesThroughFinalObstacles()
  retainExistingNodesAndRebindMetadata()
```

## 验证边界

核对分栏、窗口尺寸、长流程、多 Environment、折叠、展开、滚动和动画中的位置；一个主图保留一个 IO Overlay，过期对象删除，箭头与文字不漂移。路由不越出可视边界、不重叠已画曲线；找不到身份不吸附相邻对象。

主图障碍记录使用 {{OverlayObstacleSnapshot}}；路由候选结果使用 {{OverlayRoutePlan}}，其 path 用于 SVG 绘制，candidateId/score 用于候选选择，不承担业务次序。
