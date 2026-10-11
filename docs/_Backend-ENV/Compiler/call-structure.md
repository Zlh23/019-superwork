# 调用结构展开

实现文件：`Backend ENV/src/Compiler/flow/internal/callStructure.cjs`

展开调用实例和 await 续体，保留调用作用域与步骤来源；递归边界由原声明决定。
