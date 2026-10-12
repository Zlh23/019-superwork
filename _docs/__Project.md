# My AI Workspace

## 简介

My AI Workspace 是一个 **controlled-flow 文档编译与浏览工作台**。Backend 读取项目文档，解析声明并编译成 FlowIR 与调用结构；UI 展示文档，并消费编译后的逻辑模型绘制 StageMap 和 Control Flow。Backend 负责语义与调用顺序，浏览器负责几何布局、绘制和交互。

Stage 描述状态及其包含关系，Control Flow 描述一次进入或事件触发后跨 Domain 的调用与数据流。Plan / Build 是 Update 内的协作子状态；它们不是与生命周期并列的另一层。Validate 是按需能力，不因被调用就自动成为 Stage。

当前文档包含三个 Environment：

- **Backend ENV**：Workspace 用例编排、ProjectDocuments 文档读取、FileRules 规则检查、Compiler 语义编译、DesignReview 批注管理与 Gateway 协议接入。
- **UI ENV**：Context 与 Focus、Documents、Diagram、Review 及 Layout。
- **Agent ENV**：执行 Plan 与 Build；通过文件修改文档，并与 Backend 协作。

Backend ENV 与 UI ENV 是独立运行、独立安装依赖的产品 Environment：各自维护 package manifest、lockfile 与 `node_modules`。UI 只能通过 HTTP / JSON 与 Backend 通信，不能导入 Backend 源码；Backend 不依赖 Next.js、React 或 UI 的构建包。根目录只保留不含产品依赖的工程编排和文档配置。Agent ENV 是流程文档，不与产品运行时共享依赖。

实现映射见 [Architecture](./__Architecture.md)。文件格式、源码布局、语言与渐进设计的唯一规则来源为 Backend [FileRules](./_Backend-ENV/FileRules/FileRules.md)。

## to do

运行期事件归 Update；共享调用者导致的连续 Interface 误判已修复，稳定元素身份/服务端目标验证与完整 CallStructure 连续性证明仍开放。当前问题与后续顺序见 [`__Problem-Audit.md`](./__Problem-Audit.md)。

## 历史

（暂无）

## Stage 结构

Stage 的当前声明以本文件下方的 Controlled Flow 为准。Update 可以包含 Plan / Build 等子状态；不要把不同层级描述成互不相干的状态机，也不要从 Interface 名称推断状态转移。相关语法和规则只维护在 Backend [FileRules](./_Backend-ENV/FileRules/FileRules.md)。

## Domain 责任图

```text
Backend ENV
├─ Workspace        项目发现、用例编排与响应组装
├─ ProjectDocuments 文档读取与项目文档模型
├─ FileRules        文档及源码规则与机械检查
├─ Compiler         声明解析、FlowIR、调用结构与编译结果
├─ DesignReview     批注目标与方案选择
└─ Gateway          HTTP、MCP 与 SSE 接入

UI ENV
├─ Context   项目快照、阅读状态与 Focus
├─ Documents 文档、类型、源码与设计分布
├─ Diagram   StageMap、Control Flow、动画与图形 Overlay
├─ Review    诊断、Pending、批注与方案选择
└─ Layout    页面、工具栏与面板组合

Agent ENV 是协作层的文档定义，不属于浏览器或 Backend 的产品运行时。
```

Domain 名称在同一 Project 的所有 Environment 中全局唯一。Backend 的 `ProjectDocuments`、`DesignReview` 等名称不得与 UI 的 `Documents`、`Review` 冲突；新 Domain 必须通过 FileRules 的跨 Environment 名称校验。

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
