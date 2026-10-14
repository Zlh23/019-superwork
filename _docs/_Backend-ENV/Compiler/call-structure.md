# 调用结构展开

实现文件：`Backend ENV/src/Compiler/flow/internal/callStructure.cjs`

展开调用实例和 await 续体，保留调用作用域与步骤来源；递归边界由原声明决定。

## 重构目标与实现迁移

该设计承担：构造 Interface 调用实例、作用域、步骤来源、分支与 await 续体，声明 CallNode/step 身份可保证的稳定范围。

### 目标契约

把 CallNode/step/annotation target 可保证的身份范围写成契约；不要在本设计内承诺超出算法的跨修改或跨重启稳定性。对递归失败补负例；追踪 `localId` 的语言生产路径，若不可达则报告候选而非自行删；确认兼容 fallback 使用者后保留或退役。

### 审查基线与实现差距

`callStructure.cjs:84-100` 以父作用域、节点内容和 occurrence 生成 id；不同内容兄弟插入不影响已有 id，相同内容兄弟插入/重排可改变 occurrence。类型文档却笼统称稳定身份；递归循环拒绝路径 `:104-110` 缺少直接测试；`branchArm.localId` 无 Parser 赋值证据；无 CallStructure 回退被注释为正常管线不应发生但是否兼容未定。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

CallNode identity 范围需由主 Agent/产品确认，DesignReview target contract 消费此决定。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

types、call-structure、Compiler 输出及 Annotation target 验证对 identity 使用一致；递归边界由直接测试保护；fallback 删除需有消费者/兼容证据。运行 callStructure/sequence/executionTree tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
