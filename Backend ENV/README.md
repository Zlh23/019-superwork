# Backend ENV

Backend Environment 的源码根目录。

运行时实现位于 `src/`，自动化测试位于 `test/`。Domain 为 Catalog、Compiler、PresentStore、AnnotationStore、McpServer；Next API 薄入口位于 UI ENV，业务处理器位于本 Environment。

设计入口：[`../docs/_Backend-ENV/_Backend-ENV.md`](../docs/_Backend-ENV/_Backend-ENV.md)。源码归属与目标依赖边界见 [`../docs/__Source-Layout.md`](../docs/__Source-Layout.md)；当前浏览器投影兼容链尚未隔离，见 STRUCT-06。当前证据与问题只维护在 docs 的 Progress / Problem-Audit。
