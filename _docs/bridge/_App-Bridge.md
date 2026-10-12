# App Bridge

Backend 与 UI 的独立进程边界。产品请求使用 HTTP/JSON 与 SSE；浏览器通过 UI 的同源 `/api/*` 代理访问 Backend。UI 不导入 Backend 源码，双方不共享 npm 安装目录或第三方依赖。

| Type | 方向 | 含义 |
| --- | --- | --- |
| ProjectCatalog | Backend → UI | 可选择项目与列表诊断 |
| FlowProjectionRequest | UI → Backend | 项目名与 Stage/Event/折叠/Interface 阅读选择；不接收客户端流程或步骤 |
| FlowProjection | Backend → UI | Control Flow 成功响应 `{viewModel: FlowViewModel}` |
| StageMapProjection | Backend → UI | StageMap 成功响应的页面拓扑、父页拓扑、页签与端口阅读序 |
| ProjectUpdate | Backend → UI | SSE `/api/project/updates` 事件 `project-update` 的 JSON 数据 `{project}`；只通知项目名，UI 随后重新请求 ProjectSnapshot |
| ProjectRequest | UI → Backend | 用户选择的项目名 |
| ProjectSnapshot | Backend → UI | source、FlowIR、文档面板与 diagnostics；Validate 通过时 Backend 经 SSE 发布项目名通知，UI 再请求最新快照 |
| AnnotationPoll | UI → Backend | 按项目读取当前完整批注集合；轮询不改变集合 |
| AnnotationView | Backend → UI | `{set: AnnotationSet \| null}`；只传批注事实与语义目标，不传可见性、隐藏、坐标或路径 |
| AnnotationChoiceRequest | UI → Backend | project、setId、annotationId、solutionId；同一 solutionId 再次提交表示取消当前选择 |
| AnnotationDeleteRequest / AnnotationDeleteReceipt | UI → Backend | DELETE 当前项目批注集合；该端点目前由 Backend 暴露，UI 代理存在但当前 UI 没有调用方 |

AnnotationPoll 是只读投影；AnnotationChoiceRequest 写回 Debug 方案选择。标签导航、拖动偏移与瞬时布局不回写 Backend，产品没有右键隐藏。新评审只能由 MCP Bridge 原子提交新的 AnnotationSetRequest。ProjectUpdate 不是快照推送：SSE 只发送项目名，UI 收到后重新读取项目。

UI 按消费 Domain 维护响应类型镜像：流程模型位于 `UI ENV/src/shared/bridge/Compiler/flow/`，项目与 Focus 类型位于 Context，批注呈现类型位于 Review；文档展示解析辅助代码位于 `UI ENV/src/shared/bridge/ProjectDocuments/`。这些文件表达 UI 对本 Bridge 响应的消费契约，不导入 Backend 源码。字段变更必须同步更新本契约、对应 UI 类型和跨进程回归测试。

```controlled-flow
declare bridge App

  out plain({{AppPayload}})
  in plain({{AppPayload}})
```
