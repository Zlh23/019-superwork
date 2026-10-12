# Backend ENV

独立 Node HTTP 服务。运行时源码位于 `src/`，自动化测试位于 `test/`，依赖只安装在本 Environment。
服务入口为 `src/Gateway/server.ts`；它挂载 Workspace、ProjectDocuments、FileRules、Compiler、DesignReview 与 Gateway 提供的处理器。

设计入口：[`_Backend-ENV`](../_docs/_Backend-ENV/_Backend-ENV.md)。全仓文件与 Controlled Flow 规则统一由
[`FileRules`](../_docs/_Backend-ENV/FileRules/FileRules.md) 定义。当前状态与问题分别见
[`Progress`](../_docs/__Progress.md) 和 [`Problem Audit`](../_docs/__Problem-Audit.md)。
