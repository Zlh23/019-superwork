# App Bridge 路由适配

实现 Interface：`serveProjects()`、`serveProject()`、`serveFlowProjection()`、批注 GET/POST route handler

实现文件：`Backend ENV/src/Gateway/projectsRoute.ts`、`Backend ENV/src/Gateway/projectRoute.ts`、`Backend ENV/src/Gateway/annotationRoute.ts`

**HTTP App Bridge 的唯一 wire 契约是 [`_docs/bridge/app-bridge.openapi.yaml`](../../bridge/app-bridge.openapi.yaml)。** 本页保留 Gateway 与 Workspace / DesignReview 的职责和调用关系，不另行定义响应字段、状态码或兼容规则。

Gateway 是 Backend 的 HTTP 入口和路由注册边界。项目路由在 Gateway 校验适配后委托 Workspace；批注 HTTP adapter 位于 Gateway 并委托 Workspace，DesignReview 只提供批注/方案纯规则校验。旧的 DesignReview annotation route 已移除。

## 路由地图

| HTTP 路由 | 当前处理器 | 成功数据 |
| --- | --- | --- |
| `GET /api/projects` | `projectsRoute.ts` | ProjectCatalog |
| `GET /api/project?name=...` | `projectRoute.ts` | ProjectSnapshot |
| `POST /api/project` | `projectRoute.ts` | Control Flow 的 FlowProjection，或 StageMapProjection |
| `GET /api/project/updates` | `projectUpdatesRoute.ts` | SSE `project-update`，`{{ProjectUpdate}}`；UI 收到后重新请求快照 |
| `GET /api/annotations?project=...` | `Gateway/annotationRoute.ts`（委托 Workspace） | `{{AnnotationView}}`（sourceRevision + source-owned annotations） |
| `POST /api/annotations` | `Gateway/annotationRoute.ts`（委托 Workspace） | 请求 `{{AnnotationChoiceRequest}}`，响应更新后的 `{{AnnotationView}}`；solutionId=null 清除 Human 选择 |

Gateway `server.ts` 注册所有路由；批注读取与方案选择由 Workspace 编排，DesignReview 提供纯规则校验。清空批注使用 MCP 的 `clear_workspace_annotations`，HTTP App Bridge 不暴露无调用方的删除路由。MCP 属于 Agent ↔ Backend 协议，不属于 OpenAPI 中的 UI ↔ Backend App Bridge。

## 源码批注目标契约

`GET /api/annotations` 由 Gateway 适配并委托 Workspace 的 `readAnnotationView()`，返回源文件生成的 `AnnotationView`（非空 sourceRevision 与有序 SourceAnnotation 列表）。每条批注拥有 source 持有的 annotationKey、必含 document target（sourceFile/anchorRange 字节范围），可选 flow target 仅含当前编译快照的临时 elementRef。`POST /api/annotations` 接受 project、sourceRevision、annotationKey 与 solutionId（null 清除 Human 选择），由 Workspace 编排 DesignReview 规则校验、ProjectDocuments 候选构造/提交，原子写回 YAML record 并返回更新视图与新的 sourceRevision。

错误映射（已在 OpenAPI `Alpha 1.0.002` 中定义）：GET — 缺失/无效项目参数 400、项目或 __Project.md 缺失 404、源码批注记录无效 422、读取/组装 I/O 或意外异常 500。POST — 请求格式错误 400、项目不存在 404、sourceRevision 过期 409、批注/方案规则无效或候选校验失败 422、文件读取/写入失败或意外异常 500。沿用现有 Error envelope；Workspace 只返回领域结果（WorkspaceOutcome），不负责 HTTP 状态码映射。UI 收到 409 刷新当前批注视图，收到 422 展示后端诊断。

此 breaking wire 契约升级已纳入 `Alpha 1.0.002`；StageMap `inputKinds` 字段也同步纳入同一版本。其他 App Bridge 路由和事件行为继续冻结，`Alpha 1.0.001` 语义不被静默重解释。旧 DesignReview annotationRoute 的进程内 AnnotationSet 读写语义已被移除，不再保留为目标。

### StageMap ControlPortOrder 语义身份增量（Alpha 1.0.002）

`controlPortOrderByIdentity` 是 Alpha 1.0.002 新增的并列 StageMap DTO 字段：输入项为 `{domain, interface}`，输出项为 `{domain, interface, condition}`；旧 `controlPortOrder` 保留原标签形态。请求中两者至多一个非空。旧字段只允许精确标签/条件匹配，不做缩写或模糊解析。语义输入由 Compiler topology `stageInContracts` 唯一映射到 canonical eventLabel；语义输出与 topology 的 Domain/Interface/condition 精确匹配。身份顺序只提示现有端口的阅读顺序，不创建或删除拓扑。U-10/U-14 完成生产接线前，当前旧 producer 继续使用旧字段；U-14 升级后使用新字段。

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

GET /api/annotations
  $ 校验 project 参数 : Gateway/annotationRoute.ts
  Workspace.readAnnotationView(project) → {{AnnotationView}} : Gateway/annotationRoute.ts
  App.out Alpha 1.0.002 AnnotationView : Gateway/annotationRoute.ts

POST /api/annotations
  $ 校验请求字段与 sourceRevision : Gateway/annotationRoute.ts
  Workspace.selectAnnotationSolution(request) → {{AnnotationView}} : Gateway/annotationRoute.ts
  App.out updated AnnotationView : Gateway/annotationRoute.ts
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

## G-02 实施与验收记录

G-02 将 source-owned annotations 和 StageMap `topology.inputKinds` 纳入 breaking `Alpha 1.0.002` OpenAPI 契约。Gateway 新增 `Backend ENV/src/Gateway/annotationRoute.ts`，读写均委托 Workspace；迁移并删除旧 `Backend ENV/src/DesignReview/annotationRoute.ts`。`Gateway/server.ts` 的 route import 是主 Agent项目集成，server transport/lifecycle 仍归 G-05。UI `appBridge.ts` 与 `Compiler/flow/types.ts` 的长期 source owner 仍为 U-03；本卡仅实现已授权的 1.0.002 DTO 增量。

主 Agent定向验收：Gateway adapter tests 18/18，Backend typecheck 通过，UI App Bridge contract tests 2/2、UI typecheck 通过，C-04 StageMap producer tests 4/4，`git diff --check` 通过。Backend App Bridge contract 已运行但未全通过：注解路由断言执行通过，后续 Control Flow POST 因当前文档校验诊断得到 422、既有断言预期 200；因此后续 StageMap HTTP payload 断言未执行。文档验证仍 `ok=false`，Backend 最新全量基线仍为 314 项中 300 通过、14 失败；G-02 未重跑全量，不报告 Backend contract、全量或文档验证通过。

### G-02 StageMap wire-contract increment

保持 legacy `controlPortOrder`（inputs 为 string[]，outputs 为 {eventLabel,condition}[]），新增 sibling `controlPortOrderByIdentity`（inputs 为 {domain,interface}[]，outputs 为 {domain,interface,condition}[]）。两个字段至多一个非空，避免破坏 U-14 producer / U-11 geometry 边界。请求中同时非空返回 400；Backend Workspace `projectRequest.ts` 在 loadProject() 之前严格校验并 echo。`stageInContracts` 加入 OpenAPI schema 与 UI shared topology type，由 C-04 topology producer 提供。版本保持 Alpha 1.0.002。

- [x] Backend focused schema and direct `projectRequest` validation tests 3/3 pass: mutual exclusion/optional omission, response-field requirement, and rejection before `loadProject()`.
- [x] UI App Bridge contract tests with legacy and semantic port-order fixtures pass 2/2.
- [x] Backend/UI `npm run typecheck` pass; `git diff --check` passes.
- [x] Main-Agent diff review keeps the existing U-11 geometry implementation/tests outside G-02 acceptance and its commit.

本增量未通过 live Backend App Bridge integration 验证：该测试在更早的 Control Flow POST 因已有文档诊断返回 422，后续 StageMap HTTP echo 场景未执行。Backend 全量和文档 validator 未重跑；不报告它们通过。

## 本轮两项能力的实际实现

已实现 pending 源码认领与动态文件计划的读取/校验/呈现，不执行项目整体重构，也不实际移动/删除已登记脚本。sourceClaims 保留 path、existing/pending、file/pattern 和真实行数或 null；sourceChanges 保留动作、执行状态、源/目标与原因，解析错误仍可读。界面按 pending 使用虚线，动作与状态分别展示。

缺文件诊断仍在 errors，Validate 仍如实失败；只有后端按已登记 pending 认领精确匹配的 pendingSourceErrors 不阻断文档规划期间的 Control Flow/StageMap 查看，其余错误继续阻断。实际文件/归属冲突仍是错误；没有创建占位文件来消除诊断。
