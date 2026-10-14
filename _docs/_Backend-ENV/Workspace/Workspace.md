# Domain Workspace

## 简介

Workspace 是 Backend 的项目用例编排边界。它组合 ProjectDocuments、FileRules 与 Compiler，向 Gateway 提供项目列表、项目快照、流程查看和校验结果。批注业务由 Gateway 直接委托 DesignReview；Workspace 不实现文档解析、流程语义或协议。

## 维护状态

1. 项目请求与校验请求只在单次调用内保留中间结果，不维护跨请求业务状态。

## 边界

ProjectDocuments、FileRules、Compiler 与 DesignReview 不互相调用；跨 Domain 的组合由 Workspace 单向完成。Domain 名称在同一 Project 的全部 Environment 中全局唯一。

## 实现契约

项目读取、流程查看与完整校验的调用顺序见[项目用例编排](./project-workflows.md)。Compiler 的编译、校验和投影入口以该设计中列出的调用为准。

### 重构目标结构与职责

明确 ProjectDocuments/FileRules/Compiler 输入输出和失败结果；批注跨域编排按公开能力确定，不能让 Gateway 直接调用私有 Store。若诊断聚合独立，规划 [diagnostic-outcome](diagnostic-outcome.md)，否则由 [project-workflows](project-workflows.md) 承担。

### 内部设计归属

[project-workflows](project-workflows.md)；结果约束见 [diagnostic-outcome](diagnostic-outcome.md)。

### 当前实现与迁移

Backend ENV/src/Workspace/compileProject.ts、prepareWorkspaceModel.cjs、validateWorkspaceDocs.cjs、projectRequest.ts、projects.ts、projectPath.ts；当前先 read→compile→prepare→FileRules。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。

### 计划文档与缺文件诊断

项目读取保留 pending 认领及其缺文件诊断；它们是允许记录的实施缺口，不是快照应被清空的理由。现阶段校验仍可返回 ok=false，主 Agent记录具体允许的 pending 路径，不将所有失败泛化为可接受。对应聚合边界见 [诊断与失败结果](diagnostic-outcome.md)。
