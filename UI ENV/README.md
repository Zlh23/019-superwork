# UI ENV

UI Environment 的源码根目录。

运行时实现位于 `src/`，自动化测试位于 `test/`。Domain 为 Layout、Diagram、Floating、Annotation；`src/app/` 只作 Next 页面/API 装配，业务机制归对应 Domain。

设计入口：[`../docs/_UI-ENV/_UI-ENV.md`](../docs/_UI-ENV/_UI-ENV.md)。源码归属与目标依赖边界见 [`../docs/__Source-Layout.md`](../docs/__Source-Layout.md)；当前浏览器投影仍引用 Backend 的纯工具和渲染兼容入口，见 STRUCT-06。当前证据与问题只维护在 docs 的 Progress / Problem-Audit。
