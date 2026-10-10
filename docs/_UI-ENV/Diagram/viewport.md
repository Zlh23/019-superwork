# Flow 阅读视口

实现文件：`UI ENV/src/Diagram/palette.ts`、`UI ENV/src/Diagram/fitSvg.ts`、`UI ENV/src/Diagram/scene/materialize/**`、`UI ENV/src/Diagram/scene/render/**`、`UI ENV/src/Diagram/envLabelStyle.ts`、`UI ENV/src/Diagram/messageSemantics.ts`、`UI ENV/src/Diagram/scene/envDisplay.ts`、`UI ENV/src/Diagram/diagram.css`

## 简要描述

Flow 是右卡片 CONTROL 区中的交互式阅读视图，不是一张必须一次性塞进窗口的海报。视口设计负责自然图尺寸、宿主尺寸、滚动轴和阅读密度之间的关系，不改变 FlowIR 或删减真实 Message。

现有 contain-fit 能保证整图可见，但长流程会被压成缩略图。右卡片三层分割与窗口缩放会持续改变可用高度，因此视口必须依据内容复杂度和宿主状态选择阅读方式。

## 阅读优先级

- 主路径：当前 Stage、参与车道、Message 方向、返回值与当前 activation。
- 结构上下文：Environment/Domain 归属、调用范围、选择组与 await。
- 辅助信息：重复 actor footer、次要边框和非当前 Stage 上下文。

颜色见 `palette.ts`：语义四色与 Domain 色板分离。拥挤时先调整位置、占位、尺度和显示层级，不用改色掩盖布局问题。

## 视口状态

必须覆盖以下状态：

- CONTROL 区占满较大高度。
- 与项目概览、STAGES 同时展开（右卡片三层）。
- 窄窗口与低高度窗口。
- 长流程或多 Environment。
- Environment 折叠。
- Interface 展开对照（虚线范围框与分组锚点；伪代码在左栏）。

每种状态都要检查宿主宽高、自然图宽高、缩放比例、最小文字尺寸和滚动方向。Flow fit 只允许缩小，比例上限为 `1`；重绘不得跳回滚动原点。

## 动画期间的稳定边界

每张新 SVG 挂载后、开始 morph 前只测量一次最终内容边界。后续 fit（包括动画结束和宿主 resize）复用该 viewBox，只根据宿主尺寸调整显示比例；不得重新读取正在变形的元素包围盒。Domain 选择和 Interface 展开／收起不应产生额外的镜头跳动。

在等待新的流程投影时，ResizeObserver 不得用尚未初始化的 Scene 重算旧图。旧图的 Stage IO 预留宽度必须一直保留；只有新 Scene 就绪后才应用其预留宽度。否则右侧 padding 会暂时归零，使旧图横跳半个预留宽度。

## 阅读模式选择

默认优先保持可读文字与单轴浏览。只有车道数量确实超过可用宽度时才允许横向滚动；总览只能用于定位，不能替代阅读尺寸。分割条拖动改变可视窗口，不得重新生成语义或抖动当前阅读位置。

## 伪代码

```pseudo
natural = measureScene(svg)
viewport = measureDrawerHost()
mode = chooseReadingMode(natural, viewport, laneCount)
scale = min(1, mode.allowedScale)
applySizeAndOverflow(svg, mode, scale)
restoreStableScrollAnchor()
```
