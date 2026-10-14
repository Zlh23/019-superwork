# Domain FileRules

## 简介

文件与文档规则的唯一正式来源，统一文档格式、源码归属与 Controlled Flow 语言契约。适用于项目中的全部 Environment；Backend FileRules 执行机械检查，各 Domain 维护自己的业务设计。

同一 Project 内所有 Environment 的 Domain 名称必须全局唯一，名称不能因所属 Environment 不同而重复。规则校验消费文档模型或文件快照，不通过回调访问 ProjectDocuments。

## 维护状态

1. 不维护运行期可变状态；规则以正式文档保存，由 FileRules 执行文件规范检查，流程语义委托 Compiler。

## 规则验证

规则是否落实应以当前源码和可复现检查为准。

## 实现契约

- FileRules 的跨 Domain facade 只包含明确声明的规则操作；内部 helper 不能因 CJS export 或宽泛 re-export 而成为可调用接口。
- [源码归属索引](./source-ownership.md)定义 Workspace 可调用的 `prepareSourceOwnership()`。
- [文档检查执行](./documentation-contract.md)定义 Workspace 可调用的 `validateDocumentRules()` 和 `validateStageInterfaceCoverage()`。
- [文档格式与内容归属](document-format.md)
- [源码布局与唯一认领](source-layout.md)
- [Controlled Flow 语言](controlled-flow.md)

这些文件是规则定义的唯一归属；其他文档引用规则，不维护副本。业务算法、布局和动画仍由其所属 Domain 定义。规则调整先修改这里，再同步 Compiler 检查与相应消费方。

FileRules 拥有规则及其机械执行实现；现有校验入口保持兼容，不制造 Stage 调用。FileRules 的[文档检查实现](../FileRules/documentation-contract.md)负责执行规则；机械检查尚未覆盖的契约必须如实报告，不把规则文档当成已实现证明。

### 重构目标结构与职责

保持现行规则；闭合公开 facade、模型输入和规则诊断，支持按现行模型声明的新 Domain；补齐缺失检查/证据，不降低规则。

### 内部设计归属

[source-ownership](source-ownership.md)、[documentation-contract](documentation-contract.md)、[source-layout](source-layout.md)、[document-format](document-format.md)、[controlled-flow](controlled-flow.md)。

### 当前实现与迁移

Backend ENV/src/FileRules/public.cjs、validateDocumentRules.cjs、sourceOwnership.cjs；三个受保护修改正改为消费传入 facts。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
