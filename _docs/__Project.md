# My AI Workspace

## 简介

My AI Workspace 是一个 **controlled-flow 文档编译与浏览工作台**。Backend 读取项目文档，解析声明并编译成 FlowIR 与调用结构；UI 展示文档，并消费编译后的逻辑模型绘制 StageMap 和 Control Flow。Backend 负责语义与调用顺序，浏览器负责几何布局、绘制和交互。

Stage 描述状态及其包含关系，Control Flow 描述一次进入或事件触发后跨 Domain 的调用与数据流。Plan / Build 是 Update 内的协作子状态；它们不是与生命周期并列的另一层。Validate 是按需能力，不因被调用就自动成为 Stage。

当前文档包含三个 Environment：

- **Backend ENV**：Workspace 用例编排、ProjectDocuments 文档读取、FileRules 规则检查、Compiler 语义编译、DesignReview 批注管理与 Gateway 协议接入。
- **UI ENV**：Context 与 Focus、Documents、Diagram、Annotations、ProjectInspector 及 Layout。Review 是已退役的迁移来源，不属于活动 Domain。
- **Agent ENV**：执行 Plan 与 Build；通过文件修改文档，并与 Backend 协作。

Backend ENV 与 UI ENV 是独立运行、独立安装依赖的产品 Environment：各自维护 package manifest、lockfile 与 `node_modules`。UI 只能通过 HTTP / JSON 与 Backend 通信，不能导入 Backend 源码；Backend 不依赖 Next.js、React 或 UI 的构建包。根目录只保留不含产品依赖的工程编排和文档配置。Agent ENV 是正式协作环境，保留 Agent Domain，不与产品运行时共享依赖。

全局 Environment 边界与依赖方向见 [Architecture](./__Architecture.md)；Environment 概览和 Domain 的具体契约从对应入口文档进入。文件格式、源码布局与语言规则的唯一来源为 Backend [FileRules](./_Backend-ENV/FileRules/FileRules.md)。

## Stage 结构

Stage 的当前声明以本文件下方的 Controlled Flow 为准。Update 可以包含 Plan / Build 等子状态；不要把不同层级描述成互不相干的状态机，也不要从 Interface 名称推断状态转移。相关语法和规则只维护在 Backend [FileRules](./_Backend-ENV/FileRules/FileRules.md)。

Domain 名称在同一 Project 的所有 Environment 中全局唯一；新 Domain 必须通过 FileRules 的跨 Environment 名称校验。全局依赖方向见 Architecture，各 Domain 的实现边界见对应 Domain 主文档。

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

## 文档驱动的重构与执行

三个 Environment 的边界、部署和通信方向保持不变。主 Agent维护 Domain 职责、公开契约、依赖图、任务范围和跨设计整合；每个执行代理只负责一份完整内部设计。当前 Domain 重构已获用户授权由 Codex subagent 执行剩余设计卡，依赖满足且文件认领不重叠时可以并行。正式来源分别是 Environment 声明、Domain 主文档、内部设计及所属 types/test 文档，不依赖聊天或独立计划作为隐藏需求或架构授权。

Review 的批注和检查职责已分别迁移至 Annotations 与 ProjectInspector；Review 源码和活动 Domain 注册已退役，Review 文档只保留历史迁移记录。Layout 是 UI 唯一公开 renderer 组合者。现行 Stage 和 Bridge 声明不因记录目标而改写；源码/公开声明迁移按 [正式文档执行编排](./_Agent-ENV/Agent/refactoring-execution.md)执行。
