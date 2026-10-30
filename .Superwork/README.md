# 019 Superwork 项目文档

本目录保存 019 Superwork 的项目、Environment 与 Domain 文档。项目选择器扫描 `/home/zlh/projects` 的直接子目录，并从各项目的 `.Superwork/project.json` 读取项目名称；本项目与 Test Snake 可在同一工作台中切换。

当前项目只有 **Core** 一个 Environment，源码按 `Core/src/<Domain>/` 归属。`project.json` 使用 Superwork schemaVersion 5，保存项目说明、Environment/Domain 关系，以及显式的 `projectGraph.interfaces` 接口声明；Environment JSON 保存 Environment 说明及 Domain ID；Domain JSON 内联保存 Data、Feature、Interface 定义。

Core 是 `.Superwork` 文档的唯一写入权威。UI 与本机 MCP（仅 Streamable HTTP，端点 `http://127.0.0.1:9664/api/mcp`）共用同一套解析、校验与持久化服务。Codex 与 Cursor 可同时连接该端点；写入使用项目级串行锁、revision（内容哈希）前置条件与原子替换。

项目图只声明真正跨 Domain 或来自外部 Environment 的 Interface，并通过 `interfaceId` 和 `definitionDomainId` 连接到唯一的 Domain Interface 定义；调用方可以是其他 Domain，也可以是只有名称的外部 Environment。Environment 图中的 Domain 间关系由这些接口调用生成，项目图展示跨 Environment 或外部调用方的接口关系。同一 Domain 内的请求、API 路由和自调用属于该 Domain 的 Feature，不建成 Interface，也不画成通信关系。缺失定义、错误 Domain、无效调用方和未在图中声明的跨 Domain Interface 都会进入警告列表。源码清单由实际 Domain 目录扫描，不复制进文档；源码正文在 UI 中选择文件后读取。

UI 一次加载所选项目的完整文档快照，源码正文按需读取。Next.js `app/api` 提供本地 API 与 MCP 入口，读取/写入与监听实现位于 `Core/src/ProjectExplorer/`。项目根目录仅保留 `.Superwork`、各 Environment 目录与 Agent Markdown（如 `AGENTS.md`）；启动与 MCP 说明见下文及 `project.json` 的 `startupInstructionsMarkdown`。

## 启动

```bash
npm --prefix Core install
npm --prefix Core run dev
```

- UI：`http://127.0.0.1:9664`
- MCP：`http://127.0.0.1:9664/api/mcp`（仅 localhost；Host/Origin 校验）

桌面入口：`npm --prefix Core run desktop:dev`

## Codex / Cursor 共用 MCP

两侧客户端都使用同一 Streamable HTTP URL（不要配置 stdio 或旧版 HTTP+SSE）：

```json
{
  "mcpServers": {
    "019-superwork": {
      "url": "http://127.0.0.1:9664/api/mcp"
    }
  }
}
```

Cursor 也可直接使用仓库根目录的 `.cursor/mcp.json`。Codex 可在配置中加入：

```toml
[mcp_servers.019-superwork]
url = "http://127.0.0.1:9664/api/mcp"
```

工具：`list_projects`（项目目录）、`read_project_map`（精简结构与 revisions）、`read_entity`（单个实体）、`apply_project_patch`（按稳定 ID 修改字段或 Data/Feature/Interface）。MCP 不接收整份 JSON；Interface 定义与项目图绑定由同一补丁同步，Core 校验后原子提交。
