# My Alpha Workspace

## 启动项目

需要 Node.js 和 npm。Backend 与主 UI 各自在一个终端运行；先启动 Backend，再启动 UI。

终端一：启动 Backend（同一进程启动 REST API 与两个专用 MCP listener）：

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

## 桌面窗口开发入口

浏览器入口继续用于日常预览和页面操作。在 `UI ENV` 运行 `npm run desktop:dev` 可打开 Electron 桌面窗口，默认聚焦 `010-my-alpha-workspace`（可用 `ALPHA_WORKSPACE_PROJECT` 覆盖）。它会复用已运行的 Backend/UI 开发服务，只启动缺失的服务；窗口使用同一 Next.js 开发服务器，保存代码后仍由 Fast Refresh 更新。窗口隐藏 Electron 原生边框和标题栏，但仍是普通窗口；平铺、浮动、层级与工作区由桌面环境控制，程序不强制置顶、浮动或跨工作区。关闭桌面窗口时只停止本入口启动的服务。Chromium 调试端口默认关闭；如需通过 Playwright 等工具连接，可设置 `ALPHA_WORKSPACE_DEBUG_PORT=9222` 后启动，端口仅绑定本机回环地址。

## 项目文档入口

Environment、Domain、Aspect、Feature、接口说明和源码归属等项目资料，必须通过后端 Alpha Workspace MCP 查询。旧 Agent Skill 工作流已不再是活动 Environment；其存档位于 `.tempo/Agent/`，归档说明见 `.tempo/README.md`。不要把代码搜索结果或历史文档当作项目结构和行为的权威说明，也不要直接读取或修改 `.Alpha_Workspace/project.json`。

新克隆的项目需要先启动 Backend，确认 REST API `http://127.0.0.1:9765`、外部 MCP `http://127.0.0.1:18765/mcp` 和 Harness 内部 MCP `http://127.0.0.1:28765/harness-mcp` 可用。三个 listener 都只绑定本机回环地址；启动时任何端口冲突都会使 Backend 报错并关闭已启动的 listener。若要将一个尚未登记的现有仓库纳入 Alpha Workspace，仓库目录必须位于 Backend 配置的 projects 根目录内；经用户确认后，通过外部 MCP `project(action="initialize")` 创建最小文档入口，项目 `name` 直接使用目录名，再逐步登记结构和归属。初始化不会扫描或认领源码。

项目版本历史保存在 Alpha Workspace 的 `versionHistory` 结构化值中，通过 MCP `version_history` 可读取完整历史、按完整版本名精确检索单条记录，或人工替换历史；检索不命中时会返回明确错误。Agent 在确认版本更新时维护该值，不从独立 Markdown 文件自动生成或迁移。

`.mcp.json` 配置外部 Alpha Workspace MCP `http://127.0.0.1:18765/mcp`。Harness 内部工具使用 `http://127.0.0.1:28765` 上的专用入口，不与外部 MCP 共享 listener；Harness Control MCP 属于外部调用入口 `http://127.0.0.1:18765/harness-control-mcp`。请求中的项目标识为 `010-my-alpha-workspace`。更新项目资料后，通过 MCP 回读并检查 `state.warnings`。
