# Backend ENV Refactor · Phase 2 Domain Boundary Audit

盘点日期：2026-10-13。范围为 `Backend ENV/src` 生产源码中的静态 import/require 依赖，以及相关 Domain Interface 文档。此审计执行已确认规则：跨 Domain 只能调用对方文档明确公开的 Interface；未公开内部设计只能在所属 Domain 使用。语言层导出、barrel re-export 和相对路径可访问性都不等于公开。

## 审计口径

1. 生产源码跨 Domain 边必须能映射到被调 Domain 明确声明的 Interface 与入口。
2. 对应接口允许从其实现模块调用，但不得通过该模块顺带取得未声明的常量/helper/Store/Handler。
3. 同 Domain 文件之间的内部调用不受跨域规则限制；测试为了隔离测试本 Domain 的内部单元可以访问内部实现，但 UI 测试依赖 Backend 私有源码另列为测试耦合，不计作产品运行时边。
4. 只有 `import()` 类型标注不构成运行时动态边。当前 `Backend ENV/src` 扫描中没有发现计算型跨 Domain `import()`/`require()`；Compiler 内部有静态 CJS require，它们都留在 Compiler Domain 内。
5. `shared` 是独立底层目录；只有文档明确作为多 Domain 共享契约的 helper 可被跨域消费。

## 当前公开接口依据

| Domain | 当前文档明确公开的接口 | 依据 |
| --- | --- | --- |
| Workspace | `listProjects()`、`loadProject()`、`projectFlow()`、`validateProject()` | `Workspace/project-workflows.md` |
| ProjectDocuments | `readProject()` | `ProjectDocuments/source-assembly.md` |
| FileRules | `prepareSourceOwnership()`、`validateDocumentRules()`、`validateStageInterfaceCoverage()` | `FileRules/source-ownership.md`、`FileRules/documentation-contract.md`；本轮把已存在的 Workspace 生产调用正式声明为 Interface，目标统一由 `FileRules/public.cjs` 提供 |
| Compiler | `compileFlow()`、`project()`；此外编译管线文档描述了 `validateFlowProjection()`、`projectInterfaceReadModel()` | `Compiler/Compiler.md`、`Compiler/compile-pipeline.md` |
| DesignReview | `readAnnotations()`、`selectAnnotation()` | `DesignReview/DesignReview.md`、`DesignReview/annotation-session.md` |
| Gateway | `serveValidate()`、`serveAnnotations()`、`serveClearAnnotations()`、`serveAnnotationSelections()`；HTTP route 是 Gateway 对外传输实现 | 各 Gateway Interface 设计页、`Gateway/Gateway.md` |

公开入口清单仍需由各 Domain 主文档统一索引；以上依据来自当前散落的 Interface 设计页，不代表 TypeScript/CJS 导出清单。

## 生产依赖边核查

| 调用方 → 被调方 | 观察到的调用 | 状态 | 证据 / 后续 |
| --- | --- | --- | --- |
| Gateway → Workspace | 项目 Route 调用 `loadProject()`、`projectRequest()`；MCP 调用 `validateProject()`、`loadProject()`；projects Route 调用 `listProjects()` | 部分符合，入口签名待统一 | BND-01 已关闭：`listProjects()` 返回完整公开 `ProjectCatalog`，Gateway 不再读取 `PROJECTS_ROOT`；`projectRequest()` 对应文档 `projectFlow()`，名称/入口仍待 BND-06 收敛；批注跨域提交由 Workspace 编排，见 BND-04 |
| Workspace → ProjectDocuments | `compileProject.ts`、`validateWorkspaceDocs.cjs` 调用 `readProject()` | 符合 | `readProject()` 在 ProjectDocuments Interface 文档中声明；其底层 loader 留在 ProjectDocuments 内部 |
| Workspace → Compiler | 调用 `compileFlow()`、`validateFlowProjection()`、`projectInterfaceReadModel()`、`project()` | 符合接口概念；实现入口需逐项确认 | Compiler 文档公开入口；`project()` 的具体路径在 Compiler 文档中明确。避免 `flow/internal/` |
| Workspace → FileRules | 调用 `validateDocumentRules()`、`prepareSourceOwnership()`、`validateStageInterfaceCoverage()` | 符合 | BND-02 已关闭：三个明确接口由 `FileRules/public.cjs` 提供；Workspace 调用该 facade，不再从 Workspace validation module 转导 FileRules helpers |
| FileRules → ProjectDocuments | `projectDesignReading()`、`extractPseudoBody()`、`extractDomainDocs()` 分别来自 `loadWorkspaceDocs.cjs`、`loadProjectSource.cjs`、`extractInterfaceBodies.cjs` | 违规 | 目标都是 ProjectDocuments 内部解析 helper；改为由 Workspace/ProjectDocuments 通过已公开文档模型提供输入，或由主 Agent先设计满足已确认职责的接口，见 BND-03 |
| Gateway → DesignReview | MCP 直接调 Store 的 `replaceAnnotationSet()`、`clearAnnotationSet()`、`getAnnotationSet()`；调 `validateAnnotationTarget()`；Server 直接挂载 DesignReview 的 `annotationRoute.ts` | 违规 | 当前 DesignReview 公开 Interface 仅列 read/select；Store、校验器、HTTP Handler 均未声明公开，见 BND-04 |
| DesignReview → Compiler | `targetValidation.ts` 使用 Compiler `project()` 与 Flow 类型 | `project()` 是公开接口调用；Domain 职责文档有冲突 | Compiler 明确声明 `project()`；但 Workspace 文档说跨 Domain 组合由 Workspace 唯一编排。保留哪个职责需按批注用例所有权决策后修订文档，不把公开调用误判为私有调用 |
| Compiler / ProjectDocuments / FileRules → shared | 各自使用 `controlledFlowText.cjs` / `compilationFiles.cjs` | 已有明确共享契约；受限允许 | `_Backend-ENV/shared-contracts.md` 现在声明两个模块的公开函数、调用方和生命周期。Compiler 仅可用纯文本 helper，不应借文件快照访问项目文档 |

## 问题队列

### BND-01：Workspace 对外目录数据与项目目录常量边界不清

- Gateway `projectsRoute.ts` 曾从 `Workspace/projects.ts` 同时导入公开的 `listProjects()` 与未声明公开的 `PROJECTS_ROOT`；已于本轮按文档修复。
- App Bridge 当前 `/api/projects` 响应包含 `root`；该 HTTP wire shape 属于已冻结的 App Bridge 契约，本次不得改变。
- 修复：Workspace `listProjects()` 现在返回完整 `ProjectCatalog`（`projects` 与 `root`）；Gateway 只调用该 Interface；Workspace facade 不再导出 `PROJECTS_ROOT` 或 `safeProjectDir`，同 Domain `compileProject.ts` 改为直接引用 `projectPath.ts`。
- Verification: 主 Agent 独立运行 Backend `npm run typecheck` 与 `npm test`，分别通过；165 tests 通过，包含 OpenAPI live contract 与独立 HTTP server。
- 状态：CLOSED；Cursor case `2cf0ab51-9168-440e-89fa-388e8a581b82` 已主 Agent验收。

### BND-02：Workspace 调用 FileRules 内部 helper

- `prepareWorkspaceModel.cjs` 过去从 `validateDocumentRules.cjs` 导入 `prepareSourceOwnership()`；`validateWorkspaceDocs.cjs` 过去从同一模块通过 `rules` 聚合对象调用 `validateStageInterfaceCoverage()`。
- **Implementation:** 新增 `FileRules/public.cjs`，仅提供 `prepareSourceOwnership(input)`、`validateDocumentRules(docsDir, compiled)`、`validateStageInterfaceCoverage(input)` 三项有文档声明的接口。Workspace 两个调用点现只依赖此门面；Workspace validation module 不再向其消费者转导 FileRules helpers。现有 FileRules helper exports 保留给 Domain 内部实现/单元测试，但不再作为跨域入口。
- **Evidence:** 当前 `rg` 源码引用仅见 `Workspace/prepareWorkspaceModel.cjs` 与 `Workspace/validateWorkspaceDocs.cjs` 调用 `FileRules/public.cjs`；`npm run typecheck` exit 0；`npm test` exit 0，165/165 passed，其中含 App Bridge 合同和独立 HTTP server。
- **Boundary result:** `SourceOwnershipContext` 作为不透明同请求数据由 Workspace 暂存并回传 FileRules；FileRules 内部 helper 不扩散进 Workspace module exports。
- 状态：CLOSED — Code and docs align; public facade and focused regression coverage verified.

### BND-03：FileRules 反向调用 ProjectDocuments 私有解析实现

- FileRules 为执行文档规则直接调 ProjectDocuments 的三个内部解析 helper。
- ProjectDocuments 的公开接口为 `readProject()`，其领域边界明确为读取并形成 ProjectDocumentModel；FileRules 文档称校验消费文档模型/快照，不通过回调访问 ProjectDocuments。
- 修复需保持规则输入与错误行为，由 Workspace 负责读取/装配后把所需模型提供给 FileRules；不得让 FileRules 直接继续调用私有 parser，也不得改变规则覆盖或产品诊断。
- **BND-03-PD：CLOSED。**ProjectDocuments `readProject()` 根级 `documentFacts` 已提供原始 Environment 声明及设计伪代码签名；临时 fixture 确认内部设计步骤未污染原始声明，UI 投影仍保留合并步骤。Backend 166/166 tests、typecheck 均通过，commit `46d6c62` 已推送。
- **BND-03-FR：OPEN。**FileRules 的 ProjectDocuments 私有 parser imports 尚未移除。按 `FileRules/documentation-contract.md` 一个内部设计单元闭环完成输入契约、实现和行为测试；工作区已有该文档的未提交候选改动，须保留并纳入整体验收。保持现有诊断行为。

### BND-04：Gateway 调用 DesignReview 内部实现，且批注跨域编排归属矛盾

- DesignReview 当前明确公开 `readAnnotations()` 与 `selectAnnotation()`。Gateway MCP 实际还需要写整组、清除、读取集合/选择与验证目标；HTTP Server 直接挂载 DesignReview 目录下的 Route Handler。
- `Workspace/project-workflows.md` 称 Workspace 是跨 Domain 唯一用例编排者。`Gateway/Gateway.md` 则称 Gateway 的 `serveAnnotations()` 编译项目并将请求交给 DesignReview；`DesignReview/annotation-session.md` 也把 MCP adapter 写作内部 Store 操作的调用者。
- 不论选择哪种编排位置，Gateway 都必须停止导入 DesignReview 私有 Store/校验/HTTP handler 文件；必要的跨域操作须通过明确声明的 Domain Interface，传输 Handler 归 Gateway。
- **User decision (2026-10-13)：**批注提交由 Workspace 编排。
- **Target flow:** Gateway MCP adapter validates the external JSON-RPC shape and maps errors, then calls a documented Workspace annotation use case. Workspace loads the current project through its existing public project workflow and invokes a documented DesignReview public operation. DesignReview remains owner of AnnotationSet normalization, atomic replacement, and target validity; its validator may call Compiler's already documented public `project()` API, never Compiler internals. Gateway HTTP handlers move into Gateway and call DesignReview's documented public read/select operations. MCP clear and read-selection adapters call corresponding documented DesignReview public operations because they are single-Domain actions. App Bridge/MCP wire behavior stays unchanged.
- **Required doc reconciliation:** clarify that Workspace orchestrates use cases combining multiple Domains; Gateway is protocol adapter; a Domain-internal operation may depend on another Domain only through that target's explicit public Interface. This permits DesignReview → Compiler `project()` while continuing to prohibit all private cross-Domain implementation calls.
- **Status:** OPEN — ownership selected; exact stable signatures and migration map remain for Phase 5 review before implementation.

### BND-05：shared 的多 Domain 契约需要统一列册

- `controlledFlowText.cjs` 明确为 ProjectDocuments/Compiler 共用纯文本叶子模块；`compilationFiles.cjs` 是按 async context 隔离的请求内 UTF-8 文件快照。
- `_docs/_Backend-ENV/shared-contracts.md` 已记录允许操作、允许调用方和生命周期。后续架构门禁需读取/复刻这份明确 allowlist，不能把 shared export 自动放行。
- 状态：文档契约已建立；实现消费者仍需在架构门禁任务中与清单逐项比对。

## 验收门槛

阶段 2 结束时：

- 每条生产跨 Domain 边都能列出调用符号、源文件、目标 Domain、文档接口和是否遵循。
- 私有调用全部登记为违规；不得把 export、barrel 或文件路径当成接口证据。
- 用户已确认的批注用例职责反映到目标调用图；未决公开 API/职责变化有精确选项和影响说明。
- 架构守卫基于模块/Domain 元数据检查允许的跨域入口，不以“当前没有 cycle”替代边界检查。
- 静态扫描发现的全部动态运行时边已人工归属；测试专用源码依赖单独记录，不与生产调用混淆。
