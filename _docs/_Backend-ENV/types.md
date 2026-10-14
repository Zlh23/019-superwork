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

字段依据：`Backend ENV/src/ProjectDocuments/loadWorkspaceDocs.cjs` 的 `loadWorkspaceDocsFromFiles()` 返回值。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| source | string | 按文档声明装配后的唯一 Controlled Flow source |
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

依据 DesignReview/annotationRoute.ts 的实际响应。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| set | AnnotationSet \| null | 当前集合；没有集合时为 null |

## ProjectUpdate

依据 `Backend ENV/src/Gateway/projectUpdatesRoute.ts` 的 SSE 数据载荷。事件名与路由见 [App Bridge](../bridge/_App-Bridge.md)。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 已通过校验、需要由 UI 重新读取快照的项目目录名 |

## AnnotationChoiceRequest

App Bridge `POST /api/annotations` 的请求体。它与 MCP 选择查询结果中的 `AnnotationSelection` 是不同类型。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名 |
| setId | string | 当前 AnnotationSet 身份；用于拒绝过期选择 |
| annotationId | string | 要选择方案的批注身份 |
| solutionId | string | 要选择或再次提交以取消的方案身份 |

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

## AnnotationSetRequest

`annotate_workspace` 的 MCP 参数。只提交本轮批注草稿，不接受后端生成的 AnnotationSet 身份、时间或方案选择状态。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名，必填 |
| title? | string | 本轮批注集合标题；缺省时由 Backend 生成 |
| annotations | AnnotationDraft[] | 有序批注草稿；至少一条 |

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

## AnnotationDraft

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
| id | string | 稳定身份 |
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

## AnnotationTarget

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
