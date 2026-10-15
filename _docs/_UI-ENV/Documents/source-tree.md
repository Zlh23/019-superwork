# 源码树

实现文件：`UI ENV/src/Documents/components/SourceTree.tsx`

把当前内部设计认领的源码投影为可折叠目录树。它只负责路径层级、文件顺序、行数和相对体量，不负责 Interface 选择或伪代码。

## 排列契约

- 连续且只有一个子目录、当前层没有文件时，目录名压缩成 `a/b/c`。
- 同层目录按全部后代源码总行数降序；同层文件按自身行数降序；行数相同按名称稳定排序。
- 文件叶子的背景柱以当前设计中最大文件为 100%，不是占总行数的百分比。
- 文件编号来自 Backend 返回的稳定源码顺序；折叠目录不得改变编号。

## 伪代码

```pseudo
renderSourceTree()
  $ 从 resolvedImplementationFileStats 建树、累计目录行数 : SourceTree.tsx
  $ 压缩单分支目录，按行数排序目录和文件 : SourceTree.tsx
  $ 文件叶子显示编号、文件名、行数和相对最大值背景柱 : SourceTree.tsx
```

## 重构目标与实现迁移

该设计承担：把真实源码路径/行数列表投影为可折叠目录树，负责展示排序、编号保留与比例背景。

### 目标契约

以 Backend canonical path 与列表索引作为来源身份/编号输入；保留 UI 树内展示排序，除非另有获准的行为变更，不强制其与 Backend 平铺列表次序相同；明确空文件、空目录展示和背景比例算法；将新 ProjectInspector 的 source/test/type 检查链接为导航而非复制 SourceTree 数据。

### 审查基线与实现差距

2026-10-14 审查基线指出：SourceTree 排序、压缩、编号、背景比例没有行为测试；name tie-break 与 Backend 完整路径排序键不同；零行文件/无子项目录保留语义未说明。

2026-10-15 U-08 主 Agent 独立审查结论：
- `buildSourceTree()` 在构建时即完成排序：目录按 `totalLines` 降序 + `name` 稳定排序，文件按 `lineCount` 降序（null/pending 排最后）+ `name` 稳定排序（SourceTree.tsx:32-35）。
- 文件索引 `index` 在构建时捕获输入顺序（SourceTree.tsx:15-19），显示排序不改变索引值，满足编号稳定契约。
- 单分支目录压缩在 `SourceTree` 组件渲染时执行（SourceTree.tsx:55-57），仅当当前层无文件且只有一个子目录时压缩，满足"无文件才压缩"契约。
- 背景比例使用 `--source-share` CSS 变量，计算为 `maxLines>0 ? (file.lineCount/maxLines)*100 : 0`（SourceTree.tsx:60），满足相对最大值契约。
- pending 文件 lineCount 为 null，渲染为"pending"文本而非"0 行"（SourceTree.tsx:63），满足与真实零行文件区分契约。

上述静态证据经定向测试 12/12、UI typecheck 与 `git diff --check` 独立验证；UI 全套/build、文档 validator 和浏览器验收未运行。相关场景已由 U-08 在 `UI ENV/test/features/documents/sourcePlans.test.mjs` 中新增 10 个直接测试覆盖。

### 依赖与责任

[document-projection](../../_Backend-ENV/ProjectDocuments/document-projection.md)/[project-workflows](../../_Backend-ENV/Workspace/project-workflows.md) 的 source facts 与 source order contract；[project-context](../Context/project-context.md) Context Focus contract。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

多同名/同路径 tie-break、折叠压缩、空节点和缩放在组件测试中稳定；前后端排序输入一致。

**U-08 测试文件：** `UI ENV/test/features/documents/sourcePlans.test.mjs`

测试命令：`cd UI ENV && TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/features/documents/sourcePlans.test.mjs`

预期测试数：12（2 个既有 pending/action 测试 + 10 个新增排序/压缩/索引/背景/空节点测试）

验证范围：`buildSourceTree()` 的目录/文件排序与 tie-break、单分支压缩与有文件时不压缩、输入顺序索引稳定性、`--source-share` 背景比例计算（含 maxLines=0）、空根节点不伪造目录、pending 与真实零行文件区分。使用 React 19 SSR `renderToStaticMarkup` 验证渲染输出。未运行浏览器验收。

**主 Agent 独立验证（2026-10-15）：** 定向测试 12/12 通过；UI `npm run typecheck` 通过；`git diff --check` 通过。UI 全套、build、文档 validator 和浏览器验收未运行。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 尚未创建的计划文件

源码区同时呈现声明的计划路径和已存在的源码。计划路径未存在时以 pending 与虚线进度表示，仍显示完整路径、所属内部设计与相关缺文件诊断；不提供虚假的源内容或行数。真实空文件与尚不存在文件必须可区分。

SourceTree 已读取 sourceClaims 和 sourceChanges，显示 pending、未知行数、动作/状态及移动目标；进度是文件实施状态，不是测试状态或正在运行的 Agent 状态。

## 动态文件计划的呈现

源码区同时显示实际文件与计划动作：新增/修改 pending、拟弃用、不再采用、待删除、待移动。移动展示源→目标完整路径与目标内部设计，支持导航；待删除文件在执行前仍保留节点、当前统计和来源关系。

pending 进度仍用虚线，动作另有明确文字标记，不能将待删除渲染成已经不存在、将 move 渲染成已完成，或把 deprecate 自动当作 delete。in-progress 只在有真实执行记录时显示，completed 要能查看实际变更和验证依据，blocked 显示原因。

分布按当前/目标口径明确区分，待删除不提前从实际行数统计中抹去，待移动不重复计算同一当前文件。UI 已实现动作列表与文件标记；本设计与文档投影、App Bridge、设计分布分工落实，不在前端另猜文件归属或计划语义。

## 本轮两项能力的实际实现

已实现 pending 源码认领与动态文件计划的读取/校验/呈现，不执行项目整体重构，也不实际移动/删除已登记脚本。sourceClaims 保留 path、existing/pending、file/pattern 和真实行数或 null；sourceChanges 保留动作、执行状态、源/目标与原因，解析错误仍可读。界面按 pending 使用虚线，动作与状态分别展示。

缺文件诊断仍在 errors，Validate 仍如实失败；只有后端按已登记 pending 认领精确匹配的 pendingSourceErrors 不阻断文档规划期间的 Control Flow/StageMap 查看，其余错误继续阻断。实际文件/归属冲突仍是错误；没有创建占位文件来消除诊断。

阅读/展示字段对应 {{SourceClaim}} 与 {{SourceChange}}；文件存在性和计划执行状态分别使用其明确字段，不混同。
