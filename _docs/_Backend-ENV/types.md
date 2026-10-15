# Backend · Types

本文件说明 Backend Environment 内跨 Domain 共享模型。Domain 的 `types.md` 只补充本 Domain 独有的类型；同名条目按运行时合并规则由本文件覆盖，因此不要在 Domain 类型页重复定义这里已有的类型。

**HTTP App Bridge 的唯一规范来源是 [`_docs/bridge/app-bridge.openapi.yaml`](../bridge/app-bridge.openapi.yaml)。** 下文中描述 HTTP 请求/响应的类型表只用于解释 Backend 代码模型，不能独立定义 wire 字段、状态码或兼容规则；如果表格与 OpenAPI 不一致，以 OpenAPI 为准并修正本文。

## ProjectCatalog

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| projects | string[] | 项目目录名 |
| root | string | 项目根路径 |
HTTP 操作和正式成功/错误 schema 见唯一规范 `app-bridge.openapi.yaml`。

## ProjectDocumentModel

字段依据：`Backend ENV/src/ProjectDocuments/readProject.cjs` 的 `readProject()` 返回值。`loadWorkspaceDocs.cjs` 的 `loadWorkspaceDocsFromFiles()` 只产生阅读投影（projectDoc、environments、callStructure、testTree）与内部 `documentFacts`，不含编译 source；`readProject()` 将 `loadProjectSourceModel()` 的 source/sourceMap 与批注源事实组合后才形成 ProjectDocumentModel。`sourceRoot`、`sourceMap`、`sourceAnnotations` 与 `documentFacts` 都是 Backend 内部数据，不进入 UI snapshot/wire。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| source | string | 按文档声明装配后的唯一 Controlled Flow source（来自 `loadProjectSource()`，由 `readProject()` 组合） |
| sourceRoot | string | 当前项目 `_docs` 绝对路径；仅供 ProjectDocuments 的源码准备/写入内部操作使用，不进入快照或 wire |
| sourceRevision | string | ProjectDocuments 对固定顺序的受编译源路径与原始 UTF-8 字节做 SHA-256 后的十六进制指纹；无批注也非空 |
| sourceAnnotations | SourceAnnotationInput[] | 从同一批受编译源文件解析出的有效 YAML record 与 marker/anchor 原始字节范围；源码记录为权威身份，不含 Compiler/DOM ID |
| sourceMap | CompiledSourceSegment[] | ProjectDocuments 装配 source 到各源文件原始 UTF-8 byte range 的分段映射；Compiler 用于把语义范围映回源码文件 |
| sourceAnnotationDiagnostics | string[] | marker/YAML 配对、结构或精确 anchor 校验失败的可定位诊断；有错误时不得伪造部分有效记录 |
| projectDoc | ProjectDocView \| null | 项目简介、测试和阶段视图 |
| environments | EnvironmentDoc[] | Environment、Domain、Interface、Type 与内部设计阅读模型 |
| callStructure | CallStructure \| null | Workspace 在请求内附加的编译调用关系 |
| testTree | TestDirectory | 测试目录投影 |
| documentFacts | DocumentFacts | Backend 内部校验用的原始 Environment 声明和内部设计伪代码 Interface 签名；Workspace 不得放入 `ProjectSnapshot.environments` 或 App Bridge 响应 |

### DocumentFacts

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| environmentDeclarations | Array<{ environment: string; file: string; domains: Array<{ name: string; fields: Array<{ name: string; typeName: string; typeRef: string; meaning: string }>; interfaces: Array<{ name: string; sig: string; steps: Array<{ kind: "pseudo" \| "call"; text: string; sourceFile: string; depth: number }> }> }> }> | 从每个原始 Environment 文件单独解析的 Domain/字段/Interface 声明，不包含从 Domain 内部设计合并来的步骤 |
| designPseudoInterfaces | Array<{ environment: string; domain: string; documentId: string; signatures: string[] }> | 按所属 Environment、Domain 和内部设计文档记录的伪代码实际 Interface 签名 |

### SourceAnnotationInput

ProjectDocuments 的内部解析结果。`key` 只配对同一文件的 marker 与 YAML record，且在项目范围唯一；持久身份来自原始源码中的 marker/record，不来自 Compiler、CallNode、step、DOM 或投影行 ID。`markerRange` 与 `anchorRange` 是对应原始 UTF-8 文件的半开字节区间，`anchorText` 必须逐字节匹配 marker 后相邻原文。该输入不等同于 Compiler 输出的当前视图定位。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| sourceFile | string | 相对于 Project docs root 的规范路径 |
| key | string | 同文件 marker 与 YAML record 配对键；项目范围唯一 |
| markerRange | { startByte: number; endByte: number } | HTML comment marker 在原始文件中的半开 UTF-8 字节范围 |
| anchorRange | { startByte: number; endByte: number } | marker 后紧邻原文的半开 UTF-8 字节范围 |
| anchorText | string | 必须与 marker 后紧邻原文完全一致的原文锚文本 |
| record | { title?: string; message: string; kind: string; severity: string; placement: string; solutions: Array<{ id: string; title: string; description?: string }>; selectedSolutionId: string \| null } | 从该文件唯一 `workspace-annotations` YAML block 解析的批注正文与方案选择 |

### CompiledSourceSegment

只描述 ProjectDocuments 装配时从原始 Markdown 映射到 Controlled Flow source 的文本片段；不含 Markdown fence、YAML store block、声明壳、合成标题/分隔符或装配时新增的缩进。每项两端所指的 UTF-8 字节内容必须相同且长度相等，便于把 Compiler 的半开字节范围线性映回一个源文件；不能唯一映射的生成文本没有 segment。偏移均为 UTF-8 半开字节范围。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| sourceFile | string | 源文件相对 docs root 的规范路径 |
| sourceRange | { startByte: number; endByte: number } | 原始文件中复制文本片段的 UTF-8 半开字节范围 |
| compiledRange | { startByte: number; endByte: number } | 装配后 Compiler source 中相同文本的 UTF-8 半开字节范围；与 sourceRange 等长 |

## SourceUpdateCandidate

ProjectDocuments 在现有 ProjectDocumentModel 上为一次 UI 方案选择构造的单文件候选；不代表已写入磁盘。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| expectedSourceRevision | string | 构造候选所依据的完整项目源码修订 |
| sourceFile | string | 候选替换的规范项目源码路径；必须属于当前编译输入文件集合 |
| replacementContents | string | 只更新对应 YAML record 的 selectedSolutionId 后的完整 UTF-8 文件文本 |
| source | string | 应用该候选文件后的完整 Compiler source（不含 YAML storage block） |
| sourceMap | CompiledSourceSegment[] | 候选 Compiler source 到项目源码的范围映射 |
| sourceAnnotations | SourceAnnotationInput[] | 候选源码模型中的完整有效批注输入 |
| nextSourceRevision | string | 把候选文件内容纳入完整路径+字节指纹后的修订 |

ProjectDocuments `prepareAnnotationSelectionWrite(model, annotationKey, solutionId)` 只构造并校验源格式候选，不决定方案语义，不写磁盘。目标 key 不存在、文档模型含 source annotation 结构错误、或无法定位唯一 YAML record 时抛出带来源路径的模型/输入错误；方案 id 是否有效归 DesignReview。`solutionId: null` 表示清除选择。更新只改变目标 record 的 `selectedSolutionId` 值，保留其他 record 值、marker/anchor 与 YAML block 外文本。Workspace 完成 DesignReview、Compiler 与 FileRules 验证后调用 `commitSourceUpdate(docsDir, candidate)`。提交操作重读完整受编译文件集合并重算当前 sourceRevision；不一致返回 conflict，不写文件。候选 sourceFile 必须是此完整集合中的规范相对路径，且 candidate 必须由 ProjectDocuments 在当前进程中生成；无效候选返回 `invalid-candidate`，不写文件。成功只对候选单文件做同目录临时文件+原子替换，并返回已提交的新修订；I/O 失败清理临时文件、保留原文件并返回 write-error，不留下部分文件。

## SourceCommitResult

| 分支 | 字段 | 含义 |
| --- | --- | --- |
| `{ ok: true }` | sourceRevision: string | 原子替换完成后的完整项目源码修订 |
| `{ ok: false, kind: "conflict" }` | sourceRevision: string | 提交前磁盘源码已变化；保留磁盘原内容并要求刷新重试 |
| `{ ok: false, kind: "invalid-candidate" }` | diagnostics: string[] | 候选未经 ProjectDocuments 生成、目标路径不规范或不属于当前受编译输入；不写入任何文件 |
| `{ ok: false, kind: "write-error" }` | diagnostics: string[] | 写入失败；磁盘源文件未被部分替换 |

## AnnotationRuleResult

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| ok | boolean | DesignReview 局部批注/选择规则是否通过 |
| diagnostics | string[] | 可定位的记录字段、方案引用或选择规则错误；不包含协议包装 |

DesignReview 的公开规则接口为 `validateSourceAnnotations(records: SourceAnnotationInput[]) → AnnotationRuleResult` 和 `validateAnnotationSelection(records: SourceAnnotationInput[], annotationKey: string, solutionId: string | null) → AnnotationRuleResult`。Environment 声明以无参形式标识操作，参数契约以本段为准。前者累计并返回带 sourceFile/key 的语义字段诊断；后者要求唯一目标存在，null 只表示清除选择，非 null 选择必须属于非 description 批注。两者均不读写文件、不访问 sourceRevision、不保存状态。

## FileRuleReport

字段依据：`Backend ENV/src/FileRules/validateDocumentRules.cjs`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| ok | boolean | 文档与源码规则是否通过 |
| errors | string[] | 阻断问题 |
| warnings | string[] | 非阻断问题 |

## CompiledFlow

字段依据：`Backend ENV/src/Compiler/compileFlow.cjs`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| ir | FlowIR | 解析并完成语义分析的流程模型 |
| errors | string[] | 流程语义错误 |
| warnings | string[] | 流程语义警告 |

## ProjectRequest

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| name | string | 安全项目目录名 |

## FlowIR

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。wire 必填性以 `app-bridge.openapi.yaml` 的 `FlowIR` 为准：无 controlled-flow 块的源码只返回 `{hasFlow:false, warnings, stages, alts, tabGroups, humans, callOwners, stageMapTopologies}`，其余字段只在已编译流程中出现。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| stageMapTopologies? | Record<string,StageMapTopology> | stageMapTopologies |
| hasFlow | boolean | 是否包含有效流程 |
| warnings | string[] | 非阻断诊断 |
| stages | string[] | 状态名称集合 |
| stageParents? | Record<string, string> | Explicit containment only; not a transition or runtime activation. |
| tabGroups | FlowTabGroup[] | tabGroups |
| alts? | string[] | 无 controlled-flow 块时唯一可观察的 tab 派生字段（与 tabGroups 同步） |
| handlerGroups? | FlowTabGroup[] | Independent callback reading choices; do not create StageMap inputs. |
| tabs? | string[] | tabs |
| tabLabels? | Record<string, string> | tabLabels |
| envs? | FlowEnv[] | envs |
| humans? | string[] | 内置人形参与者（非 Environment） |
| links? | unknown[] | links |
| binds? | unknown[] | binds |
| bridges? | unknown[] | bridges |
| blocks? | unknown[] | blocks |
| exportNames? | string[] | exportNames |
| declaredEvents? | Record<string, string[]> | declaredEvents |
| declaredBehaviors? | Record<string, string[]> | declaredBehaviors |
| declaredCallables? | Record<string, string[]> | declaredCallables |
| stageScopes? | Array<{stage: string; rootKind: "scope" \| "in"; owner: string; behavior: string; handlers: Array<{domain: string; event: string; kind: string; continuations?: Array<{kind: "result"; bridge: string; requestType: string; replyType: string; domain: string; event: string; correlation: "invocation"}>}>}> | stageScopes |
| declaredEventBind? | Record<string, Record<string, string>> | Domain → event → interface 名 |
| declaredInterfaceBodies? | Record<string, Record<string, unknown[]>> | Domain → interface → 接口体 AST |
| declaredInterfaceIo? | Record<string, Record<string, Array<{ port: string; dir: string; type: string; raw?: string; ok?: boolean }>>> | Domain → interface → 按时序 I/O 标记 |
| moduleEnv? | Record<string, string> | moduleEnv |
| declaredInterfaces? | Record<string, string[]> | declaredInterfaces |
| declarationErrors? | string[] | 声明期诊断 |
| callOwners | Record<string, string \| string[]> | callOwners |
| resolveErrors? | string[] | 名称解析错误（CallStructure 构建时填充） |
| callStructure? | CallStructure | 一等调用结构；图只投影它 |

## ProjectSnapshot

`WorkspaceProject` 等内部接收状态可能在加载或失败时缺少 `path`、`testTree`，或将 `ir` 置为 `null`。HTTP 成功响应使用单独的非空 ProjectSnapshot 契约；读失败使用 ProjectReadError。两者的字段要求见唯一规范 `app-bridge.openapi.yaml`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| testTree? | TestDirectory | 内部接收状态中的项目测试目录树 |
| name | string | 名称 |
| path? | string | 内部接收状态中的文档路径；成功线响应必填 |
| source | string | 文档源文本 |
| hasFlow | boolean | 是否包含有效流程 |
| errors | string[] | 阻断诊断 |
| warnings | string[] | 非阻断诊断 |
| ir | FlowIR \| null | 内部接收状态中的编译流程；成功线响应要求非空 FlowIR |
| error? | string | 请求失败说明 |
| projectDoc | ProjectDocView \| null | 项目文档模型 |
| environments | EnvironmentDoc[] | Environment 文档模型 |

## AnnotationPoll

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名；GET 查询参数 |

## AnnotationView

目标 App Bridge 投影；源码记录由 ProjectDocuments 读取、Compiler 解析，非 AnnotationSet Store 的序列化。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| sourceRevision | string | 对全部受编译项目源文件的路径与原始字节计算的非空指纹；无批注时也存在，方案写回据此拒绝过期请求 |
| annotations | SourceAnnotation[] | 从项目源码批注区编译得到的有序记录；无批注时为空数组 |

## ProjectUpdate

依据 `Backend ENV/src/Gateway/projectUpdatesRoute.ts` 的 SSE 数据载荷。事件名与路由见 [App Bridge](../bridge/_App-Bridge.md)。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 已通过校验、需要由 UI 重新读取快照的项目目录名 |

## AnnotationChoiceRequest

App Bridge `POST /api/annotations` 的目标请求体。MCP annotation submit/clear/read-selection 工具属于待退役旧接口。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名 |
| sourceRevision | string | 读取批注时提供的源码修订；过期时拒绝写回并要求 UI 刷新 |
| annotationKey | string | 源文件中 marker 与下方记录的配对键；不是 Compiler/DOM ID |
| solutionId | string \| null | 要持久化选中的方案键；null 表示清除选择 |

## WorkspaceOutcome<T>

Workspace 用例的领域结果。Gateway 按 `kind` 映射协议状态；Workspace 不返回 HTTP status 或 wire error envelope。

| 分支 | 字段 | 含义 |
| --- | --- | --- |
| `{ ok: true }` | value: T | 用例成功值 |
| `{ ok: false }` | kind: `invalid-request` \| `invalid-project` \| `project-not-found` \| `source-error` \| `invalid-annotations` \| `conflict` \| `validation-error` \| `write-error`; diagnostics: string[]; sourceRevision?: string | 可辨识的领域失败；sourceRevision 仅用于报告当前版本冲突 |

## ValidationRequest

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `project` | string | Backend 必须重新读取的项目目录名 |
| `iterationId` | string | Agent 本次 Plan Invocation |

## ValidationResult

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `iterationId` | string | 对应请求 |
| `ok` | boolean | 是否允许该 Plan 进入 Build |
| `diagnostics` | string[] | 文档、语义与结构检测结果 |

## ValidationOutcome

Workspace 内部的项目检查结果，由 Gateway 加上 MCP iterationId 并合并 diagnostics 后形成 ValidationResult。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| ok | boolean | 项目完整检查是否通过 |
| errors | string[] | 阻断诊断 |
| warnings | string[] | 非阻断诊断 |

## McpPayload

传输类型联合，不是独立结构体；工具业务载荷使用 ValidationRequest、ValidationResult、AnnotationSetRequest、AnnotationReceipt、AnnotationClearRequest、AnnotationClearReceipt、AnnotationSelectionQuery 与 AnnotationSelectionView。工具回执作为 MCP `content` 中的 JSON 文本返回；JSON-RPC 与 MCP 包装不属于这些业务载荷的字段。

## Legacy AnnotationSetRequest (retired target)

旧 `annotate_workspace` MCP 参数，保留这里只为说明当前实现/历史协议；目标工具退役后不再是有效 MCP payload。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名，必填 |
| title? | string | 本轮批注集合标题；缺省时由 Backend 生成 |
| annotations | AnnotationDraft[] | 有序批注草稿；至少一条 |

## Legacy AnnotationTargetContext (retired target)

类别：结构体，Backend Domain 内部 Interface 使用；不是 App Bridge 或 MCP wire 类型。

Workspace 在读取当前项目后从本次请求的编译结果构造目标校验上下文，并将其与 `AnnotationSetRequest` 一起交给 DesignReview。它只携带目标闭合所需的语义模型，不能跨请求保存。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| ir | FlowIR \| null | 当前文档版本编译出的流程语义；无有效流程时为 null |
| environments | EnvironmentDoc[] | 当前项目文档的 Environment/Domain/Interface/内部设计身份投影 |

Workspace 对 `AnnotationSetRequest` 的项目名完成安全目录解析与项目加载后，按当前实现语义把上下文交给 DesignReview。文件读取/项目状态失败时不得写入；DesignReview 负责逐条验证 target 并在全组校验和规范化成功后原子替换。

## AnnotationKind

类别：枚举。

| 值 | 含义 |
| --- | --- |
| `debug` | 带候选方案的评审批注 |
| `description` | 只提供说明正文的批注 |

## AnnotationSeverity

类别：枚举。

| 值 | 含义 |
| --- | --- |
| `note` | 一般提示 |
| `suggestion` | 改进建议 |
| `warning` | 风险提示 |

## AnnotationPlacement

类别：枚举。

| 值 | 含义 |
| --- | --- |
| `auto` | 由 UI 空间布局选择位置 |
| `top` | 优先放在目标上方 |
| `right` | 优先放在目标右侧 |
| `bottom` | 优先放在目标下方 |
| `left` | 优先放在目标左侧 |

## Legacy AnnotationDraft (retired target)

`annotate_workspace` 的单条批注输入。`message` 和 `target` 必填；缺省 `kind` 为 `debug`、`severity` 为 `suggestion`、`placement` 为 `auto`，缺省 id、标题与候选方案身份/标题由 Backend 规范化。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id? | string | 批注身份；缺省时由 Backend 生成 |
| title? | string | 标题；缺省时由 Backend 按顺序生成 `注释 N` |
| message | string | 说明正文 |
| kind? | AnnotationKind | `debug` 或 `description` |
| severity? | AnnotationSeverity | `note`、`suggestion` 或 `warning` |
| placement? | AnnotationPlacement | `auto`、`top`、`right`、`bottom` 或 `left` |
| solutions? | AnnotationSolutionDraft[] | 候选方案；description 批注不接受方案 |
| target | AnnotationTarget | 必填语义目标 |

## AnnotationSolutionDraft

`annotate_workspace` 的候选方案输入；Backend 会为缺省身份和标题生成值。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id? | string | 方案身份；缺省时由 Backend 生成 |
| title? | string | 方案标题；缺省时按顺序生成 |
| description | string | 方案内容，必填 |

## AnnotationReceipt

`annotate_workspace` 的 MCP 文本载荷；成功与失败互斥。

| 分支 | 字段 | 类型 | 含义 |
| --- | --- | --- | --- |
| success | ok | true | 提交成功 |
| success (`ok: true`) | setId | string | 新集合身份 |
| success (`ok: true`) | count | number | 已提交批注数量 |
| failure | ok | false | 提交失败 |
| failure (`ok: false`) | reason | string | 项目读取、目标校验或集合规范化失败原因；旧集合保持不变 |

## AnnotationClearRequest

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 要清除当前批注集合的项目目录名 |

## AnnotationClearReceipt

`clear_workspace_annotations` 的 MCP 文本载荷；成功与失败互斥。

| 分支 | 字段 | 类型 | 含义 |
| --- | --- | --- | --- |
| success | ok | true | 清除请求成功 |
| success (`ok: true`) | cleared | boolean | 此次是否实际删除了集合 |
| success (`ok: true`) | setId | string \| null | 被删除集合的身份；没有旧集合时为 null |
| success (`ok: true`) | count | number | 被删除批注数量；没有旧集合时为 0 |
| failure | ok | false | 清除请求失败 |
| failure (`ok: false`) | reason | string | 请求缺少有效 project 时的原因 |

## AnnotationSelectionQuery

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 要查询批注与已选方案的项目目录名 |

## AnnotationSelectionView

`read_workspace_annotation_selections` 的 MCP 文本载荷；无集合时仍成功并返回空集合视图。

| 分支 | 字段 | 类型 | 含义 |
| --- | --- | --- | --- |
| success | ok | true | 查询成功 |
| success | project | string | 项目目录名 |
| success | setId | string \| null | 当前集合身份；无集合时为 null |
| success | title | string | 集合标题；无集合时为空字符串 |
| success | annotations | AnnotationSelection[] | 有序批注与方案选择；无集合时为空数组 |
| failure | ok | false | 查询失败 |
| failure | reason | string | 请求缺少有效 project 时的原因 |

## AnnotationSelection

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 批注身份 |
| title | string | 批注标题 |
| kind | AnnotationKind | `debug` 或 `description` |
| message | string | 批注正文 |
| solutions | AnnotationSolution[] | 候选方案 |
| selectedSolutionId | string \| null | 已选方案身份；未选时为 null |
| selectedSolution | AnnotationSolution \| null | 已选方案完整内容；未选时为 null |

## FlowProjectionRequest

两个请求分支不可混用；不上传 IR、源码或步骤。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| name | string | 项目目录名 |
| viewKind? | "stageMap" | 仅 StageMap 请求提供 |
| viewState? | ProjectionViewState | Control Flow 请求必填 |
| stages? | string[] | StageMap 请求必填 |
| parentStage? | string \| null | StageMap 父状态 |
| controlPortOrder? | ControlPortOrder \| null | StageMap 端口阅读序 |

## FlowProjection

StageMap 使用 StageMapProjection；错误响应使用 error 字段和非成功 HTTP 状态，不伪装成成功模型。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| viewModel | FlowViewModel | Control Flow 成功响应；modelVersion=4 |

## FlowViewModel

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| modelVersion? | 4 | modelVersion |
| stageScopes? | FlowIR["stageScopes"] | stageScopes |
| hasFlow | boolean | 是否包含有效流程 |
| warnings | string[] | 非阻断诊断 |
| sequenceModel | SequenceModel \| null | L3 结构化序列模型；Layout 只消费此字段。行 `id` 是投影内局部引用；note/message/decision 的 `annotationId` 是由语义身份生成的跨编辑批注目标 |
| stages | string[] | 状态名称集合 |
| openStages | string[] | 正在查看的 Stage |
| tabGroups | FlowTabGroup[] | tabGroups |
| tabLabels | Record<string, string> | tabLabels |
| activeTabs | string[] | 当前入口页签 |
| collapsedEnvs | string[] | 折叠的 Environment |
| moduleToEnv | Record<string, string> | Domain/stub → Environment；含折叠 stub |
| exportNames | string[] | exportNames |
| callOwners | Record<string, string \| string[]> | callOwners |
| humanLabels | string[] | humanLabels |
| selfEvents | string[] | Domain.Event：无入站触发的入口 event（图上自环） |
| awaitSpans | AwaitSpan[] | bar（await）语义区间：对齐发射序 msg-N，不靠 Mermaid activate |
| messageMorphKeys | string[] | L3 消息 morph 身份：与 SequenceModel 消息一一对应（折叠后仍保留）。 UI / layout 只消费，不得重算。 |
| collapsedStubs | Record<string, string> | envName → stub participant id |
| stayEdges | StayEdge[] | L3 stay 边：激活条 / 光点共用（由可见消息 + awaitSpans 推导） |
| executionTree | ExecutionTreeNode \| null | executionTree |
| interfaceExpansion? | { interfaceId: string; expandedCallSiteId?: string \| null; target: InterfaceExpansionTarget; steps: Array<InterfaceExpansionStep & { stepId: string; index: number }>; segmentation: NoteSegmentation; membership: ExpansionMembership; /** CallStructure → sequenceOps 投影（展开根） */ sequenceOps?: SequenceOp[] \| null; } \| null | 当前展开接口及具备 stepId 的步骤；消息通过 messageCallSites 直接回链。 |
| sequenceOps? | SequenceOp[] \| null | 最近一次展开根的 sequenceOps；未展开时为 null |
| messageCallSites | Array<string \| null> | 与 SequenceModel 消息一一对应；CallStructure 节点 id；null=不属于当前展开 |
| callStructure? | CallStructure \| null | 投影所用的调用结构（可裁剪） |
| stageIO? | { stage: string; inputs: Array<{ domain: string; interface: string; anchor?: FlowElementAnchor }>; outputs: Array<{ domain: string; interface: string; condition?: string; pathId?: string; sourceDomain?: string; sourceEvent?: string; decisionAnchor?: StageDecisionAnchor; anchor?: FlowElementAnchor }>; } \| null | 当前打开 Stage 的 in/out（宿主右侧 Stage rail） |

## SequenceModel

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| pathTerminals? | Record<string, FlowElementAnchor> | pathTerminals |
| environmentOrder? | string[] | environmentOrder |
| actors | Array<{ name: string; isHuman: boolean; envName: string; collapsed?: boolean; kind?: "human" \| "port" \| "export" \| "module" \| "unknown" }> | 参与者集合 |
| rows | Array< \| { kind: "execution-step"; step: { id: string; text: string; actor?: string; branches?: Array<{id:string;armId:string;kind:string;label:string}> } } \| { kind: "stage"; label: string } \| { kind: "note"; note: { id?: string; annotationId?: string; eventName?: string; asyncFrame?: SequenceAsyncFrame; mountBoundary?: boolean; interfaceLabel?: string; interfaceTarget?: SequenceInterfaceTarget; role?: SequenceNoteRole; displayText?: string; interfaceStepId?: string; actors: string[]; text: string; declarationKind?: "stage-behavior" } } \| { kind: "switch"; decision: { id?: string; annotationId?: string; continuationAnchor?: {kind:"message" \| "interface";id:string}; actor: string; expression: string; cases: Array<{ label: string; target: string; immediate?: boolean }>; }; } \| { kind: "message"; message: { pathId?: string; selfLoop?: boolean; kind?: "call" \| "return" \| "hop" \| "note-line" \| "other"; id?: string; annotationId?: string; role?: SequenceMessageRole; callSiteId?: string \| null; targetInterfaceNoteId?: string; from: string; to: string; label: string; dashed: boolean }; } > | 按语义顺序排列的展示行 |

## CallStructure

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| roots | string[] | 根节点身份 |
| nodes | Record<string, CallNode> | 身份到节点的索引 |
| interfaceRoots | Record<string, string> | Domain.Interface → 该声明作为独立投影根时的 callSite id |
| scopeRoots? | Record<string, string> | scopeRoots |
| errors | string[] | 阻断诊断 |

## CallNode

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 当前 CallStructure 内的节点引用；由单次编译内语义内容/作用域生成，不是项目源码批注身份，也不承诺跨内容修改或重复项重排稳定 |
| kind | \| "callSite" \| "stageScope" \| "step" \| "call" \| "cross" \| "await" \| "ask" \| "emit" \| "branch" \| "other" | 种类判别 |
| domain? | string | 所属 Domain |
| interface? | string | Interface 名称 |
| envName? | string | 所属 Environment |
| text? | string | 文本内容 |
| children | string[] | 子节点身份或结构 |
| parentId | string \| null | 父节点身份 |
| childCallSiteId? | string \| null | childCallSiteId |
| outboundEvent? | string | outboundEvent |
| inboundEvent? | string | inboundEvent |
| ops? | string[] | ops |
| ast? | unknown | ast |

## FlowTab

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| label | string | 显示标签 |
| domains? | string[] | domains |
| envs? | string[] | envs |
| anchorDomain? | string | 页签水平锚点：所属 Domain（coroutine/thread 宿主优先） |

## FlowTabGroup

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| displayFrame? | boolean | displayFrame |
| id | string | 稳定身份 |
| stage? | string | 所属 Stage |
| tabs | FlowTab[] | tabs |
| domains? | string[] | domains |
| mode? | "alt" \| "par" | alt=互斥；par=并行独立（图上都用页签） |

## FlowEnv

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| name | string | 名称 |
| modules | string[] | modules |
| exports? | string[] | exports |
| ports? | string[] | ports |

## StageMapTopology

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| navigation | Record<string,StageNavigationTarget> | navigation |
| ids | object | 内嵌结构 |
| ids.nodes | Record<string,string> | ids.nodes |
| ids.inputs | Record<string,string> | ids.inputs |
| ids.outputs | Record<string,string> | ids.outputs |
| stages | string[] | 状态名称集合 |
| stageIns | Record<string,string[]> | stageIns |
| inputKinds | Record<inputPortId,"scope"\|"in"> | 真实声明 Stage 输入根的端口 ID → 根种类；与对应的 `ids.inputs` 一一对应，不含无根的合成空 Start 孔 |
| exitsByStage | Record<string,string[]> | exitsByStage |
| stageOuts | Record<string,Array<{eventLabel:string;condition:string;switchExpression:string}>> | stageOuts |
| links | Array<{fromStage:string\|null;toStage:string;eventLabel:string;condition:string;switchExpression:string;edgeId:string}> | links |

## AnnotationSet

字段依据：`Backend ENV/src/DesignReview/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| project | string | 项目名称 |
| title | string | 标题 |
| createdAt | number | 创建时间戳 |
| annotations | AgentAnnotation[] | 有序批注集合 |
| selections | Record<string, string> | 批注身份到所选方案身份 |

## AgentAnnotation

字段依据：`Backend ENV/src/DesignReview/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| title | string | 标题 |
| message | string | 说明正文 |
| kind | AnnotationKind | 种类判别 |
| solutions | AnnotationSolution[] | 候选解决方案 |
| target | AnnotationTarget | 语义目标 |
| severity | AnnotationSeverity | 严重程度 |
| placement | AnnotationPlacement | 建议放置方位 |

## AnnotationSolution

字段依据：`Backend ENV/src/DesignReview/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| title | string | 标题 |
| description | string | 详细说明 |

## Legacy AnnotationTarget (retired target)

字段依据：`Backend ENV/src/DesignReview/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| environment? | string | 所属 Environment |
| domain? | string | 所属 Domain |
| internalFile? | string | 内部设计身份 |
| interface? | string | Interface 名称 |
| stage? | string | 所属 Stage |
| flowElementId? | string | Control Flow 元素身份 |
| stepId? | string | 内部步骤身份 |

## SourceAnnotation

项目源码锚点与同文件下方专用批注区关联后，由 Compiler 形成的当前批注视图。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| annotationKey | string | 源文件 marker/record 配对键；源码身份，不由编译或 DOM 生成 |
| sourceFile | string | marker 所在的规范化项目文档路径 |
| sourceMarker | SourceMarkerRef | 源文件中 marker 对应的当前定位描述；仅用于揭示，不是额外身份 |
| anchorText | string | 与 marker 后紧邻原文精确匹配的源码摘录；改动后按无效锚点报错，不 fuzzy-match |
| title | string | 批注标题 |
| message | string | 批注正文 |
| kind | AnnotationKind | 评审批注或描述 |
| severity | AnnotationSeverity | 语义等级 |
| placement | AnnotationPlacement | UI 摆放偏好 |
| solutions | AnnotationSolution[] | 候选方案 |
| selectedSolutionId | string \| null | 写入源记录的 Human 选择 |

## FlowAnnotationTarget

Compiler 将源码批注 anchor 映射到当前 Flow 逻辑投影时的临时关联；它不是持久批注身份。无唯一可靠 Flow 元素映射的批注不产生 Flow target，仍保留 Workspace 从原始 sourceFile/anchorRange 建立的 document target。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| annotationKey | string | 与 ProjectDocuments 源记录关联的稳定源码键 |
| elementRef | string | 当前编译/逻辑投影中可供 AnnotationView 引用的 Flow 元素；重编译后可变化，不可用于批注身份或写回 |

## SourceMarkerRef

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| sourceFile | string | marker 所在的项目文档路径 |
| annotationKey | string | 源码 marker 与下方完整记录的配对键 |
| markerRange | { startByte: number; endByte: number } | marker 在原始源文件中的 UTF-8 半开字节范围 |
| anchorRange | { startByte: number; endByte: number } | marker 后紧邻、与 anchorText 精确一致的原文范围 |
| viewTargets | Array<{kind: "document" \| "flow"; elementRef: string}> | 当前 ProjectSnapshot 的临时文档/Flow 元素引用；下一次编译可变化，不能作为 annotationKey |

## ProjectionViewState

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| openStages | string[] | 查看状态 |
| activeTabs | string[] \| null | 查看入口 |
| collapsedEnvs | string[] | 折叠 Environment |
| expandedInterface? | InterfaceSelection \| null | 展开目标；步骤由服务端读取 |

## ControlPortOrder

字段依据：`UI ENV/src/Diagram/geometry/stageMapLayout.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| stage | string | 所属 Stage |
| inputs | string[] | inputs |
| outputs | Array<{ eventLabel: string; condition: string }> | outputs |

## StageMapProjection

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| modelVersion | 4 | StageMap payload model version；App Bridge 产品版本另见 OpenAPI |
| stages | string[] | 页面状态 |
| parentStage | string \| null | 父状态 |
| topology | StageMapTopology | 本页逻辑 |
| parentTopology | StageMapTopology \| null | 父页逻辑 |
| tabGroups | FlowTabGroup[] | 入口页签 |
| controlPortOrder | ControlPortOrder \| null | 阅读顺序 |

## SourceClaim

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| path | string | 已认领的源码路径或待展开模式 |
| status | existing / pending | 实际文件存在性，不是测试或 Agent 状态 |
| kind | file / pattern | 明确文件或待展开 glob |
| lineCount | number 或 null | 已存在文件的真实行数；pending 为 null，零行文件为 0 |

## SourceChange

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定变更条目身份 |
| action | keep / create / modify / deprecate / delete / move | 动作，标记不自动执行 |
| status | pending / in-progress / completed / blocked / cancelled | 文档记录的执行状态 |
| path | string | 原路径，当前设计负责 |
| reason | string | 变更理由 |
| target? | string | move 的目标路径，move 必填 |
| targetDesign? | string | move 的目标内部设计，move 必填 |
| dependsOn? | string[] | 前置设计/条目 |
| verification? | string[] | 验证条件 |

设计阅读模型附带 SourceClaim 数组 sourceClaims、SourceChange 数组 sourceChanges 与解析诊断字符串数组 sourceChangeErrors；旧 wire payload 可省略。ProjectSnapshot 的 pendingSourceErrors 为已登记认领的缺文件诊断子集，errors 中仍保留相同信息。
