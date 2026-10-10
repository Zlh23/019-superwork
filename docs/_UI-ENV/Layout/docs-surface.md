# 文档读面

实现 Interface：`renderDocs()`

实现文件：`UI ENV/src/Layout/components/EnvironmentPanel.tsx`、`UI ENV/src/Layout/components/DocTabs.tsx`、`UI ENV/src/Layout/components/OverviewSectionsView.tsx`、`UI ENV/src/Layout/components/MarkdownView.tsx`、`UI ENV/src/Layout/components/TypeRichText.tsx`、`UI ENV/src/Layout/components/TypeHover.tsx`、`UI ENV/src/Layout/components/PhaseTestsTable.tsx`、`UI ENV/src/Layout/layout.css`

## 简要描述

左卡片把 Backend 已解析的 Environment / Domain / Interface / Type 文档投影为可读面板。Project 概览在右上，不经本读面顶层切换。

## 阅读层级

1. **Environment 页签**（UI / Backend / Agent）是唯一顶层切换。
2. **Environment 概览**与 **Domain 框**是两个不可折叠直角外框；中间可拖横线（见 [workbench.md](./workbench.md)）。
3. Domain 选择与正文都在 Domain 框内，不得做成与 Environment 同级的顶层页签。

ENV 概览与 Domain 框分属不同内部滚动区；整页不滚动。

### Domain 框内

1. **概览**：职责、边界与内部字段。
2. **内部设计分布**：独立统计区，与概览和内容同级，不嵌入概览；规则见 [design-distribution.md](./design-distribution.md)。
3. **内容**：内部设计文档页签。设计正文在上；底部保持左右双容器。左侧源码树遵循 [source-tree.md](./source-tree.md)，右侧 Interface 读面遵循 [interface-pseudocode.md](./interface-pseudocode.md)。任意长路径不得挤压右容器；Interface 页签空间不足时换行且不出现滚动条。

「内部设计」不是 Module。一份设计可认领多个源码文件和多个公开 Interface；Compiler 仍要求每个公开 Interface 恰好一份实现归属。源码列表不是 Interface 导航，Interface 页签只控制右侧伪代码容器。

## 文档标签栏

DocTabs 为浏览器式页签：**方框只包住内容面**，标签栏在框外。顶栏横排或侧边竖排（概览四段用侧边）。标签栏透明底；选中背景=`--doc-tab-surface`，与 panel 同色并骑边相连。

## 概览四段 Type

Project / Environment / Domain 概览固定：简介、to do、历史、测试。前三段来自二级标题；测试主表由 PhaseTests 注入。左侧竖排 DocTabs，右侧正文面。缺省段空态；旧 `## 状态` 映射为 `## to do`。

## 焦点同步

阅读位置是 ViewState 唯一的 `focus`（`envName` / `domain?` / `internalFile?` / `interface?` / `rev`），规则见 [project-selection.md](./project-selection.md)。图中、文档、源码树和 Interface 页签的点击只更新该对象。

点击内部设计右侧的 Interface 页签时，先切换文档伪代码；若当前 Control Flow 的最终 Scene 中存在同一 Environment / Domain / Interface，则同时复用图中 Interface 点击的展开状态，定位该节点并显示范围框与 overlay 引线。若当前 Scene 不含该 Interface，只切换文档，不自动切 Stage、页签或折叠状态。

Interface 展开不是独立状态，而是 `focus.interface` 在当前 Control Flow 中可见时的派生投影。Scene 不含目标时不画范围与 overlay，但文档 Focus 可以保留或降级。

文档焦点也是展开状态的有效边界。切换 Environment、Domain 或内部设计文件后，只要新读面不再明确选中同一个 Environment / Domain / Interface，就必须先把 `expandedInterface` 置空，再用未展开的 ViewState 重建 Control Flow。此时范围括号、分组锚点和跨栏 overlay 一起消失；禁止只清 overlay，或把旧 Interface 选择带进新的 Domain / 设计文件。

## 子读面边界

源码树、Interface 伪代码和内部设计统计分别由 [source-tree.md](./source-tree.md)、[interface-pseudocode.md](./interface-pseudocode.md)、[design-distribution.md](./design-distribution.md) 定义。本文件只编排它们，不重复其算法或实现归属。

## Markdown 与引用

- MarkdownView 保持原文档结构；`pseudo` 用可读代码面；controlled-flow / flow-tests 围栏在正文中按投影移除。
- `{{Type}}` / `«Type»` 与 Domain.Interface 共享可视身份；TypeCatalog 在 Workspace 合并；Domain 着色与 Diagram 同色映射，只影响阅读。

## 伪代码

```pseudo
renderDocs()
  $ Environment 页签在内容框外（浏览器式 DocTabs） : EnvironmentPanel.tsx
  $ ENV 概览 | Domain 框可拖高度；概览四段 Type 左侧竖排 : EnvironmentPanel.tsx
  $ Domain：概览 | 内部设计分布 | 内部设计正文，三个同级区域纵向排列 : EnvironmentPanel.tsx
  $ TypeRichText / PhaseTestsTable；焦点变化只滚动本面板，不改 FlowIR : EnvironmentPanel.tsx
```
