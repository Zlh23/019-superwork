# HTTP 文档读取

实现 Interface：`serveProjects()`、`serveProject()`


## 项目目录与快照

仅提供 GET /api/projects 与 GET /api/project。HTTP 层不解释文档语义，不维护额外业务状态。

## 错误状态与方法限制

非法项目名返回 400，缺少项目入口返回 404，文档读取失败返回 422；已存在路径上的不支持方法返回 405。
