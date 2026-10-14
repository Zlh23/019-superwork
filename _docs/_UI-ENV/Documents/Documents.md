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

公开 renderDocs 的实现见 [docs-surface.md](./docs-surface.md)；其余文档分别拥有源码树、设计分布和伪代码展示。

### 重构目标结构与职责

区分文档正文/测试正文阅读与检查汇总；给 ProjectInspector 明确的公共类型阅读/导航能力；来源编号使用完整身份，连接层只消费 Diagram 公开几何。

### 内部设计归属

[design-distribution](design-distribution.md)、[docs-surface](docs-surface.md)、[interface-pseudocode](interface-pseudocode.md)、[source-tree](source-tree.md)。

### 当前实现与迁移

UI ENV/src/Documents/components/EnvironmentPanel.tsx、InterfaceExplanation.tsx、PseudoDiagramConnectors.tsx、SourceTree.tsx、DomainDesignDistribution.tsx、TypeHover.tsx、TestsTree.tsx。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
