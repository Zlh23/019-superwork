# My AI Workspace

## 简介

My AI Workspace 是一个 **controlled-flow 文档编译与浏览工作台**。Backend 把磁盘上的
项目文档装载、解析和编译成 FlowIR；UI 以文档面板为主体，并把同一 FlowIR 投影成按需打开的
StageMap 与时序图目录，用图中的结构定位具体文档。

产品以文档装载、编译和展示为运行主链，同时保留 Update 下的 Agent 协作子 Stage Plan / Build。Backend Validate 是 Plan 使用的按需能力，不是独立 Stage；生命层为 Start / Update / End。

当前文档包含三个 Environment：

- **Backend ENV**：FileRules 文件规则、项目发现、路径安全、文档编译、文档模型、Present 会话与 Annotation 集合。
- **UI ENV**：Context 上下文与 Focus、流程图、文档面板与 Review 评审。
- **Agent ENV**：执行 Plan 与 Build；通过文件修改文档，并与 Backend 协作。

Backend ENV 与 UI ENV 是独立运行、独立安装依赖的产品 Environment：各自维护 package manifest、lockfile 与 `node_modules`。UI 只能通过 HTTP / JSON 与 Backend 通信，不能导入 Backend 源码；Backend 不依赖 Next.js、React 或 UI 的构建包。根目录只保留不含产品依赖的工程编排和文档配置。Agent ENV 是流程文档，不与产品运行时共享依赖。

实现映射见 [Architecture](./__Architecture.md)。文件格式、源码布局、语言与渐进设计的唯一规则来源为 Backend [FileRules](./_Backend-ENV/FileRules/FileRules.md)。

## to do

运行期事件归 Update；批注流程身份、连续 Interface 证明和跨层依赖隔离尚未完成。当前开放问题与后续修复顺序见 [`__Problem-Audit.md`](./__Problem-Audit.md)。

## 历史

（暂无）

## Stage 包含目录

顶层为 Start / Update / End，保留生命周期转移。Update 作为 Full Stage 包含 Plan / Build 两个 Sub Stage。进入子图以 Update 外框包住这两个子 Stage 及其已有转移，外框保留 Update 自己的输入与输出，通过祖先目录返回顶层。包含关系不生成进入 Plan 的调用或自动执行 Agent。

本轮只更新 Stage 目录与导航；各 Stage 的现有 Control Flow、Interface 展开、文档定位和数据流保持原契约。旧平面项目继续使用原查看方式。

## 产品阶段（协作层）

| Stage | 入口 | 出口 | 用户可观察结果 |
| --- | --- | --- | --- |
| **Plan** | `Agent.Plan()` | `Build` 或 `Plan` | 修改并整理项目文档，形成可继续执行的计划 |
| **Build** | `Agent.Build()` | — | 按已确定的文档实现项目 |

## 产品阶段（生命层）

| Stage | 入口 | 意图 |
| --- | --- | --- |
| **Start** | `Context.startWorkspace()` | 建立 Context、图面与 Review 观察器；成功进入 Update，不等待项目快照或网络请求 |
| **Update** | 私有阶段行为 `Context.updateWorkspace()` | 工作台运行期间的独立事件作用域：项目加载与投影、批注评审；关闭事件进入 End |
| **End** | `Context.endWorkspace()` | 工作台卸载，释放观察器、轮询和瞬时几何状态 |

Update 本轮使用私有 StageBehavior 作为作用域，不把运行状态伪装为一次公开调用。Start / End 与协作入口暂保留兼容声明；它们后续迁移不能从 Update 的实现推定完成。

生命层描述系统实例自身的运行生命周期；协作层描述 Human、Agent、文档与 Backend 如何共同改变项目。两层互不替代，也不画跨层转移边。

## Domain 责任图

```text
Backend ENV
├─ Catalog       项目枚举、名称与路径安全
├─ ProjectDocuments  文档装载、正文与源码认领投影
├─ FileRules     文档规范、源码布局与机械检查
├─ Compiler      parse/resolve、调用关系与 ProjectSnapshot 组合
├─ Projection    StageMap 拓扑与 Control Flow 逻辑查看模型
├─ PresentStore  Present 会话、等待者、回答与清理
├─ DesignReview  批注集合、语义目标检查与方案选择
└─ Gateway     HTTP、MCP 接入与项目更新通知

UI ENV
├─ Layout      页面组合与分栏
├─ Context     项目快照、阅读状态与 Focus
├─ Documents   文档、源码与设计分布阅读界面
├─ Diagram     自制流程图与 overlay 怎么画（StageMap / 时序 / Stage IO / 锚点引线）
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
stage Plan parent Update
  in Agent.Plan()
stage Build parent Update
  in Agent.Build()
stage Start
  in Context.startWorkspace()
stage Update
  scope Context.updateWorkspace()
stage End
  in Context.endWorkspace()
```

## 尚待确定的空闲子状态

```pending stage Idle parent Update
Idle 表示 Update 内没有进行规划或构建。它是业务状态，不需要等待接口。进入、退出以及与 Plan / Build 的转移契约尚待讨论；此处不补造执行流程。
```
