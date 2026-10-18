# My Alpha Workspace

## 启动项目

需要 Node.js 和 npm。Backend 与主 UI 各自在一个终端运行；先启动 Backend，再启动 UI。

终端一：启动 Backend（HTTP 快照与 Alpha Workspace MCP，端口 `9765`）：

```bash
cd "Backend ENV"
npm ci
npm run dev
```

终端二：启动主 UI（端口 `9664`）：

```bash
cd "UI ENV"
npm ci
npm run dev
```

在浏览器打开 `http://localhost:9664`。如需单独查看 Control Flow Demo，在第三个终端运行：

```bash
cd ".Demo/Diagram Demo Environment"
npm ci
npm run dev
```

Demo 使用端口 `9674`，打开 `http://localhost:9674`。停止相应终端中的进程即可关闭服务。

## 项目文档入口

Environment、Domain、Aspect、Feature、接口说明和源码归属等项目资料，必须通过后端 Alpha Workspace MCP 查询；Agent 按任务选择通用 Skill：[alpha-workspace-context](Agent/src/Skills/alpha-workspace-context/SKILL.md) 读取模型和目标项目上下文，[alpha-workspace-design](Agent/src/Skills/alpha-workspace-design/SKILL.md) 设计项目结构，[alpha-workspace-refactor](Agent/src/Skills/alpha-workspace-refactor/SKILL.md) 实施代码改动并同步文档，[alpha-workspace-review](Agent/src/Skills/alpha-workspace-review/SKILL.md) 独立检查。模型定义和操作流程写在 Skill 正文及其 MCP 接口契约中；这些 Skill 面向任意由用户选定的 Alpha Workspace 项目，不要求 Agent 阅读本仓库简介来理解模型。不要把代码搜索结果或历史文档当作项目结构和行为的权威说明，也不要直接读取或修改 `.Alpha_Workspace/project.json`。

MCP 地址：`http://127.0.0.1:9765/mcp`。请求中的项目标识为 `010-my-ai-workspace`；`.mcp.json` 提供 MCP 连接配置。更新项目资料后，通过 MCP 回读并检查 `state.warnings`。
