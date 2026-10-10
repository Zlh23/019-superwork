# UI · Types

## WorkspaceProject

ProjectSnapshot 在浏览器中的类型：name、source、FlowIR、projectDoc、environments、errors、warnings。

## WorkspaceViewState

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `openStages` | string[] | 当前 Stage；当前产品最多一个 |
| `activeFlowLayer` | string \| null | StageMap 顶层流程层（如 `协作` / `生命`）；决定可见 Stage 森林 |
| `activeTabs` | string[] | 每个 Stage 当前 Interface 入口 |
| `collapsedEnvs` | string[] | 折叠的 Environment |
| `focus` | WorkspaceFocus \| null | 全局唯一阅读焦点：Environment → Domain → InternalFile → Interface；后三级均可省略 |

`WorkspaceFocus` 是所有导航与强调的唯一状态。Interface 展开、文档页签、源码读面和图中定位都从它派生，不再分别保存 `expandedInterface` 或 `environmentFocus`。

## FlowViewModel

FlowIR 在 WorkspaceViewState 下的 L3 投影：sequenceModel、Stage/tab、折叠 stub、CallStructure、
awaitSpans、stayEdges、messageMorphKeys 与 Interface expansion。

## SequenceModel

时序布局唯一语义输入：actors、rows 和稳定消息身份；不含最终 DOM。

## FlowScene

L4 几何模型：actor、message、note、frame、activation、Environment box 和 Stage rail。

## PresentQuestion

PresentView 当前项面向 Human 的显示投影：题干、预设选项与自定义回答提示。

## ProjectCatalog / ProjectRequest / ProjectSnapshot / PresentPoll / PresentView / PresentAnswer

与 App Bridge 及 Backend 同名 Type 字段一致。

## AnnotationView

当前项目的 `AnnotationSet | null`。UI 只从语义目标解析真实元素；`targetAvailable`、卡片坐标、隐藏状态与相对拖动 offset 都是 UI 投影，不回写 Backend 事实。

## AnnotationTarget

Agent 提交的宽松语义目标，可包含 Environment、Domain、InternalFile、Interface、Stage 或显式 element id。Layout 必须将它解析成真实 Workspace Focus / Stage tab，Annotation 不直接拼接 ViewState。

## AppPayload

以上跨 ENV Type 的联合。

## FlowProjectionRequest / FlowProjection

与 Backend 同源：阅读选择请求和服务端 FlowViewModel 响应。UI 不上传 IR/source/steps；只使用响应里的执行树与展开步骤。
