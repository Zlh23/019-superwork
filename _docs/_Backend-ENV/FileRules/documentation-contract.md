# 文档检查执行

实现 Interface：`validateDocumentRules() → {{FileRuleReport}}`、`validateStageInterfaceCoverage() → {{FileRuleWarnings}}`

实现文件：`Backend ENV/src/FileRules/validateDocumentRules.cjs`

FileRules 执行文件规范的机械检查；Workspace 提供完整文档模型并委托 Compiler 执行流程语义检查，最后组合可定位的 error 与 warning；Agent 的设计判断不由检查器代替。Workspace 只从本 Domain `public.cjs` facade 调用明确列出的 FileRules Interface，不导入 `sourceOwnership.cjs` 或规则实现文件。

## 检查输入与归属

[FileRules](../FileRules/FileRules.md)是文件规则唯一来源。[文档格式](../FileRules/document-format.md)定义章节与实现映射，[源码规则](../FileRules/source-layout.md)定义路径与唯一 owner，[语言规则](../FileRules/controlled-flow.md)定义解析语义。

validateDocumentRules(docsDir, { workspace, ownership }) 要求 Workspace 传入完整的已装载 workspace 模型与归属上下文；文档内容读取使用同次请求的共享文件快照。FileRules 自身不调用 ProjectDocuments.readProject()，也不装配/编译 Controlled Flow；文件系统检查与源码归属检查仍由 FileRules 执行。独立校验的编排入口是 Workspace.validateWorkspaceDocs，由它执行 readProject/compileFlow。各检查共享请求内文件内容，组合语义诊断，不重复构建 CallStructure。sourceOwnership 展开源码认领路径与 glob，按真实路径构建 owner 索引，检测重复、未认领和跨归属路径。

Workspace 将 ProjectDocuments.readProject() 返回的完整 ProjectDocumentModel 作为 workspace 输入传给 validateDocumentRules，并保留原有的同次请求归属/文件上下文。FileRules 消费 documentFacts.environmentDeclarations 获取原始 Environment 声明，消费 documentFacts.designPseudoInterfaces 加上既有文档读取/实现元数据做内部设计检查；FileRules 不回叫 ProjectDocuments，也不导入其解析器实现。

environment.parts.domains 是合并后的 UI 阅读投影，不得用于推断原始 Environment 声明。documentFacts 保持后端内部，不得进入 Workspace ProjectSnapshot.environments 或 App Bridge 载荷。本节仅为文档澄清，不改变任何规则或诊断行为。

Stage Interface 覆盖是 FileRules 规则，消费 Workspace 已有文档模型与 Compiler 生成的 plain `blocks` 数据，调用输入按 `StageInterfaceCoverageInput` 组装；该接口不触发编译、不依赖 Compiler 模块。

## 覆盖提示与回归

Stage 覆盖扫描当前以 Call 可达性为依据，不把 mount/unmount 自动计入。生命周期语义回归使用 `Backend ENV/test/lib/flow/workspaceLifecycle.test.mjs`，检查编译产物，不以关键词匹配代替语义验证。规则存在与检查覆盖是两个事实。

## UI 可达性

组件认领检查按已声明 Domain 的路径读取，不把 Floating 等历史名称当成允许列表。

## 源码 owner 门禁

Domain 主文件的实现文件声明无条件报错。拒绝的主文件不计入覆盖和分布；公共出口移入所属 Domain；Next 工程根 app 清单独立检查，页面实现由 Layout 内部设计认领。全部运行时源码仍要求唯一 owner。

## Domain 目录约束

src 一级只允许声明的 Domain 或 shared；根部源码拒绝。内部设计只能认领自身目录或本 Environment/shared。UI ENV/app 单独检查：仅允许 import、直接 export 与静态 dynamic/runtime 配置，禁止函数体；可达检查从工程根 app 开始。

规范检查只接收已装载 workspace，缺失输入拒绝，不自行调用 Compiler 或解析流程。完整校验入口归 Workspace。

## 伪代码

```pseudo
validateDocumentRules() → {{FileRuleReport}}
  $ 校验 Domain 名称与文档格式 : validateDocumentRules.cjs
  $ 检查源码归属、目录边界与文档规则 : validateDocumentRules.cjs
  $ 返回 ok、errors 与 warnings : validateDocumentRules.cjs

validateStageInterfaceCoverage() → {{FileRuleWarnings}}
  $ 汇总各 Stage 的已覆盖 Interface : validateDocumentRules.cjs
  $ 返回缺少覆盖的 warning : validateDocumentRules.cjs
```

## 重构目标与实现迁移

该设计承担：消费 Workspace 传入的完整文档模型/facts 与归属上下文，执行文档规则并输出 FileRuleReport，不自行重新解析领域事实。

### 目标契约

以主 Agent核实后的当前工作区作为迁移输入，完成且仅完成此设计认领的契约：FileRules 消费 Workspace 提供的文档事实、不调用 ProjectDocuments 私有解析器；合法输入的既有规则诊断保持；缺失模型事实属于模型不变量错误还是普通诊断必须按 主 Agent 的 Domain 设计 决议明确。准确同步此设计自己的文件范围/错误语义；将 Architecture、Refactoring 状态记录等外域改动列为主 Agent 集成项。

### 审查基线与实现差距

HEAD 的 `validateDocumentRules.cjs` 导入 ProjectDocuments 私有解析器；当前工作区的三处预存改动已转为 Workspace 传入 `documentFacts`，删去私有 import，并对缺失/非法 facts fail-closed 抛错。当前工作区新增断言存在于 `validateWorkspaceDocs.test.mjs`；`_docs/__Architecture.md` 仍按 HEAD 写旧依赖方向，重构路线对 BND 状态与工作区差异的归属也未闭合。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

三处已有改动必须保留；派发前核实其内容及来源，不以提交作为派发条件；不覆盖、不重置、不把未提交内容描述为 HEAD 已有。不得由本卡修改共享 Architecture 或替用户选择异常/诊断语义。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

diff 对比 HEAD 与工作区逐项可解释；测试分别验证合法规则输出及模型不变量失败；工作区差异仍可追踪。运行对应文档/规则测试和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 缺文件诊断与计划可继续

“实现文件不存在”诊断可以由合法的 pending 认领产生。现阶段 FileRuleReport.errors 与 ok 仍如实反映检查器结果；不删除诊断、不把 ok=false 改写为通过。主 Agent可在明确记录该 pending 路径、目标 owner、当前缺口及后续实施任务后继续文档设计。

这不豁免其他错误，也不意味着当前 Build 已满足全部门禁。规划可继续、具体内部设计可进入受控实施、完整验证通过与最终交付是不同结论；只有该文件及相关契约完成并验证后才解除相应缺口。未来由 Agent 的执行流程正式表达这种阶段状态。
