# Domain Context

## 简介

Context 管理当前项目以及用户正在关注什么：项目目录与选择、请求和快照接纳、阅读状态、Stage 目录、全局唯一 Focus 与批注揭示。Documents、Diagram、Annotations、ProjectInspector 消费同一上下文，并通过 Context 的公开导航能力请求修改。

## 维护状态

1. 项目目录、当前选择和 ProjectSnapshot。

2. 加载状态与请求代次；仅在当前会话中存在。

3. 文档阅读位置、Stage 页面及展开选择；阅读状态按项目保存。

4. 全局唯一 Focus：Environment、Domain、内部设计、Interface 与 testId，由文档和测试入口共享。

## 边界

Context 不计算图形几何、不绘制文档内容、不管理分栏比例、不拥有批注事实。Layout 负责页面组合，Documents 负责文档阅读界面，Diagram 负责图面，Review 负责评审。

## 实现契约

生命周期、请求一致性、Focus 和持久化见 [project-context.md](./project-context.md)；目录选择见 [project-selection.md](./project-selection.md)。Context 消费 `{{ProjectUpdate}}` SSE 通知，并据项目名重新请求快照。公开边界为 UI ENV 声明的目录/生命周期与 `setDocsFocus(FocusInput)`、`selectInterface(InterfaceSelection)`、`revealAnnotation(AnnotationNavigationTarget)`。三者只通过 Context 更新唯一 Focus/Stage；每次批注揭示递增 revision，即使目标与当前 Focus 相同。内部请求和快照接纳不是公开 Interface。

### 重构目标结构与职责

定义公开 selection/reveal/focus 能力，纠正不存在的宿主事件，统一异步请求与恢复；为两个新 Domain 提供导航契约。

### 内部设计归属

[project-context](project-context.md)、[project-selection](project-selection.md)。

### 当前实现与迁移

UI ENV/src/Context/useContextController.ts、model.ts、ProjectDockBar.tsx 及持久化/导航模块；现有事件图与 props/composition 有差异。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
