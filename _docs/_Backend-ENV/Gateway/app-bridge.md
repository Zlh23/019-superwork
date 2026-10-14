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

## 源码批注目标契约

上表准确记录当前路由 owner 与当前实现；目标路由由 Gateway 适配并委托 Workspace。`GET /api/annotations` 返回源文件生成的 `AnnotationView`（非空 sourceRevision 与有序 SourceAnnotation 列表）；`POST /api/annotations` 接受 project、sourceRevision、annotationKey 与 solutionId（null 清除 Human 选择），由 Workspace 校验并原子写回 YAML record。MCP submit/clear/read-selection 不再用于批注事实。旧实现的 AnnotationSet 读写语义不能被保留为目标。

以上字段与状态映射纳入唯一 OpenAPI 规范。用户已授权主 Agent 将 breaking source-annotation wire 契约升级为 `Alpha 1.0.002`；G-02 必须同步更新 OpenAPI、Backend route、UI DTO 与 contract tests。主 Agent另决定把 C-04 的 StageMap `inputKinds` 字段纳入同一版本。其他 App Bridge 路由和事件行为继续冻结，已发布的 `Alpha 1.0.001` 语义不被静默重解释。

主 Agent已确认批注方案选择写回的错误映射：请求格式错误 400、项目不存在 404、`sourceRevision` 过期 409、批注/方案规则无效 422、文件写入失败 500。沿用现有 Error envelope；UI 收到 409 刷新当前批注视图，收到 422 展示后端诊断。G-02 将此映射落实到 OpenAPI、Backend route、UI DTO 和 contract tests；Workspace 仍返回领域结果，不负责 HTTP 状态码。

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

## 重构目标与实现迁移

该设计承担：将 Workspace/DesignReview 的公开数据映射到 App Bridge HTTP/JSON/SSE 路由与 OpenAPI wire 契约。

### 目标契约

在不推翻现有 HTTP/SSE 生命周期的前提下，把 [flow-projection](../Compiler/flow-projection.md) 的 topology 语义映射进唯一 OpenAPI/DTO 契约；定义 UI request→snapshot/projection 的一致类型；区分 SSE invalidation event 和 ProjectSnapshot。修正 Annotation request 命名仅当核对后确属同一概念漂移。

### 审查基线与实现差距

App Bridge 设计总体与生产 route 和 OpenAPI 契约相符；SSE 只发项目名，UI 随后重新请求快照。StageMap producer 当前缺 `scope/in` root kind；App Bridge/UI DTO 也没有该字段。Annotation request 存在模型命名疑点。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[flow-projection](../Compiler/flow-projection.md) 完成后再动 wire shape；重大兼容变化先由主 Agent确认策略。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

OpenAPI、Backend serialization、UI wire DTO、SSE 消费/重取流程一致；contract tests 覆盖真实 scope/in production payload 和错误状态；运行 Backend contract tests/typecheck，UI Bridge tests/typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## pending 认领数据的适配目标

保留文档声明的计划文件与真实解析统计的区别，支持 UI 将未存在认领显示为 pending；不能只序列化 resolved stats 后丢失计划路径。若新增存在状态/进度字段，须在此设计同步 OpenAPI、Backend serialization 和 UI wire DTO，不在本轮声称这些字段已实现。现阶段缺文件诊断仍随现有项目结果返回。

## 文件计划动作的协议投影目标

文档阅读响应需要同时携带文件事实与结构化变更意图，供 UI 显示 create/modify/deprecate/delete/move 和 pending/in-progress/completed 等状态。字段/schema 和兼容在本设计的后续实施中同步 OpenAPI、Backend serialization、UI DTO；当前没有增加 wire 字段，不把文档约定误报为已支持的 API。

## 本轮两项能力的实际实现

已实现 pending 源码认领与动态文件计划的读取/校验/呈现，不执行项目整体重构，也不实际移动/删除已登记脚本。sourceClaims 保留 path、existing/pending、file/pattern 和真实行数或 null；sourceChanges 保留动作、执行状态、源/目标与原因，解析错误仍可读。界面按 pending 使用虚线，动作与状态分别展示。

缺文件诊断仍在 errors，Validate 仍如实失败；只有后端按已登记 pending 认领精确匹配的 pendingSourceErrors 不阻断文档规划期间的 Control Flow/StageMap 查看，其余错误继续阻断。实际文件/归属冲突仍是错误；没有创建占位文件来消除诊断。
