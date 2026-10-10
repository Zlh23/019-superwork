# 阅读文档投影

实现文件：`Backend ENV/src/Compiler/docs/domainRefs.ts`、`Backend ENV/src/Compiler/docs/extractInterfaceBodies.cjs`、`Backend ENV/src/Compiler/docs/loadWorkspaceDocs.cjs`、`Backend ENV/src/Compiler/docs/overviewSections.ts`、`Backend ENV/src/Compiler/docs/parseDocParts.ts`、`Backend ENV/src/Compiler/docs/parseEnvTypes.cjs`、`Backend ENV/src/Compiler/docs/parseTypeDoc.ts`、`Backend ENV/src/Compiler/docs/stepsToPseudo.cjs`、`Backend ENV/src/Compiler/docs/structureMeta.cjs`、`Backend ENV/src/Compiler/docs/typeRefs.ts`

## 简要描述

`loadWorkspaceDocs.cjs` 从同一 docs 目录产生前端可阅读的 Project、Environment、Domain、Interface、Type、测试与内部设计模型。

## 投影边界

controlled-flow 围栏负责可执行语义，围栏外 Markdown 负责给人阅读。Domain 主文件提供概览和公开 Interface 声明；同目录的其余 Markdown 每个都是一个内部设计页签，并在读面中包含其所实现的 Interface。Environment 投影不套「设计包含接口」的 UI 嵌套。

## 设计索引

设计文档标题取首个一级标题；`实现 Interface：...` 形成公开 Interface 到设计文件的显式映射，`实现文件：...` 形成设计到源码的覆盖关系。Interface 实现文件排在辅助设计文件之前，但文件内容保持普通 Markdown，不被转换成另一套执行 IR。

`实现 Interface` 与 `实现文件` 是编译元数据。DocsPanel 不把原始行混入正文：前者投影为可跳转的 Interface 按钮，后者投影为源码归属信息；其余 Markdown 原样交给阅读表面。

源码归属投影同时读取每个已解析实现文件的实际行数，并输出 `{ path, lineCount }`。同一 owner 的源码必须按 `lineCount` 降序排列；行数相同时按路径稳定排序。行数由 Backend 对磁盘上的真实文件计算，UI 不自行读取源码或估算行数。

## 伪代码

```pseudo
解析 Project 正文与阶段验收
逐 Environment 读取类型与 Domain 主文件
提取 Domain 概览、Interface 正文、伪代码与测试
扫描 Domain 目录的普通 Markdown
提取标题、路径、implementedInterfaces 与 implementationFiles
返回 WorkspaceDocs，不修改 FlowIR
```
