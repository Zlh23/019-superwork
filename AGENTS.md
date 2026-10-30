# Superwork 文档访问规则

不要直接手改或绕过校验去写 `.Superwork/**/*.json`。先启动 Core（`npm --prefix Core run dev`），再通过本机 MCP Streamable HTTP 端点 `http://127.0.0.1:9664/api/mcp` 使用工具读取或更新项目文档。

可用工具：`list_projects`、`read_project_map`、`read_entity`、`apply_project_patch`。先读索引和目标实体，再携带对应 `expectedRevisions` 按稳定 ID 提交字段或实体补丁；Interface 定义与项目图绑定由 Core 同步。不要传整份 JSON、任意文件路径或源码内容。MCP 不可用时停止文档写入并报告阻塞，不要改源码路径冒充文档更新。

JSON 没有注释语法，因此本自动加载说明文件是放置该规则的合适位置。
