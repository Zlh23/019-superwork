# Backend ENV Refactor · Phase 3 Deprecation and Duplication Audit

盘点日期：2026-10-13。此阶段只登记候选与证据，不因缺少生产 import 就自动删代码。删除需要同时核对文档承诺、测试归属、外部消费者和行为迁移。

## 候选台账

| ID | 候选 | 已核实证据 | 当前判断 | 后续处理 |
| --- | --- | --- | --- | --- |
| DEP-01 | Backend ProjectDocuments 中的 `domainRefs.ts`、`parseDocParts.ts`、`parseTypeDoc.ts`、`typeRefs.ts` | 每个文件与 `UI ENV/src/shared/bridge/ProjectDocuments/` 下同名文件逐字节一致；Backend `src` / `test` 未发现运行时或测试 import；Backend `document-projection.md` 仍把它们列为实现文件 | 已无 Backend 调用者的镜像候选；不能因 UI 仍使用其 UI 副本而保留 Backend 副本 | 阶段 9 删除 Backend 镜像；同步删除 Backend 文档实现归属，修正 `_docs/_UI-ENV/Documents/types.md` 对 Backend 文件的字段来源引用为 UI 本地来源。重跑 Backend/UI typecheck、相关测试和 UI build；不改 UI runtime |
| DEP-02 | Backend `ProjectDocuments/overviewSections.ts` | 仅 Backend 的 `overviewSections.test.mjs` 使用；无 Backend 生产 import。与 UI 同名模块不同：UI 还接受英文 `introduction`、`intro`、`tests`、`Tests`、`验证`；Backend 只接受中文 `简介`、`测试` | Backend 非运行时镜像；测试归属落错环境且不能证明 Backend 能力当前受产品使用 | 阶段 9 将测试责任迁到 UI 对实际运行模块的测试，覆盖 UI 现有别名；确认后删除 Backend 模块及旧测试。不得把 Backend 的窄别名行为复制回 UI |
| COMP-01 | UMD `Compiler/flow.cjs` / `flow/internal/index.cjs` 与服务编译 facade `Compiler/compileFlow.cjs` | Backend Workspace 生产只调用 `compileFlow.cjs`；Backend 测试和 UI 测试使用 UMD Flow；Compiler `flow/parse.ts`、`flow/emit.ts` 仍通过 `flow.cjs` 包装旧算法；`compileFlow.cjs` 直接组合多个 Compiler internal helper，返回 `{ir,errors,warnings}`；旧 `Flow.compileFlow()` 返回图形兼容 shape | 两条入口被不同消费者使用，且职责/返回值并不等价。当前不能判作重复或安全删除 | 阶段 5 明确 Compiler public APIs 与 adapter owner；阶段 6 评估统一实现/保留兼容 facade。先为 shape/语法/诊断差异建矩阵；仓外消费者未知前不删旧 facade |
| DEP-03 | `Compiler/flow/internal/stageTopology.cjs` 的 `contractIdentity()` 中 `legacy` fallback | fallback 发生在 StageMap 输入没有匹配 Interface contract 时，用 `["legacy", fallback]` 形成拓扑 identity；当前受控流程文档退役的是 Export-to-Export cross 发射路径；这两个证据目前没有建立直接因果关系 | 不能把含 `legacy` 的普通兼容身份逻辑等同于已退役的旧 Export cross 语法；是否为必要旧输入兜底仍待查 | 阶段 3/6 对照真实 IR 生成样例、UI ID 消费者和编译器测试；在证明 fallback 输入只能来自已退役语法且无其他用途前保留 |
| TEST-01 | UI 测试从 Backend 私有源码读取 Flow/ProjectDocuments | 多个 `UI ENV/test/*.mjs` 直接加载 `Backend ENV/src/Compiler/flow.cjs`、`flow/internal/stageTopology.cjs`、`projectNoteSegments.cjs`、`flow/project.ts` 和 ProjectDocuments loader；Backend runtime isolation test 只扫描 UI `src`/`app`，因此不会发现测试耦合 | 非运行时依赖，但会使 UI 测试依赖 Backend 文件布局；与产品独立开发目标不一致 | 单独制定测试迁移：UI 测试以固定协议 fixture、纯 UI fixture 或公开包契约验证；Backend 算法测试留在 Backend。迁移前先判定每个测试究竟测 UI 行为还是 Backend 编译语义，不能只搬文件 |
| DUP-01 | FileRules Type 标记 regex 与若干 TypeScript `typeRefs.ts` 文件 | Backend `ProjectDocuments/typeRefs.ts` 是未引用的 UI 文件镜像；FileRules 自己内联 regex，当前 FileRules 校验器用它检查 Markdown `{{Type}}` 引用；UI parser 使用 UI TypeScript regex 生成悬停/链接 HTML | 两段逻辑当前位于不同环境与职责，不能只凭正则相似认定重复规则 | DEP-01 后，比较 FileRules 规则输入及 UI 标记语义；如需统一，以跨环境合同/fixture 验证，不让 Backend runtime 导入 UI 类型模块，也不为省一份短 regex 无条件增加 shared 包 |

## COMP-01 能力差异矩阵（初始）

| 维度 | `flow.cjs` / `flow/internal/index.cjs` | `compileFlow.cjs` | 证据与结论 |
| --- | --- | --- | --- |
| 输入 | `source`, `active`, `activeAlts`, `collapsedEnvs` | 仅 `source` | 输入参数语义不同；外部阅读状态不应渗入编译，但旧消费者的需求要迁移 |
| 输出 | `{graph,...}` 旧兼容模型 | `{ir, errors, warnings}`；附带投影校验与 Interface 阅读模型工具 | 不等价，不可直接删/替换 |
| 生产调用 | 当前生产 Backend Workspace 未直接使用；Compiler TS wrappers 在本 Domain 内包装 | Workspace 主服务编译入口 | 旧接口仍被本 Domain wrappers 与测试消费 |
| 文档 | `compiler-entry.md` 记为 CommonJS/全局兼容入口；Compiler 主文档强调服务入口与 project facade | `compile-pipeline.md` 与 Compiler 主文档定义的服务编译入口 | 需明确旧 facade 是稳定 public、仅测试 adapter，还是正式弃用；仓外消费者未核实 |
| UI 关系 | UI 测试直接导入；UI production runtime 未发现导入 Backend source | UI contract test 编译 fixture 使用 | 测试依赖与产品运行时边界须分开处理 |

## 可执行决策规则

- `DEP-01` / `DEP-02`：有明确的无生产调用、镜像关系和文档过期证据，可进入阶段 9 的窄删除任务；删除前先修正文档/测试归属，并做 `rg` 全仓引用复核。
- `COMP-01`：保留候选，等待消费者差异矩阵与仓外兼容判断；不与 Compiler 文件拆分同时做。
- `DEP-03`：保留候选，直到语义输入、IR 来源和 UI 消费都被证实。
- `TEST-01`：确定要解决，但单独变更 UI 测试。它不能阻止后端 Domain 整理；任何 UI 测试迁移都要保留测试覆盖的真实用户行为。
- `DUP-01`：先归一事实，再决定是否有必要抽取公开合同；避免把“代码相似”升级为共享 Domain。

## 状态

阶段 3 已形成候选列表，但仍需主 Agent完成各候选的调用者/测试逐项复核。当前没有任何运行时产品能力已获准删除。第一批最窄删除候选是 DEP-01 与 DEP-02；实施前依赖阶段 4 测试归属确认与阶段 5 目标入口冻结。
