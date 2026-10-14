# 诊断与失败结果

实现文件：`Backend ENV/src/Workspace/diagnosticOutcome.ts`

作为可选独立能力，归一 Workspace 的诊断聚合、失败阶段与结果载荷，不重复底层规则或协议包装。

## 当前实现与迁移来源

`Backend ENV/src/Workspace/compileProject.ts`、`validateWorkspaceDocs.cjs` 当前承担结果组合；新设计须与 [project-workflows](project-workflows.md) 在职责区段上分开。

目标机制尚未完成源码迁移；实现文件声明是允许提前登记的计划认领，以下尚不存在的目标文件属于 pending。当前校验器仍会产生“实现文件不存在”诊断，该实施缺口暂时接受，不能写成实现完成。来源路径保留其原 owner，目标路径由当前内部设计唯一认领；公开 Interface 是否启用独立于文件是否存在，由主 Agent维护。

## 目标机制

主 Agent在 [Workspace](Workspace.md) 定义该能力与 [project-workflows](project-workflows.md) 的边界后，Cursor 创建正式设计并落实其结果类型、聚合实现、失败/去重测试与认领；[project-workflows](project-workflows.md) 只编排调用，不再同时拥有聚合算法。若不独立成设计，本卡记录由 [project-workflows](project-workflows.md) 承接的职责和理由。

## 上下游与职责

消费已定义的 Compiler/FileRules 结果；供 [project-workflows](project-workflows.md) 用例及 [validate-tool](../Gateway/validate-tool.md)/[app-bridge](../Gateway/app-bridge.md) 协议映射消费；不改变底层诊断规则、不实现 MCP/HTTP 错误包装。

## 状态与失败

Compiler 拥有语义诊断，FileRules 拥有机械规则诊断，Workspace 只聚合已提供结果并区分文件读取/装配、编译、文档规则与投影失败。对合法模型的规则输出不得混入缺失必需 documentFacts 的内部不变量异常。

当前 ValidationOutcome 仍为 ok/errors/warnings；本设计不凭文档更新声称已有结构化 diagnostic id 或新 wire 字段。去重、等级与阻断策略必须在 Compiler 与 Workspace 的公开类型契约一致后落实。HTTP 状态/JSON-RPC error/isError 属于 Gateway 映射，不由聚合算法替代。

## 与用例编排分工

[项目用例编排](project-workflows.md)决定何时读取/编译/校验；结果归一化只在当前设计拥有的区段实现。主 Agent准备该边界；当前设计计划认领独立 diagnosticOutcome.ts；若后续 Domain 设计决定不提取该能力，须明确撤回该计划认领并记录承接关系，不能重复认领 compileProject.ts。

## 交付条件

每种失败有可辨识结果，同源诊断按确定契约处理；结果类型/生产链/测试一致，无 [project-workflows](project-workflows.md) 重复认领。新建与否及原因单独记录。

Cursor Agent负责该设计的实现闭环，主 Agent负责 Domain 边界和独立复核；测试场景维护在所属 `_docs/test/` 文档，实际结果未产生前保持未验证。
