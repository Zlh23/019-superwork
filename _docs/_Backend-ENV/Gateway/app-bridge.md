# App Bridge 路由适配

实现 Interface：`serveProjects()`、`serveProject()`、`serveFlowProjection()`

实现文件：`Backend ENV/src/Gateway/projectsRoute.ts`、`Backend ENV/src/Gateway/projectRoute.ts`

**HTTP App Bridge 的唯一 wire 契约是 [`_docs/bridge/app-bridge.openapi.yaml`](../../bridge/app-bridge.openapi.yaml)。** 本页保留 Gateway 与 Workspace / DesignReview 的职责和调用关系，不另行定义响应字段、状态码或兼容规则。

Gateway 是 Backend 的 HTTP 入口和路由注册边界。项目路由在 Gateway 校验适配后委托 Workspace；当前批注路由处理器由 DesignReview 导出并由 Gateway 注册，边界现状见路由表，不在此处伪称所有 HTTP 适配代码都归 Gateway。

## 路由地图

| HTTP 路由 | 当前处理器 | 成功数据 |
| --- | --- | --- |
| `GET /api/projects` | `projectsRoute.ts` | ProjectCatalog |
| `GET /api/project?name=...` | `projectRoute.ts` | ProjectSnapshot |
| `POST /api/project` | `projectRoute.ts` | Control Flow 的 FlowProjection，或 StageMapProjection |
| `GET /api/project/updates` | `projectUpdatesRoute.ts` | SSE `project-update`，`{{ProjectUpdate}}`；UI 收到后重新请求快照 |
| `GET /api/annotations?project=...` | `DesignReview/annotationRoute.ts` | `{{AnnotationView}}` |
| `POST /api/annotations` | `DesignReview/annotationRoute.ts` | 请求 `{{AnnotationChoiceRequest}}`，响应 `{{AnnotationView}}`；选择方案或再次提交以取消 |

Gateway `server.ts` 注册所有路由；批注读取与方案选择由 DesignReview 提供。清空批注使用 MCP 的 `clear_workspace_annotations`，HTTP App Bridge 不暴露无调用方的删除路由。MCP 属于 Agent ↔ Backend 协议，不属于 OpenAPI 中的 UI ↔ Backend App Bridge。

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
