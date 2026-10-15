# UI · Types

这里记录 UI 内部的消费类型和代码位置。UI↔Backend 的 HTTP/JSON/SSE 线格式唯一规范是 [`_docs/bridge/app-bridge.openapi.yaml`](../bridge/app-bridge.openapi.yaml)；本文件中的 App Bridge 表格为实现索引，不是第二份契约。遇到差异时先按 OpenAPI 修正文档/DTO，并在 `Alpha 1.0.001` 内保持 wire 行为不变。

## WorkspaceProject

字段依据：`UI ENV/src/Context/model.ts`。这是包含加载/失败状态的 UI 接收模型；成功的 HTTP ProjectSnapshot 要求 `path`、`testTree` 和非空 `ir`，错误使用独立的 ProjectReadError。线格式以唯一规范 `app-bridge.openapi.yaml`（Alpha 1.0.002）为准。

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

## ProjectDocumentDTO

字段依据：`_docs/bridge/app-bridge.openapi.yaml`（Alpha 1.0.002）的 `ProjectDocument`。这是 App Bridge 的 UI 消费 DTO，由 `UI ENV/src/shared/bridge/appBridge.ts` 持有；不得从 Documents 组件导入 `ProjectDocView` 作为 wire 类型。字段、required/nullability 与 OpenAPI 一致。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| path | string | Project 文档路径 |
| testPath | string | 对应测试文档路径 |
| markdown | string | Project 文档正文 |
| headText | string | 文档简介投影 |
| phases | PhaseTests[] | Stage/Phase 摘要投影 |

## WorkspaceViewState

字段依据：`UI ENV/src/Context/model.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| openStages | string[] | 正在查看的 Stage |
| activeTabs | string[] | 当前入口页签 |
| collapsedEnvs | string[] | 折叠的 Environment |
| focus | WorkspaceFocus \| null | 统一阅读焦点 |

## PersistedLayoutState

字段依据：`UI ENV/src/Layout/layoutSettings.ts`。localStorage key 为 `my-ai-workspace:layout`；格式 2 只存有效 divider 比例与 Documents chrome 比例。格式 1 的 `stagesSplit`（旧概览高度）与 `controlSplit`（旧 STAGES 绝对边界）只在读取时归一化；成功恢复后写成格式 2。旧 drawers key 仅用于一次迁移。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| version | 2 | 当前存储格式版本 |
| mainSplit | number | 文档区域占主工作台可用宽度的比例，0.28–0.72 |
| controlSplit | number | 项目选择器下方 STAGES 比例，0.18–0.78；CONTROL 至少占 0.22 |
| envSplit | number | Environment/Domain 文档分栏比例，0.16–0.58 |
| domainSplit | number | Domain/内容文档分栏比例，0.09–0.62 |
| designSplit | number | 设计/方法文档分栏比例，0.22–0.70 |

## FlowViewModel

字段依据：`Backend ENV/src/Compiler/flow/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| modelVersion? | 4 | modelVersion |
| stageScopes? | FlowIR["stageScopes"] | stageScopes |
| hasFlow | boolean | 是否包含有效流程 |
| warnings | string[] | 非阻断诊断 |
| sequenceModel | SequenceModel \| null | 编译后的有序逻辑行；UI Diagram 据此计算几何并绘制 |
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
| interfaceExpansion? | { interfaceId: string; expandedCallSiteId?: string \| null; target: InterfaceExpansionTarget; steps: Array<InterfaceExpansionStep & { stepId: string; index: number }>; segmentation: NoteSegmentation; membership: ExpansionMembership; /** CallStructure → sequenceOps 投影（展开根） */ sequenceOps?: SequenceOp[] \| null; } \| null | 当前展开接口及带 stepId 的步骤；消息通过 messageCallSites 直接回链。 |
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

## FlowScene

字段依据：`UI ENV/src/Diagram/geometry/types.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| drawingElements? | import("./drawingElements").DrawingElement[] | drawingElements |
| width | number | 宽度 |
| height | number | 高度 |
| environments | EnvNode[] | Environment 文档模型 |
| actors | ActorNode[] | 参与者集合 |
| messages | MessageNode[] | messages |
| notes | NoteNode[] | notes |
| stages | StageNode[] | 状态名称集合 |
| decisions | DecisionNode[] | decisions |
| tabGroups | TabGroupNode[] | tabGroups |
| frames | FrameNode[] | frames |
| activations | ActivationNode[] | activations |
| overlayObstacles? | Array<{ id: string; kind: "node" \| "label" \| "activation" \| "wire"; box: Rect; }> | 最终布局固化的占位几何；所有后绘 overlay 共用，禁止各自猜测障碍。 |
| stageRail? | import("./layout/stageRailGeometry").StageRail | 宿主右侧 Stage IO overlay：当前 Stage 的 in/out 孔与曲线 |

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

## ProjectSnapshot

字段依据：UI 本地接收类型；HTTP 成功响应要求 `path`、`testTree`、`projectDoc` 和非空 `ir`，错误响应使用单独的 ProjectReadError schema。线格式以唯一规范 `app-bridge.openapi.yaml` 为准。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| testTree | TestDirectory | 成功 wire snapshot 的项目测试目录树；UI 本地加载态可缺省 |
| name | string | 名称 |
| path | string | 成功 wire snapshot 的文档路径；UI 本地加载态可缺省 |
| source | string | 文档源文本 |
| hasFlow | boolean | 是否包含有效流程 |
| errors | string[] | 阻断诊断 |
| warnings | string[] | 非阻断诊断 |
| ir | FlowIR \| null | wire 成功响应为非空 FlowIR；UI 本地加载/失败态可为 null |
| error? | string | UI 本地请求失败说明；服务端错误响应单独定义 |
| projectDoc | {{ProjectDocumentDTO}} \| null | 成功 wire snapshot 为 ProjectDocument；UI 本地状态可为 null |
| environments | EnvironmentDoc[] | Environment 文档模型 |

## ProjectUpdate

App Bridge `project-update` SSE 数据；它只通知变化，由 Context 重新请求 ProjectSnapshot。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 已校验并发生更新的项目目录名 |


## AnnotationView

目标 ProjectSnapshot 批注投影，内容来自项目源码并由 Backend 编译。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| sourceRevision | string | 对全部受编译项目源文件的路径与原始字节计算的非空指纹；无批注时也存在，选择方案写回据此拒绝过期请求 |
| annotations | SourceAnnotation[] | 源码 marker/批注区生成的有序记录；无批注时为空数组 |

## AnnotationWorkspaceInput

Annotations Domain 的公开 renderer 输入类型；字段契约由 [`Annotations/types.md`](./Annotations/types.md#annotationworkspaceinputannotations-公共-interface) 维护。

## AnnotationDocumentTargetDTO

字段依据：`UI ENV/src/shared/bridge/appBridge.ts`（Alpha 1.0.002）。必含 document target。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| sourceFile | string | 源码文件路径 |
| anchorRange | { start: number; end: number } | 源文件中的字节范围 |

## AnnotationFlowTargetDTO

字段依据：`UI ENV/src/shared/bridge/appBridge.ts`（Alpha 1.0.002）。可选，仅当前编译快照有效。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| elementRef | string | 当前逻辑投影行的临时引用；重编译后可变 |

## AnnotationTarget

旧批注集合协议 target，仅保留为 U-19 AnnotationWorkspace 迁移历史；目标 AnnotationView 改为 SourceAnnotation，不能以该类型或其 stepId/flowElementId 作为批注权威身份。

字段依据：`UI ENV/src/shared/bridge/appBridge.ts`。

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

由项目源码 marker/批注区产生的 UI 只读数据；选择更新通过 AnnotationChoiceRequest 写回源文件。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| annotationKey | string | 源 marker 与下方记录配对键；不是编译/DOM ID |
| sourceFile | string | marker 所在的项目文档路径 |
| sourceMarker | SourceMarkerRef | 当前快照中 marker 的导航/展示定位 |
| anchorText | string | 与 marker 后紧邻原文匹配的源码摘录 |
| title | string | 批注标题 |
| message | string | 批注正文 |
| kind | AnnotationKind | 批注种类 |
| severity | AnnotationSeverity | 语义等级 |
| placement | AnnotationPlacement | Overlay 摆放偏好 |
| solutions | AnnotationSolution[] | 候选方案 |
| selectedSolutionId | string \| null | 源文件中持久保存的 Human 选择 |

## SourceMarkerRef

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| sourceFile | string | 源码文件路径 |
| annotationKey | string | 源码 marker 与专用批注区记录的配对键 |
| viewTargets | Array<{kind: "document" \| "flow"; elementRef: string}> | 当前快照的临时 UI/流程引用；重新编译可变化，不是批注身份 |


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

## WorkspaceFocus

字段依据：`UI ENV/src/Context/model.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| testId? | string | 测试身份 |
| envName | string | 所属 Environment |
| domain? | string | 空或省略 = Environment 概览 |
| internalFile? | string | 内部设计页签 id（含 __document__: 前缀） |
| interface? | string | 对外 Interface 签名；存在时由当前内部文件实现 |
| rev | number | 焦点修订号 |

## InterfaceSelection

字段依据：`UI ENV/src/Context/model.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| envName | string | 所属 Environment |
| domain | string | 所属 Domain |
| interface | string | Interface 名称 |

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

## AnnotationChoiceRequest

App Bridge `POST /api/annotations` 的目标请求体；请求更新源码批注记录。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | string | 项目目录名 |
| sourceRevision | string | 读取批注时的源修订；过期时刷新后重试 |
| annotationKey | string | 与源 marker/批注记录对应的源码身份 |
| solutionId | string \| null | 要持久写回的方案键；null 表示清除选择 |

## Legacy AnnotationSet (retired target)

字段依据：`Backend ENV/src/DesignReview/store.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 稳定身份 |
| project | string | 项目名称 |
| title | string | 标题 |
| createdAt | number | 创建时间戳 |
| annotations | AgentAnnotation[] | 有序批注集合 |
| selections | Record<string, string> | 批注身份到所选方案身份 |

## Legacy AgentAnnotation (retired target)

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
