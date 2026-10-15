# Domain ProjectInspector

## 简介

项目概览、诊断、测试与类型检查汇总及阅读导航。

## 维护状态

1. `ProjectInspectorState` 活动页签、展开/尺寸/拖动位置与类型揭示；诊断/测试/类型事实来自当前快照。

2. 导航意图交给 Context，不维护独立 Focus。

## 边界

消费 Context 当前快照与 Focus，向 Documents 发起类型/测试阅读并使用 Context 导航回调；Layout 负责组合它的检查面与批注面。只展示 Backend 已给出的诊断/测试/类型事实，不解析业务语义；不拥有 Annotations 工作流。

## 实现契约

公开 Interface：`renderProjectInspector(input: ProjectInspectorInput) → React.ReactElement`，由 `UI ENV/src/ProjectInspector/index.ts` 导出。输入类型见 [ProjectInspector Types](types.md)；Layout 是其唯一组合方，文档阅读由 Documents 已声明的阅读能力承接，导航调用 Context。U-21 已完成迁移验收，主 Agent已在 UI ENV 声明启用该 Interface。

### 目标结构与职责

建立 ProjectInspector.md 与公共接口/类型；inspection-surface 认领检查面，组合职责移归 Layout；诊断只展示 Backend 事实，不重新解析业务语义。

### 组合输入与读取

由 Layout 提供当前 ProjectSnapshot、Context Focus 和文档导航回调。ProjectInspector 持有本地页签、展开和类型揭示状态；overview 与 errors/warnings 来自快照，tests 从快照中的 testTree 读取。类型/测试正文通过 Documents 声明的阅读组件与 props 呈现，任何导航都回调 Context；它不维护第二份项目、Focus 或批注状态。

### 内部设计归属

[inspection-surface](inspection-surface.md)（新增）；迁移来源 [notification-surface](../Review/notification-surface.md)。

### 当前实现与迁移

UI ENV/src/Review/components/ReviewNotifications.tsx、ProjectTypes.tsx、notifications.css；ReviewWorkspace.tsx 还承担组合，旧正式设计 notification-surface.md。

现有实现位于 `UI ENV/src/ProjectInspector/`，由 U-21 唯一认领；公开入口为 `index.ts`，不向 Layout 暴露实现私有项。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。

### 生效条件

U-21 目标实现及其 public render Interface 已迁移验收。Review 的 ProjectTypes/notification consumer 继续由 U-17 持有；Documents 原组件继续由 Documents 持有，直至各来源设计完成迁移和 owner handoff。
