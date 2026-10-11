# App Bridge

Backend 与 UI 的独立进程边界。产品请求使用 HTTP/JSON 与 SSE；浏览器通过 UI 的同源 `/api/*` 代理访问 Backend。UI 不导入 Backend 源码，双方不共享 npm 安装目录或第三方依赖。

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

UI 自己维护 wire DTO 与文档展示辅助代码，位于 `UI ENV/src/shared/bridge/`；这些文件表达 UI 对本 Bridge 响应的消费契约，不作为 Backend 源码导入。接口字段变更必须同步更新本契约、UI DTO 与跨进程回归测试。

```controlled-flow
declare bridge App

  out plain({{AppPayload}})
  in plain({{AppPayload}})
```
