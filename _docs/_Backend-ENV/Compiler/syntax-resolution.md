# 流程解析与引用解析

实现文件：`Backend ENV/src/Compiler/flow/internal/parse.cjs`、`Backend ENV/src/Compiler/flow/internal/resolve.cjs`、`Backend ENV/src/Compiler/flow/internal/shared.cjs`

读取声明与步骤，解析调用、事件与 Bridge 引用；不绘图、不补造缺失业务。

事件目录分组在 IR 中声明 displayFrame=false；普通可视分支分组声明 displayFrame=true。此属性由分组声明来源决定，不由客户端根据 ID 前缀推断。

## 重构目标与实现迁移

该设计承担：解析 Controlled Flow 声明和步骤，解析名称/Event/Bridge 引用，形成与语言规则一致的 IR/引用结果。

### 目标契约

执行已确认语言决策，将旧语法处理与 FileRules 完全对齐；把 Bridge outbound-only 合法豁免与“声明/显式引用了缺失目标”分开描述和验证；明确 displayFrame 属于 Parser 语义还是消费方呈现默认，避免文档把推导伪装成 AST 声明。

### 审查基线与实现差距

Parser 静默剥离 `phase/pretest/ai/human` 与 `controlled-flow.md` 退役规则矛盾；Bridge `cross` 目标引用失败目前一概豁免，但普通查找严格性和豁免适用边界待决；handlerGroups 的 `displayFrame` 由消费者默认推导而非 Parser 明示。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

`controlled-flow.md` 的语法决定和 Bridge 缺失引用行为须先由主 Agent确定；本单元不得私自选兼容策略。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

Parser/resolvePlan/validator 对每种已确认输入有正反例；输出类型与文档伪代码匹配；handlerGroups 默认语义可追踪。运行 parse/resolve/validate tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
