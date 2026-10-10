# 项目选择与视图

实现 Interface：`showCatalog()`

实现文件：`UI ENV/src/Layout/components/ProjectDockBar.tsx`

## 简要描述

Layout 负责项目选择、请求、ProjectSnapshot 接纳，以及「人现在怎么看」的 ViewState。Backend Validate 通过后经 SSE 发布项目名；浏览器只在项目名等于当前选择时触发 Update 内部项目重载处理。

项目请求与快照接纳属于 `updateWorkspace()` 的内部事件处理，具体伪代码与源码认领见 [工作台壳](./workbench.md)。这里不声明独立加载或接纳 Interface。

## 请求一致性

每次加载递增 request generation。只有最新 generation 的响应可以写入 Workspace；快速切换或卸载时迟到响应必须丢弃。卸载递增 generation 撤销提交权，并关闭 SSE；持久化阅读位置保留。当前项目同步到 URL 的 `project` 参数，空选择清除项目与内存 ViewState（持久化键保留）。

## 接纳基线

成功快照规范化为 WorkspaceProject。

- **同名项目再次接纳**（硬刷新读盘、或 SSE 重载）：恢复并消毒 ViewState（内存优先，否则 `localStorage`）；不得无条件重置为默认 Stage/tab。
- **换项目名**：丢弃上一项目的内存视图，再对该项目名执行同样的恢复/默认逻辑。
- **无可用恢复**：默认打开当前流程层第一个 Stage，并为该 Stage 选择首个 tab；折叠、展开与焦点为空。

旧 FlowIR 身份不能泄漏到**另一个**项目；同项目内仅丢弃已失效身份。

## 诊断面板

ProjectSnapshot 的 `errors` 与 `warnings` 在页面右上角进入同一个诊断框，不再把每条信息画成独立 toast 卡片。框顶只有“错误”和“警告”两个标签；每个标签末尾显示圆形数量标记，点击切换下方列表。列表行共享同一容器与滚动区，颜色只用于区分当前类别，不给每行重复画外框。

诊断标签遵循浏览器页签关系：**选中标签的背景必须与下方列表内容面完全一致**，在视觉上连成同一表面；未选标签才使用与内容面不同的底色。不得把选中标签提亮、未选标签反而与正文连在一起。

首次挂载优先打开有内容的错误标签；没有错误时打开警告。用户可以切到数量为 0 的标签查看明确空态，界面不得强制跳回另一类。两类都为空时整个诊断框不挂载。

## ViewState

只记录观看方式，不承载 docs 语义事实。字段：

- `openStages`：当前活动 Stage（单选）。
- `activeFlowLayer`：StageMap 顶层流程层（协作 / 生命等）。
- `activeTabs`：各 Stage 当前 Event/Interface 页签。
- `collapsedEnvs`：图中 Environment 折叠集合。
- `focus`：全局唯一阅读位置，包含 `envName`，并可逐级包含 `domain`、`internalFile`、`interface`。它可以只停在 Environment 或 Domain；不得用空字符串伪造更细层级。

键：`my-ai-workspace:view:<projectName>`。activeTabs 同时保存编译得到的 handlerGroups 选择；消毒与默认值遍历入口和事件两种索引。字段变更立即写入；换项目不擦除旧键。恢复后相对当前 FlowIR / WorkspaceDocs 消毒。左栏页签不得只留在组件私有 state。

## 转换约束

所有点击只调用 `setFocus`。文档面板、内部文件页签、Interface 伪代码、图中展开和 overlay 都订阅同一 Focus；当前 Flow 不含该 Interface 时只保留文档定位，不产生图上展开。切 Stage 或折叠使目标不可见时，Focus 可降级到仍然有效的 Domain/Environment，不保留悬空 Interface。

有 Focus 时，匹配其路径的颜色保持正常；不在 Focus 路径中的 Environment、Domain、内部文件与 Interface 彩色元素统一使用 `opacity: 0.5`。没有 Focus 时全部保持正常透明度。

## 伪代码

```pseudo
showCatalog()
  $ 接收 ProjectCatalog；把 projects 作为选择器选项 : ProjectDockBar.tsx
  $ 列表错误进入可见 initialListError，不伪造空成功 : ProjectDockBar.tsx
```
