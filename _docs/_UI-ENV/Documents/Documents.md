# Domain Documents

## 简介

Documents 呈现项目、Environment、Domain、内部设计、类型、源码与设计分布。阅读内容来自后端文档快照；导航意图交给 Context，不保存第二份全局 Focus。

## 维护状态

1. 简介 Tab 与主题折叠状态。

2. 源码目录开合与分布筛选状态。

3. 项目、Domain/Interface 和测试关注位置由 Context 提供，不维护第二份全局 Focus。

## 边界

负责文档阅读界面与伪代码到 Diagram 的展示连线，不补流程语义、不加载项目、不接纳快照。内部文档分栏使用 Layout 提供的 chrome 持久化，Focus 与 Stage 选择由 Context 管理。

## 实现契约

Layout 组合 Documents 阅读面，并传入 Context 提供的 Focus 与导航回调。目标组合边界包括 Documents 提供的类型揭示与测试树阅读组件；ProjectInspector 通过这些已声明的组件 props 读取/导航，不从 Documents 深导入任意实现组件，不复制文档数据或 Focus。当前 `ProjectOverviewCard`、`TestsTree` 的跨域组件引用仍是实现事实，需在 U-06/U-21 中按该边界收口。

### 重构目标结构与职责

区分文档正文/测试正文阅读与检查汇总；为 ProjectInspector 定义明确的类型/测试阅读与 Context 导航 props；来源编号使用完整身份，伪代码连接只消费 Diagram `routeOverlayCurvePlan()` 公开几何能力。

### 内部设计归属

[design-distribution](design-distribution.md)、[docs-surface](docs-surface.md)、[interface-pseudocode](interface-pseudocode.md)、[source-tree](source-tree.md)。

### 当前实现与迁移

UI ENV/src/Documents/components/EnvironmentPanel.tsx、InterfaceExplanation.tsx、PseudoDiagramConnectors.tsx、SourceTree.tsx、DomainDesignDistribution.tsx、TypeHover.tsx、TestsTree.tsx。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
