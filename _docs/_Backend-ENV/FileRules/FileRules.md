# Domain FileRules

## 简介

文件与文档规则的唯一正式来源，统一文档格式、源码归属、Controlled Flow 语言与 Pending 渐进设计契约。适用于项目中的全部 Environment；Backend FileRules 执行机械检查，各 Domain 维护自己的业务设计。

同一 Project 内所有 Environment 的 Domain 名称必须全局唯一，名称不能因所属 Environment 不同而重复。规则校验消费文档模型或文件快照，不通过回调访问 ProjectDocuments。

## 维护状态

1. 不维护运行期可变状态；规则以正式文档保存，由 FileRules 执行文件规范检查，流程语义委托 Compiler。

## to do

规则执行中的已知缺口见 [问题审计](../../__Problem-Audit.md)，当前检查结果见 [Progress](../../__Progress.md)。

## 历史

2026-10-10：从 Compiler 文档契约、根语言规范及源码布局入口集中规则，原路径改为链接入口。

## 实现契约

- [文档格式与内容归属](document-format.md)
- [源码布局与唯一认领](source-layout.md)
- [Controlled Flow 语言](controlled-flow.md)
- [Pending 渐进设计](pending.md)

这些文件是规则定义的唯一归属；其他文档引用规则，不维护副本。业务算法、布局和动画仍由其所属 Domain 定义。规则调整先修改这里，再同步 Compiler 检查与相应消费方。

FileRules 拥有规则及其机械执行实现；现有校验入口保持兼容，不制造 Stage 调用。Compiler 的[文档检查实现](../FileRules/documentation-contract.md)负责执行规则；机械检查尚未覆盖的契约必须如实报告，不把规则文档当成已实现证明。
