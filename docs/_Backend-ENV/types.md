# Backend · Types

## ProjectPath

`projects` 根目录下通过 `safeProjectDir` 校验后的绝对路径；不得包含路径穿越。

## ProjectCatalog

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `projects` | string[] | 含 `docs/__Project.md` 的目录名，按 locale 排序 |
| `root` | string | projects 根路径 |
| `error` | string? | 枚举失败说明 |

## ProjectRequest

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `name` | string | 目录名；禁止 `/`、`\\`、`..` 和空值 |

## FlowIR

parse / resolve / validate 后的流程语义：Environment、Domain、Interface、Stage、Bridge、
CallStructure、tabGroups、Types 引用和 warnings；不含最终 SVG 坐标。

## ProjectSnapshot

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `name` | string | 项目名 |
| `path` | string | `docs/__Project.md` 路径 |
| `source` | string | 合并后的 controlled-flow 源 |
| `hasFlow` | boolean | 是否存在可解析流程 |
| `ir` | FlowIR \| null | 成功语义模型 |
| `projectDoc` | ProjectDoc \| null | 项目概览模型 |
| `environments` | EnvironmentDoc[] | ENV/Domain/Interface/Type 面板模型 |
| `errors` | string[] | 阻断问题 |
| `warnings` | string[] | 非阻断问题 |

## PresentPoll

读取当前 Present 状态的无字段请求。

## PresentAnswer

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `questionId` | string | 当前题 id；题目切换后旧 id 无效 |
| `choiceId` | string | 预设选项或 `__custom__` |
| `customText` | string? | 自定义答案；选择 custom 时必须非空 |

## PresentView

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `session` | PresentSession \| null | 当前会话 |
| `current` | PresentQuestion \| null | 当前待答题 |
| `progress` | `{at,total}` \| null | 答题进度 |
| `resultText` | string | 完整“问/答”文本 |

## AppPayload

ProjectCatalog、ProjectRequest、ProjectSnapshot、FlowProjectionRequest、FlowProjection、PresentPoll、PresentView、PresentAnswer、AnnotationPoll、AnnotationView 的联合。

## AnnotationPoll / AnnotationView

`AnnotationPoll` 以项目名读取最新集合。`AnnotationView` 返回 `AnnotationSet | null`；集合包含稳定 id、标题与有序 Annotation，每条 Annotation 只保存文案、严重度、建议方位，以及 Environment / Domain / InternalFile / Interface / Stage 等语义目标。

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

经 MCP `present` 工具发起的问答请求：title、questions、可选 timeoutMs。

## PresentBundle

经 MCP 返回的整包问答结果：`ok`、问答复述文本、replies 或失败 reason。

## McpPayload

ValidationRequest、ValidationResult、PresentAsk、PresentBundle、AnnotationSet、AnnotationReceipt，以及 JSON-RPC 握手/工具列表等传输外壳的联合。工具面细节见 `McpServer/json-rpc-surface.md`。


## FlowProjectionRequest

`name: string` 为安全项目名；`viewState` 包含 `openStages: string[]`、`activeTabs: string[] | null`、`collapsedEnvs: string[]` 和可选 `expandedInterface: { envName, domain, interface }`。不包含客户端 IR、source 或 steps。

## FlowProjection

`viewModel: FlowViewModel` 为服务端已编译的语义投影，包含 sequenceModel、executionTree、stayEdges、Interface 展开与 Stage IO。失败返回 HTTP 非成功状态和 error / diagnostics。
