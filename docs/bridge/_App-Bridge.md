# App Bridge

Backend 与浏览器 UI 的应用边界。实现可以是 Server Component props 或 `/api/*` JSON，
但文档统一以 Type 描述，不把传输方式伪装成业务 Domain。

| Type | 方向 | 含义 |
| --- | --- | --- |
| ProjectCatalog | Backend → UI | 可选择项目与列表诊断 |
| FlowProjectionRequest | UI → Backend | 项目名与 Stage/Event/折叠/Interface 阅读选择；不接收客户端流程或步骤 |
| FlowProjection | Backend → UI | 已编译 FlowViewModel 与 executionTree |
| ProjectRequest | UI → Backend | 用户选择的项目名 |
| ProjectSnapshot | Backend → UI | source、FlowIR、文档面板与 diagnostics；Validate 通过时 Backend 经 SSE 发布项目名通知，UI 再请求最新快照 |
| PresentPoll | UI → Backend | 读取当前 PresentView |
| PresentView | Backend → UI | 当前问题、进度、回答与状态 |
| PresentAnswer | UI → Backend | 当前题目的选项或自定义文本 |
| AnnotationPoll | UI → Backend | 按项目读取当前完整批注集合；轮询不改变集合 |
| AnnotationView | Backend → UI | `{set: AnnotationSet \| null}`；只传批注事实与语义目标，不传可见性、隐藏、坐标或路径 |
| AnnotationSelection | UI → Backend | project、setId、annotationId、solutionId；同一 solutionId 再次提交表示取消当前选择 |

AnnotationPoll 是只读投影；AnnotationSelection 写回 Debug 方案选择。标签导航、拖动偏移与瞬时布局不回写 Backend，产品没有右键隐藏。新评审只能由 MCP Bridge 原子提交新的 AnnotationSet。

```controlled-flow
declare bridge App

  out plain({{AppPayload}})
  in plain({{AppPayload}})
```
