# Domain Layout


## 简介

Layout 只负责工作台页面组合、左右与 STAGES/CONTROL 分栏，以及 chrome 比例持久化。Context 拥有项目和 Focus，Documents 拥有文档阅读，Diagram 拥有图形，Review 拥有评审与通知。

## 维护状态

1. 左右分栏、STAGES/CONTROL 高度与文档分栏比例；比例保存到 localStorage。

2. 当前拖动状态；只在交互期间存在，不维护项目、Focus 或批注事实。

## 边界

不请求或接纳项目，不解析导航目标，不管理 Focus，不处理批注或问答。公共 Next 薄入口由本主文件唯一认领；内部布局源码由 workbench.md 认领。

## 实现契约

[workbench.md](./workbench.md) 说明页面组合与几何。Layout 不为私有组件包装新的公开 Interface。
