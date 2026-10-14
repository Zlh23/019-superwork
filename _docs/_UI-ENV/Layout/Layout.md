# Domain Layout


## 简介

Layout 只负责工作台页面组合、左右与 STAGES/CONTROL 分栏，以及 chrome 比例持久化。Context 拥有项目和 Focus，Documents 拥有文档阅读，Diagram 拥有图形，Annotations 拥有批注 UI，ProjectInspector 拥有检查面；迁移期 Review 是上述两项能力的源码来源，不是最终组合目标。

## 维护状态

1. 左右分栏、STAGES/CONTROL 高度与文档分栏比例；比例保存到 localStorage。

2. 当前拖动状态；只在交互期间存在，不维护项目、Focus 或批注事实。

## 边界

不请求或接纳项目，不解析导航目标，不管理 Focus，不处理批注或问答。工程根 Next 薄入口由 FileRules 独立检查；框架实现由 framework-entry.md 认领，内部布局源码由 workbench.md 认领，Domain 主文件不认领源码。

## 实现契约

[workbench.md](./workbench.md) 说明页面组合与几何。Layout 直接组合 Context、Documents、Diagram、Annotations、ProjectInspector 的 Environment 声明能力，不为私有组件包装新的公开 Interface；两个新 Domain 迁入前暂由 Review 提供对应视图。

### 重构目标结构与职责

修正跨 Environment handler 描述；替换 Review 挂载为两个新能力；组合只接公共能力，项目/Focus 留给 Context；shared 文件仍须内部设计唯一认领。

### 内部设计归属

[framework-entry](framework-entry.md)、[workbench](workbench.md)。

### 当前实现与迁移

UI ENV/src/Layout/framework/**、components/FlowWorkbench.tsx、workspace/useWorkbenchLayout.ts、layoutSettings.ts；工程根 app/ 为薄清单；代理实现位于 src/shared/bridge/backendProxy.ts。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
