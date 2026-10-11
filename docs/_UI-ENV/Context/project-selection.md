# 项目选择与视图

实现 Interface：`showCatalog()`

实现文件：`UI ENV/src/Context/context.css`、`UI ENV/src/Context/ProjectDockBar.tsx`

项目选择器展示目录选项、当前选择、装载状态和目录错误；用户选择交给 Context 控制器，不自行请求或接纳快照。context.css 定义 Context 控件的视觉表达。

## 控制器边界

请求一致性、快照接纳、ViewState 持久化与统一 Focus 由 [项目上下文](project-context.md)负责。本设计只持有选择器与样式源码，不重复声明控制器算法。

## 伪代码

```pseudo
showCatalog()
  $ 接收 ProjectCatalog；把 projects 作为选择器选项 : ProjectDockBar.tsx
  $ 列表错误进入可见 initialListError，不伪造空成功 : ProjectDockBar.tsx
```
