# Domain ProjectInspector

## 简介

项目概览、诊断、测试与类型检查汇总及阅读导航。

## 维护状态

1. 活动页签、展开/尺寸/拖动位置与类型揭示；诊断/测试/类型事实来自当前快照。

2. 导航意图交给 Context，不维护独立 Focus。

## 边界

消费快照、Context Focus/导航与 Documents 公开阅读能力；不拥有 Annotations 工作流。

## 实现契约

### 目标结构与职责

建立 ProjectInspector.md 与公共接口/类型；inspection-surface 认领检查面，组合职责移归 Layout；诊断只展示 Backend 事实，不重新解析业务语义。

### 内部设计归属

[inspection-surface](inspection-surface.md)（新增）；迁移来源 [notification-surface](../Review/notification-surface.md)。

### 当前实现与迁移

UI ENV/src/Review/components/ReviewNotifications.tsx、ProjectTypes.tsx、notifications.css；ReviewWorkspace.tsx 还承担组合，旧正式设计 notification-surface.md。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。

### 生效条件

目标 Domain 已定义，当前尚无本 Domain 运行时源码；内部设计可以先声明目标文件认领，状态为 pending，公开 Interface 是否启用另行记录。旧 Review 保留实际声明和源码 owner；内部设计迁移完成时，主 Agent同步更新 Environment 声明、调用接线与源码唯一认领，允许当前内部设计提前认领不存在的目标文件并登记 pending；缺文件诊断暂时接受。
