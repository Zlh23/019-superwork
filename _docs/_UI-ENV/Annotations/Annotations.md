# Domain Annotations

## 简介

批注读取、工具条、目标揭示、空间卡片/连线与方案选择。

## 维护状态

1. 当前批注视图只读缓存、请求代次与集合范围内的候选路由。

2. 本地选中、卡片偏移及观察器/帧资源；服务端集合与选择事实由 DesignReview 提供，Focus 属于 Context。

## 边界

消费 Gateway AnnotationView/selection、Context reveal 与 Diagram 公共 anchor/routing；不拥有批注服务端事实或项目检查面。

## 实现契约

### 目标结构与职责

建立 Annotations.md 与公共接口/类型；定义瞬时 UI 状态、Backend 事实和 Context Focus 边界；源码迁入 src/Annotations 并由 [annotation-workflow](annotation-workflow.md) 唯一认领。

### 内部设计归属

[annotation-workflow](annotation-workflow.md)（新增）；迁移来源 [annotation-surface](../Review/annotation-surface.md)。

### 当前实现与迁移

UI ENV/src/Review/components/AnnotationWorkspace.tsx、annotationLayout.ts、annotation.css；旧正式设计 Review/annotation-surface.md。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。

### 生效条件

目标 Domain 已定义，当前尚无本 Domain 运行时源码；内部设计可以先声明目标文件认领，状态为 pending，公开 Interface 是否启用另行记录。旧 Review 保留实际声明和源码 owner；内部设计迁移完成时，主 Agent同步更新 Environment 声明、调用接线与源码唯一认领，允许当前内部设计提前认领不存在的目标文件并登记 pending；缺文件诊断暂时接受。
