# Backend ENV Refactor · Phase 1 Capability and Boundary Inventory

盘点日期：2026-10-13。此表来自当前工作区源码、现行 `_docs`、App Bridge OpenAPI、测试和 UI 调用。它用于决定下一步审计顺序；不代表未列出的功能已废弃，也不授权删除行为。

## 外部入口与能力链

| 能力 | 外部入口 / 契约 | 当前实现链 | 当前消费者与证据 | 初步状态 |
| --- | --- | --- | --- | --- |
| 项目目录列表 | App Bridge `GET /api/projects` | `Gateway/projectsRoute.ts` → `Workspace/projects.ts` → `projectDiscovery.ts` / `catalogRoot.ts` | UI 页面加载项目目录；Backend `gateway/server`、App Bridge 合同测试；OpenAPI `ProjectCatalog` | 当前能力，有实现、消费者、合同与测试 |
| 项目快照 | App Bridge `GET /api/project?name=...` | `Gateway/projectRoute.ts` → `Workspace/compileProject.ts` → `ProjectDocuments/readProject.cjs`、Compiler `compileFlow.cjs`、`prepareWorkspaceModel.cjs`、`validateWorkspaceDocs.cjs` | UI `useContextController.ts`；HTTP 合同测试校验成功与缺失项目响应 | 当前能力，有实现、消费者、合同与测试 |
| Control Flow 逻辑投影 | App Bridge `POST /api/project` Control Flow 分支 | `Gateway/projectRoute.ts` → `Workspace/projectRequest.ts` → `loadProject()` 与 Compiler `flow/project.ts` | UI `requestControlFlow.ts`；合同测试校验请求、响应及 modelVersion | 当前能力，有实现、消费者、合同与测试 |
| StageMap 逻辑投影 | App Bridge `POST /api/project` StageMap 分支 | `Gateway/projectRoute.ts` → `Workspace/projectRequest.ts`，从已编译 `FlowIR.stageMapTopologies` 选页 | UI `stageMapModel.ts`；合同测试校验成功和非法页面错误 | 当前能力，有实现、消费者、合同与测试 |
| 项目更新通知 | App Bridge `GET /api/project/updates`，SSE `project-update` | `Gateway/projectUpdatesRoute.ts` 订阅 `projectUpdates.ts` 的进程内事件 | UI `useContextController.ts` 收通知后重读快照；MCP `validate_project` 成功后发布；合同测试校验帧 | 当前能力；没有重放，文档和 OpenAPI 明确是通知后重读 |
| 批注读取 | App Bridge `GET /api/annotations?project=...` | `Gateway/server.ts` 注册 `DesignReview/annotationRoute.ts` → `DesignReview/store.ts` | UI `AnnotationWorkspace.tsx`；合同测试读取空集和当前集合 | 当前能力，有实现、消费者、合同与测试 |
| 批注方案选择 | App Bridge `POST /api/annotations` | `annotationRoute.ts` → `selectAnnotationSolution()` | UI `AnnotationWorkspace.tsx`；合同测试覆盖选择和重复点击取消 | 当前能力，有实现、消费者、合同与测试 |
| 删除当前批注集 | 不提供 App Bridge HTTP DELETE；由 MCP 工具执行 | MCP `clear_workspace_annotations` → `DesignReview/store.ts` | 工具文档、Gateway 工具清理测试；HTTP Server 测试确认 DELETE 返回 404 | 当前能力，明确由 Agent/MCP 调用，不是 App Bridge 能力 |
| 项目完整校验 | MCP JSON-RPC `tools/call` / `validate_project` | `mcpRoute.ts` → `mcpValidateTool.ts` → `Workspace/compileProject.ts::validateProject()` → 完整文档校验；成功时发布项目更新 | Agent 侧由 `_docs/bridge/_Mcp-Bridge.md` 和工具 docs 描述；Backend 单元测试及工具列表测试 | 当前能力，存在调用协议和测试；外部 Agent 调用的完整部署配置仍需单独确认 |
| 原子提交批注集合 | MCP `annotate_workspace` | 当前：`mcpRoute.ts` → `mcpAnnotationTool.ts` → `loadProject()` → `validateAnnotationTarget()` → `replaceAnnotationSet()`；目标：Gateway adapter → Workspace 用例 → DesignReview 公共写入接口 | MCP 文档规定整组通过才原子替换；DesignReview store/目标测试覆盖关键规则 | 当前能力，语义链清楚；用户已确认由 Workspace 编排，跨域接口签名仍待 Phase 5 定稿，见 ARCH-01 |
| 读取已选方案 | MCP `read_workspace_annotation_selections` | `mcpRoute.ts` → `mcpAnnotationSelectionsTool.ts` → Store | MCP 工具描述、Backend 注释选择测试 | 当前能力，有实现和测试 |
| JSON-RPC 握手、工具发现与分发 | `POST /api/mcp`；`GET /api/mcp` 提供健康/工具摘要 | `Gateway/mcpRoute.ts` | Backend standalone server 测试验证入口和工具摘要；工具 schema 定义于各 MCP tool 文件 | 当前能力；工具 schema 目前分散在 Gateway 文件与文档，不是 App Bridge OpenAPI 的一部分 |

## Domain 入口与调用者摘要

| Domain | 当前受支持入口/实现集中点 | 主要跨 Domain 调用 | 需继续审查的风险 |
| --- | --- | --- | --- |
| Gateway | `server.ts`、HTTP Route handlers、`mcpRoute.ts` 和四个 MCP tool adapters | Workspace、DesignReview | transport、协议 schema、错误包装和用例编排需保持分层；MCP 与 HTTP 是两套契约。当前存在对 DesignReview 内部文件的直接调用，见 ARCH-01 |
| Workspace | `listProjects()`、`loadProject()`、`validateProject()`、`projectRequest()` | ProjectDocuments、FileRules、Compiler、shared | Domain 文档称它是跨 Domain 唯一用例编排者；当前从 FileRules 导入未声明的辅助函数，见 ARCH-01 |
| ProjectDocuments | `readProject.cjs` 及其加载/解析模块 | shared；被 Workspace 调用，也有其他 Domain 直接导入解析 helper | 大量 CJS 解析器；需判定文档模型、源装配、格式提取和阅读投影的模块归属 |
| FileRules | `validateDocumentRules.cjs`、`sourceOwnership.cjs` | 直接导入 ProjectDocuments 内部 helper、shared；由 Workspace 调用 | 直接依赖 ProjectDocuments 内部实现是确定的边界违规；还存在 Type 标记正则内联副本 |
| Compiler | `compileFlow.cjs`、`flow/project.ts`、CJS `flow.cjs`/`internal/index.cjs` | shared；被 Workspace 和 DesignReview 调用 | 两套入口/输出模型与 TS/CJS 边界需先逐项对照，不能依据文件名直接删除兼容路径 |
| DesignReview | `store.ts`、`targetValidation.ts`、`annotationRoute.ts` | 使用 Compiler 文档明确公开的 `project()`；Gateway 直接调用未声明为公开的 Store / target validation / route 文件 | Compiler `project()` 不属于私有调用；Gateway 对 DesignReview 内部文件的调用属于确定边界违规。批注用例由谁编排与 Workspace 文档存在冲突，见 ARCH-01 |

## 源码依赖图的可复核边

静态扫描 `Backend ENV/src` 的 66 个源文件，解析静态 TS/CJS import/require 得到以下跨一级目录依赖。该扫描不覆盖无法静态解析的计算型动态加载；动态边仍需逐处检查。

| 来源 → 目标 | 观察到的边数 | 代表边 | 当前架构文档/检查情况 |
| --- | ---: | --- | --- |
| Gateway → Workspace | 5 | `projectRoute.ts` → `compileProject.ts` / `projectRequest.ts` | 预期依赖 |
| Gateway → DesignReview | 5 | MCP tools → `store.ts` / `targetValidation.ts`；`server.ts` → `annotationRoute.ts` | 所有观测到的目标文件均未列入 DesignReview 公共 Interface；源码可导入不构成公开授权，见 ARCH-01 |
| Workspace → Compiler | 5 | `compileProject.ts` / `projectRequest.ts` → Compiler 入口 | 预期依赖，且不应导入 internal |
| Workspace → FileRules | 2 | `prepareWorkspaceModel.cjs` / `validateWorkspaceDocs.cjs` → `validateDocumentRules.cjs` | 预期依赖 |
| Workspace → ProjectDocuments | 2 | Workspace 两处 → `readProject.cjs` | 预期依赖 |
| DesignReview → Compiler | 2 | `targetValidation.ts` → `flow/project.ts`、`flow/types.ts` | `project()` 与相关类型在 Compiler Interface 文档中明确公开；因此不是私有实现调用。仍需解释 Workspace “跨 Domain 唯一编排者”与批注校验路径的责任冲突 |
| FileRules → ProjectDocuments | 3 | `validateDocumentRules.cjs` → `extractInterfaceBodies.cjs`、`loadProjectSource.cjs`、`loadWorkspaceDocs.cjs` | 三个目标是 ProjectDocuments 内部文件，不属于其 `readProject()` 公共 Interface；确定违反 Domain 私有实现不得被跨域调用的规则 |
| Workspace → FileRules 私有导出 | 2 | `prepareWorkspaceModel.cjs` / `validateWorkspaceDocs.cjs` → `prepareSourceOwnership` / `validateStageInterfaceCoverage` | FileRules 文档仅声明 `validateDocumentRules()`；两个 helper 虽通过 CJS 导出可见，但未列为公开 Interface，确定是跨域调用边界违规 |
| Gateway → Workspace 未声明数据 | 1 | `projectsRoute.ts` → `projects.ts::PROJECTS_ROOT` | Workspace `project-workflows.md` 声明 `listProjects()`，但没有把根路径常量列为公开 Interface；当前 HTTP 响应需要 `root` 字段。要保留现有 App Bridge wire shape，应由 Workspace 的公开 catalog 返回所需值，再由 Gateway 适配，不让 Gateway 读取 Workspace 内部常量 |
| Compiler → shared | 1 | `internal/shared.cjs` → `controlledFlowText.cjs` | 当前共享基础能力 |
| ProjectDocuments → shared | 6 | 文档装配/读取模块 → `compilationFiles.cjs` / `controlledFlowText.cjs` | 当前共享基础能力 |
| FileRules → shared | 2 | 规则模块 → `compilationFiles.cjs` | 当前共享基础能力 |

已有 `Backend ENV/test/lib/architecture/domain-dependency-graph.test.mjs` 会检查静态模块环，并限制 Workspace 不导入若干 Domain 内部路径；它没有检查全图跨 Domain facade 规则，因此上述两组边界矛盾仍可通过现有架构测试。现有检查使用正则分析，不覆盖所有动态 import/require。

## 编译兼容路径与重复维护候选

这部分是待核实候选，不是“已判定废弃”。

| 路径 | 代码/调用证据 | 结论边界 |
| --- | --- | --- |
| `Compiler/flow.cjs` + `flow/internal/index.cjs` | `flow.cjs` 暴露 UMD/全局 `Flow`；`internal/index.cjs` 提供 `compileFlow(source, active, activeAlts, collapsedEnvs)` 并返回带 `graph` 的兼容模型。Backend 测试、UI 测试使用它。 | 它仍被测试使用，并被 `flow/parse.ts`、`flow/emit.ts` 内部通过 wrapper 调用；不能直接删。需查是否有仓外用户、真实前端依赖和历史模型的必要语义。 |
| `Compiler/compileFlow.cjs` | Workspace 运行路径使用 `compileFlow(source) → {ir, errors, warnings}`；提供 `validateFlowProjection()` 和 `projectInterfaceReadModel()`。 | 当前生产服务入口；语义与 `Flow.compileFlow()` 返回 shape 不同。要决定长期 facade 与内部实现收敛方案，不要把两者当成完全无关的重复代码。 |
| `Compiler/flow/parse.ts`、`emit.ts`、`project.ts` | TS 对外模块里 `parse.ts`/`emit.ts` 通过 `flow.cjs` 桥接；`project.ts` 消费 `emitFromView` 并组装 FlowViewModel。 | 类型层与运行时实现跨 TS/CJS；先审计能力与边界，再决定是否迁移语言或只加薄 facade。 |
| Type reference 标记规则 | Backend `ProjectDocuments/typeRefs.ts` 是 UI 同路径文件的精确镜像，目前未发现 Backend runtime/test 调用；FileRules 在自己的规则校验中内联 regex。 | 现有证据不能证明两处是同一运行职责的重复实现；先将 Backend ProjectDocuments 镜像列为未引用候选，分别核对 UI 解析和 FileRules 的规则输入/测试后处理。 |
| StageMap identity fallback | `Compiler/flow/internal/stageTopology.cjs` 为找不到匹配输入 Interface 的拓扑身份生成 `legacy` fallback；Controlled Flow 文档所说退役的旧 Export-to-Export cross 是另一条语义。 | 不能仅凭 `legacy` 字符串认定仍支持旧 Export cross；审计输入来源与输出消费者后再决定保留或删除 fallback。 |

## UI/Backend 的开发与测试耦合

Backend 生产运行时没有 Next.js/React 依赖；Backend 与 UI 分别持有 package/lockfile。Backend 的 `environmentIsolation.test.mjs` 只扫描 UI `src` 和 `app` 的 `.ts/.tsx` 文件，因此能够证明生产 UI 源码未直接导入 Backend 实现。

但 UI 测试有真实的仓内路径直接加载 Backend 源码，包括：

- `UI ENV/test/lib/diagram/stageMapModel.test.mjs`：读取 `Backend ENV/src/Compiler/flow.cjs`、ProjectDocuments 和 `stageTopology.cjs`。
- `UI ENV/test/lib/diagram/scene/layout/pipeline.test.mjs`：直接导入 Backend `Compiler/flow/project.ts`、`flow.cjs` 与 ProjectDocuments 源装配。
- `UI ENV/test/lib/diagram/scene/layout/fromGraph.test.mjs`：直接导入 Backend `flow.cjs` 和 ProjectDocuments source loader。
- `UI ENV/test/lib/diagram/scene/layout/expandInterfaceInScene.test.mjs`：直接导入 Backend `projectNoteSegments.cjs`。

这些是测试耦合，不是已观察到的产品运行时依赖；但如果目标是前后端可以分别检出、安装和维护，UI 测试也直接使用可版本化的 Bridge fixture/契约，而不是 Backend 私有源码，才可以证明更强的独立性。具体迁移范围列入目标结构/验证审查，暂不在 Backend 模块搬移中顺手改 UI 测试。

## OPEN 审计问题

### ARCH-01：跨 Domain 私有实现调用及批注公开接口缺口

- **Confirmed rule：**跨 Domain 只能调用目标 Domain 文档明确声明的公共 Interface，并从该公共入口调用。未公开的内部设计、helper、Store 实现或协议 Handler 只能在所属 Domain 内使用。代码 export、barrel re-export 或路径可解析都不构成公开声明。实现和文档冲突时，按这条规则修正代码；不能通过改文档把已观察到的私用包装成公共接口。
- **Expected：**每条跨 Domain 生产依赖都能映射到目标 Domain 明确声明的公共 Interface。当前 FileRules Interface 文档只公开 `validateDocumentRules()`；DesignReview 文档只公开 `readAnnotations()` 与 `selectAnnotation()`；Compiler 文档明确公开 `compileFlow.cjs` 与 `flow/project.ts` 中的接口。
- **Confirmed violations：**(1) FileRules `validateDocumentRules.cjs` 直接导入 ProjectDocuments 的 `loadWorkspaceDocs.cjs`、`loadProjectSource.cjs`、`extractInterfaceBodies.cjs` 内部 helper；(2) Workspace 调用 FileRules 未声明为公共接口的 `prepareSourceOwnership` 和 `validateStageInterfaceCoverage`，且 CJS `module.exports` 将更多内部 helper 一并暴露；(3) Gateway MCP tools 直接调用 DesignReview `store.ts` 的 `replaceAnnotationSet`、`clearAnnotationSet`、`getAnnotationSet`，调用 `targetValidation.ts::validateAnnotationTarget`，HTTP server 直接挂载 `annotationRoute.ts`。这些文件/操作当前没有列入 DesignReview 公共 Interface；(4) Gateway `projectsRoute.ts` 直接读取 `Workspace/projects.ts::PROJECTS_ROOT`，但 Workspace 仅声明 `listProjects()` 为 Interface，根路径常量并未公开。
- **Not a private-call violation:** DesignReview `targetValidation.ts` 调用 Compiler 文档明确公开的 `project()`，并消费公开 FlowIR 类型；不能仅因其跨 Domain 就判为私用。用户已确认批注提交由 Workspace 编排；后续将把批注用例路径和允许的公开 Domain 调用写清，DesignReview 若保留 Compiler 调用，只能使用 `project()` 公开契约。
- **Documentation conflict:** `Workspace/project-workflows.md` 把 Workspace 定为跨域用例编排者；`DesignReview/DesignReview.md` 和 `annotation-session.md` 又记录由 Gateway MCP adapter 调用内部 Store 写/清除操作。归属已由用户决定为 Workspace，需修正文档并补齐明确的 Workspace/DesignReview 公开接口。`FileRules/documentation-contract.md` 一方面说 Workspace 提供完整文档模型，另一方面允许 FileRules 独立执行时自行装配/解析；实际 FileRules 又直接调用 ProjectDocuments 私有 parser。代码必须收敛到公开接口规则，文档按已确认职责修订。
- **Evidence:** `_docs/_Backend-ENV/Workspace/Workspace.md`、`Workspace/project-workflows.md`、`FileRules/FileRules.md`、`FileRules/documentation-contract.md`、`DesignReview/DesignReview.md`、`DesignReview/annotation-session.md`、`Compiler/Compiler.md`; source paths and symbols are listed above and in the dependency table; `Backend ENV/test/lib/architecture/domain-dependency-graph.test.mjs` does not currently enforce these cross-Domain public-interface constraints.
- **Owner:** Main Agent traces each call and prepares bounded repairs. The user has selected Workspace to orchestrate the MCP annotation submission flow that combines project compilation and DesignReview. The private-call prohibition is fixed, not an open choice.
- **Repair:** Gateway's MCP adapter calls a public Workspace annotation use case; Workspace loads the project and calls a public DesignReview operation to submit. DesignReview continues to own AnnotationSet normalization, target validation, and atomic replacement; target validation may call Compiler's documented public `project()` only, never Compiler internals. HTTP handlers move into Gateway and call DesignReview's documented read/select interfaces. FileRules/ProjectDocuments and Workspace/FileRules violations are handled as separate boundary items. Add a static architecture gate that rejects undeclared cross-Domain implementation paths and non-interface symbols.
- **Recheck:** Dependency inventory shows zero cross-Domain private-file/helper calls; each remaining edge names a documented public Interface; direct positive and negative architecture tests cover representative allowed/forbidden imports; annotation and document-rule behavior tests retain existing protocol behavior.
- **Status:** OPEN — rule and Workspace orchestration choice confirmed; exact public signatures and narrow migration map are part of Phase 5 design.

### COMP-01：兼容编译入口和服务编译入口的职责收敛未决

- **Expected：**Compiler 有清楚的受支持入口；测试、Workspace 和 UI 不绕过 facade 依赖内部实现。
- **Actual：**存在 UMD `flow.cjs`/`internal/index.cjs` 和服务端 `compileFlow.cjs` 两种入口；产物 shape 不同，若干 TS wrapper 又通过旧 UMD facade 调用内部算法；UI 测试也直接加载旧路径。
- **Evidence：**`Backend ENV/src/Compiler/flow.cjs`、`flow/internal/index.cjs`、`compileFlow.cjs`、`flow/parse.ts`、`flow/emit.ts`；`_docs/_Backend-ENV/Compiler/compiler-entry.md`；UI 测试路径如上。
- **Owner：**主 Agent完成 API/消费者矩阵；仓外兼容义务待确认。
- **Repair：**先测定每个旧入口的能力差异和消费者；候选为受支持 facade 长期保留、迁移消费者后移除、或保留薄兼容层并将实现统一。未证明无仓外调用前不删除。
- **Recheck：**所有入口的正/反例与输出 Type 被映射；新的公开/内部边界测试通过；没有调用方再直达被移除实现。
- **Status：**OPEN。

### TEST-01：UI 测试依赖 Backend 源码

- **Expected：**如果目标要求双方独立开发与验证，UI 测试应依赖稳定的跨边界 fixture，而不依赖 Backend 私有文件路径。
- **Actual：**UI runtime scan 不包含 `.mjs` 测试，因此当前隔离测试通过，但多项 UI 测试直接导入 Backend 源码。
- **Evidence：**`Backend ENV/test/gateway/environmentIsolation.test.mjs` 与本文件“UI/Backend 开发与测试耦合”列表。
- **Owner：**主 Agent；范围包含 UI 测试，执行时需独立形成窄任务，不混入 Backend 文件移动。
- **Repair：**阶段 11 前确认独立 checkout 的验收标准；再选择可提交的静态 fixture、契约 fixture 或独立测试数据包，并删除 UI 对 Backend 私有源的直接引用。
- **Recheck：**在不包含 Backend 源码的 UI workspace 中运行 UI tests/typecheck/build，并验证 fixture 覆盖到目标行为。
- **Status：**OPEN。

## 下一步

阶段 1 的入口、消费者、实现和证据已记录；尚不能据此宣布某功能废弃。Domain 私有实现不得被其他 Domain 调用这一规则已由用户确认，不再作为偏好问题询问。Phase 2 边界迁移按 [`cursor-atomic-execution-plan.md`](./refactoring/cursor-atomic-execution-plan.md) 逐设计单元推进：BND-01/02 已验收，BND-03-PD ProjectDocuments 模型单元已验收；下一步是完整的 BND-03-FR FileRules 文档契约单元。跨域实现必须先完成主 Agent 的职责/接口判断，再派发已闭合的设计单元。
