# Alpha 1.1 架构

每个项目在 `_docs/project.json` 中保存唯一的运行时结构数据，包括 Environment、Domain、Aspect、Feature Group、接口 Markdown 和 `sourceOwnership`。Backend 只读取该 JSON，校验结构及源码归属，并通过 `GET /api/projects` 与 `GET /api/project` 提供只读快照。UI 通过同源代理读取 Backend，不导入 Backend 运行时代码。

开发 spec、OpenAPI 与维护历史作为独立文档保留，不参与项目结构读取。源码文件继续保存在各 Environment 的 `src/` 中；JSON 只保存源码路径到 Aspect 的认领关系。

Backend 只包含 Workspace、ProjectDocuments、FileRules、Gateway；UI 只包含 Layout、Context、Documents。运行时无 Agent、流程编译器、图形投影、Stage/Event 状态、批注协议或 MCP。
