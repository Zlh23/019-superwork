# 批注工作流

实现文件：`UI ENV/src/Annotations/components/AnnotationWorkspace.tsx`、`UI ENV/src/Annotations/annotationLayout.ts`、`UI ENV/src/Annotations/annotation.css`

在 Annotations 下完整定义并实现批注读取/展示、选择/写回、目标揭示、观察器与瞬时几何生命周期。

## 当前实现与迁移来源

来源为 `UI ENV/src/Review/components/AnnotationWorkspace.tsx`、`annotationLayout.ts`、`annotation.css`；目标目录 `UI ENV/src/Annotations/`。

目标机制尚未完成源码迁移；实现文件声明是允许提前登记的计划认领，以下尚不存在的目标文件属于 pending。当前校验器仍会产生“实现文件不存在”诊断，该实施缺口暂时接受，不能写成实现完成。来源路径保留其原 owner，目标路径由当前内部设计唯一认领；公开 Interface 是否启用独立于文件是否存在，由主 Agent维护。

## 目标机制

在新路径完整建立正式设计、类型、源码/测试认领并迁移 AnnotationWorkspace、annotationLayout、annotation.css；实现 UI 用户完整流程：start/read empty/errors、poll race/cancel、select/toggle/writeback success/failure、reveal canonical target/fallback、geometry observer lifecycle；定义 loading/error/retry 可见状态和不持有 Backend 批注事实。

## 上下游与职责

[Annotations](Annotations.md) 结构准备、主 Agent为 [annotation-surface](../Review/annotation-surface.md)/[annotation-workflow](annotation-workflow.md) 制定的迁移映射、[annotation-session](../../_Backend-ENV/DesignReview/annotation-session.md) 与 [annotation-tool](../../_Backend-ENV/Gateway/annotation-tool.md)/[app-bridge](../../_Backend-ENV/Gateway/app-bridge.md)。

## 状态与失败

首次读取不阻塞 Start；空集合仍是有效视图。请求使用 project/set 范围和 generation，切项目、卸载或集合替换使迟到响应失效。批注保持 Backend 顺序；debug 可选/反选方案，description 不提供方案选择。HTTP 非成功或网络异常保留当前事实，显示可辨识错误及重试入口，不写入假成功。

揭示只传递 AnnotationTarget 的语义身份，经 Context 的公开能力更新 Focus；重复揭示仍使 Context revision 变化。当前不可见目标保留工具条索引，不产生虚构坐标。目标可见时才构造空间层；目标身份变化使观察失效。Observer、timer、rAF、route candidate 与拖动偏移严格按其项目/集合生命周期清理。批注视图不创造独立导航状态。

## 源码转移

AnnotationWorkspace、annotationLayout、annotation.css 迁入 `UI ENV/src/Annotations/`；方法、关联类型、测试和公开声明在同一内部设计任务内完成。来源设计 [批注工具条与空间层](../Review/annotation-surface.md)记录转移和旧入口退役；两个设计不得同时认领同一真实文件。

## 交付条件

流程图/伪代码覆盖 ready/fail/race/cancel；每条状态分支映射到明确组件方法和测试；UI 测试树认领状态及异步清理。

Cursor Agent负责该设计的实现闭环，主 Agent负责 Domain 边界和独立复核；测试场景维护在所属 `_docs/test/` 文档，实际结果未产生前保持未验证。

## 输入输出与类型

消费 UI Environment 的 AnnotationView 和 AnnotationTarget，局部状态使用 {{AnnotationsViewState}}。数据加载/导航/选择的 wire 契约不由当前设计另造；具体公开签名由主 Agent在 Environment 中声明并映射唯一实现。类型定义见 [本 Domain Types](types.md)。当前目标类型尚未声称已有 TS 实现。

## 迁入动作关联

源码创建/迁移对应 [来源设计](../Review/annotation-surface.md)中的 annotations-workspace-move、annotations-layout-move、annotations-style-move。目标计划认领已登记；来源条目保存动作状态。未来执行这份内部设计时回写同一动作，不在两份设计各启动一次移动。
