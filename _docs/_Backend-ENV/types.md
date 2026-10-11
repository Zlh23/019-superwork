# Backend · Types

## ProjectPath

当前实现是 `string` 标量路径，不是结构体。由 safeProjectDir 校验；结构化包装尚未设计，不能虚构 path 字段或改变调用载荷。

## ProjectCatalog

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| projects | string[] | 项目目录名 |
| root | string | 项目根路径 |
| error? | string | 枚举失败说明 |

## ProjectRequest

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| name | string | 安全项目目录名 |

## FlowIR

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| stageMapTopologies? | Record<string,StageMapTopology> | stageMapTopologies |
| hasFlow | boolean | 是否包含有效流程 |
| warnings | string[] | 非阻断诊断 |
| stages | string[] | 状态名称集合 |
| stageParents? | Record<string, string> | Explicit containment only; not a transition or runtime activation. |
| pendingDesigns? | Array<{kind: string; name: string; parent: string; markdown: string; file: string}> | pendingDesigns |
| tabGroups | FlowTabGroup[] | tabGroups |
| handlerGroups? | FlowTabGroup[] | Independent callback reading choices; do not create StageMap inputs. |
| tabs? | string[] | tabs |
| tabLabels? | Record<string, string> | tabLabels |
| envs | FlowEnv[] | envs |
| humans? | string[] | 内置人形参与者（非 Environment） |
| links | unknown[] | links |
| binds | unknown[] | binds |
| blocks | unknown[] | blocks |
| exportNames | string[] | exportNames |
| declaredEvents | Record<string, string[]> | declaredEvents |
| declaredBehaviors? | Record<string, string[]> | declaredBehaviors |
| declaredCallables? | Record<string, string[]> | declaredCallables |
| stageScopes? | Array<{stage: string; rootKind: "scope" \| "in"; owner: string; behavior: string; handlers: Array<{domain: string; event: string; kind: string; continuations?: Array<{kind: "result"; bridge: string; requestType: string; replyType: string; domain: string; event: string; correlation: "invocation"}>}>}> | stageScopes |
| declaredEventBodies? | Record<string, Record<string, unknown[]>> | Domain → event → 准备体 AST |
| declaredEventBind? | Record<string, Record<string, string>> | Domain → event → interface 名 |
| declaredInterfaceBodies? | Record<string, Record<string, unknown[]>> | Domain → interface → 接口体 AST |
| declaredInterfaceIo? | Record<string, Record<string, Array<{ port: string; dir: string; type: string }>>> | Domain → interface → 按时序 I/O 标记 |
| moduleEnv | Record<string, string> | moduleEnv |
| declaredInterfaces | Record<string, string[]> | declaredInterfaces |
| callOwners | Record<string, string \| string[]> | callOwners |
| resolveErrors? | string[] | 名称解析错误（CallStructure 构建时填充） |
| callStructure? | CallStructure | 一等调用结构；图只投影它 |

## ProjectSnapshot

字段依据：`Backend ENV/src/Compiler/compileProject.ts` 的成功响应与浏览器接收契约。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| testTree? | TestDirectory | 项目测试目录树 |
| name | string | 名称 |
| path? | string | 文档路径 |
| source | string | 文档源文本 |
| hasFlow | boolean | 是否包含有效流程 |
| errors | string[] | 阻断诊断 |
| warnings | string[] | 非阻断诊断 |
| ir | FlowIR \| null | 编译后的流程语义 |
| error? | string | 请求失败说明 |
| projectDoc | ProjectDocView \| null | 项目文档模型 |
| environments | EnvironmentDoc[] | Environment 文档模型 |

## PresentPoll

空结构 `{}`，没有请求字段。

## PresentAnswer

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| questionId | string | 当前题目身份 |
| choiceId | string | 选项身份或 __custom__ |
| customText? | string | 自定义回答 |

## PresentView

字段依据：`Backend ENV/src/PresentStore/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| session | PresentSession \| null | 当前问答会话 |
| current | PresentQuestion \| null | 当前问题 |
| progress | { at: number; total: number } \| null | 问答进度 |
| resultText | string | 给人/Agent 读的「问：… / 答：…」列表 |


## AnnotationPoll

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名；GET 查询参数 |

## AnnotationView

依据 DesignReview/annotationRoute.ts 的实际响应。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| set | AnnotationSet \| null | 当前集合；没有集合时为 null |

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

## PresentAsk

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| title? | string | 问答包标题 |
| questions | PresentQuestion[] | 问题及选项 |
| timeoutMs? | number | 最长等待毫秒 |

## PresentBundle

成功分支 ok=true 包含 body/resultText/replies；失败分支 ok=false 只包含 reason。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| ok | boolean | 结果判别 |
| body? | string | 成功时问答全文 |
| resultText? | string | 成功时同一问答全文 |
| replies? | PresentReply[] | 成功时回答记录 |
| reason? | string | 失败时原因 |

## McpPayload

传输类型联合，不是独立结构体；工具载荷使用 ValidationRequest、ValidationResult、PresentAsk、PresentBundle、AnnotationSet、AnnotationReceipt。JSON-RPC 外壳不是这些载荷的字段。未统一的结构定义保持待核对，不能以流程说明替代字段。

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
| sequenceModel | SequenceModel \| null | 布局用序列图文本（测试/调试）；Layout 主路径用 sequenceModel L3 结构化序列模型；Layout 只消费此字段 |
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
| interfaceExpansion? | { interfaceId: string; expandedCallSiteId?: string \| null; target: InterfaceExpansionTarget; steps: Array<InterfaceExpansionStep & { stepId: string; index: number }>; segmentation: NoteSegmentation; membership: ExpansionMembership; /** CallStructure → sequenceOps 投影（展开根） */ sequenceOps?: SequenceOp[]; } \| null | 当前展开接口及稳定步骤；消息通过 messageCallSites 直接回链。 |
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
| rows | Array< \| { kind: "execution-step"; step: { id: string; text: string; actor?: string; branches?: Array<{id:string;armId:string;kind:string;label:string}> } } \| { kind: "stage"; label: string } \| { kind: "note"; note: { id?: string; eventName?: string; asyncFrame?: SequenceAsyncFrame; mountBoundary?: boolean; interfaceLabel?: string; interfaceTarget?: SequenceInterfaceTarget; role?: SequenceNoteRole; displayText?: string; interfaceStepId?: string; actors: string[]; text: string; declarationKind?: "stage-behavior" } } \| { kind: "switch"; decision: { id?: string; continuationAnchor?: {kind:"message" \| "interface";id:string}; actor: string; expression: string; cases: Array<{ label: string; target: string; immediate?: boolean }>; }; } \| { kind: "message"; message: { pathId?: string; selfLoop?: boolean; kind?: "call" \| "return" \| "hop" \| "note-line" \| "other"; id?: string; role?: SequenceMessageRole; callSiteId?: string \| null; targetInterfaceNoteId?: string; from: string; to: string; label: string; dashed: boolean }; } > | 按语义顺序排列的展示行 |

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

## PresentSession

字段依据：`Backend ENV/src/PresentStore/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| title | string | 标题 |
| questions | PresentQuestion[] | 有序问题集合 |
| index | number | 当前题目序号 |
| replies | PresentReply[] | 按答题顺序：问题全文 + 答案全文（标签或自定义文本，不是选项 id） |
| status | "pending" \| "done" | 状态判别 |
| updatedAt | number | 更新时间戳 |

## PresentQuestion

字段依据：`Backend ENV/src/PresentStore/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| prompt | string | 问题题干 |
| options | PresentOption[] | 可选答案 |

## PresentOption

字段依据：`Backend ENV/src/PresentStore/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| label | string | 显示标签 |

## PresentReply

字段依据：`Backend ENV/src/PresentStore/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| questionId | string | 问题身份 |
| question | string | 问题全文 |
| answer | string | 回答全文 |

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
| elementId? | string | 元素身份 |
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
| modelVersion | 4 | 协议版本 |
| stages | string[] | 页面状态 |
| parentStage | string \| null | 父状态 |
| topology | StageMapTopology | 本页逻辑 |
| parentTopology | StageMapTopology \| null | 父页逻辑 |
| tabGroups | FlowTabGroup[] | 入口页签 |
| controlPortOrder | ControlPortOrder \| null | 阅读顺序 |
