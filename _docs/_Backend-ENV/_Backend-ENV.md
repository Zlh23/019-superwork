# Backend ENV

### 基础与依赖

独立 Node HTTP 服务，负责文档模型与源码归属。

### 外部沟通

通过 App Bridge 的项目目录与项目快照接口通信。

### Domain 职责

- [Workspace](./Workspace/Workspace.md)：项目读取与目录。
- [ProjectDocuments](./ProjectDocuments/ProjectDocuments.md)：六项基础结构的文档读取。
- [FileRules](./FileRules/FileRules.md)：结构与源码归属检查。
- [Gateway](./Gateway/Gateway.md)：只读 HTTP 接入。
