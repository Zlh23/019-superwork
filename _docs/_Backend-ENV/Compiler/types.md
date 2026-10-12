# Compiler · Types

这里只记录编译结构；执行规则归所属内部设计，浏览器几何不属于编译响应。

## 编译结果

`compileFlow(source)` 返回 `{ ir: FlowIR, errors: string[], warnings: string[] }`。这是 Compiler 的单次编译结果，不含 ProjectSnapshot、文件读取状态或协议响应包装；后者由 Workspace / Gateway 负责。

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
| declaredEventBind? | Record<string, Record<string, string>> | Domain → event → interface 名 |
| declaredInterfaceBodies? | Record<string, Record<string, unknown[]>> | Domain → interface → 接口体 AST |
| declaredInterfaceIo? | Record<string, Record<string, Array<{ port: string; dir: string; type: string }>>> | Domain → interface → 按时序 I/O 标记 |
| moduleEnv | Record<string, string> | moduleEnv |
| declaredInterfaces | Record<string, string[]> | declaredInterfaces |
| callOwners | Record<string, string \| string[]> | callOwners |
| resolveErrors? | string[] | 名称解析错误（CallStructure 构建时填充） |
| callStructure? | CallStructure | 一等调用结构；图只投影它 |

## FlowViewModel

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| modelVersion? | 4 | modelVersion |
| stageScopes? | FlowIR["stageScopes"] | stageScopes |
| hasFlow | boolean | 是否包含有效流程 |
| warnings | string[] | 非阻断诊断 |
| sequenceModel | SequenceModel \| null | L3 结构化序列模型；Layout 只消费此字段。其 message / switch 等行 ID 当前由各自投影顺序生成，不承诺无关文档增删后的稳定性 |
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
| messageMorphKeys | string[] | L3 消息 morph 身份：与 SequenceModel 消息一一对应（折叠后仍保留）。UI / layout 只消费，不得重算；它与 SequenceModel 的行 ID、批注目标 ID 是不同契约。 |
| collapsedStubs | Record<string, string> | envName → stub participant id |
| stayEdges | StayEdge[] | L3 stay 边：激活条 / 光点共用（由可见消息 + awaitSpans 推导） |
| executionTree | ExecutionTreeNode \| null | executionTree |
| interfaceExpansion? | { interfaceId: string; expandedCallSiteId?: string \| null; target: InterfaceExpansionTarget; steps: Array<InterfaceExpansionStep & { stepId: string; index: number }>; segmentation: NoteSegmentation; membership: ExpansionMembership; /** CallStructure → sequenceOps 投影（展开根） */ sequenceOps?: SequenceOp[]; } \| null | 当前展开接口及带 stepId 的步骤；消息通过 messageCallSites 直接回链。文档阅读快照尚未提供同一 stepId（STRUCT-07）。 |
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
