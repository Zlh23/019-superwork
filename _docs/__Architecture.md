# 架构边界

本文件只说明当前运行时的数据边界和 Environment 职责。文件格式、源码认领与 Controlled Flow 语言由 Backend 的 [FileRules](./_Backend-ENV/FileRules/FileRules.md) 定义；流程细节归各 Domain 内部设计，不在这里复制。

## 文档到界面

```text
_docs/
  → Gateway 接收 App / MCP 协议请求
  → Workspace 发现项目、协调一次请求并组装 ProjectSnapshot / ValidationOutcome
      ├─ ProjectDocuments 读取 source 与文档阅读模型
      ├─ FileRules 校验文件、源码归属、Domain 全局唯一与 Pending 规则
      └─ Compiler 编译 FlowIR / CallStructure，并按阅读选择生成逻辑流程投影
  → Gateway 将 MCP 批注请求交给 DesignReview
  → Gateway 将项目快照与逻辑流程模型经 App Bridge 返回 UI
  → UI Context 管理当前项目、阅读位置与 Focus
      ├─ Documents 呈现文档、类型与源码索引
      ├─ Diagram 绘制 StageMap、Control Flow 与 Overlay
      ├─ Review 呈现诊断、Pending 与批注
      └─ Layout 组合工作台与面板
```

`_docs/` 是本项目的正式设计来源。Backend 负责编译出有语义的数据；UI 消费该数据并负责浏览器布局、SVG 绘制和交互。UI 不从文档或坐标重新推导调用关系。

## Environment 边界

### Backend ENV

Backend 是独立 Node HTTP 服务，入口为 `Backend ENV/src/Gateway/server.ts`。它只使用 Backend ENV 自己的依赖，不依赖 Next.js 或 React。其 Domain 分工如下：

- Workspace：项目发现、路径边界、跨 Domain 用例编排及响应组装。
- ProjectDocuments：读取 `_docs/`，装配唯一流程 source 与文档阅读模型。
- FileRules：持有文档、源码目录与语言规则，并提供机械校验。
- Compiler：只编译已装配的 source，或将 FlowIR 投影为 StageMap / Control Flow 逻辑数据；不读磁盘、不组装项目响应。
- Gateway：挂载 HTTP、MCP 与 SSE 接口。
- DesignReview：保存并校验批注及方案选择。

Backend 静态依赖无循环：Gateway → Workspace → ProjectDocuments / FileRules / Compiler；Gateway 另行调用 DesignReview。FileRules 只向 ProjectDocuments 读取文档表达辅助函数；Compiler 与 ProjectDocuments 共用 Backend/shared 的纯文本语法工具。没有被调用的 Domain 反向调用 Workspace。Domain 名称在同一 Project 的所有 Environment 中全局唯一。

### UI ENV

UI 是独立 Next.js 应用，入口位于 `UI ENV/app/`，页面实现位于 `UI ENV/src/`。其 Domain 分工如下：

- Context：持有项目快照、当前阅读位置和唯一 Focus。
- Documents：呈现项目文档、类型、源码认领及分布信息。
- Diagram：呈现服务端提供的 StageMap 与 Control Flow 数据。
- Review：呈现诊断、Pending、批注和通知。
- Layout：组合页面、工具栏和可调整面板。
- `src/shared/`：只放跨 UI Domain 复用的实现及 UI 自己维护的 Bridge 数据类型。

## Environment 通信与依赖

- Backend 和 UI 各自维护 `package.json`、lockfile 与 `node_modules`；仓库根脚本只编排安装、检查和启动，不承载产品依赖。
- UI 通过 App Bridge 的 HTTP/JSON/SSE 契约访问 Backend。Next API Route 是薄代理，不导入 Backend 源码。
- UI 保存自己的 wire DTO；共享响应以 Bridge 契约为准，不以跨 Environment 的 TypeScript import 代替通信。
- Agent ENV 描述 Agent 与人的协作约定，不是 Backend 或 UI 的运行时依赖。

## 状态与流程的呈现边界

- StageMap 消费编译后的 Stage 层级、入口、出口和转移。
- Control Flow 消费编译后的调用、消息和执行顺序。
- Stage 与调用语义由文档和 Backend 编译结果决定；UI 只计算屏幕几何并绘制。
- 页面 Tab 是查看位置，不代表额外的运行状态；当前 Focus 由 Context 持有。
- 当前未完成事项只登记在 [Problem Audit](./__Problem-Audit.md)，本轮验证状态只登记在 [Progress](./__Progress.md)。
