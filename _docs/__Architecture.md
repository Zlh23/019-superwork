# 架构边界

本文件只说明当前运行时的数据边界和 Environment 职责。文件格式、源码认领与 Controlled Flow 语言由 Backend 的 [FileRules](./_Backend-ENV/FileRules/FileRules.md) 定义；流程细节归各 Domain 内部设计，不在这里复制。

## 文档到界面

```text
_docs/
  → Gateway 接收 App / MCP 协议请求
  → Workspace 发现项目、协调一次请求并组装 ProjectSnapshot / ValidationOutcome
      ├─ ProjectDocuments 读取 source 与文档阅读模型
      ├─ FileRules 校验文件、源码归属与 Domain 全局唯一
      └─ Compiler 编译 FlowIR / CallStructure，并按阅读选择生成逻辑流程投影
  → Gateway 将 MCP 批注请求交给 DesignReview
  → Gateway 将项目快照与逻辑流程模型经 App Bridge 返回 UI
  → UI Context 管理当前项目、阅读位置与 Focus
      ├─ Documents 呈现文档、类型与源码索引
      ├─ Diagram 绘制 StageMap、Control Flow 与 Overlay
      ├─ Annotations 呈现批注与方案选择
      ├─ ProjectInspector 呈现项目检查与诊断（旧 Review 为迁移入口）
      └─ Layout 组合工作台与面板
```

`_docs/` 是本项目的正式设计来源。Backend 负责编译出有语义的数据；UI 消费该数据并负责浏览器布局、SVG 绘制和交互。UI 不从文档或坐标重新推导调用关系。

## Environment 边界

### Backend ENV

Backend 是独立 Node HTTP 服务，入口为 `Backend ENV/src/Gateway/server.ts`。它只使用 Backend ENV 自己的依赖，不依赖 Next.js 或 React。Domain 清单和本 Environment 的运行入口见 [Backend ENV 概览](./_Backend-ENV/_Backend-ENV.md)；各 Domain 主文档说明本地职责与实现契约。

Backend 静态依赖无循环：Gateway → Workspace → ProjectDocuments / FileRules / Compiler；Gateway 另行调用 DesignReview。ProjectDocuments 产出原始 documentFacts，经 Workspace 传给 FileRules；FileRules 不读取 ProjectDocuments 私有解析器；Compiler 与 ProjectDocuments 共用 Backend/shared 的纯文本语法工具。没有被调用的 Domain 反向调用 Workspace。Domain 名称在同一 Project 的所有 Environment 中全局唯一。

### UI ENV

UI 是独立 Next.js 应用，入口位于 `UI ENV/app/`，页面实现位于 `UI ENV/src/`。Domain 清单和运行入口见 [UI ENV 概览](./_UI-ENV/_UI-ENV.md)；各 Domain 主文档说明本地职责与实现契约。`src/shared/` 只放跨 UI Domain 复用的实现及 UI 自己维护的 Bridge 数据类型。

### Agent ENV

Agent ENV 是协作约定，不属于 Backend 或 UI 的产品运行时。Plan / Build 流程见 [Agent ENV 概览](./_Agent-ENV/_Agent-ENV.md) 与 Agent Domain 内部设计。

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

## 目标职责与过渡态

Project/Environment 不变，Domain 与内部设计可以按正式文档重构。主 Agent负责 Domain 状态所有权、公开接口、提供者→消费者依赖和跨设计接线；Cursor Agent只处理一个已明确边界的内部设计。现行 FileRules 的 Domain 目录、源码唯一认领、主文件不得认领和公开 Interface 规则保持。

Review 的现有源码与公开接口在新实现接纳前保持有效。新增 Annotations/ProjectInspector 同时登记目标职责与计划源码认领，未创建文件为 pending；来源路径与目标路径各自具有唯一 owner，迁移任务完成时切换公开声明并核对实际源码，源设计随后退役。批注服务端事实仍归 DesignReview，全局 Focus 仍归 Context，Workbench 组合仍归 Layout。

跨 Domain 私有调用不得通过现有 export 或历史计划合法化。Workspace/DesignReview/Gateway 的批注提交公开边界由相应 Domain 契约闭合后再落实调用；诊断和 wire 行为变化不能由单个内部设计自行决定。
