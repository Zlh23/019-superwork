# Flow 动画设计

实现文件：`UI ENV/src/Diagram/morphGeometry.ts`、`UI ENV/src/Diagram/morphSvg.ts`、`UI ENV/src/Diagram/pathSpark.ts`、`UI ENV/src/Diagram/litPathKey.ts`、`UI ENV/src/Diagram/scene/litTimeline.ts`

## 简要描述

动画只解释既有因果顺序，不能制造新的流程关系。Stage 展开 reveal 与路径光点共享同一时间轴；morph 只使用稳定语义身份配对元素。

## 激活与光点

激活语义见 [scene-layout.md](./scene-layout.md)「激活条（需求）」：lit / await 的含义、端点与起止规则以该节为准。

- 光点路径 = 已确认的 **lit 段**时间序（可另表现 await 等待，但不得把等待伪装成 lit 推进）。
- 不得在未点亮区间「跳着走」。
- morph/reveal 不得提前画出未到达步骤的激活段。
- `stayEdges` 是细亮条与光点的共同数据源；两者不得各自推导路径。
- 光点只递归播放 Backend `executionTree` 的 children 顺序；前端不能用端点 ID 再构造另一棵树，也不能通过坐标、标签或 DOM 顺序推导下一步。节点 ID 只用于取最终几何；每个编译叶按树播放一次。
- 跨环境消息沿最终绘制的 Domain → port → port → Interface 外缘行进；不能穿入接口框中心。
- Stage reveal 到达 lit 段时，光点的逐帧进度直接更新该段的 clip；禁止再启动固定时长的第二套 lit 动画。
- reveal 顺序完全由 executionTree 确定，lit 起点与框中心仅是该步骤的几何。
- await bar 从等待起点随同一光点 Y 增长，到回程端点完成；不能在该区间显示 Domain 色 lit。

## 出现与消失

- Message 按箭头方向生长：左到右从左端展开，右到左从右端展开。
- activation、标签和 Interface 展开框/锚点必须在所属因果步骤到达时出现，不能提前静态展示。
- 有回程时继续按真实顺序播放，不能瞬间生成剩余全部元素。
- 消失保持当前收回方式，不反向重演出现动画。

## 选择与展开的几何连续性

Domain 选择、Interface 展开或收起触发 morph 时，旧图转为绝对定位后必须仍占据冻结前的屏幕矩形。宿主 padding、边框和滚动不能引入初始偏移；设置位置后测量实际矩形并校正 left/top，再收集 FLIP 元素。

屏幕包围盒中的位移必须通过元素父坐标系的屏幕变换矩阵换回 SVG 局部单位，再用于 FLIP 与 Environment 开合。图缩小、放大或父级变换时，动画第一帧必须对齐旧元素，不能把屏幕 px 直接作为 SVG translate。换算实现由本设计认领：`UI ENV/src/Diagram/morphGeometry.ts`。

## Environment 开合

- Environment 从所属中线展开或收回，不改变其他 Environment 的顺序。
- 关闭过程不能提前展示关闭后状态中的节点。
- 折叠与展开复用稳定 actor、message 和 callSite 身份。
- 动画结束后保留当前滚动位置和文档焦点。

## Stage IO 与粒子树

Stage IO（宿主**右侧** in/out 同栏）不是粒子结束后的第二轮动画，而是同一棵 reveal 树的前后缀：

1. **前缀**：右侧 input 孔/入边描边生长，与光点同一 progress（不是先出现再播光点）。
2. **主干**：既有 lit / 消息光点 tour（与 hover 同序，更快且不循环）。
3. **后缀**：编译主树完成后，output 孔/标签与出边描边和光点同步播放；不以主图 Y 作为离开 Stage 的条件。

侧栏底与曲线分层：chrome 在主图下、曲线在主图上，主图左上角 frame kind 标签不被右栏挡住。

## 伪代码

```pseudo
io.playIntro()                    # 右侧 input 孔 + 光点沿入边
tour = materializeCompiledTree(executionTree)
for step in tour:
  growPathsAlongDirection(step.paths, sharedProgress)
    clipOwnedLitAt(step.lit, sharedProgress)
    extendAwaitToSparkY(step.await, sharedProgress)
    revealOwnedElementsAtSameProgress(step.elements)
io.playOutro()                   # 编译主树完成后播放出口
io.finish()
bindHoverSparkToSameStableIds()
```

## Backend / UI 边界

Interface 展开后的 callSite 树和步骤顺序由 Backend 编译；UI 将 stay / message / element 引用映射成坐标与脉冲。hover 只选择编译的 pathId；不得按消息内容寻找另一个事件或推导因果链。Stage 出口在编译树主流程结束后播放；光点 Y 不决定何时离开 Stage。

分支节点明确区分 choice 与 parallel；已选择的 choice 只播放后端指定的臂，未选择时各可能臂分别展示，不把多个互斥臂串成一次执行。普通 sequence 绝不因坐标重合变成分枝。纯伪代码 step 保留在编译树中，不强行制造几何连线。
