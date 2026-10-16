# Alpha 1.1 架构

Backend ENV 独立运行 Node HTTP 服务，通过 GET /api/projects 和 GET /api/project 提供只读文档数据。UI ENV 独立运行 Next.js，通过同源代理访问 Backend，不导入 Backend 运行时源码。

Backend 只包含 Workspace、ProjectDocuments、FileRules、Gateway；UI 只包含 Layout、Context、Documents。运行时无 Agent、流程编译器、图形投影、Stage/Event 状态、批注协议或 MCP。

文档读取器可从旧 controlled-flow 文档中提取 Environment、Domain 与接口声明，仅读取声明与文字，不装配、校验或执行流程语义；Alpha 1.1 自身文档使用 Markdown 链接与 interfaces 签名列表。
