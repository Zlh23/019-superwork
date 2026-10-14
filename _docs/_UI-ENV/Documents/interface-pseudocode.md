# Interface 伪代码阅读界面

实现文件：`UI ENV/src/Documents/components/InterfaceExplanation.tsx`、`UI ENV/src/Documents/components/PseudoDiagramConnectors.tsx`

展示内部设计认领的公开 Interface 原始步骤。该阅读界面只负责完整正文、后端分组展示、源码编号和图上锚点连接，不负责源码目录或 Domain 统计。

## 完整性与分组

- 展示 Interface 体的全部步骤并保持原顺序，不裁剪结构行。
- 已投影为图结构的 Call / Message / `switch` / `case` / `handle` / `return` 是分隔符，不属于上下任一正文组。
- 其余连续步骤由 Backend 的 `projectNoteSegments` 分组；UI 消费 segmentation，分组与图上展开使用同一规则。
- 只有调用或端口语法使用等宽字；控制结构和说明文字通过 MarkdownView 渲染，保留强调、行内代码、链接、列表与 Type 引用，不把说明当作纯文本。
- 每一个分隔符和正文步骤都必须把文档编译得到的稳定 `stepId` 暴露给阅读界面；批注按该身份定位具体文字，不按行号、序号或当前 DOM 次序定位。
- `InterfaceBodyStep` 的类型与 Documents Type 契约一致；阅读界面只消费可选 `stepId`，历史数据没有该字段时不创建替代身份。

## 阅读界面排版

正文组与控制行使用相同的左侧源码编号栏和正文起始位置。分隔标签与源码编号在同一行，不因 Grid 自动排布把编号挤入额外一行。控制文本可换行，不能省略。连续步骤保持紧凑间距，长说明按自然文本流换行，编号对齐首行。分组、步骤顺序、身份与图上连接保持原契约。

## 源码对照与图上连接

ProjectSnapshot 为 Interface 步骤提供来自 Backend CallStructure 的 `stepId`；阅读界面只消费字段，不自行补造身份。

每行实现文件名来自文档语义归属。阅读界面使用最左侧独立圆标与源码树编号对应，不重复文件路径，也不绘制源码到伪代码的连线。Interface 在 Control Flow 可见并展开时，`PseudoDiagramConnectors` 从正文组连接到对应激活段锚点；Scene 不含该 Interface 时不绘制连接。

## 伪代码

```pseudo
renderInterfacePseudo()
  $ 读取 Interface 全部原始步骤 : InterfaceExplanation.tsx
  $ 图结构步骤成为与正文对齐的分隔标签，其余步骤按真实边界分组 : InterfaceExplanation.tsx
  $ 每行在最左独立显示实现源码编号 : InterfaceExplanation.tsx
  $ 可见且展开时连接正文分组与 interface-expand-anchor : PseudoDiagramConnectors.tsx
```

## 后端说明分段

InterfaceExplanation 直接展示 WorkspaceDocs 的 steps 与 segmentation，缺失时显示投影未提供说明，禁止浏览器调用 Compiler 内部算法。组与分隔符的顺序来自后端索引；文本字体选择不改变分组语义。

## 重构目标与实现迁移

该设计承担：呈现接口原始步骤、来源编号与分段，在可见接口与图形 anchor 之间绘制文档连接。

### 目标契约

以 Backend ProjectDocuments/Compiler 提供的 canonical file identity + interface step identity 为唯一数据关联；UI wire/view types 只做明确映射，不自行靠 basename 配对；针对同 basename 多文件显示正确来源/编号。将 connector 更新改为有明确失效信号/停止条件的机制，或证明轮询生命周期和频率符合资源预算。

### 审查基线与实现差距

伪代码/跨栏 connector 无组件渲染测试；同 basename 源码会使编号来源混淆；Documents step type 与上游 Source/Backend 类型存在多套真相；basename 匹配弱化身份；连接层轮询持续运行。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[document-projection](../../_Backend-ENV/ProjectDocuments/document-projection.md) 文档模型、[call-structure](../../_Backend-ENV/Compiler/call-structure.md) step identity、[app-bridge](../../_Backend-ENV/Gateway/app-bridge.md) wire contract；跨域字段变化在本单之外由主 Agent安排。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

同 basename、多 Interface step、折叠展开和 connector 渲染有真实 DOM/组件测试；source path 可追溯，轮询/观察器停用条件有测试。运行 UI Documents tests/typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
