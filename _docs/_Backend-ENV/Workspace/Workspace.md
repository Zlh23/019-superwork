# Domain Workspace

## 简介

Workspace 是 Backend 的项目用例编排边界。它组合 ProjectDocuments、FileRules 与 Compiler，向 Gateway 提供项目列表、项目快照、流程查看和校验结果。批注业务由 Gateway 直接委托 DesignReview；Workspace 不实现文档解析、流程语义或协议。

## 维护状态

1. 项目请求与校验请求只在单次调用内保留中间结果，不维护跨请求业务状态。

## 边界

ProjectDocuments、FileRules、Compiler 与 DesignReview 不互相调用；跨 Domain 的组合由 Workspace 单向完成。Domain 名称在同一 Project 的全部 Environment 中全局唯一。

## 实现契约

项目读取、流程查看与完整校验的调用顺序见[项目用例编排](./project-workflows.md)。Compiler 的编译、校验和投影入口以该设计中列出的调用为准。
