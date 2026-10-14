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

### 重构目标结构与职责

区分装配与阅读投影；facts 不泄露到 UI；声明 canonical source identity 和标题投影来源；只在实际职责不清处调整模块。

### 内部设计归属

[source-assembly](source-assembly.md)、[document-projection](document-projection.md)。

### 当前实现与迁移

Backend ENV/src/ProjectDocuments/readProject.cjs、loadProjectSource.cjs、loadWorkspaceDocs.cjs、structureMeta.cjs、overviewSections.ts 等；facts 已在当前代码产出。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
