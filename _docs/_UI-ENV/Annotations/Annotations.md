# Domain Annotations

## 简介

源码批注读取、工具条、目标揭示、空间卡片/连线与 Human 方案选择写回。

## 维护状态

1. 当前批注视图按 ProjectSnapshot 的 sourceRevision 缓存；候选路由仅是修订范围内的瞬时视图状态。

2. 本地选中 annotationKey、揭示代次、卡片偏移及观察器/帧资源（`AnnotationWorkspaceState`）；批注正文与 Human 选择事实来自项目源码，Focus 属于 Context。

## 边界

消费 Gateway App Bridge `GET /api/annotations` 的 AnnotationView 与 `POST /api/annotations` 方案选择写回、Context `revealAnnotation(target)` 与 Diagram `routeOverlayCurvePlan()`；自行解析当前视口中的语义目标并负责批注卡片/观察资源，不拥有源文件事实、通用图形路由算法或项目检查面。

## 实现契约

公开 Interface：`renderAnnotations(input: AnnotationWorkspaceInput) → React.ReactElement`，由 `UI ENV/src/Annotations/index.ts` 导出。输入类型见 [Annotations Types](types.md)；Layout 是其唯一组合方，导航调用 Context，几何调用 Diagram。U-19 已完成迁移验收，主 Agent已在 UI ENV 声明启用该 Interface。

### 目标结构与职责

建立 Annotations.md 与公共接口/类型；定义瞬时 UI 状态、Backend 事实和 Context Focus 边界；源码迁入 src/Annotations 并由 [annotation-workflow](annotation-workflow.md) 唯一认领。

### 组合输入

由 Layout 提供当前 `projectName`、ProjectSnapshot、Workbench 根元素引用及 Context `revealAnnotation(target)` 回调；Domain 经 Gateway App Bridge 读取源批注视图，点击方案时更新源记录。Domain 自己维护被揭示批注、项目/修订请求代次、观察器和路由瞬态；`manualOffsets` 按项目保存于浏览器。它不直接修改 Context Focus，也不私自深导入 Diagram 路由器；跨域路径使用已声明的 Context/Diagram 能力。

### 内部设计归属

[annotation-workflow](annotation-workflow.md)（新增）；迁移来源 [annotation-surface](../Review/annotation-surface.md)。

### 当前实现与迁移

U-19 当前运行时源码为 `UI ENV/src/Annotations/components/AnnotationWorkspace.tsx`、`UI ENV/src/Annotations/index.ts`、`UI ENV/src/Annotations/annotationLayout.ts`、`UI ENV/src/Annotations/annotation.css` 与 `UI ENV/src/Annotations/types.ts`；唯一设计 owner 为 [annotation-workflow](annotation-workflow.md)。Review/annotation-surface.md 只保留 U-16 历史迁移/退役记录。

现有实现位于 `UI ENV/src/Annotations/`，由 U-19 唯一认领；公开入口为 `index.ts`，不向 Layout 暴露实现私有项。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。

### 生效条件

U-19 目标实现及其 public render Interface 已验收；U-16 已删除 Review 中的旧 annotation 组件并完成源码 owner handoff。Layout 经 U-02 使用本 Domain 的公开 renderer。
