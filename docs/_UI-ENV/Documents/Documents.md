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
