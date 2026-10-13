# Domain Context

## 简介

Context 管理当前项目以及用户正在关注什么：项目目录与选择、请求和快照接纳、阅读状态、Stage 目录、全局唯一 Focus 与批注揭示。Documents、Diagram、Review 消费同一上下文并通过导航端口请求修改。

## 维护状态

1. 项目目录、当前选择和 ProjectSnapshot。

2. 加载状态与请求代次；仅在当前会话中存在。

3. 文档阅读位置、Stage 页面及展开选择；阅读状态按项目保存。

4. 全局唯一 Focus：Environment、Domain、内部设计、Interface 与 testId，由文档和测试入口共享。

## 边界

Context 不计算图形几何、不绘制文档内容、不管理分栏比例、不拥有批注事实。Layout 负责页面组合，Documents 负责文档阅读界面，Diagram 负责图面，Review 负责评审。

## 实现契约

生命周期、请求一致性、Focus 和持久化见 [project-context.md](./project-context.md)；目录选择见 [project-selection.md](./project-selection.md)。Context 消费 `{{ProjectUpdate}}` SSE 通知，并据项目名重新请求快照。公开边界仅为 UI ENV 声明的生命周期、目录与目标揭示；内部请求和接纳不是公开 Interface。
