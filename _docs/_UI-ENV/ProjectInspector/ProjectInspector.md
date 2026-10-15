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

U-21 当前实现位于 `UI ENV/src/ProjectInspector/`，其唯一源码与测试认领见 [inspection-surface](inspection-surface.md)；公开入口为 `index.ts`，Layout 只通过 `renderProjectInspector(input: ProjectInspectorInput)` 使用，不接触实现私有项。该公开 Interface 在 UI Environment 声明，并由 inspection-surface 唯一实现。

Review 旧检查面来源 `ReviewNotifications.tsx`、`ProjectTypes.tsx`、`notifications.css` 和承担组合的 `ReviewWorkspace.tsx` 已由 U-17 完成核对与退役。ProjectInspector 当前检查面、Annotations 当前批注工作流分别承接其有效职责；Layout 是唯一组合方。Documents 的旧 `ProjectOverviewCard.tsx` 与 `TestsTree.tsx` 无生产消费者，已删除；U-21 由 ProjectInspector 唯一认领活动检查组件，正文与测试数据仍来自 Documents/ProjectSnapshot。

### 执行责任

主 Agent负责本 Domain 文档、公开边界、跨设计协调与独立验收；实现任务按正式执行编排交给 Codex subagent，每次限定一份完整内部设计，子代理不得自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。

### 生效条件

U-21 目标实现及其 public render Interface 已完成验收。U-17 已完成 Review 来源退役与 owner handoff；Documents 下无生产消费者的检查面副本已删除，ProjectInspector 唯一认领活动组件，消费 ProjectSnapshot 提供的文档/测试事实。
