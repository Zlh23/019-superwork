# Superwork 文档访问规则

不要直接手改或绕过校验去写 `.Superwork/**/*.json`。先启动 Core（`npm --prefix Core run dev`），再通过本机 MCP Streamable HTTP 端点 `http://127.0.0.1:9664/api/mcp` 读取或更新项目文档；以 MCP 实时工具 Schema 为准，不在此文件维护重复的工具清单。

先读必要的项目索引和目标实体，再按稳定 ID 提交局部补丁，不要提交整份 JSON。地图可按 Environment/Domain 收窄；默认不含全局关系图。补丁响应已包含诊断，只有需要核实关系或索引时才重读地图。Core 会串行校验并原子提交，且同步 Interface 图绑定。不要传任意路径或源码内容。MCP 不可用时停止文档写入并报告阻塞。

JSON 没有注释语法，因此本自动加载说明文件是放置该规则的合适位置。
