# 项目选择与视图

实现 Interface：`showCatalog()`

实现文件：`UI ENV/src/Context/context.css`、`UI ENV/src/Context/ProjectDockBar.tsx`

项目选择器展示目录选项、当前选择、装载状态和目录错误；用户选择交给 Context 控制器，不自行请求或接纳快照。context.css 定义 Context 控件的视觉表达。

## 控制器边界

请求一致性、快照接纳、ViewState 持久化与统一 Focus 由 [项目上下文](project-context.md)负责。本设计只持有选择器与样式源码，不重复声明控制器算法。

## 调用链

```mermaid
sequenceDiagram
    participant Page as Home (server page)
    participant Backend as Backend /api/projects
    participant Workbench as FlowWorkbench
    participant DockBar as ProjectDockBar
    participant Context as U-03 Context controller

    Page->>Backend: GET /api/projects (server-side)
    Backend-->>Page: { projects: string[] } or error
    Page->>Workbench: props initialProjects / initialListError
    Workbench->>DockBar: props projects / selected / loading / listError / onSelect
    User->>DockBar: change <select>
    DockBar->>Workbench: onSelect(name)
    Workbench->>Context: requestProjectSnapshot(name)
    Context-->>Context: own loading/snapshot/ViewState/Focus
```

目录请求由 Next 服务端页面发起，目录数据作为 props 传入选择器。ProjectDockBar 不请求网络，不拥有选中项目状态。选择事件仅转发选中项目名到 Context；loading、快照接纳、Focus 初始化均由 Context 控制。初始目录错误作为 initialListError 显示；选择器不提供重试回调，用户需刷新页面重新请求目录。选中项目快照请求的加载/错误与 Focus 初始化属于 U-03 Context。

## 伪代码

```pseudo
showCatalog()
  $ 接收 ProjectCatalog；把 projects 作为选择器选项 : ProjectDockBar.tsx
  $ 列表错误进入可见 initialListError，不伪造空成功 : ProjectDockBar.tsx
  $ 渲染 native <select>，aria-label="项目"；容器 role="group" aria-label="选择项目" : ProjectDockBar.tsx
  $ loading 时 role="status" 显示 status text，error 时 role="alert" 显示 error span : ProjectDockBar.tsx
  $ aria-busy 反映 loading 状态；onChange 仅转发选中项目名，不自行请求或接纳快照 : ProjectDockBar.tsx
```

## 重构目标与实现迁移

该设计承担：呈现项目目录、加载/错误与项目选择，将用户选择交给 Context 的唯一状态所有者。

### 目标契约

按实际 Select→Context→Backend catalog 流程重写接口图和伪代码，明确加载/失败/选择后 Focus 初始化；补真实 selector 的无障碍/选择行为测试，并修正测试树归属/状态。选择器不提供目录重试回调；目录请求由 Next 服务端页面发起，initialListError 作为 props 传入。项目选择 loading/错误与 Focus 初始化由 U-03 Context 控制。

### 审查基线与实现结果

初始审查发现：事件/接口图与真实组件 props 传递不一致；测试树把 selector 行为标为完成但没有对应 UI 行为测试；原生 select 的无障碍保证没有被写成设计契约。现已按实际调用链更新图和伪代码，将 `showCatalog()` 测试归入 Context 并补充组件直接测试。原生 `<select>` 的浏览器键盘行为及辅助技术验证仍未执行。

目录加载与初始目录错误由 Next server page 负责；ProjectDockBar 只显示 props，不提供重试回调。刷新页面会重新请求目录。选择项目后的快照加载、失败、ViewState 接纳和 Focus 恢复由 U-03 Context 负责。

### 依赖与责任

[project-context](project-context.md) Context 的 project selection contract；不得让 selector 保存第二份项目权威状态。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

图中每条跨 Domain 调用是接收方公开接口；props/event 与源码一致；测试树状态由真实 selector test 支持。

- 测试路径：`UI ENV/test/features/context/project-selection.test.mjs`
- 测试命令：`cd UI ENV && TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/features/context/project-selection.test.mjs`
- 测试计数：9 tests（select label/native element/options/selected/loading status role/alert role/error rendering + onSelect forwarding + empty projects + group role/aria-busy）
- 实际结果：9/9 通过；UI `npm run typecheck` 与 `git diff --check` 通过。未运行 UI 全套、生产构建、浏览器或辅助技术验证。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
