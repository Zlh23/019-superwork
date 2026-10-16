# Backend ENV

独立 Node HTTP 服务，读取项目 JSON、检查源码认领，并提供 App Bridge 与 MCP 接入。

## 运行

```bash
cd "Backend ENV"
npm install
npm run dev
```

默认地址为 `http://127.0.0.1:9765`。可通过 `HOST` 和 `PORT` 配置服务监听地址和端口；MCP 写操作只接受本机连接。

## App Bridge HTTP API

- `GET /api/projects` 返回可读取的项目目录。
- `GET /api/project?name=<project>` 返回指定项目的文档快照和诊断。

这两个入口保持只读。

## MCP Streamable HTTP

Endpoint：`http://127.0.0.1:9765/mcp`。Cursor 使用用户级 `~/.cursor/mcp.json` 配置；仓库中的 `.mcp.json` 用于 Claude Code。使用 Agent 前，先确保 Backend 服务已启动，然后确认 `alpha-workspace` 已连接。

其他 Agent 可按对应客户端的 MCP 配置格式添加，例如：

```json
{
  "mcpServers": {
    "alpha-workspace": {
      "type": "http",
      "url": "http://127.0.0.1:9765/mcp"
    }
  }
}
```

MCP 提供 4 个工具，每个工具对应一个数据颗粒度，并通过 JSON 的 `action` 参数选择操作。`aspect` 额外支持 `search`，按精确接口签名查找实现它的 Aspect。

| 工具 | 操作参数 |
| --- | --- |
| `environment` | 必需 `project`、`action`；`read/create/update/delete` 另需 `path`（Environment 名称）；`update` 需 `introMarkdown`；`configure` 需 `versionLabel`，设置项目工具栏显示的版本标签 |
| `domain` | 必需 `project`、`action`、`path`；`list` 的 path 是 Environment，其他操作是 `Environment//Domain`；`update` 需 `introMarkdown` |
| `aspect` | 必需 `project`、`action`、`path`；`list` 的 path 是 `Environment//Domain`，读写用 `Environment//Domain//Aspect`；`search` 需 `implementedInterface`；`create/update` 可传 `featureGroups`、`interfaces` |
| `source_ownership` | 必需 `project`、`action`；`read/create/update/delete` 另需源码文件 `path`；`create/update` 需 Aspect path 数组 `aspects`；`delete` 需单个 Aspect path `aspect` |

例如：

```json
{"project":"010-my-ai-workspace","action":"list"}
{"project":"010-my-ai-workspace","action":"read","path":"Backend ENV"}
{"project":"010-my-ai-workspace","action":"update","path":"Backend ENV","introMarkdown":"更新后的描述"}
{"project":"010-my-ai-workspace","action":"configure","versionLabel":"Alpha 1.1"}
{"project":"010-my-ai-workspace","action":"read","path":"Backend ENV//Gateway//HTTP 文档读取"}
{"project":"010-my-ai-workspace","action":"search","implementedInterface":"serveMcp()"}
```

所有业务工具都要求调用方显式传入 `project` 项目目录名；MCP 不提供项目发现工具。Environment 的 `configure` action 可配置当前项目 JSON 顶层的 `versionLabel`，此标签仅属于所选项目并显示在工作台工具栏最右侧；它与 MCP/App Bridge 协议 `version` 无关。Environment、Domain、Aspect 使用单个 `path` 参数表达层级，分隔符为 `//`。Aspect 在 JSON 中只用 `aspect` 作为前端显示名，不再存储 Markdown 文件名 ID 和重复的 title。`sourceOwnership` 的值为完整 Aspect path，例如 `Backend ENV//Gateway//HTTP 文档读取`。接口搜索返回接口 Markdown、实现它的 Aspect 内容和认领源码路径。

**Agent 对项目数据的所有读取和写入都必须通过上述 MCP 工具完成。** 不要直接编辑、脚本改写或格式化 `_docs/project.json`。改动后通过相应工具的 `read` / `list` action 回读并检查验证结果。若 MCP 服务或操作缺失，停止项目数据写入并报告阻塞，不要退回直接编辑 JSON。源码、测试、spec、OpenAPI 和隔离的测试 fixture 不属于项目数据，可按通常开发方式修改。

删除 Environment、Domain 或 Aspect 会级联删除其文档子项和所属接口 README，但不会删除源码文件，也不会自动更改 `sourceOwnership`。每次写入先校验完整候选项目；如果结构或源码认领校验失败，工具返回错误并保留原 `project.json`。源码认领需通过独立工具调整。项目 JSON 新结构使用 `schemaVersion: 3`。

MCP 仅接受本机连接；Host 和存在时的 Origin 必须指向 loopback，以防止网页通过 DNS rebinding 访问本机写接口。项目文件以临时文件和原子 rename 保存，并拒绝项目路径、文档目录或 JSON 文件中的符号链接。
