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

## 重构目标与实现迁移

该设计承担：呈现项目目录、加载/错误与项目选择，将用户选择交给 Context 的唯一状态所有者。

### 目标契约

按实际 Select→Context→Backend catalog 流程重写接口图和伪代码，明确加载/失败/重试/选择后 Focus 初始化；补真实 selector 的键盘/屏幕阅读器及选择行为测试，并修正测试树归属/状态。

### 审查基线与实现差距

`project-selection.md` 事件/接口图与真实组件 props 传递不一致；测试树把 selector 行为标为完成但没有对应 UI 行为测试；原生 select 的无障碍保证没有被写成设计契约。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[project-context](project-context.md) Context 的 project selection contract；不得让 selector 保存第二份项目权威状态。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

图中每条跨 Domain 调用是接收方公开接口；props/event 与源码一致；测试树状态由真实 selector test 支持。运行 UI project-selection tests/typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
