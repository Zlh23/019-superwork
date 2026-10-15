# 文档源装配

实现 Interface：`readProject() → {{ProjectDocumentModel}}`、`prepareAnnotationSelectionWrite() → {{SourceUpdateCandidate}}`、`commitSourceUpdate() → {{SourceCommitResult}}`

实现文件：`Backend ENV/src/ProjectDocuments/readProject.cjs`、`Backend ENV/src/ProjectDocuments/loadProjectSource.cjs`、`Backend ENV/src/ProjectDocuments/sourceAnnotations.cjs`、`Backend ENV/src/ProjectDocuments/sourceMap.cjs`、`Backend ENV/src/shared/controlledFlowText.cjs`

`loadProjectSource.cjs` 把分散的 Project、Bridge、Environment 与 Domain 声明装配成唯一编译输入；装配只合并已有事实，不猜测缺失语义。源码中的批注 marker 紧邻被标注原文，完整记录置于同一 Markdown 源文件下方的专用 `workspace-annotations` YAML fenced block。ProjectDocuments 解析 marker/record 配对，计算受编译原始文件的 `sourceRevision`，并在内部 ProjectDocumentModel 保留 source file、marker/anchor 原始字节偏移和有序记录。装配给 Compiler 的 Controlled Flow source 不包含 YAML block；阅读模型的正文剔除 YAML block 由相邻 `document-projection.md` 负责。marker/source 位置到当前 UI/Flow view target 的投影归 Compiler，不能以编译节点 ID 反向作为源码身份。Controlled Flow 围栏和缩进识别由 Backend shared 的纯文本辅助函数提供；ProjectDocuments 和 Compiler 共同消费这个叶子模块，不互相依赖。

## 源码批注格式

````md
<!-- workspace-annotation: decision-save-error -->
保存失败时旧集合保持不变。

```workspace-annotations
version: 1
annotations:
  - key: decision-save-error
    title: 保持旧集合
    message: 保存失败时返回错误，不能覆盖上一次有效结果。
    anchorText: 保存失败时旧集合保持不变。
    kind: debug
    severity: suggestion
    placement: auto
    solutions:
      - id: keep-old
        title: 保留原集合
        description: 写入失败时不替换现有内容。
    selectedSolutionId: null
```

````

Marker key 在整个项目范围内唯一，仅用于和 YAML record 配对；它不是位置本身。`anchorText` 必须与 marker 后紧邻的原文精确匹配，Compiler 使用 marker 的源码范围映射当前文档/流程目标。原文改变、marker 重复/缺失、record 重复/孤立或 key 冲突均报告可定位的文档诊断；不使用 fuzzy match、CallNode/step/DOM ID 或编译后的显示 ID 迁移到相似内容。

该语法仅允许出现在 `loadProjectSource.cjs` 实际装配为 Compiler 输入的 Project、Bridge、Environment 与 Domain Markdown source 文件中；只扫描装配实际读取的文件（含贡献伪代码体的 Domain 实现 Markdown），不扫描未读取的内部设计、测试或其他 Markdown。只有独立成行的 marker 才是 active marker：整行仅由可选行首缩进、marker 注释本体与行尾水平空白组成，且位于 Markdown fenced code block 与 inline code 之外；嵌在普通 prose 行内、fenced 示例或 inline code 中展示的 marker/YAML block 都是语法示例字面量，不参与解析。`markerRange` 指向注释本体的精确字节，不含缩进与行尾空白。掩码只门控检测，不改变原始文件的 UTF-8 字节偏移。ProjectDocuments 在形成 Controlled Flow 输入前移除 `workspace-annotations` fenced block，但保留 marker 附近的原文和 source range。普通阅读正文对 YAML block 的剔除属于 `document-projection.md`。

唯一编译修订 `sourceRevision` 是 ProjectDocuments 按固定装配顺序对全部受编译源文件路径与原始字节计算的内容指纹，即使当前没有批注也非空。它用于读模型一致性与 App Bridge 写回的乐观并发检查；只改 UI 几何或浏览器状态不改变此修订。

### 批注选择写入能力

ProjectDocuments 是项目源码唯一文件读写所有者。目标 Interface：

```ts
prepareAnnotationSelectionWrite(
  model: ProjectDocumentModel,
  annotationKey: string,
  solutionId: string | null,
): SourceUpdateCandidate

commitSourceUpdate(docsDir: string, candidate: SourceUpdateCandidate): SourceCommitResult
```

prepare 只改同一文件 `workspace-annotations` 区域中对应 record 的 `selectedSolutionId`，保留 marker、anchor 与 YAML 区域外原文；它不校验 solution 业务合法性、不写磁盘。候选携带旧修订、目标源文件完整新文本、候选编译 source/sourceMap/sourceAnnotations 与新修订，使 Workspace 能在落盘前运行规则及编译校验。Workspace 不自行拼接、序列化或写项目源码。

commit 仅接受候选中由当前模型解析出的 sourceFile，重新扫描完整受编译文件集并计算磁盘 sourceRevision；与 expectedSourceRevision 不符时返回 `conflict` 且不动文件。匹配后把完整候选写入同目录临时文件并原子替换该单文件；完成返回新修订，写入异常清理临时文件并返回 `write-error`，不能留下部分文件内容。Gateway 将 conflict 映射为 HTTP 409，将 write-error 映射为 HTTP 500；HTTP 错误契约的其他状态由 App Bridge 设计规定。

ProjectDocuments 同时输出 `CompiledSourceSegment[]`：记录它从 Markdown 受控提取并拼入 Compiler source 的原始 UTF-8 byte range 与 assembled source byte range。Compiler 用这些片段把 Parser/IR 的语义范围映回原文件。未进入 Compiler source 的文档正文仍可通过 sourceFile + anchorRange 定位为 document view target，不伪造 Flow target。

### B-01 后续增量：源码范围映射与选择写入

`loadProjectSourceModel(docsDir) → { source, sourceMap }` 保持原 `loadProjectSource(docsDir) → string` 兼容。`sourceMap` 每项只映射原文件和 assembled source 中逐字节相同、等长的文本片段，按 UTF-8 半开 byte range 表示；抽取 fence、剥除声明壳、注入伪代码缩进、合成的 Domain 标题与分隔符不伪造来源片段。Domain 伪代码内真实行必须回指内部设计 Markdown 的原始字节范围。`readProject()` 将 map 加入 ProjectDocumentModel。

`prepareAnnotationSelectionWrite(model, annotationKey, solutionId)` 只把唯一匹配 YAML record 的 `selectedSolutionId` 改为请求值；`null` 清除 Human 选择。它不判断 solution 是否属于候选、不写文件。必须保留其他 record 的解析值、marker/anchor 和 YAML block 外的全部源码文本。找不到 key、目标 record 不唯一或输入模型存在结构错误时，以可定位错误失败，不生成候选。候选携带旧修订、目标文件新文本、完整候选 source/sourceMap/sourceAnnotations 和新修订。

`commitSourceUpdate(docsDir, candidate)` 只接受本进程由 ProjectDocuments 生成的候选，且 sourceFile 必须是规范相对路径并仍属于当前完整受编译文件集；否则返回 `invalid-candidate` 且不写入。提交前重读完整文件集合并计算修订；修订变化返回 `conflict` 且不写入。修订相同时在目标文件同目录写唯一临时文件并原子替换；写失败清理临时文件、保留原文件并返回 `write-error`。ProjectDocuments 不编译/校验业务方案，Workspace 必须先完成 DesignReview、候选编译与 FileRules 校验后才能调用 commit。

实际模块 `sourceMap.cjs` 只登记原文与编译输入完全相同的 UTF-8 byte slice；生成的标题、分隔符、缩进和抽取掉的围栏不产生来源映射。`sourceAnnotations.cjs` 的磁盘读取通过 Backend shared `readCompilationFile()` 复用当前请求快照，避免 ProjectDocuments 为 source revision/annotation 重新读相同文档。

## 文件发现

Project 的 `declare environment` 决定 Environment 文档；只读取嵌套的 `_X-ENV/_X-ENV.md`。每个 Environment 目录下的 `Domain/Domain.md` 提供对应公开 Interface 的受控流程体。平铺 Environment 文件不再是输入格式。

## 合并规则

- Project 中的 Environment 声明块只用于定位，最终 source 不重复保留这些壳。
- Environment 的 Domain、Event 和 Interface 声明必须来自受控流程；Domain 目录中的内部设计只为已声明 Interface 提供实现体。
- Domain 文件只能给已声明 Interface 填入 body；不能暗中增加新的公开 Interface。
- Bridge、Environment 和 Project stage 按固定顺序拼接。
- 批注 marker 与 `workspace-annotations` YAML block 是正式源文件内容；项目级唯一 marker key 连接两处，`anchorText` 校验紧邻原文，不引用 CallNode、step、DOM 或投影行 ID。缺失、重复、错位或孤立的 marker/record 在编译/文档校验阶段明确报错。
- Human 选择更新只改对应 YAML record 的 `selectedSolutionId`；候选文档完成结构与编译校验、修订仍匹配后才以单文件原子替换提交。写入冲突或失败不留下部分更新；Agent 仍通过直接源码编辑其余批注字段。
- 缺文件或缺 controlled-flow 围栏立即报错，不用空块继续编译。

## 伪代码

```pseudo
readProject(docsDir) → {{ProjectDocumentModel}}
  $ 读取 __Project.md 的 Environment 与 Bridge 引用，按 Bridge→Environment→Project 固定顺序装配唯一 source，剔除 Project 声明壳与 workspace-annotations YAML block : loadProjectSource.cjs
  $ 为逐字节复制的源码片段生成 UTF-8 sourceMap；合成文本与转换文本不伪造来源 : sourceMap.cjs
  $ 收集固定装配文件集，解析 marker/record 配对、UTF-8 半开字节 ranges 与路径+原始字节的 SHA-256 sourceRevision；任一错误时不返回部分有效模型 : sourceAnnotations.cjs
  $ 取既有文档阅读模型（Project、Environment、Domain、Type、测试与内部设计），与装配 source、sourceRevision、sourceAnnotations、sourceAnnotationDiagnostics 组合为 ProjectDocumentModel : readProject.cjs

prepareAnnotationSelectionWrite(model, annotationKey, solutionId) → {{SourceUpdateCandidate}}
  $ 校验项目模型与唯一 annotationKey，构造仅变更目标 YAML record selectedSolutionId 的候选 source、sourceMap 与 sourceRevision : sourceAnnotations.cjs

commitSourceUpdate(docsDir, candidate) → {{SourceCommitResult}}
  $ 重新计算当前完整 sourceRevision 并校验候选身份；版本冲突或候选非法时不写文件 : sourceAnnotations.cjs
  $ 同目录临时文件原子替换目标源码文件，失败清理临时文件并保留原文 : sourceAnnotations.cjs
```

## 重构目标与实现迁移

该设计承担：定位并读取正式 Project/Bridge/Environment/Domain 文件，装配唯一 Controlled Flow source 并组合外层文档模型。

### 目标契约

以统一 ProjectDocumentModel/documentFacts 为输出边界，准确划分 source assembly 与 document projection；将伪代码阶段映射到真实模块。补缺 Environment/Bridge/Flow fence 失败与固定拼接顺序测试；核实本设计的 helper；涉及相邻 document-projection 认领的重复函数时由主 Agent处理连接或分配 [document-projection](document-projection.md)，不在此卡越界合并；维护性去重不是默认必做项。

### 审查基线与实现差距

`readProject.cjs` 组合 `loadProjectSource()` 与 `loadWorkspaceDocs()`；文档把阅读投影误归给它，而实际投影在 `loadWorkspaceDocs.cjs:479-570`。`loadProjectSource.cjs:246-274` 已实现缺文件错误及 Bridge→Environment→Project stage 固定拼接，但缺少这些失败/顺序的直接测试；`envDirForFile` 在同 Domain 两处逐字重复。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

输入模型契约先由 ProjectDocuments/Workspace 结构确认；不在此重写 Markdown 解析器或改变支持的文件格式。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

缺失输入失败、固定顺序、声明壳剔除都由有效直接测试保护；实现认领准确且没有不经行为比对的去重。运行 Backend ProjectDocuments tests 和 typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 交付记录（2026-10-14）

当前事实（本轮已落实）：
- `loadProjectSource.cjs` 已实现固定顺序 Bridge→Environment→Project 拼接、缺 Environment/Bridge 文件与缺 controlled-flow 围栏的精确错误、Project 声明壳剔除；本轮新增直接测试 `Backend ENV/test/lib/_docs/loadProjectSource.test.mjs` 覆盖缺失 Environment、缺失 Bridge、Environment/Bridge 缺围栏、固定顺序与声明壳剔除，均使用临时有效 fixtures 且断言非空内容与顺序。
- `readProject.cjs` 组合 `loadProjectSource()` 与 `loadWorkspaceDocs()`；阅读投影实际在 `loadWorkspaceDocs.cjs`，伪代码已按真实模块边界对齐。

未落实/遗留：
- `envDirForFile` 与相邻 document-projection 的重复 helper 暂留，由主 Agent与 B-02 协调，本卡未去重。
- 整仓文档 validator 当前 `ok=false`，14 条错误全部是预期 pending-source 缺文件错误，0 条非 pending 错误，另有 7 warnings；HTTP 项目读取状态为 200。这不是 Validate 成功，也不作为本卡通过证据。
- 为同步新增的两条 pending 移动计划，主 Agent在本卡外更新了三个现有测试的动态计划计数断言：pending-source errors 14、pending claims 9、move plans 8。未改变 OpenAPI 或产品行为。

验证证据：

- `TSX_TSCONFIG_PATH="$PWD/Backend ENV/tsconfig.json" node --import "$PWD/Backend ENV/node_modules/tsx/dist/loader.mjs" --test "Backend ENV/test/lib/_docs/loadProjectSource.test.mjs"`：退出码 0，5/5 通过。
- `npm --prefix "Backend ENV" test`：退出码 0，188/188 通过（含新增 5 项直接测试和主 Agent同步计数的 3 项既有测试）。
- `npm --prefix "Backend ENV" run typecheck`：退出码 0。
- `validateWorkspaceDocs("./_docs")`：验证结果 `ok=false`；14 条预期 pending-source 错误、0 条其他错误、7 warnings。

## 交付记录（2026-10-14，源码批注输入模型增量）

本轮落实（源码批注输入模型，B-01 增量）：
- 新增叶子解析器 `Backend ENV/src/ProjectDocuments/sourceAnnotations.cjs`：`collectCompilationFiles()` 按固定装配顺序（Bridge→Environment→Project，每个 Environment 后接其实际贡献伪代码体的 Domain 实现 Markdown，按路径排序）返回受编译文件清单；`parseSourceAnnotations()` 逐文件扫描 `<!-- workspace-annotation: <key> -->` marker 与该文件唯一 `workspace-annotations` fenced YAML block，按项目级唯一 key 同文件配对，`anchorText` 逐字节匹配 marker 后紧邻原文，输出 `SourceAnnotationInput`（`sourceFile` 为相对 docs root 规范路径，`markerRange`/`anchorRange` 为原始 UTF-8 半开字节区间）；`computeSourceRevision()` 按固定顺序对每个文件的规范相对路径与原始 UTF-8 字节做长度前缀无歧义 framing 后 SHA-256 hex，零批注也非空；`stripAnnotationFences()` 移除 YAML fence。任一错误时 `sourceAnnotations` 为空数组，诊断逐条带 source path，不返回部分有效模型。只有独立成行的 marker 才是 active marker（整行仅由可选缩进、注释本体与行尾水平空白组成），且必须位于 fenced code block 与 inline code 之外；嵌在普通 prose 行内、fenced 示例或 inline code 中的 marker/YAML block 是语法示例字面量，不参与解析（`scanFences`/`inlineCodeRegions` 按 CommonMark 单层围栏配对扫描，掩码只门控检测，UTF-8 字节偏移按未掩码原始文件计算，不位移；`markerRange` 指向注释本体精确字节，不含缩进）。
- `loadProjectSource.cjs` 装配输出对拼接 body 套用 `stripAnnotationFences`，保证 Controlled Flow source 不含 YAML fence；`loadProjectSource()` 仍返回同形状字符串，固定顺序与缺输入行为不变。
- `readProject.cjs` 返回 `{ ...documents, source, sourceRevision, sourceAnnotations, sourceAnnotationDiagnostics }`，对齐 `_docs/_Backend-ENV/types.md` 的 ProjectDocumentModel。
- 新增直接测试 `Backend ENV/test/lib/_docs/sourceAnnotations.test.mjs`（19 项，全部使用临时 fixtures，不改项目 fixture 源）：固定装配集合只含实际读取文件、单文件多 marker/record 配对、Unicode anchor UTF-8 半开字节区间逐字节正确、空批注非空 sourceRevision 且改任一受编译文件原始字节则修订变化、路径 framing 无歧义、跨文件重复 key、孤立 marker、孤立 record、同文件重复 record key、重复 YAML block、非法 YAML、非法字段、anchorText 不精确、装配 source 不含 fence 且字符串形状兼容、readProject 输出三字段、fenced 示例与 inline code 占位 marker 被忽略而独立 active marker 仍解析且字节偏移不位移、prose 行内嵌 marker 是字面量而独立成行（含缩进）marker 才 active 且 `markerRange` 为注释本体精确字节、fenced 示例外真实 marker 缺 record 仍诊断且 fenced 示例本身不产生诊断、真实 `_docs` 零批注零诊断。

未落实/遗留：
- 真实 `_docs` 下 `source-assembly.md` 的 fenced 示例 marker 与 `annotation-session.md` 的行内 code 占位 marker（`` `<!-- workspace-annotation: <key> -->` ``）都是语法示例字面量，按 active-marker 规则不参与解析，因此真实项目读取为零批注零诊断。`annotation-session.md` 现有散文把该占位描述成正式 marker，与本卡的 active-marker/字面量规则冲突；本卡未改该设计（属其他卡），交主 Agent后续核对措辞。
- `envDirForFile` 与相邻 document-projection 的重复 helper 暂留，由主 Agent与 B-02 协调，本卡未去重。

验证证据（本轮实际运行）：
- `node --import ".../tsx/dist/loader.mjs" --test "Backend ENV/test/lib/_docs/sourceAnnotations.test.mjs"`：退出码 0，19/19 通过。
- `node --import ".../tsx/dist/loader.mjs" --test "Backend ENV/test/lib/_docs/loadProjectSource.test.mjs"`：退出码 0，5/5 通过（既有直接测试无回归）。
- `npm --prefix "Backend ENV" test`：退出码 1，267 项，252 通过，15 失败。15 项失败与本卡无关：在临时移除本卡改动（`readProject.cjs`/`loadProjectSource.cjs` 还原 HEAD、移走 `sourceAnnotations.cjs` 与新测试）的基线运行下为 248 项、233 通过、同样 15 项失败（233 基线通过 + 本卡 19 新增通过 = 252）。失败均为跨设计尚未实现的既有期望（OpenAPI 契约、flow workspaceLifecycle/C-06、FileRules F-04、document-projection 严格规范/统一格式/Interface 对应、compilationContext 单次读取、validateWorkspaceDocs 计数等），非本卡引入。
- `npm --prefix "Backend ENV" run typecheck`：退出码 0。
- `git diff --check`：退出码 0（含本卡改动文件单独检查退出码 0；新增未跟踪文件无行尾空白）。


## 交付记录（2026-10-14，源码范围映射与选择写入增量）

本增量由 Cursor Agent 在原 case `8e063684-1c02-4fa8-b288-ae764e5b6f6e` 实现；Cursor 未运行测试/typecheck。主 Agent 独立检查代码、完整变更及所有验收命令。

- 新增 `Backend ENV/src/ProjectDocuments/sourceMap.cjs` 和 `loadProjectSourceModel()`：保留 `loadProjectSource()` 字符串接口；只映射原文件与装配 source 中逐字节相同、等长的 UTF-8 片段，Domain 伪代码行回指原始内部设计 Markdown byte range。标题、围栏抽取、声明壳移除、注入缩进与分隔符不伪造映射。
- `readProject.cjs` 将 `sourceMap` 与 `sourceRoot` 加入内部模型；`sourceRoot` 不进入序列化快照或线格式。
- 新增 `prepareAnnotationSelectionWrite()` 和 `commitSourceUpdate()`：候选仅修改目标 record 的 `selectedSolutionId`；检查真实候选身份、项目路径、规范输入文件、完整 source revision，使用同目录临时文件和原子替换，并在失败时清理临时文件、保留原文件。
- 新增 `Backend ENV/test/lib/_docs/sourceMap.test.mjs` 与 `sourceWrite.test.mjs`，覆盖 UTF-8 等字节映射、合成文本无映射、候选保留其他内容、伪造/过期/逃逸候选、原子成功和写失败清理。
- 修正唯一源码读取路径：批注解析和修订读取复用 shared compilation snapshot。

主 Agent 实际验证：

- B-01 四个定向测试文件：30/30 通过。
- `npm --prefix "Backend ENV" run typecheck`：通过。
- `git diff --check && git diff --cached --check`：通过。
- `npm --prefix "Backend ENV" test`：退出码 1，286 项、272 通过、14 失败。失败均为当前已登记的其他设计/项目集成问题（OpenAPI 契约、文档 pending-source 期望计数、F-04/严格规范、C-06/Workspace 生命周期等）；本增量的 30 项定向测试全部通过。全量测试不标记为通过。

实际变更路径：`Backend ENV/src/ProjectDocuments/sourceMap.cjs`（新增）、`Backend ENV/src/ProjectDocuments/sourceAnnotations.cjs`、`Backend ENV/src/ProjectDocuments/loadProjectSource.cjs`、`Backend ENV/src/ProjectDocuments/readProject.cjs`、`Backend ENV/test/lib/_docs/sourceMap.test.mjs`（新增）、`Backend ENV/test/lib/_docs/sourceWrite.test.mjs`（新增）、`Backend ENV/test/lib/_docs/sourceAnnotations.test.mjs`、`Backend ENV/test/lib/_docs/loadProjectSource.test.mjs`、本设计文档。
