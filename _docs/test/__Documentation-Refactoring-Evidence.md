# 正式文档重构验证记录

日期：2026-10-14（Asia/Shanghai）。分支 alpha-1.0.001-app-bridge，HEAD a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca。

## 工作范围

只更新正式文档与协作 Skill，产品源码和自动化测试没有本轮新改动。三处预存 FileRules 差异保留；documentation-contract.md 在原有内容后追加迁移契约，原内容保留。审查报告未修改。不启动 Cursor 实施、不提交或推送。

## pending 认领登记前的历史结构与文档测试

在仓库根目录调用 Backend Workspace 的 validateWorkspaceDocs(_docs)。更新前 ok=true、errors=0、warnings=7；更新后同样为 0 错误、7 个 Stage 未覆盖 Interface 告警。告警集合与基线一致，不把告警写成已经实现。

使用 Backend 自己的 tsx loader 与 tsconfig 运行以下六个测试文件：validateWorkspaceDocs、documentPseudoInterfaces、designReading、parseEnvTypes、testTree、domain-dependency-graph。46 tests、46 pass、0 fail，退出码 0；覆盖现行 FileRules 文档结构、类型/声明/伪代码、公开映射、真实源码 owner、读取投影、Skill 存在性及既有 Backend 依赖检查。

命令：

```bash
TSX_TSCONFIG_PATH="$PWD/Backend ENV/tsconfig.json" node --import "$PWD/Backend ENV/node_modules/tsx/dist/loader.mjs" --test "Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs" "Backend ENV/test/lib/_docs/documentPseudoInterfaces.test.mjs" "Backend ENV/test/lib/_docs/designReading.test.mjs" "Backend ENV/test/lib/_docs/parseEnvTypes.test.mjs" "Backend ENV/test/lib/_docs/testTree.test.mjs" "Backend ENV/test/lib/architecture/domain-dependency-graph.test.mjs"
```

## 独立静态核对

检查新增/修改文档的相对 Markdown 链接，没有失效路径。46 份正式内部设计包含 41 份原有设计、4 份新增目标/约束和 1 份执行编排；新增 Annotations/ProjectInspector 没有伪造 implementationFiles，Review 的实际 owner/公开声明仍保留。保护源码/测试及审查报告内容摘要与本轮开始一致。

## 未执行与限制

没有运行两个产品 Environment 的全量测试、typecheck、构建或真实浏览器旅程；没有演练真实 Cursor 派发、文档摘要门禁或 Agent Build。这些目标场景仍为未验证。结构测试通过只证明当前文档能被现行读取/规则链处理，不证明新 Domain 源码实现已完成，也不证明所有跨 Domain 公开契约已迁移。

## 最新状态：已登记 pending 认领

用户随后确认源码可在文件创建前认领，前端目标显示 pending 与虚线进度，现阶段缺文件 error 可以接受。本轮登记 7 个合法目标文件，未创建占位文件、未修改产品源码或检查器。

重新运行 validateWorkspaceDocs(_docs)：ok=false，errors=10，warnings=7。7 条为每个计划路径的“实现文件不存在”，另 3 条为对应 TSX 路径的“UI 组件实现文件不存在”；所有诊断均对应以下明确登记的 pending 路径，没有其他新增错误，告警集合与之前一致。此结果是当前真实状态，不能沿用上一轮“0 错误/46 测试通过”作为最新实施通过证明。

- `Backend ENV/src/Workspace/diagnosticOutcome.ts`
- `UI ENV/src/Annotations/components/AnnotationWorkspace.tsx`
- `UI ENV/src/Annotations/annotationLayout.ts`
- `UI ENV/src/Annotations/annotation.css`
- `UI ENV/src/ProjectInspector/components/InspectionSurface.tsx`
- `UI ENV/src/ProjectInspector/components/ProjectTypes.tsx`
- `UI ENV/src/ProjectInspector/inspection.css`

独立检查确认目标路径仍不存在且没有创建空文件；计划认领路径唯一，所有新增/修改文档的相对链接有效，受保护源码/测试与审查报告 hash 未变。结构校验保留全部 error，不做过滤或伪造通过；只验证了错误范围与已获准 pending 一致。

本轮没有重新运行预期要求全仓“无硬错误”的测试，也没有运行前端或声称 pending 虚线已经实现；当前分布组件只统计 resolved 文件的实现差距已写入 Documents、ProjectDocuments 与 App Bridge 设计。

## 动态文档计划登记复核

随后新增文件变更意图契约：keep/create/modify/deprecate/delete/move 与 pending/in-progress/completed/blocked/cancelled 分开记录。两份 Review 来源设计登记 6 条移动与 1 条条件删除，全部 pending。未移动/删除实际脚本，没有启动 Cursor 实施。

使用 Backend 已安装 YAML 库解析 source-changes 围栏：7 个 id 唯一，所有源文件仍存在，6 个目标路径仍不存在且被目标内部设计认领，条件删除具有依赖与核查项。修改文档的相对链接有效，保护源码/测试/报告 hash 未变。

重新运行 validateWorkspaceDocs：ok=false，10 errors、7 warnings；错误/告警列表与上一轮 pending 文件登记完全一致，没有新增错误。该结果不是验证全绿；前端动作展示和自动执行回写尚未实现，新增场景没有运行。


## 紧急产品实现与验证（2026-10-14）

本节取代上文“动作展示尚未实现”的当前状态；此前文档登记和基线验证保留为历史证据。本次主 Agent 独立实现两项阻塞功能，没有继续 Cursor case，没有执行完整重构、提交或推送。

未创建的合法源码认领现在保留 SourceClaim(status=pending, lineCount=null)，与实际空文件的 0 行区分。前端源码树、内部设计/Domain/Environment 分布均显示 pending，并用虚线进度段呈现。source-changes 支持 keep/create/modify/deprecate/delete/move，以及独立的 pending/in-progress/completed/blocked/cancelled 状态；移动展示目标路径、目标设计和理由。后端验证计划语法、唯一 id、归属、目标冲突及完成状态，不执行移动或删除。

文档校验仍保留 10 条预期缺文件 error、7 条原有 warning。快照明确标记 pendingSourceErrors，仅这些预期错误允许继续读取 StageMap/Control Flow；其他校验错误仍阻止图投影。7 个计划目标仍未创建，原有待移动/删除脚本仍在。既有 validateDocumentRules.cjs 与本次紧急实施前副本 cmp 一致。

实际执行结果：

- Backend ENV：npm test，183/183 通过；npm run typecheck，退出码 0。
- UI ENV：npm test，138/138 通过；npm run typecheck，退出码 0；npm run build，退出码 0。
- npx eslint src/Documents/components/DomainDesignDistribution.tsx src/Documents/components/SourceTree.tsx，退出码 0。
- 扩展检查 EnvironmentPanel.tsx 时仍发现该文件原有 3 条 effect 状态更新 lint 错误和 4 条告警；未声称全仓 lint 通过。
- git diff --check，退出码 0。

Chrome 真实工作台验证 Annotations 的 3 个 pending 源码、纯 pending 虚线进度、Review 的移动目标与条件删除计划；StageMap 和 Control Flow 同时正常显示。DOM 计算样式确认 pending 段 borderTopStyle=dashed；截图保存在 evidence/source-pending.png 与 evidence/source-change-plans.png。未验证完整重构的未来执行与自动回写。
