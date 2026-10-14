# 调用结构展开

实现文件：`Backend ENV/src/Compiler/flow/internal/callStructure.cjs`

展开调用实例和 await 续体，保留调用作用域与步骤来源；递归边界由原声明决定。

## 重构目标与实现迁移

该设计承担：构造 Interface 调用实例、作用域、步骤来源、分支与 await 续体，声明 CallNode/step 的编译期寻址范围。CallNode/step ID 不得成为批注权威身份；批注由项目源码中的锚点标记及其正文记录确定，Compiler 只把它们解析为当前源码/视图位置。

### 目标契约

把 CallNode/step 作为单次编译内部引用的身份范围写成契约；不得将其描述为持久批注身份，也不得让批注 target 消费它。对递归失败补负例；追踪 `localId` 的语言生产路径，若不可达则报告候选而非自行删；确认兼容 fallback 使用者后保留或退役。源码批注锚点与 Compiler 源位置映射由 ProjectDocuments/批注设计负责，本卡只保证调用树遍历、步骤归属和执行树回链使用同一次编译内一致的引用。

### 审查基线与实现差距

`callStructure.cjs:84-100` 以父作用域、节点内容和 occurrence 生成 id；不同内容兄弟插入不影响已有 id，相同内容兄弟插入/重排可改变 occurrence。类型文档已修正为编译内引用语义（不再笼统称稳定身份）；递归循环拒绝路径 `:104-110` 已由直接负例测试保护；`branchArm.localId` 经全 Parser/构建链核查未发现语言生产路径（Parser 构造 arm 只写 label 与 children），按契约保留字段作为候选，不删字段、不扩语法；无 CallStructure 回退经消费者核查确认保留——生产管线（`emit.cjs` 保证 callStructure 非空）不触发该分支，唯一实际消费者是既有行为测试，无删除证据。

上述为 2026-10-14 本轮正式文档更新前的审查基线；本轮已按实际算法/消费者闭合身份边界、递归失败、localId 与 fallback 结论。现有实现载体和源码认领保持有效，实现无需改动（算法与文档一致）；落实部分见交付记录。

### 依赖与责任

CallNode identity 只用于编译内调用图与步骤关联，已确认不作为 DesignReview/Annotation target。批注使用源码标记及其内容区记录；DesignReview、ProjectDocuments 与 Workspace 的整体契约由主 Agent协调，当前卡不得改动相邻 Domain 私有实现。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

types、call-structure、Compiler 输出都明确区分编译内 CallNode/step ID 与源码批注身份；无 Annotation target 依赖 CallNode ID；递归边界由直接测试保护；fallback 删除需有消费者/兼容证据。运行 callStructure/sequence/executionTree tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 本轮交付记录（2026-10-14，C-01）

- 实际变更：仅 `Backend ENV/test/lib/flow/callStructure.test.mjs` 新增 3 个直接行为测试（递归循环拒绝负例；相同内容兄弟 occurrence 漂移契约；branchArm 同名 label 由遍历序号区分且前插漂移）。`callStructure.cjs` 未改动——现有算法与已确认契约一致；`flow/types.ts`（C-04）未触碰。
- 新增测试：递归负例断言循环路径不展开调用子实例（`childCallSiteId=null`、无 children）并产出 `循环调用：A.root → A.root` 错误；相同内容重复项在同一编译内身份互异、前插改变后续 occurrence；同名 arm 由 occurrence 区分、前插漂移后续身份（追加不漂移）。
- 行为变化：无实现行为变化；测试固化既有算法的编译内引用边界。
- 验证（本轮实际运行）：callStructure+sequenceOps+executionTree 测试 25/25 通过（新增 3 项，基线 22 项复跑通过），退出码 0；`npm --prefix "Backend ENV" run typecheck` 退出码 0；`git diff --check` 退出码 0。
