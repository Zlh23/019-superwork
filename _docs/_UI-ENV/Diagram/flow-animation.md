# Flow 动画

实现文件：`UI ENV/src/Diagram/morphSvg.ts`、`UI ENV/src/Diagram/morphGeometry.ts`、`UI ENV/src/Diagram/pathSpark.ts`、`UI ENV/src/Diagram/animationWait.ts`

把编译模型声明的执行顺序表现为变形、揭示、光点及等待条动画。动画不生成调用关系，不新增演示面板。SVG 和 UI 场景索引由[绘制与交互](sequence-flow.md)提供，Stage IO 几何与揭示入口由[视口与 Overlay](overlay-routing.md)提供。

## 图实例与资源生命周期

每个宿主维护独立 generation、串行提交队列和取消控制器；不同宿主不得互相取消。请求切换或卸载统一取消该宿主的变形、布局帧等待、揭示、光点和 IO。异常与取消不允许失效图晚到后覆盖新图。

定时等待和帧播放结束即释放 AbortSignal 监听与资源。Web Animation 等待统一处理 finish、cancel、预先取消，释放监听和 fill 动画；目标最终样式由调用方恢复。IO 标签也使用同一等待工具，不保留正常结束后的 fill 动画。临时粒子和图层在完成、取消或异常时移除。

减少动画偏好直接提交最终场景，保留端点、导航、Overlay 与滚动。当前验证范围和未验场景不得写成所有环境已通过。

## 变形与 Environment 开合

- 按后端 data-drawing-id 一对一匹配；不重新拼标签身份、不按出现次序配对。
- 旧 SVG 绝对定位后保持原屏幕矩形；校正宿主 padding／边框／滚动原点后，再读取最终元素包围盒。
- 位移经父坐标系屏幕矩阵换成 SVG 单位；不能把屏幕像素直接作为局部 translate。生命线只测 muted 芯线，lit 增长不改变变形盒。
- Environment 部件围绕所属中线开合，关闭时不提前显示新状态。文字反向缩放和 FLIP 共用一次动画计划及同一播放入口，CSS 回退只保留必要整体刷新。
- 动画结束恢复临时 transform、clip、opacity 和宿主布局状态，滚动由调用者恢复；动画期间不重新测量 viewBox。

## 顺序揭示与光点

执行树只解析一次，执行路径、消息和激活条通过场景索引查找；重复播放复用路径和几何索引，不重新扫描整图。揭示排名根据 executionTree 编译叶分组，不按 Y 或 DOM 顺序排序；无树叶的装饰不进入执行序列。

- lit 与光点共用后端 stay 区间和明确端点，不能沿未点亮区间猜连线。
- 每个编译叶按树顺序播放一次；调用路径只用于取几何，不构造另一棵树。
- 跨 Environment 消息沿最终 Domain → port → port → Interface 外缘行进；selfLoop 读取显式契约，不通过 SVG path 或虚线猜测。
- 消息按发送端方向生长；lit 的 clip 使用同一光点进度，不另启动固定时长动画。
- await 使用原完整高度快照随推进伸长，到回程完成；不能显示为 Domain 色 lit。重复播放恢复原高度。
- Interface、标签和展开锚点只在所属步骤到达时出现，不提前显示剩余流程。切换事件与展开的几何变化保留原有淡入淡出效果。

## IO 与主图共用时间轴

输入孔、入边与其光点是前缀；主图按 executionTree 播放；编译主树结束后播放输出孔、标签及出边作为后缀。输出不按主图 Y 判断时机，不另维护已不存在的逐 Y reveal API。

输入与输出的颜色、方向、时长保留差异，共用曲线播放实现。取消后最终状态恢复由 IO handle.finish 和主图清理完成；两侧 socket 与标签按明确绑定索引取得，不在每条曲线播放时扫描节点。

## 执行说明

```pseudo
beginHostSession(signal)
  matchDrawingInstances(previousIndex, nextIndex)
  prepareFlipAndRevealOnce()
  await cancellableLayoutFrames()
  io.playIntro(signal)
  playCompiledExecutionPath(index, signal)
    updateLitAwaitAndOwnedElements(sharedProgress)
  io.playOutro(signal)
finally
  io.finish()
  cancelAnimationsAndReleaseResources()
```

## 验证边界

验证不同宿主隔离、快速切换、折叠／展开、取消与卸载、减少动画、重复播放和等待恢复。几何与播放次序分别验收；扫描计数不能代替帧率或逐帧视觉连续性证据。

## 重构目标与实现迁移

该设计承担：驱动图实例的 SVG morph/reveal/光点/await/Stage IO 动画，处理并发代次、取消和终态资源清理。

### 目标契约

按动画真实宿主生命周期说明 generation、并发串行、取消、重复触发、reduced-motion、DOM 清理与最终状态提交；不让被取消动画留下中间高度/路径；修正文档和实现主路径的差异，必要时只统一真正共用的 waiter。

### 审查基线与实现差距

宿主 generation/串行/取消、reduced-motion 最终提交、await 动画恢复高度、morph/pathSpark 异常与取消清理均无直接测试；统一 Web Animation waiter 的文字与主 morph 路径不同。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

U-09 direct verification is recorded in [the UI ENV test ledger](../../test/_UI-ENV.md): 16 dedicated tests exercise the existing production animation entrypoints and resource helpers. The morph lifecycle fixture covers the existing-SVG morph branch, same-host queuing/supersession, cross-host isolation, post-temporary-state abort, and final cleanup. The tour fixture covers await-bar collapse, finite spark coordinates and an intermediate height strictly between 0 and full height, then full-height restoration and particle cleanup on completion/abort. Main-Agent focused verification passed the U-09, animationWait, morphGeometry and animationFrames suites 30/30 plus UI typecheck and `git diff --check`. Browser/product acceptance, UI full suite/build, and document validation remain unrun; product scenarios remain unverified.

### 依赖与责任

Diagram geometry/model contract 不变；UI component tests environment 可驱动 animation clock。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

每个生命周期终态（完成、取消、宿主卸载、reduced motion、异常）有可重复测试并检查最终 DOM/样式及 listener/timer 清理；运行动画/Diagram tests 和 UI typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
