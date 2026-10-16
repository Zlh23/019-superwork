# Alpha 1.1 架构

每个项目在 `_docs/project.json` 中保存唯一的运行时结构数据（schemaVersion 3），包括 Environment、Domain、Aspect、Feature Group、带摘要与详细 Markdown 描述的 Feature、接口 Markdown 和 `sourceOwnership`。Aspect 使用一个 `aspect` 显示名，不再另存文件名 ID 与重复 title；跨数据引用使用 `Environment//Domain//Aspect` 完整 path。Backend 只读取该 JSON，校验结构及源码归属，并通过 `GET /api/projects` 与 `GET /api/project` 提供只读快照；Agent 通过 loopback-only Streamable HTTP MCP 管理文档并可按接口签名搜索实现 Aspect 与其源码。UI 通过同源代理读取 Backend，不导入 Backend 运行时代码。

开发 spec、OpenAPI 与维护历史作为独立文档保留，不参与运行时项目结构读取。Feature 的摘要与详细描述保存在 Feature Group 内的项目 JSON。源码文件继续保存在各 Environment 的 `src/` 中；JSON 只保存源码路径到 Aspect 的认领关系。

Backend 只包含 Workspace、ProjectDocuments、FileRules、Gateway；UI 只包含 Layout、Context、Documents。运行时无内嵌 Agent、流程编译器、图形投影、Stage/Event 状态或批注协议。
