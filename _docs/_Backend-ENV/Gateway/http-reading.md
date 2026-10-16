# HTTP 文档读取

实现 Interface：`serveProjects()`、`serveProject()`

## 让客户端找到项目并读取对应文档

- 客户端通过 `GET /api/projects` 获取项目目录。
- 客户端通过 `GET /api/project` 获取所选项目快照。
- HTTP 层不解释文档语义，也不维护额外业务状态。

## 让客户端按状态码区分请求失败原因

- 非法项目名返回 400。
- 缺少项目或 `_docs/project.json` 返回 404。
- 文档读取失败返回 422。
- 对已存在路径使用不支持的方法时返回 405。
