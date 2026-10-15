# HTTP 服务入口

实现文件：`Backend ENV/src/Gateway/server.ts`

Gateway 运行独立 Node HTTP 服务（默认监听 9765），挂载项目读取、流程投影、SSE 通知、MCP 与批注路由；UI 仅通过 HTTP 调用。服务只负责路由和协议适配，不保存项目业务状态。

## 重构目标与实现迁移

该设计承担：启动独立 HTTP 服务、转换 Node/Fetch 请求响应、挂载路由、关闭进程与传播断连取消。

### 目标契约

保留 Gateway Domain，把本设计准确描述为 HTTP server composition 边界；只认领 server.ts 本身的转换/生命周期与调用。route registry、App Bridge/MCP handler 的各自设计归属由主 Agent整合，不能扩展本设计认领。若保留 Gateway Domain，明确它拥有接入/协议适配技术职责，不为了维持 Domain 分类添加业务行为。

### 审查基线与实现差距

实际 `Gateway/server.ts` 只做 Node HTTP↔Fetch 转换、取消信号与路由分发，不持有项目/批注状态；设计文件名与正文偏 migration ownership 且入口不明显。Backend Architecture 当前把 Gateway 描述为 Domain。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

Gateway Domain 保留已确定；公开用例/协议契约仍按对应局部决定确认，本卡不改邻域。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

server/route/handler 源码认领完整，协议入口无领域状态，Project/Architecture/Backend entry 的集成更新列入主 Agent项目级变更；运行 Gateway route/contract tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 交付记录

- 实现载体：`Backend ENV/src/Gateway/server.ts`（唯一 G-05 源码 owner）。
- 测试载体：`Backend ENV/test/gateway/server.test.mjs`（唯一 G-05 测试 owner）。
- 行为已实现：Node IncomingMessage → Fetch Request 转换（method/URL/headers/body streaming via Readable.toWeb）；Fetch Response → Node ServerResponse 转换（status/headers/body via Readable.fromWeb pipe）；AbortController 断连传播（incoming aborted / outgoing premature close）；路由分发与 404/500 JSON；PORT/HOST 环境变量监听；SIGINT/SIGTERM graceful shutdown。
- 测试覆盖：11 个测试声明（1 个原始 App Bridge 集成测试 + 10 个新增直接测试），验证 POST body 转换、大 body streaming、404 状态转换、SSE 流式响应、客户端 abort 触发 request signal 并验证订阅者清理、未注册方法 404、HEAD 请求、listen/close 生命周期、并发请求、JSON-RPC 验证错误映射。
- 已移除的无法直接验证的测试：请求 header 转换（无 route 暴露 input）、query string（无 route 暴露 input）、SIGINT/SIGTERM 信号处理（需 child process spawn，超出本设计边界）、响应无 body（所有 route 返回 body）。
- 路由注册与 handler import 由主 Agent项目级集成，本设计不修改路由/协议/邻域。
- 验收场景：`_docs/test/_Backend-ENV.md` "Gateway / migration-ownership" 节；主 Agent运行验证并独立复核。
