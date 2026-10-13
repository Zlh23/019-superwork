# Backend ENV Refactor · Custom Agent 原子执行清单

更新日期：2026-10-14。本文把 `_docs/_Backend-ENV/Backend-Refactoring-Roadmap.md` 中的阶段目标拆成 Custom Agent 可单独完成、单独审查的小任务。此清单遵循当前 `cursor-agent-collaboration` Skill 的限制；大阶段不能直接交给 Agent。Backend/UI 聚焦 Node 测试命令显式通过项目安装的 `tsx` loader 运行，以兼容 `.ts` 源码导入。

## 执行规则

### 主 Agent 与 Custom Agent 的工作分界

主 Agent 负责：读取代码和文档、找出根因、确定接口和归属、把目标变成明确变更、规定测试、审核 Agent 的实际 diff、决定是否派发下一卡。

Custom Agent 只负责：按当前执行卡改指定文件、运行该卡指定的聚焦命令、报告实际修改和结果。不得要求它搜索“正确位置”、选择架构、猜测兼容义务、顺手修文档或扩大目标。

### 每张执行卡的硬门槛

- 一个卡片只交付一个可独立审查的改动。
- 最多 3 个实现步骤、3 个验收检查、3 个精确文件；通常控制在一个 Domain 和 1–2 个文件。
- 一次最多跨过一条已明确的 Domain 接口边；不能同时改调用方、被调用方和第三个 Domain。
- 代码、测试、Domain 文档、外部协议合同若是不同成果，拆成不同卡；只有一个聚焦测试与单一代码改动紧密绑定时，才放在同一张卡。
- 卡片发出前必须已有确定的输入/输出、精确文件和验证命令。没有这些信息时由主 Agent先研究，不交给 Agent 探索。
- Agent 完成后，主 Agent独立看完整 diff 并完成验收；未接受前不派发依赖卡。任何一项失败都按同一个问题修复并重新审查。
- 不得 reset、stash、覆盖、清理、提交或推送现有工作区改动。App Bridge 与 MCP 外部契约按冻结要求保护。

每次发给 Agent 的短 Prompt 由主 Agent从下方卡片生成，只包含当前卡片：

```text
Background: 已确定的根因、契约和边界。
Workspace: /home/zlh/projects/010-my-ai-workspace
Edit only: 当前卡片列出的绝对文件路径。
Do: 按当前卡的唯一目标实施，最多三个明确步骤。
Do not: 不改协议/其他 Domain/未列文件，不做重构扩展，不提交或推送。
Verify: 运行当前卡列出的聚焦命令；报告 exit code 和原始结果摘要。
Return: 实际改动文件、行为影响、验证结果和阻塞项。
```

## 当前状态和依赖顺序

- **BND-01 项目目录目录接口：已完成并验收。**Workspace 返回完整 `ProjectCatalog`；Gateway 不再读取 `PROJECTS_ROOT`。Cursor case `2cf0ab51-9168-440e-89fa-388e8a581b82`。
- **BND-02 FileRules 公开门面：已完成并验收。**Workspace 只使用 `FileRules/public.cjs`；宽泛转导已消除。
- **BND-03 FileRules/ProjectDocuments 解耦：进行中。**`BND-03-DOC-PD` 已在 `fb61b79` 中完成并由主 Agent核对；`BND-03-PD` 已验收并推送于 `46d6c62`；下一卡为 `BND-03-DOC-FR`。当前模型同时提供既有阅读模型和根级内部 `documentFacts`；`environment.parts.domains` 仍是合并后的 UI 投影，不能当作原始 Environment 声明。下一步明确 FileRules 仅消费 Workspace 传入的模型，再移除其 ProjectDocuments 私有 parser imports；facts 不进入 UI 投影。
- **BND-04 批注边界：随后执行。**用户已决定 Workspace 编排批注提交；Gateway 是协议适配器。App Bridge 和 MCP 外部字段/错误/状态行为保持原样。
- BND-05 shared 合同已有文档，架构门禁要独立验收其真实消费者。
- Phase 6–11 只保留主 Agent 先绘制每个符号群的职责/调用/行为映射，再按同一小卡门槛生成执行卡；不得把“大文件拆分”整包给 Agent。

推荐顺序：`BND-03` → `BND-04` → `BND-06` → `BND-07` → 已有候选删除 `DEP-01/02` → Compiler/ProjectDocuments 结构拆分 → 独立交付审查。每张卡验收后更新进度，再决定是否继续。

## BND-03 · FileRules 消费 ProjectDocumentModel

### 设计结论（主 Agent已完成，不交给 Agent 决策）

1. `environment.parts.domains` 是 UI 阅读投影，包含从 Domain 内部设计合并进来的 Interface 步骤；它不能替代“原始 Environment 文档不能包含实现体”的规则输入。
2. ProjectDocuments 的 `readProject()` 返回对象根部增加内部 `documentFacts`。暂定精确结构如下（只保留 FileRules 所需解析事实，不携带 Markdown 文本）：
   ```js
   documentFacts: {
     environmentDeclarations: [{
       environment: string,
       file: string,
       domains: [{
         name: string,
         fields: Array<{ name: string, typeName: string, typeRef: string, meaning: string }>,
         interfaces: Array<{ name: string, sig: string, steps: Array<{ kind: "pseudo" | "call", text: string, sourceFile: string, depth: number }> }>
       }]
     }],
     designPseudoInterfaces: [{
       environment: string, domain: string, documentId: string, signatures: string[]
     }]
   }
   ```
   `environmentDeclarations` 必须从每个 Environment 文件的原始内容单独解析；`designPseudoInterfaces` 对应 `loadDomainDocuments()` 产生的内部设计条目。它只在 Backend Domain 间作为解析模型传递，不加入 `environment.parts`、Workspace `body.environments`、App Bridge payload 或 FlowIR。
3. FileRules 内部设计检查继续使用已有 `document.reading.intro` / `document.implementedInterfaces`，伪代码签名从 `documentFacts` 查取；环境结构检查从 `documentFacts.environmentDeclarations` 读取原始声明，而不是从已合并的 UI 投影推断。
4. FileRules 不导入 `ProjectDocuments/loadWorkspaceDocs.cjs`、`loadProjectSource.cjs` 或 `extractInterfaceBodies.cjs`。此批不改变规则、错误/警告文字、App Bridge/MCP 响应或检查覆盖。

### 卡 BND-03-DOC-PD：声明 ProjectDocuments 的内部解析事实

**状态：已完成并验收（文档已存在于 `fb61b79`）。**主 Agent已检查字段结构与本计划一致，且 `readProject()` 合并返回路径与 `compileProject.ts` 响应映射不会将根级 facts 带入 `ProjectSnapshot.environments`。

- **目标：**在 ProjectDocuments 文档中定义 `documentFacts` 的来源、结构和内部用途。
- **只改：**`_docs/_Backend-ENV/ProjectDocuments/document-projection.md`、`_docs/_Backend-ENV/types.md`
- **做：**在 ProjectDocuments 文档和 `ProjectDocumentModel` 类型表中记录两组解析事实的字段、来源与用途；说明它们只在 Backend Domain 间传递，不写入 `environment.parts`、Workspace `ProjectSnapshot.environments`、App Bridge payload 或 FlowIR。
- **验收：**字段名与类型和本计划一致；区分原始 ENV 声明与合并 UI 投影；外部接口没有扩展。
- **验证：**主 Agent检查 `readProject()` 返回路径、`compileProject.ts` response mapping 与文档类型一致。

### 卡 BND-03-PD：ProjectDocuments 输出独立解析事实

- **目标：**在 `readProject()` 返回对象根部提供仅供 Backend 校验流程消费的 `documentFacts`。
- **只改：**`Backend ENV/src/ProjectDocuments/loadWorkspaceDocs.cjs`、`Backend ENV/test/lib/_docs/documentPseudoInterfaces.test.mjs`
- **做：**保存未合并 Environment 声明的解析结果；用 ProjectDocuments Domain 内已有 parser 收集每份设计伪代码的 Interface 签名；增加一个测试确认 UI 投影的合并步骤不污染原始声明事实。
- **解析规则（主 Agent已确定）：**原始声明使用本 Domain 的 `extractDomainDocs(rawEnvironmentMarkdown)` 单独解析，并只映射计划列出的 Domain/fields/interfaces/steps 字段；不得使用 `mergedFlow`。设计伪代码沿用当前 `FileRules/validateDocumentRules.cjs` 的既有包装方式：从每份设计 Markdown 取第一个 `pseudo`/`pseudocode` 围栏，包入 `declare environment <env> / domain <domain>` 的 Controlled Flow，再用同一 `extractDomainDocs()` 取解析出的 `iface.sig`。每个设计条目都保留 `{environment, domain, documentId, signatures}`；无伪代码块时 `signatures: []`。每个已链接 Environment 都保留一个声明记录；缺失文件时 `domains: []`，并维持现有 Environment 错误视图。
- **不做：**不改 FileRules、Workspace、UI、Compiler 或协议代码；不导出新的独立跨 Domain helper。
- **验收：**`documentFacts` 符合上面的字段结构，同时含每个原始 ENV 的 Domain/字段/Interface 声明和各内部设计实际伪代码签名；原 `environments` / UI 投影 shape 保持不变。测试要证明某个只由内部设计合并得到的步骤不会出现在 `environmentDeclarations` 中。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/lib/_docs/documentPseudoInterfaces.test.mjs`

**状态：已验收并推送（commit `46d6c62`）。**聚焦临时文档夹具通过；Backend 全套 166/166 通过、typecheck 通过；`readProject()` 保留根级 facts，Workspace API 响应仍显式只映射现有 `environments` 字段。

### 卡 BND-03-DOC-FR：明确 FileRules 只消费模型

- **目标：**消除 FileRules 允许独立调用 ProjectDocuments parser 的歧义。
- **只改：**`_docs/_Backend-ENV/FileRules/documentation-contract.md`
- **做：**明确 Workspace 将 `readProject()` 的 `documentFacts`、阅读模型和同请求文件快照交给 FileRules；校验器不解析 ProjectDocuments 内部格式、不回调 ProjectDocuments；写明 `environment.parts.domains` 是合并 UI 投影，不可用作原始声明验证输入。
- **验收：**文档输入契约与已完成的 BND-03-PD 一致；不宣称改变规则行为。
- **验证：**主 Agent逐项核对模型字段名与 ProjectDocuments Interface 文档。

### 卡 BND-03-FR：移除 FileRules 的跨域 parser imports

- **目标：**FileRules 仅基于其输入模型与文件快照执行现有规则。
- **只改：**`Backend ENV/src/FileRules/validateDocumentRules.cjs`、`Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs`
- **做：**用 `compiled.workspace.documentFacts.environmentDeclarations` 替代从 `raw` 调 `extractDomainDocs()`；用 `document.reading.intro` 替代 `projectDesignReading()`；用 `documentFacts.designPseudoInterfaces` 中按 environment/domain/documentId 定位的签名替代 ProjectDocuments parser；移除三个 ProjectDocuments imports。
- **不做：**不更改 FileRules 规则/诊断内容，不改 public facade，不修改 ProjectDocuments/UI/协议。
- **验收：**已有正反例的 `ok/errors/warnings` 保持；Environment 实现体错误仍基于原始 Environment 解析事实检测；伪代码实现/认领差异仍保持原诊断；FileRules 生产源码不再 import ProjectDocuments；缺少或不完整的 `documentFacts` 按现有无效输入策略拒绝，不静默跳过检查。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/lib/_docs/validateWorkspaceDocs.test.mjs`
- **主 Agent集成验收：**完成该卡后再独立执行 Backend typecheck、Backend 全套测试和生产源码跨域 import 搜索。

## BND-04 · DesignReview 与 Workspace 批注边界

先完成文档契约卡，再实施代码卡。每张代码卡仅涉及一个 Domain；调用另一 Domain 时只经对应公开 facade。

### 卡 BND-04-DOC-DR-READ：定义批注读取与选择契约

- **目标：**在 DesignReview 文档中声明批注集合读取与方案选择两个单 Domain 操作。
- **只改：**`_docs/_Backend-ENV/DesignReview/DesignReview.md`、`_docs/_Backend-ENV/DesignReview/annotation-session.md`
- **做：**写明 `readAnnotations(project)` 和 `selectAnnotation(input)` 的 request/result、过期 set 检查和切换语义；明确 Store 与 HTTP Handler 是内部实现。
- **验收：**接口责任符合当前 Store/route 行为；不改变 App Bridge DTO、状态或进程内生命周期。
- **验证：**主 Agent逐条对照 Store/Route/MCP 当前行为。

### 卡 BND-04-DOC-DR-SUBMIT：定义批注整组提交契约

- **目标：**只定义 DesignReview 的整组批注提交接口。
- **只改：**`_docs/_Backend-ENV/DesignReview/DesignReview.md`、`_docs/_Backend-ENV/DesignReview/annotation-session.md`
- **做：**声明 `submitAnnotationSet(snapshot, request)` 的原子性、完整目标验证、替换时机、项目隔离和领域结果；明确目标验证器/Store仍为私有实现。
- **验收：**输入/输出不含 Gateway/MCP framing；失败时保留旧集合的既有行为被明确记录。
- **验证：**主 Agent对照现有目标验证、Store写入和 MCP receipt 行为。

### 卡 BND-04-DOC-DR-MAINTENANCE：定义清除与选择视图契约

- **目标：**只定义 DesignReview 的清除和选择读取操作。
- **只改：**`_docs/_Backend-ENV/DesignReview/DesignReview.md`、`_docs/_Backend-ENV/DesignReview/annotation-session.md`
- **做：**声明 `clearAnnotations(project)`、`readAnnotationSelections(project)` 的幂等/空集合行为与返回领域数据；不描述 MCP receipt 格式。
- **验收：**Gateway 可根据返回领域数据映射当前 receipt；Store结构不进入接口类型。
- **验证：**主 Agent对照当前 MCP 清除与选择读取结果。

### 卡 BND-04-DOC-WS：声明 Workspace 批注编排接口

- **目标：**把 Workspace 的“唯一跨 Domain 用例编排者”规则与批注工作流补齐。
- **只改：**`_docs/_Backend-ENV/Workspace/Workspace.md`、`_docs/_Backend-ENV/Workspace/project-workflows.md`
- **做：**声明 `annotateWorkspace()` 由 Workspace 加载当前项目并调用 DesignReview 的公开提交操作；Gateway 只负责 MCP request/response 映射。
- **验收：**Workspace 公开接口输入/输出不带 JSON-RPC framing；文档不允许 Gateway 访问 DesignReview 私有文件。
- **验证：**主 Agent对照 BND-04-DOC-DR-SUBMIT 与 BND-04-DOC-DR-MAINTENANCE 及当前 Gateway 工具响应。

### 卡 BND-04-DR-READ：建立 DesignReview 批注读取公共入口

- **目标：**为 Gateway HTTP adapter 提供公开的批注读取操作。
- **只改：**`Backend ENV/src/DesignReview/public.ts`、`Backend ENV/test/annotation/publicReadSelect.test.mjs`
- **做：**公开 `readAnnotations(project)`；底层仍委托本 Domain Store；添加有集合和无集合两个行为断言。
- **不做：**不写 HTTP Response、不改 Gateway 或 Store 生命周期。
- **验收：**Domain facade 只新增已文档声明的读取操作；Store 路径不再是跨域入口。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/publicReadSelect.test.mjs`

### 卡 BND-04-DR-SELECT：建立 DesignReview 方案选择公共入口

- **前置：**BND-04-DR-READ 已接受；仍以同一 `public.ts` facade 扩充操作。
- **目标：**为 Gateway HTTP adapter 提供公开的方案选择操作。
- **只改：**`Backend ENV/src/DesignReview/public.ts`、`Backend ENV/test/annotation/publicSelect.test.mjs`
- **做：**公开 `selectAnnotation(input)`；保留现有过期 set 检查与重复选择取消语义。
- **验收：**成功选择、重复选择取消、过期 set 拒绝行为保持；不写 HTTP Response。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/publicSelect.test.mjs`

### 卡 BND-04-DR-SUBMIT：公开 DesignReview 原子提交操作

- **目标：**通过单一 DesignReview public API 校验目标并替换完整 AnnotationSet。
- **只改：**`Backend ENV/src/DesignReview/public.ts`、`Backend ENV/test/annotation/publicSubmit.test.mjs`
- **做：**添加 `submitAnnotationSet(snapshot, request)`；验证所有 target 后只替换一次；任何失败保留旧集合；内部目标验证可调用 Compiler 已公开的 `project()`。
- **不做：**不调用 Gateway/Workspace internals，不改 JSON-RPC/App Bridge 错误映射。
- **验收：**整组成功原子替换；整组中一个目标失败时旧集合完整保留。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/publicSubmit.test.mjs`

### 卡 BND-04-DR-CLEAR：公开批注集合清除操作

- **目标：**为 MCP 单 Domain 清除操作提供 DesignReview public API，避免 Gateway 读取 Store。
- **只改：**`Backend ENV/src/DesignReview/public.ts`、`Backend ENV/test/annotation/publicClear.test.mjs`
- **做：**添加 `clearAnnotations(project)`；在 DesignReview 内原子取得并删除该项目集合，返回旧集合以供 Gateway 生成现有收据。
- **验收：**只清除指定项目；缺失集合和重复清除保持当前幂等结果。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/publicClear.test.mjs`

### 卡 BND-04-DR-SELECTION-READ：公开所选方案阅读操作

- **目标：**为 MCP selection reader 提供 DesignReview public API。
- **只改：**`Backend ENV/src/DesignReview/public.ts`、`Backend ENV/test/annotation/publicSelectionRead.test.mjs`
- **做：**添加 `readAnnotationSelections(project)`，返回完整集合的选择投影；不把原始 Store Map 暴露给调用方。
- **验收：**无集合时返回现有空成功视图；存在集合时顺序与 selected solution 内容不变。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/publicSelectionRead.test.mjs`

### 卡 BND-04-WS：Workspace 编排 annotateWorkspace

- **目标：**由 Workspace 完成“加载项目 → DesignReview 原子提交”的跨 Domain 用例。
- **只改：**`Backend ENV/src/Workspace/compileProject.ts`、`Backend ENV/test/annotation/workspaceSubmission.test.mjs`
- **做：**实现 `annotateWorkspace(input)`；调用 Workspace 自己的项目加载路径和 DesignReview `submitAnnotationSet()`；返回领域结果，不处理 JSON-RPC。
- **验收：**项目加载失败不触及旧集合；成功返回集合 ID/数量；任一目标失败不替换旧集合。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/workspaceSubmission.test.mjs`

### 卡 BND-04-GW-ANNOTATE：MCP adapter 委托 Workspace

- **目标：**删除 Gateway 对 DesignReview Store/targetValidation 的直接调用。
- **只改：**`Backend ENV/src/Gateway/mcpAnnotationTool.ts`、`Backend ENV/test/annotation/mcpAnnotationTool.test.mjs`
- **做：**用 Workspace `annotateWorkspace()` 替换 Gateway 内部加载/逐项校验/写 Store 流程；保持 MCP receipt、错误包装和工具 schema。
- **验收：**Gateway 文件不再 import DesignReview 内部文件；工具响应和整组失败行为与现状一致。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/mcpAnnotationTool.test.mjs`

### 卡 BND-04-GW-CLEAR：MCP 清除 adapter 使用公开接口

- **目标：**Gateway 清除工具只调用 DesignReview 的 `clearAnnotations()`。
- **只改：**`Backend ENV/src/Gateway/mcpClearAnnotationsTool.ts`、`Backend ENV/test/annotation/mcpClearAnnotations.test.mjs`
- **验收：**错误/成功 MCP 形状、`cleared`、`setId`、`count` 与幂等行为不变；Gateway 不 import Store。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/mcpClearAnnotations.test.mjs`

### 卡 BND-04-GW-READ：MCP selection adapter 使用公开接口

- **目标：**Gateway 读取已选方案只调用 DesignReview `readAnnotationSelections()`。
- **只改：**`Backend ENV/src/Gateway/mcpAnnotationSelectionsTool.ts`、`Backend ENV/test/annotation/mcpAnnotationSelections.test.mjs`
- **验收：**空集合、已选方案与取消选择响应均保持；Gateway 不 import Store。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/annotation/mcpAnnotationSelections.test.mjs`

### 卡 BND-04-GW-HTTP：把批注 HTTP adapter 放回 Gateway

- **目标：**由 Gateway 拥有 `/api/annotations` 的 GET/POST handler，并调用 DesignReview read/select public API。
- **只改：**`Backend ENV/src/Gateway/annotationRoute.ts`、`Backend ENV/src/Gateway/server.ts`、`Backend ENV/test/gateway/server.test.mjs`
- **验收：**200/400/404 等状态、载荷字段、重复选择取消语义及 server standalone 行为保持；Gateway 无 DesignReview route/store 深层导入。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/gateway/server.test.mjs`

### 卡 BND-04-DR-REMOVE：删除 DesignReview 中已迁出的 HTTP handler

- **前置：**BND-04-GW-HTTP 已接受，仓内无任何生产或测试调用者。
- **目标：**移除已不再归 DesignReview 所有的 HTTP transport file。
- **只改：**`Backend ENV/src/DesignReview/annotationRoute.ts`
- **验收：**源码无残余 import；DesignReview 公共接口与 Gateway HTTP behavior test 均通过。
- **验证：**`cd "Backend ENV" && npm run typecheck`

### BND-04-GW-DOC：修正 Gateway transport 归属说明

- **目标：**文档明确所有 HTTP handler 属 Gateway、批注业务由公开 DesignReview/Workspace API 承载。
- **只改：**`_docs/_Backend-ENV/Gateway/Gateway.md`、`_docs/_Backend-ENV/Gateway/app-bridge.md`
- **验收：**与已经验收的代码路径一致；App Bridge OpenAPI 不改。
- **验证：**主 Agent复核文档路径及 OpenAPI 文件无改动。

## BND-06 · Workspace facade 名称收敛

### 卡 BND-06-PROJECT-FLOW：通过 Workspace Interface 名调用投影用例

- **目标：**Gateway 只调用已文档声明的 `projectFlow()`，不把实现名 `projectRequest()` 当作 Domain API。
- **只改：**`Backend ENV/src/Workspace/projects.ts`、`Backend ENV/src/Gateway/projectRoute.ts`、`Backend ENV/test/gateway/server.test.mjs`
- **验收：**两种投影分支及现有状态/错误映射不变；调用使用 Workspace 公开 facade。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/gateway/server.test.mjs`

## BND-07 · Domain 公共接口架构门禁

### 主 Agent准备（不可委派）

先写出生产模块 Domain 归属表、各 Domain 公开 facade/符号 allowlist、shared 的允许模块/符号名单，以及测试文件模式。确认 alias、CJS、TS 和 re-export 的解析规则后再发代码卡。不要把“实现跨域扫描器”作为 Cursor 的开放式研究任务。

### 卡 BND-07-PATHS：解析静态 import 到目标源码文件

- **目标：**由主 Agent给定 source root、Domain 归属表和 alias 规则，扫描器能解析本地相对路径及 `@backend/` 路径。
- **只改：**`Backend ENV/test/lib/architecture/domainBoundaryScanner.mjs`、`Backend ENV/test/lib/architecture/domain-boundary.test.mjs`
- **验收：**解析 TS import 与 CJS require；支持仓库实际使用的扩展名和 index 模块；不解析的外部包被忽略，本地未解析路径会报告。
- **不做：**不应用接口 allowlist、不扫描测试目录、不改生产源码。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/lib/architecture/domain-boundary.test.mjs`

### 卡 BND-07-SYMBOLS：提取边上的导入符号

- **前置：**BND-07-PATHS 已接受。
- **目标：**扫描器区分模块路径和具体被导入/重导出的 named symbols，以便拒绝 public/internal 混合模块中的私有符号。
- **只改：**`Backend ENV/test/lib/architecture/domainBoundaryScanner.mjs`、`Backend ENV/test/lib/architecture/domain-boundary.test.mjs`
- **验收：**用已安装的 TypeScript compiler API 覆盖 named import、namespace import、CJS destructuring require、re-export；未知/动态形式进入待审计报告，不静默放行。
- **不做：**不判断 Domain allowlist，不改应用源文件。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/lib/architecture/domain-boundary.test.mjs`

### 卡 BND-07-POLICY：按主 Agent的接口清单判定依赖

- **前置：**BND-07-PATHS 与 BND-07-SYMBOLS 均接受，主 Agent已提供精确的 Domain/facade/symbol/shared allowlist。
- **目标：**扫描生产边并阻止未声明的跨 Domain 路径或符号。
- **只改：**`Backend ENV/test/lib/architecture/domainBoundaryScanner.mjs`、`Backend ENV/test/lib/architecture/domain-boundary.test.mjs`
- **验收：**一个合法 facade 调用通过；私有深层路径、混合 facade 中未声明符号、未许可 shared 符号均失败；扫描真实 `Backend ENV/src` 的结果可读且无未审计动态边。
- **不做：**不根据当前代码自动放宽 allowlist、不更改生产依赖以让门禁通过。
- **验证：**`cd "Backend ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/lib/architecture/domain-boundary.test.mjs`

`Backend ENV/test/run-tests.mjs` 目前使用 `Backend ENV/test/**/*.test.mjs` 自动发现测试，因此新增符合该路径的测试时无需改 runner。

## DEP-01/DEP-02 · 删除前先逐个确认，再逐卡移除

删除候选仍须先由主 Agent执行仓内引用、文档归属、测试所有者和产品消费者复核。不得因为 Cursor 找不到引用就判断废弃。确认某项可删除后按下列卡片执行：

### DEP-01-A1 至 DEP-01-A4：逐文件移除 Backend 的 UI 镜像

每张卡必须在主 Agent已确认“无 Backend 消费者、UI 对应实现仍在、无包外兼容义务”后单独派发；不得把四个删除合并为一个批次。

- **卡 DEP-01-A1 只改：**删除 `Backend ENV/src/ProjectDocuments/domainRefs.ts`
- **卡 DEP-01-A2 只改：**删除 `Backend ENV/src/ProjectDocuments/parseDocParts.ts`
- **卡 DEP-01-A3 只改：**删除 `Backend ENV/src/ProjectDocuments/parseTypeDoc.ts`
- **卡 DEP-01-A4 只改：**删除 `Backend ENV/src/ProjectDocuments/typeRefs.ts`
- **唯一目标：**删除一份已证实无消费者的 Backend 镜像。
- **卡 A1 验收/验证：**`domainRefs.ts` 在 Backend source/test/build 配置中无引用；运行 `rg -n "domainRefs" "Backend ENV/src" "Backend ENV/test" "Backend ENV/package.json"` 并确认 UI 对应模块仍在。只删 `Backend ENV/src/ProjectDocuments/domainRefs.ts`。
- **卡 A2 验收/验证：**`parseDocParts.ts` 在 Backend source/test/build 配置中无引用；运行 `rg -n "parseDocParts" "Backend ENV/src" "Backend ENV/test" "Backend ENV/package.json"` 并确认 UI 对应模块仍在。只删 `Backend ENV/src/ProjectDocuments/parseDocParts.ts`。
- **卡 A3 验收/验证：**`parseTypeDoc.ts` 在 Backend source/test/build 配置中无引用；运行 `rg -n "parseTypeDoc" "Backend ENV/src" "Backend ENV/test" "Backend ENV/package.json"` 并确认 UI 对应模块仍在。只删 `Backend ENV/src/ProjectDocuments/parseTypeDoc.ts`。
- **卡 A4 验收/验证：**`typeRefs.ts` 在 Backend source/test/build 配置中无引用；运行 `rg -n "typeRefs" "Backend ENV/src" "Backend ENV/test" "Backend ENV/package.json"` 并确认 UI 对应模块仍在。只删 `Backend ENV/src/ProjectDocuments/typeRefs.ts`。

### DEP-01-C / DEP-01-D：分别修正文档归属

- **卡 DEP-01-C 只改：**`_docs/_Backend-ENV/ProjectDocuments/document-projection.md`
- **卡 DEP-01-D 只改：**`_docs/_UI-ENV/Documents/types.md`
- **唯一目标：**删除 Backend 对已迁出/已无调用者文件的实现认领；修正 UI 类型来源描述。
- **验收：**文档中的实际实现路径与当前运行时所有者相符。

### DEP-02-A：先补 UI 实际 parser 的行为测试

- **只改：**新建 `UI ENV/test/lib/documents/overviewSections.test.mjs`
- **验收：**覆盖 UI 当前支持的中文与英文标题别名，不导入 Backend source。
- **验证：**`cd "UI ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/lib/documents/overviewSections.test.mjs`

### DEP-02-B：删除 Backend 非运行时镜像和其专属测试

- **只改：**`Backend ENV/src/ProjectDocuments/overviewSections.ts`、`Backend ENV/test/lib/_docs/overviewSections.test.mjs`
- **前置：**DEP-02-A 已验收；全仓引用复核确认无其他消费者。
- **验收：**UI 实际模块的行为测试仍覆盖原能力；Backend 无残余引用。
- **验证：**主 Agent执行 Backend typecheck 和测试。

### DEP-02-C：修正 Backend 文档中的 Overview 所有权

- **只改：**`_docs/_Backend-ENV/ProjectDocuments/document-projection.md`
- **验收：**不再把 UI 专属解析器认领为 Backend 实现。

## COMP-01、DEP-03 与 UI 测试耦合

- **COMP-01（双 Compiler facade）：**当前不生成删除卡。主 Agent先完成输入/输出/错误/消费者差异矩阵；确认接口和仓外兼容义务后，再为单个 adapter 迁移编写小卡。旧入口未证明可删前必须保留。
- **DEP-03（StageMap `legacy` identity fallback）：**当前不生成删除卡。主 Agent先追踪真实 IR 来源、UI identity 消费、生成样例和历史测试。仅 `legacy` 命名不是删除证据。
- **TEST-01（UI test imports Backend）：**先由主 Agent决定每个测试的真实测试对象并提供固定 payload/fixture；然后每张卡只迁移一个 UI 测试文件，最多再包含一个明确的本地 fixture 文件。Backend 编译器行为测试继续留在 Backend。

## Compiler / ProjectDocuments 后续大文件拆分的拆卡规则

`emitRuntime.cjs`、`shared.cjs`、`parse.cjs` 和 `loadWorkspaceDocs.cjs` 不得直接作为 Cursor 任务目标。主 Agent对每一个目标文件先完成符号责任表（函数、调用者、共享状态、当前测试），再提出一个自然功能簇的提取方案。

每张提取卡最多做：一个功能簇、一个 Domain、源文件 + 新模块 + 一个必要调用方（最多 3 文件）。如果需要多个调用方、公开接口、协议映射或多个独立测试，继续拆卡。每张卡必须指出一个聚焦测试命令，保持逻辑和输出不变；不得把整文件改写、TS/CJS 转换和算法改造绑在一起。

以下工作先由主 Agent形成具体符号卡，不得作为 Custom Agent 提示词直接派发：

1. `Compiler/flow/internal/shared.cjs` 的 helper 到自然 owner 的映射。
2. `Compiler/flow/internal/emitRuntime.cjs` 中按阶段/职责分组的调用关系。
3. `Compiler/flow/internal/parse.cjs` 中 parser 函数间共享状态及语法测试归属。
4. `ProjectDocuments/loadWorkspaceDocs.cjs` 中文件读取、环境装配、阅读投影及测试边界。

## 验收、上报与停派规则

- 主 Agent把每张卡的 diff 与指定测试独立复核，检查同一 Domain 内部实现有没有被误公开、跨 Domain 调用有没有走已声明入口。
- 任何需要改变 App Bridge/MCP wire 形状、错误含义、诊断语义、AnnotationSet 生命周期、Compiler 语法/IR/身份的情况立即停止该卡并上报证据与有限选项。
- Agent 提出问题但有代码/文档证据可由主 Agent解决时，由主 Agent作出并记录判断，再发送缩窄后的新卡；不能让 Agent自行猜测。
- 一个卡片验收后先更新 `_docs/__Progress.md` 与对应阶段文档，再创建下一张新卡；不并行派发相互依赖的改动。
- 全部阶段完成后由主 Agent执行 Backend/UI 集成验证、独立部署/测试和最终交付审查；该整体验收不委托给 Custom Agent。
