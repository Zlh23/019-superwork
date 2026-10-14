# Domain Workspace

## 简介

Workspace 是 Backend 的项目用例编排边界。它组合 ProjectDocuments、FileRules、Compiler 与必要的 DesignReview 能力，向 Gateway 提供项目列表、项目快照、流程查看、校验及批注源码选择写回用例。Agent 直接编辑项目源码中的批注标记/记录；Workspace 不提供 MCP 批注提交，不实现文档解析、流程语义、批注存储或协议。

## 维护状态

1. 项目请求与校验请求只在单次调用内保留中间结果，不维护跨请求业务状态。

## 边界

ProjectDocuments、FileRules、Compiler 与 DesignReview 不互相调用；跨 Domain 的组合由 Workspace 单向完成。Gateway 只把协议请求映射到 Workspace 或 DesignReview 的公开用例，不直接导入其私有实现。Domain 名称在同一 Project 的全部 Environment 中全局唯一。

## 实现契约

项目读取、流程查看与完整校验的调用顺序见[项目用例编排](./project-workflows.md)。Compiler 的编译、校验和投影入口以该设计中列出的调用为准。

### 重构目标结构与职责

批注选择目标用例为读取当前源码快照、检查非空 sourceRevision、校验项目级唯一 annotationKey/solutionId、仅更新 `workspace-annotations` YAML record 的选择字段、验证候选文件并原子提交。Agent 对批注内容的增加/修改/删除通过正常项目源码编辑完成，不经 MCP AnnotationSet 写入。App Bridge 选择请求由 Gateway 映射到 Workspace；过期 revision 返回冲突，失败保留原文件。公开签名与状态映射由 [project-workflows](project-workflows.md) 和相应 Bridge 设计闭合。诊断聚合仍由 [diagnostic-outcome](diagnostic-outcome.md) 负责。

### 内部设计归属

[project-workflows](project-workflows.md)；结果约束见 [diagnostic-outcome](diagnostic-outcome.md)。

### 当前实现与迁移

Backend ENV/src/Workspace/compileProject.ts、prepareWorkspaceModel.cjs、validateWorkspaceDocs.cjs、projectRequest.ts、projects.ts、projectPath.ts；当前先 read→compile→prepare→FileRules。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。

### 计划文档与缺文件诊断

项目读取保留 pending 认领及其缺文件诊断；它们是允许记录的实施缺口，不是快照应被清空的理由。现阶段校验仍可返回 ok=false，主 Agent记录具体允许的 pending 路径，不将所有失败泛化为可接受。对应聚合边界见 [诊断与失败结果](diagnostic-outcome.md)。批注以项目源码为事实；UI 方案选择只通过 Workspace 校验并原子写回源码，不另建进程内权威批注集。
