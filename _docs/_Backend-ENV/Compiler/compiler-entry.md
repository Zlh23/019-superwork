# 编译器兼容出口

实现文件：`Backend ENV/src/Compiler/flow.cjs`

flow.cjs 将 CommonJS 与全局 Flow 兼容入口转交 Compiler 的内部模块索引，不实现解析、校验或流程投影。

## 归属边界

公开导出与框架位置不构成新的公开 Interface。内部算法的设计与源码认领保持独立，Domain 主文件仅链接内部设计。
