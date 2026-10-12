# App Bridge 路由适配

实现 Interface：`serveProjects()`、`serveProject()`、`serveFlowProjection()`

实现文件：`Backend ENV/src/Gateway/projectsRoute.ts`、`Backend ENV/src/Gateway/projectRoute.ts`

Gateway 是 HTTP 与 Bridge 的唯一适配层。它验证协议输入，将项目用例委托给 Workspace，再把返回的逻辑数据映射成 App Bridge 响应；不自行扫描目录、解析文档或推断流程。

## 伪代码

```pseudo
serveProjects()
  Workspace.listProjects() → {{ProjectCatalog}} : projectsRoute.ts
  App.out ProjectCatalog : projectsRoute.ts

serveProject()
  $ 校验 ProjectRequest 的 name 字段 : projectRoute.ts
  Workspace.loadProject() → {{ProjectSnapshot}} : projectRoute.ts
  App.out ProjectSnapshot : projectRoute.ts

serveFlowProjection()
  $ 校验阅读选择并拒绝客户端携带的权威 IR 或步骤 : projectRoute.ts
  Workspace.projectFlow() → {{FlowProjection}} : projectRoute.ts
  App.out FlowProjection : projectRoute.ts
```
