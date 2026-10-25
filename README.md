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

## 桌面窗口开发入口

浏览器入口继续用于日常预览和页面操作。在 `UI ENV` 运行 `npm run desktop:dev` 可打开 Electron 桌面窗口，默认聚焦 `010-my-alpha-workspace`（可用 `ALPHA_WORKSPACE_PROJECT` 覆盖）。它会复用已运行的 Backend/UI 开发服务，只启动缺失的服务；窗口使用同一 Next.js 开发服务器，保存代码后仍由 Fast Refresh 更新。窗口隐藏 Electron 原生边框和标题栏，但仍是普通窗口；平铺、浮动、层级与工作区由桌面环境控制，程序不强制置顶、浮动或跨工作区。关闭桌面窗口时只停止本入口启动的服务。Chromium 调试端口默认关闭；如需通过 Playwright 等工具连接，可设置 `ALPHA_WORKSPACE_DEBUG_PORT=9222` 后启动，端口仅绑定本机回环地址。

## 项目文档入口

Environment、Domain、Aspect、Feature、接口说明和源码归属等项目资料，必须通过后端 Alpha Workspace MCP 查询。本仓库不再内置 Agent Environment 或项目专属 Agent Skills；Agent 可作为普通项目助手，通过 MCP 查询项目资料。不要把代码搜索结果或历史文档当作项目结构和行为的权威说明，也不要直接读取或修改 `.Alpha_Workspace/project.json`。

新克隆的项目需要先启动 Backend，确保 `http://127.0.0.1:9765/mcp` 可连接。若要将一个尚未登记的现有仓库纳入 Alpha Workspace，仓库目录必须位于 Backend 配置的 projects 根目录内；经用户确认后，通过 Alpha Workspace MCP 的 `project(action="initialize")` 创建最小文档入口，再逐步登记结构和归属。初始化不会扫描或认领源码。

项目版本历史保存在 Alpha Workspace 的 `versionHistory` 结构化值中，通过 MCP `version_history` 可读取完整历史、按完整版本名精确检索单条记录，或人工替换历史；检索不命中时会返回明确错误。Agent 在确认版本更新时维护该值，不从独立 Markdown 文件自动生成或迁移。

MCP 地址：`http://127.0.0.1:9765/mcp`。请求中的项目标识为 `010-my-alpha-workspace`；`.mcp.json` 提供 MCP 连接配置。更新项目资料后，通过 MCP 回读并检查 `state.warnings`。
