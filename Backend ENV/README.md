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

Endpoint：`http://127.0.0.1:9765/mcp`。将其作为 HTTP MCP server 添加到 Agent 配置，例如：

```json
{
  "mcpServers": {
    "alpha-workspace": {
      "url": "http://127.0.0.1:9765/mcp"
    }
  }
}
```

MCP 提供 20 个工具，分为四组：

- Environment：`environment_list`、`environment_read`、`environment_create`、`environment_update`、`environment_delete`
- Domain：`domain_list`、`domain_read`、`domain_create`、`domain_update`、`domain_delete`
- Aspect：`aspect_list`、`aspect_read`、`aspect_create`、`aspect_update`、`aspect_delete`
- 源码认领：`source_ownership_list`、`source_ownership_read`、`source_ownership_create`、`source_ownership_update`、`source_ownership_delete`

每个工具通过 `project` 参数指定项目目录名。Environment 与 Domain 工具读写其 Markdown 描述和层级；Aspect 工具读写 Feature Group 及接口 README；源码认领工具管理源码路径与 Aspect 的关联。

删除 Environment、Domain 或 Aspect 会级联删除其文档子项和所属接口 README，但不会删除源码文件，也不会自动更改 `sourceOwnership`。每次写入先校验完整候选项目；如果结构或源码认领校验失败，工具返回错误并保留原 `project.json`。源码认领需通过独立工具调整。

MCP 仅接受本机连接；Host 和存在时的 Origin 必须指向 loopback，以防止网页通过 DNS rebinding 访问本机写接口。项目文件以临时文件和原子 rename 保存，并拒绝项目路径、文档目录或 JSON 文件中的符号链接。
