# Domain ProjectDocuments

## 简介

读取项目文档并形成文档模型，解析正文、类型、引用与文件事实。它不调用 Compiler 或 FileRules；Workspace 负责把文档模型交给各消费方并组装阅读响应。

## 维护状态

1. 请求内文档模型，不维护跨请求业务状态。

## 边界

源码由内部设计认领。读取结果交给 Workspace 编排；ProjectDocuments 不调用 Compiler 或 FileRules。

## 实现契约

- [文档源装配](./source-assembly.md)
- [文档阅读模型投影](./document-projection.md)
