# My AI Workspace

## 简介

My AI Workspace 是一个 **controlled-flow 文档编译与浏览工作台**。Backend 把磁盘上的
项目文档装载、解析和编译成 FlowIR；UI 以文档面板为主体，并把同一 FlowIR 投影成按需打开的
StageMap 与时序图目录，用图中的结构定位具体文档。

产品以文档装载、编译和展示为运行主链，同时保留独立的 Agent 协作层 Plan / Build。Backend Validate 是 Plan 使用的按需能力，不是独立 Stage；生命层为 Start / Update / End。

当前文档包含三个 Environment：

- **Backend ENV**：项目发现、路径安全、文档编译、文档模型、Present 会话与 Annotation 集合。
- **UI ENV**：工作区状态、流程图、文档面板、Present 交互与 Annotation overlay。
- **Agent ENV**：执行 Plan 与 Build；通过文件修改文档，并与 Backend 协作。

完整源码归属见 [`__Architecture.md`](./__Architecture.md)，语言契约见
[`__Controlled-Flow-Spec.md`](./__Controlled-Flow-Spec.md)。

所有产品设计必须归入所属 Domain 的实现契约、内部设计、Type 与测试文档；跨 Domain 决定归入
Project / Architecture / Bridge。项目不接受只存在于实现代码、聊天记录或 Progress 中的隐藏设计，
文档格式与设计完整性门禁见
[`documentation-contract.md`](./_Backend-ENV/Compiler/documentation-contract.md)。

## to do

运行期事件归 Update；批注流程身份、连续 Interface 证明和跨层依赖隔离尚未完成。当前开放问题与后续修复顺序见 [`__Problem-Audit.md`](./__Problem-Audit.md)。

## 历史

（暂无）

## 产品流程层（StageMap 顶层标签）

StageMap **不止一张平面图**：顶层标签切换彼此独立的 **Stage 森林**（流程层）。层与层之间**不画转移边**；产品上「先有生命、再谈协作」只是运行前提，不写成跨层 Stage out。

| 流程层（标签） | 含义 | 本层 Stage |
| --- | --- | --- |
| **协作** | Agent 规划并根据文档构建项目 | `Plan`、`Build` |
| **生命** | 浏览器工作台实例的运行生命周期 | `Start`、`Update`、`End` |

- **协作**层：Plan 与 Build 共享同一份文档驱动的流程投影。

ViewState 使用 `activeFlowLayer` 记录当前流程层选择；切层只改「看哪一片 Stage 森林」，不改 FlowIR。

## 产品阶段（协作层）

| Stage | 入口 | 出口 | 用户可观察结果 |
| --- | --- | --- | --- |
| **Plan** | `Agent.Plan()` | `Build` 或 `Plan` | 修改并整理项目文档，形成可继续执行的计划 |
| **Build** | `Agent.Build()` | — | 按已确定的文档实现项目 |

## 产品阶段（生命层）

| Stage | 入口 | 意图 |
| --- | --- | --- |
| **Start** | `Layout.startWorkspace()` | 建立空工作台、Present 控制器与 Annotation 观察器；成功进入 Update，不等待项目快照或网络请求 |
| **Update** | 私有阶段行为 `Layout.updateWorkspace()` | 工作台运行期间的独立事件作用域：项目加载与投影、问答、批注；关闭事件进入 End |
| **End** | `Layout.endWorkspace()` | 工作台卸载，释放观察器、轮询和瞬时几何状态 |

Update 本轮使用私有 StageBehavior 作为作用域，不把运行状态伪装为一次公开调用。Start / End 与协作入口暂保留兼容声明；它们后续迁移不能从 Update 的实现推定完成。

生命层描述系统实例自身的运行生命周期；协作层描述 Human、Agent、文档与 Backend 如何共同改变项目。两层互不替代，也不画跨层转移边。

## Domain 责任图

```text
Backend ENV
├─ Catalog       项目枚举、名称与路径安全
├─ Compiler      文档组合、parse/resolve、FlowIR 与 ProjectSnapshot
├─ PresentStore  Present 会话、等待者、回答与清理
├─ AnnotationStore  批注集合、语义目标检查与方案选择
└─ McpServer     本项目 MCP 入口、工具清单与 JSON-RPC 分发

UI ENV
├─ Layout      整页布局：分栏、文档读面、项目加载与 ViewState
├─ Diagram     自制流程图与 overlay 怎么画（StageMap / 时序 / Stage IO / 锚点引线）
├─ Floating    正中问答浮层（原 PresentBar）
└─ Annotation  批注读取、目标定位、工具条与空间 overlay

Agent ENV 是协作层的文档定义，不属于浏览器或 Backend 的产品运行时。
```

```controlled-flow
project: My AI Workspace

declare environment Backend ENV
declare environment UI ENV
declare environment Agent ENV

import bridge App [[bridge/_App-Bridge.md]]
import bridge Mcp [[bridge/_Mcp-Bridge.md]]

declare human
bridge App Backend ENV to UI ENV
bridge Mcp Agent ENV to Backend ENV
stage Plan
  in Agent.Plan()
stage Build
  in Agent.Build()
stage Start
  in Layout.startWorkspace()
stage Update
  scope Layout.updateWorkspace()
stage End
  in Layout.endWorkspace()
```
