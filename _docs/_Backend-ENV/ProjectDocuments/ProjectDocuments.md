# Domain ProjectDocuments

## 简介

读取项目文档并形成文档模型，解析正文、类型、引用与文件事实。它不调用 Compiler 或 FileRules；Workspace 负责把文档模型交给各消费方并组装阅读响应。

## 维护状态

1. 请求内文档模型，不维护跨请求业务状态。

## 边界

源码由内部设计认领。现有公开 Compiler 入口保留为组合入口，不制造新的 Stage 调用。
