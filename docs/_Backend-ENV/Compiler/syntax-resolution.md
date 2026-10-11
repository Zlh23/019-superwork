# 流程解析与引用解析

实现文件：`Backend ENV/src/Compiler/flow/internal/parse.cjs`、`Backend ENV/src/Compiler/flow/internal/resolve.cjs`、`Backend ENV/src/Compiler/flow/internal/shared.cjs`

读取声明与步骤，解析调用、事件与 Bridge 引用；不绘图、不补造缺失业务。

事件目录分组在 IR 中声明 displayFrame=false；普通可视分支分组声明 displayFrame=true。此属性由分组声明来源决定，不由客户端根据 ID 前缀推断。
