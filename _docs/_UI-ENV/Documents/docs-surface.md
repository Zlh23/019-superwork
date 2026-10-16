# 文档阅读界面

实现 Interface：`renderDocs()`

实现文件：`UI ENV/src/Documents/useDocsPanelLayout.ts`、`UI ENV/src/Documents/useDocumentScrollEdges.ts`、`UI ENV/src/Documents/components/EnvironmentPanel.tsx`、`UI ENV/src/Documents/components/OverviewSectionsView.tsx`、`UI ENV/src/Documents/components/MarkdownView.tsx`、`UI ENV/src/Documents/components/DesignDescription.tsx`、`UI ENV/src/Documents/components/TypeRichText.tsx`、`UI ENV/src/Documents/components/TypeHover.tsx`、`UI ENV/src/Documents/components/PhaseTestsTable.tsx`、`UI ENV/src/Documents/documents.css`

左侧文档区域把 Backend 已解析的 Environment / Domain / Interface / Type 文档投影为可阅读界面板。Project 概览在右上，不经本阅读界面顶层切换。

左侧最外层 Environment 容器不绘制边框；Domain 区域外框使用当前 Domain 颜色，并贴合外层容器，不在框外留内边距；内部设计整体区域不绘制外框，可折叠标题主题使用细线卡片边框。Domain 内容宿主不设置左右内边距，导航与区域边缘对齐；Domain 简介和内部设计描述正文各留左右 10px 内边距。

## 阅读层级

1. **Environment 页签**（UI / Backend / Agent）是唯一顶层切换。
2. **Environment 概览**与 **Domain 框**是两个不可折叠直角外框；中间可拖横线（见 [Layout/workbench.md](../Layout/workbench.md)）。
3. Domain 选择与正文都在 Domain 框内，不得做成与 Environment 同级的顶层页签。

ENV 概览与 Domain 框分属不同内部滚动区；整页不滚动。Domain 概览栏最小高度为 44px，简介与状态不分别限制高度。

### Domain 框内

1. **概览**：职责、边界与内部字段。
2. **分布**：作为 Environment、Domain、内部设计的可切换导航，逐层统计子对象源码，规则见 [design-distribution.md](./design-distribution.md)。
3. **内容**：内部设计文档页签。设计正文在上；底部保持左右双容器。左侧源码树遵循 [source-tree.md](./source-tree.md)，右侧 Interface 阅读界面遵循 [interface-pseudocode.md](./interface-pseudocode.md)。任意长路径不得挤压右容器；Interface 页签空间不足时换行且不出现滚动条。

「内部设计」不是 Module。一份设计可认领多个源码文件和多个公开 Interface；Compiler 仍要求每个公开 Interface 恰好一份实现归属。源码列表不是 Interface 导航，Interface 页签只控制右侧伪代码容器。

## Environment 简介切换

Environment 简介仅提供依赖、通信、分工三个 Tab，在左侧竖向排列，右侧显示正文，默认依赖，切换 Environment 时重置；每次仅显示选中正文，不重复显示段标题。Project 与 Domain 简介不采用此切换。

## 概览简介

简介不重复列出类型文件或 Domain 设计文件的指路文字，相关对象由现有导航访问。

Project / Environment / Domain 概览只呈现简介正文与附属字段说明，不提供待办或历史页签，也不套标签内容框。Review 承担评审反馈。分布图独立导航子对象，测试契约保留现有阅读界面。

## 焦点同步

阅读位置是 ViewState 唯一的 `focus`（`envName` / `domain?` / `internalFile?` / `interface?` / `rev`），规则见 [project-selection.md](../Context/project-selection.md)。图中、文档、源码树和 Interface 页签的点击只更新该对象。

点击内部设计右侧的 Interface 页签时，先切换文档伪代码；若当前 Control Flow 的最终 Scene 中存在同一 Environment / Domain / Interface，则同时复用图中 Interface 点击的展开状态，定位该节点并显示范围框与 overlay 引线。若当前 Scene 不含该 Interface，只切换文档，不自动切 Stage、页签或折叠状态。

Interface 展开不是独立状态，而是 `focus.interface` 在当前 Control Flow 中可见时的派生投影。Scene 不含目标时不画范围与 overlay，但文档 Focus 可以保留或降级。

文档焦点也是展开状态的有效边界。切换 Environment、Domain 或内部设计文件后，只要新阅读界面不再明确选中同一个 Environment / Domain / Interface，就必须先把 `expandedInterface` 置空，再用未展开的 ViewState 重建 Control Flow。此时范围括号、分组锚点和跨栏 overlay 一起消失；禁止只清 overlay，或把旧 Interface 选择带进新的 Domain / 设计文件。

## 子阅读界面边界

源码树、Interface 伪代码和内部设计统计分别由 [source-tree.md](./source-tree.md)、[interface-pseudocode.md](./interface-pseudocode.md)、[design-distribution.md](./design-distribution.md) 定义。本文件只编排它们，不重复其算法或实现归属。

## Markdown 与引用

- MarkdownView 保持原文档结构；`pseudo` 用可读代码面；controlled-flow / flow-tests 围栏在正文中按投影移除。
- `{{Type}}` / `«Type»` 与 Domain.Interface 共享可视身份；TypeCatalog 在 Workspace 合并；Domain 着色与 Diagram 同色映射，只影响阅读。

## 伪代码

```pseudo
renderDocs()
  $ Environment 使用分布导航 : EnvironmentPanel.tsx
  $ ENV 概览 | Domain 框可拖高度；概览只显示简介正文 : EnvironmentPanel.tsx
  $ Domain：概览 | 分布导航控制内部设计正文 : EnvironmentPanel.tsx
  $ TypeRichText / PhaseTestsTable；焦点变化只滚动本面板，不改 FlowIR : EnvironmentPanel.tsx
```

## 唯一导航状态

EnvironmentPanel 直接消费 Context 的文档导航投影，不再维护 active Environment / Domain / Interface / 内部文件的私有副本；仅保留几何、描述页签和方法展开等本地展示状态。点击回调更新 Context，挂载与刷新不回写默认 Focus。

Environment标题通过src/shared/environmentDisplay共用显示规则，不依赖Diagram内部实现；其唯一源码认领见Diagram的Control Flow设计。

整理未使用的导入、局部变量与常量，不保留旧阅读界面占位；现有对外参数契约保持，不将未使用声明清理当作新业务行为。

## 分布导航

EnvironmentPanel 的 Environment、Domain、内部设计选择条改为分布图导航，使用原 Context 选择回调；外部接口／批注导航也更新同一选中项。OverviewSectionsView 仅显示简介正文，不使用标签栏或标签内容框；ProjectOverviewCard 不再重复展示分布。方法页签不变。

## 分布导航与正文融合

EnvironmentPanel 的三层 doc-tabbed 容器各自承载统一边框；分布导航直接作为正文页签栏，下方 doc-tabbed-panel 不再有独立外框。选中页签与内容表面同色且开放底边，名称横向排列，超出时横向滚动。分栏高度与正文滚动保持原职责。

## 内部设计简述与主题卡片

内部设计正文先常显无标题简述，随后按标题显示可展开／收起的主题卡片，标题前不显示展开三角形；使用细线外边框，不增加独立背景，默认收起，点击或键盘打开后显示该主题正文，嵌套标题保留嵌套卡片。主题开合是局部阅读界面状态，不修改Context Focus、不请求流程投影；切换设计后重新收起。Markdown列表、表格、代码、链接和Type引用保留；所有正文列表明确显示无序符号或有序编号，不受全局样式重置影响。源码树及Interface伪代码区域不参与折叠。

Backend交付reading.intro与层级sections，每个section含title、markdown、children；正文去除实现元数据、一级文件标题、旧简述标题及独立伪代码章节。标题只按正式Markdown主题解释，围栏中的标题不成为卡片。UI只消费此描述投影，使用原生details/summary，不在浏览器按正则重复分段。Markdown引用定义随各段提供，跨段引用不能失效。

## 测试目录

TestsTree 消费 Backend testTree，目录展示 passed/total；测试叶通过绿色、失败红色、未验证灰色点区别，使用可折叠卡片，不显示折叠三角形；卡片与目录开合按 Context Focus 的 Environment/Domain/Interface/testId 同步，操作测试会定位文档，操作文档会展开对应测试路径；目录仍可折叠，子目录与测试使用和源码树一致的竖向引导线。来源按钮交由 Context 定位；分布标签不显示状态点。

## Domain 简介侧边页

Domain 内容分为概览与内部设计两栏；简介与状态在同一概览栏内依次显示，保留标题，没有中间分隔条，共用滚动区域。概览高度继续使用 Domain 分栏比例。状态显示 `## 维护状态` 与已声明字段，不显示待办进度；缺少维护状态时明确说明，不推测。

状态页正文采用编号列表；依赖与通信采用标题加详情的编号列表，直接渲染正式 Markdown，不由 UI 拆句补造条目。

简介侧边正文中的有序列表明确显示十进制编号，详情保留在条目标题下方。

## 文档滚动占位

所有文档可滚动区域（简介、状态、设计描述、源码、伪代码、表格、代码块及类型详情）统一预留左右正文留白，并使用 scrollbar-gutter: stable both-edges。经典滚动条出现或消失不改变可用正文宽度；覆盖式滚动条保留正文留白。容器使用 border-box 避免内边距扩大宽度，不改变外层框与导航的贴边关系。

## 滚动边缘渐隐

可滚动文档区域仅在相应方向仍有被裁切内容时显示边缘渐隐：到顶取消上边缘，到底取消下边缘，无溢出不显示。横向表格与代码同理。浏览器根据 scrollTop/Left、client 与 scroll 尺寸更新显示标记；滚动、内容变更和尺寸变化刷新，不解释文档语义，不修改 Focus，卸载释放观察器。

类型引用由当前 Environment 的合并类型目录解析，支持显式标记与正文、字段中的已声明类型名称；点击或键盘激活后向浮动窗口提交真实 Environment/类型身份。Aspect 阅读内容只使用 {{DesignReading}} 的 features；每个 Feature 沿用可展开卡片样式，不增加可见 Feature 标签或简介。Aspect 文档仍通过原有导航选择；接口选择保留在原位置，使用可点击列表，对应伪代码在 Control Flow 左侧展示。字段定义来自文档解析器。


类型引用与定义目录共用 TypeRichText / TypeDefinitionContent 和类型预览样式。悬停显示临时定义预览；点击后关闭悬停层并将 Environment 与类型身份交给 Review 浮动窗口，字段沿用三列定义表，不创建另一套卡片字段布局。

## 重构目标与实现迁移

该设计承担：组合 Project/Environment/Domain 文档阅读面、正文/类型/测试阅读与局部展开，消费唯一 Focus。

### 目标契约

闭合文档阅读状态从 Context 输入、展开/折叠与 Focus 输出的单一路径；将 overview/diagnostic/tests/types 检查信息交给 ProjectInspector，Documents 只负责文档内容、目录和测试正文阅读；删改过时注释/导入并明示首项选择规则。

### 实现审计（2026-10-15）

**Interface 展开与 Focus 清理单一路径：** `DomainSection` 内部维护 `expandedIfaceSig` 用于文档方法页签的本地展开状态，但该状态由 Context 的 `ifaceSig` 通过 `useEffect` 驱动：当 `ifaceSig` 变化时同步展开目标 Interface；当 Domain 变化时清理 `expandedIfaceSig`。Interface 的选择（文档页签点击、图节点点击、测试来源按钮）都通过 `onIfaceChange` 回调提交给 Context，由 Context 决定是否同步图上的展开状态（`onInterfaceActivate`）和文档 Focus。不存在并行的 Focus 清理路径——只有 Context 的 `ifaceSig` 为空时才关闭方法页签。

**TestsTree 默认首项规则：** 当 Context 的 `focus.testId` 为 `undefined`（而非空字符串 `""`）时，TestsTree 打开匹配目录并展开索引为 0 的测试用例。空字符串 `""` 表示明确收起该测试，不展开首项。`focus.testId` 由 `JSON.stringify([node.source, node.focus, test.title, test.input, test.expected])` 生成。

**初始/默认导航：** Context 的 `documentNavigation` 在 Focus 为空时使用第一个 Environment 和第一个 Domain；Documents 只展示该投影，不自行选择默认项。

**显示回退：** Environment 未找到时显示"选择 Environment"；Environment 有 error 字段时显示错误文本；Domain 未找到时显示"没有该 Domain"；Domain 无 documents 时显示"没有内部设计文档"；无 Interface 选择时显示"选择上方接口查看伪代码"；无测试记录时显示"暂无测试记录"。

**本地展示状态（不归 Context）：** 三条横分割比例（`useDocsPanelLayout` 持久化）；Environment 简介的依赖/通信/分工 Tab 选择（每次切换 Environment 重置）；内部设计主题卡片的展开/收起（切换设计后重置）；PhaseTestsTable 测试卡片的展开状态；TypeHover 浮层显示与定时器；滚动边缘渐隐观察器的追踪集合与 CSS 自定义属性。

**滚动边缘观察器生命周期（useDocumentScrollEdges）：**
- **发现：** 在配置的 document roots（`.docs-workspace`、`.workspace-diagnostics-body`、`.type-hover-pop`、`.method-float-panel`）下递归查找 overflow 为 `auto` 或 `scroll` 的元素。
- **更新：** 监听 scroll 事件（捕获阶段）、ResizeObserver 尺寸变化、MutationObserver 子树变更、toggle 事件（details 开合），通过 RAF 调度统一的 edge 计算；根据 scrollTop/Left、client 与 scroll 尺寸计算四个方向的 `--scroll-fade-*` 变量。
- **清理：** unmount 时 cancelAnimationFrame、disconnect ResizeObserver/MutationObserver、移除 scroll/toggle 监听器、清除所有已追踪元素的 `data-scroll-edges` 属性与 fade 变量。

**U-06 拥有的导入/类型依赖：** EnvironmentPanel 从 `@/Context/model` 导入 `FocusInput` / `WorkspaceFocus`（用于 TestsTree props）；从 `@/Context/documentNavigation` 导入 `DocumentNavigation`（用于 view prop）；从 `@/Documents/components/DomainDesignDistribution` 导入分布图组件（U-05 拥有，本设计消费）；从 `@/Documents/components/InterfaceExplanation` 导入接口解释（U-07 拥有，本设计消费）；从 `@/Documents/components/SourceTree` 导入源码树（U-08 拥有，本设计消费）；从 `@/Layout/layoutSettings` 导入分割比例常量（U-02 拥有）。本设计不导入 Diagram 内部实现，Environment 标题通过 `@/shared/environmentDisplay` 共用。

### 依赖与责任

[project-context](../Context/project-context.md) Context Focus interface 与新 ProjectInspector 数据/导航界面先冻结。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

Domain 切换、Focus/展开状态、空文档、目录选择和观察器清理有组件行为测试；TestsTree 规则与测试树/设计相符。运行 Documents tests/typecheck/lint。

**U-06 测试文件：** `UI ENV/test/features/documents/docs-surface.test.mjs`

测试命令：`cd UI ENV && TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/features/documents/docs-surface.test.mjs`

预期测试数：8（TestsTree 默认首项/空字符串收起规则、TestsTree 导航回调、PhaseTestsTable 状态渲染、EnvironmentPanel SSR 空/错误/选择提示、DomainSection 无设计/无 Interface 提示）

**主 Agent 验证（2026-10-15）：** 直接测试 8/8 通过；UI `npm run typecheck` 通过；`git diff --check` 通过。未运行 UI 全套、build、lint、文档 validator 或浏览器验收。滚动边缘观察器的 DOM/RAF 行为仍未验证。

注：TestsTree 与 PhaseTestsTable 的展示行为使用 React 19 server rendering（`renderToStaticMarkup`）验证；TestsTree 导航回调使用无 hook 直接组件调用和合成事件验证。滚动边缘观察器的 DOM/RAF 行为无法在无浏览器环境中验证，保持未运行状态。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 检查面源码移交

`ProjectOverviewCard.tsx` 与 `TestsTree.tsx` 的活动实现由 U-21 的 ProjectInspector 目标组件承接。经源码搜索确认，Documents 下的两份旧副本无生产消费者；保留它们会造成重复实现和 UI app 不可达源码。本设计已撤销旧副本 owner 并删除文件，Documents 的正文阅读、测试数据与导航契约仍保留，检查汇总与类型/测试状态展示由 ProjectInspector 承担。

```source-changes
- id: inspector-overview-retire
  action: delete
  status: completed
  path: UI ENV/src/Documents/components/ProjectOverviewCard.tsx
  reason: 已删除无生产消费者的旧副本；ProjectInspector 的目标实现由 U-21 唯一认领
  verification: [App Bridge DTO 类型来源, 文件引用, 唯一源码 owner]
- id: inspector-tests-retire
  action: delete
  status: completed
  path: UI ENV/src/Documents/components/TestsTree.tsx
  reason: 已删除无生产消费者的旧副本；ProjectInspector 的目标实现由 U-21 唯一认领
  verification: [测试树输入输出, Context 导航, 唯一源码 owner]
```

主 Agent 于 2026-10-16 按实际生产引用完成归属核对：两份 Documents 旧副本没有生产消费者，项目概览与检查面测试树由 U-21 活动组件承担；删除旧源码并将 Documents 场景测试切换到活动 `TestsTree`。定向验证：docs-surface 8/8、ProjectInspector 13/13、UI typecheck 通过。实时文档验证错误从 47 条降至 42 条，但仍 `ok=false`。

## 计划认领的阅读状态

内部设计已经声明实现文件但尚未创建时，文档仍可阅读/导航；源码区和进度条显示 pending 与虚线待实现段，缺文件诊断保持可见。文件不存在不意味着文档不存在，也不意味着未声明 owner。展示实现由设计分布/源码树分别承担，不在宿主重复定义状态。
