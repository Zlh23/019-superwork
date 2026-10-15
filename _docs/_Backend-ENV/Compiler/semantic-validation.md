# 语义与文档校验

实现 Interface：`compileFlow() → {{CompiledFlow}}`

实现文件：`Backend ENV/src/Compiler/flow/internal/validatePlan.cjs`、`Backend ENV/src/Compiler/flow/internal/judge.cjs`、`Backend ENV/src/Compiler/flow/internal/validateStageProjections.cjs`、`Backend ENV/src/Compiler/compileFlow.cjs`

测试文件：`Backend ENV/test/lib/flow/internal/judge.test.mjs`、`Backend ENV/test/lib/flow/internal/validateControlSpine.test.mjs`、`Backend ENV/test/lib/flow/parse.test.mjs`、`Backend ENV/test/lib/flow/validatePlan.test.mjs`

编译完成前必须通过硬性语义检查。检测器只报告文档事实之间的矛盾，不在 renderer 或 layout 中替文档补救。

## 检查层次

文档语义规则与通用投影规则都必须过。Compiler 只检查声明的 Stage 是否能产生非空投影，不根据 Stage 名称或项目 Domain 名称推断一条预期调用链。

1. **controlled-flow 文档规则**：调用、Event、返回值、分支、变量时间轴和孤立 Interface。
2. **Type 规则**：每个引用必须在所属 Environment 的 `types.md` 中闭合。
3. **Domain / 内部设计规则**：字段类型、Interface↔实现设计一一对应、源码/Skill 载体存在。
4. **源码覆盖检查**：依据 [FileRules 源码规则](../FileRules/source-layout.md)核对 owner 索引；UI 组件可达性检查从 `UI ENV/app` 起始。
5. **Stage 投影规则（交给 UI 前）**：已声明的 Stage 必须能产生非空逻辑投影。Compiler 不要求 `Plan`、`Gateway`、`Workspace` 等特定名称，也不替任何项目规定固定的调用链。
   **是否需要调用回程由 Domain 设计决定**（`Call() → ResultType` 才投影回程）；Compiler 不得用包装逻辑强行补箭头。项目特有的关键调用链由该项目自己的集成测试核对。设计规矩见 Skill `document-first-change`。

## 诊断原则

结构歧义是 error；表达方式可改善但不改变语义时才是 warning。UI 必须展示 diagnostics，不能把失败快照包装成成功项目。声明 Stage 的投影为空时报告错误；项目调用链是否符合产品目标由该项目的集成验收证明。

Project、Domain、Type 与源码归属的文档目录校验由 FileRules 执行。Compiler 不再维护第二套从 Controlled Flow 文本重建文档目录的校验器；它只对已解析的 FlowIR 执行流程语义检查和逻辑投影检查。

## 伪代码

```pseudo
compileFlow() → {{CompiledFlow}}
  $ 接收 Workspace 提供的唯一 controlled-flow source，解析并建立 FlowIR : compileFlow.cjs
  $ 对 FlowIR 执行严格语义检查；Parser warnings 按阻断 errors 归类 : compileFlow.cjs
  $ 按完整消息文本稳定去重；error 优先于同文 warning : compileFlow.cjs
  $ 返回 { ir, errors, warnings } : compileFlow.cjs
```

同 Domain Interface 连续性规则必须保留每个调用点的所属调用者。只有被调用 Interface 的全部调用点都由同一个 Interface 发起时，才可据此证明其被固定且独占；多个 Interface 共享调用同一目标时，不得分别把该目标判为各自独占。入口绑定仍按 Event / Stage 契约单独排除。

## Workspace 校验用例

Compiler 只接收已经由 ProjectDocuments 装配好的 source，并返回 IR、流程 errors 与 warnings。Workspace 将它与 FileRules 的文档检查组合成完整校验；`/api/project` 与 MCP 入口都走 Workspace 同一项目用例。errors 为空才发布 project-update；浏览器通过 SSE 收到当前项目名后重新装载 ProjectSnapshot。Compiler 不读磁盘、不触发通知、不创建 ProjectSnapshot。MCP 工具参数与传输面见 `Gateway/json-rpc-surface.md`。

## 已编译输入复用

Stage 投影校验优先使用 projectIr 对已有 IR 逐 Stage 投影；覆盖检查直接投影同一 IR，不重新解析 source。校验规则不依赖 Stage 或 Domain 的固定名称。

## 重构目标与实现迁移

该设计承担：执行 FlowIR 硬性语义、调用/返回/变量时间轴与 Stage 投影检查，输出来源明确、阻断与展示含义准确的诊断。

### 已确认目标契约

保持现有公开结果形状：Compiler/Workspace 继续使用 `errors: string[]` 与 `warnings: string[]`，Workspace 的 `ValidationOutcome` 继续使用 `ok/errors/warnings`；不在本设计引入结构化 ID 或新 wire 字段。Compiler 是语义诊断和严重级别的权威来源，Workspace 只聚合，不重新分类；Gateway 只负责协议映射。

`parseFlow()` 的 `ir.warnings` 是解析期诊断的历史字段名。严格编译把其中每条诊断都当成阻断错误，因此 Compiler 编译结果必须只将其放入 `errors`，不能再次放在 `warnings`。非阻断 `warnings` 只收纳 Compiler 明确判定为非阻断的诊断；当前这些 Parser 诊断没有此类例外。错误与警告各自按完整消息文本去重，并且同一完整消息若同时出现，错误优先、从警告中移除。此字符串规则只合并对消费者不可区分的完全相同消息，不承诺识别措辞不同的同源诊断。

缺少 `projectIr` 仅在确有可校验 Stage 时非法：`ir.hasFlow` 且至少一个 Stage 时，必须返回可定位的 projection error；无流程或没有 Stage 时合法跳过。Projector 抛错或投影为空仍分别报告失败/错误。为 judge 的每条规则和投影器缺失、异常、空结果补直接测试。

### 审查基线与实现差距

`validatePlan.cjs` 把 IR warnings 加入阻断 errors，而 Compiler facade 同时原样返回 warnings；Workspace 会把两组结果保留，导致相同诊断同时出现在 error/warning 通道。`validateStageProjections()` 缺 projection function 时静默通过；judge 规则无具名直接测试。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

Compiler→Workspace 结果契约已由主 Agent确认，详见本设计的“已确认目标契约”和 [diagnostic-outcome](../Workspace/diagnostic-outcome.md)。本卡仅负责 Compiler；不得修改 Workspace 聚合、Gateway/MCP/HTTP 封装或 UI 展示。下游 W-01、G-07 按该契约消费。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

完全相同的诊断消息只出现在一个严重级别通道，严格模式的 Parser 诊断继续阻断；projection 缺失、异常与空结果均有明示且直接测试；文档解释错误阶段保留。运行 Compiler validation、Workspace、Gateway validate tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

### 交付记录（C-05 实现，2026-10-14）

实现文件（本设计唯一 owner）：
- `Backend ENV/src/Compiler/compileFlow.cjs`：`compileFlow()` 返回结果按完整消息文本对 errors 去重；Parser 诊断（`ir.warnings`）经 `validatePlanIR` 作为阻断 errors 后不再重复进入 warnings；同一消息同时出现时 error 优先并从 warnings 移除。非阻断 warnings 只收纳 Compiler 明确判定为非阻断的诊断（当前无此类例外）。
- `Backend ENV/src/Compiler/flow/internal/validateStageProjections.cjs`：无流程或无可校验 Stage 时合法跳过；`ir.hasFlow` 且至少一个 Stage 时 `projectIr` 必须是函数，缺少时返回可定位 projection error；Projector 抛错与投影为空仍分别报告。
- `judge.cjs` 未改语义，仅补直接测试。

测试：
- 新增 `test/lib/flow/internal/judge.test.mjs`：judgeExternals（合法/第二顶层外部调用拒绝/显式 stage in 独立根）、judgeSelfCalls（跨 Domain 合法/同 Domain 拒绝/Stage 入口暴露转 Stage）、judgeAwaitVariableClash（无同名合法/同名串台拒绝）。
- 扩展 `test/lib/flow/internal/validateControlSpine.test.mjs`：缺投影函数报可定位 projection error、投影器抛错、无流程合法跳过、有流程无 Stage 合法跳过；保留原有空/非空投影覆盖。
- 更新 `test/lib/flow/parse.test.mjs`「解析警告在组合编译结果中只报告一次」：改走 facade，断言该诊断只出现在 errors、不再出现在 warnings。
- 扩展 `test/lib/flow/validatePlan.test.mjs`：C-05 通道契约（Parser 诊断只在 errors、errors 内去重、同文 error 优先）。

类型：未修改。`errors:string[]`/`warnings:string[]`/`ValidationOutcome{ok,errors,warnings}` 形状保持不变，未新增结构化 diagnostic ID 或 wire 字段，符合已确认契约。

命令与结果（从 Backend ENV 执行）：
- 验收命令 `node --test test/lib/flow/parse.test.mjs test/lib/flow/validatePlan.test.mjs test/lib/flow/internal/validateControlSpine.test.mjs`：49 项，48 通过，1 失败。
- 追加新增 `test/lib/flow/internal/judge.test.mjs` 后：57 项，56 通过，1 失败。唯一失败为「严格规范：自指项目文档通过严格检测」，经 stash 复核为共享工作区已接受卡/主 Agent 文档改动导致的预先存在失败，非本设计创建。
- Workspace/Gateway 验证测试（经 tsx loader 运行：`test/gateway/server.test.mjs`、`test/contracts/appBridge.contract.test.mjs`、`test/lib/flow/workspaceLifecycle.test.mjs`、`test/lib/_docs/validateWorkspaceDocs.test.mjs`）：64 项，55 通过，9 失败；stash 复核基线一致（55/9），全部为共享工作区已接受卡/主 Agent 文档改动导致的预先存在失败，非本设计创建。MCP validate route/tool 现仅有工具名注册测试，无直接 validate 调用覆盖（属 G-07 待办）。
- `npm run typecheck`：退出码 0。
- `git diff --check`（本设计文件）：退出码 0。

跨界发现：无。未修改 Workspace/Gateway 实现、类型、测试，未改 parse/resolve/shared（C-06）文件。执行总台账 completed 状态由主 Agent 独立复核后更新。


### 主 Agent 接口归属核对（2026-10-16）

C-05 是 Compiler Environment `compileFlow() → CompiledFlow` 的唯一公开接口与 facade 源码 owner。补齐机器可读实现 Interface/文件/测试声明及与 public signature 完全匹配的伪代码；生产 `compileFlow.cjs` 原始实现和诊断责任未改变。实时文档验证已不再报告 facade 源文件无内部设计 owner 或 compileFlow 缺实现设计。本次只做文档归属修复，未重跑 C-05 测试；整体 validator 仍 `ok=false`。
