# 流程解析与引用解析

实现文件：`Backend ENV/src/Compiler/flow/internal/parse.cjs`、`Backend ENV/src/Compiler/flow/internal/resolve.cjs`、`Backend ENV/src/Compiler/flow/internal/shared.cjs`

读取声明与步骤，解析调用、事件与 Bridge 引用；不绘图、不补造缺失业务。

事件目录分组在 IR 中声明 displayFrame=false；普通可视分支分组声明 displayFrame=true。此属性由分组声明来源决定，不由客户端根据 ID 前缀推断。

## 重构目标与实现迁移

该设计承担：解析 Controlled Flow 声明和步骤，解析名称/Event/Bridge 引用，形成与语言规则一致的 IR/引用结果。

### 目标契约

执行已确认语言决策，将旧语法处理与 FileRules 完全对齐：实际 Controlled Flow 输入中的 `phase` / `pretest` / `ai` / `human` 必须产生解析诊断，并由 Compile validation 作为错误报告；围栏外的普通 prose、示例和 `_docs/test` 元数据不触发此规则。`alt` / `else` / `opt` 继续受支持，`switch/case` 只是项目文档书写约定。

Bridge `cross` 按以下已确认规则解析：显式写 `=> ENV` 时，必须在指定 Environment 内找到且只找到一个对应的 `Bridge.In.Type` 接收订阅，并解析到有效 Interface；Environment、接收订阅或 Interface 缺失，以及目标歧义，均为解析错误。未显式指定 Environment 时，按该 Bridge 已连接的候选 Environment 查找同类型 `In` 订阅：恰有一个时解析到其 Interface；订阅不存在时允许作为 outbound-only 消息保留，不创建 Call；存在订阅但 Interface 缺失，或存在多个接收订阅/候选目标无法唯一化时，报告解析错误。源 Bridge/port 本身未声明仍是错误。接收订阅按目标 Environment 中实际声明的 Domain/Event 检查，不能只用自动默认的首个 Domain port face 推断其归属。

`tabGroups[].displayFrame` 是 Parser 在 FlowIR 中显式声明的语义：普通可视分支为 `true`，事件目录组为 `false`；投影消费者遵循此值，不从 ID 前缀推断。`handlerGroups` 是独立回调读取索引，不等同于可视 tab group，也不拥有 frame 显示语义。Emitter 对缺失字段的 `true` 归一化只是旧数据兼容回退，不能替代 Parser 的显式声明。不得改变 App Bridge/OpenAPI/wire shape；若落实上述契约需要修改其他设计唯一认领的类型或实现，先交主 Agent协调，不跨卡扩张。

### 审查基线与实现差距

审查时 Parser 静默剥离 `phase/pretest/ai/human`，与 FileRules 退役规则冲突；Bridge `cross` 目标解析失败一概豁免，缺少“无 In 订阅的合法 outbound-only”与“有声明接收订阅/显式目标但无法解析”边界。当前 workspace 解析有 15 个未匹配 `cross`；例如 UI `Context.updateWorkspace` 的 `App.In.ProjectRequest` 在 Backend `Gateway` 有接收声明，但 `resolveCrossCall` 只按 port face `Workspace` 查找，因而漏掉它。当前 `tabGroups` 已由 Parser 显式写入 `displayFrame`；另有独立 `handlerGroups` 未写此字段，Emitter 对缺值默认 `true`。两者不能混称为同一分组契约。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

依赖已满足：F-05/`controlled-flow.md` 的语法决定以及 Bridge 的缺失接收端规则已由用户确认并写入本设计。此单元负责把既定契约落实到 Parser/resolve 与直接测试；不扩展到其他设计的私有实现或 wire 协议。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

Parser/resolvePlan/validator 对每种已确认输入有正反例；输出类型与文档伪代码匹配；handlerGroups 默认语义可追踪。运行 parse/resolve/validate tests 和 Backend typecheck。

### 交付记录

case `C-06`（本卡）：本轮实现三处唯一认领源码，未改其他设计或 wire shape。

变更文件与内容：
- `Backend ENV/src/Compiler/flow/internal/parse.cjs`：Controlled Flow 实际解析输入中的 `phase`/`pretest`/`ai`/`human` 行由静默跳过改为产出解析诊断（`退役语法不再支持：…`），经既有 warnings→errors 通道由 Compile validation 作为错误报告；围栏外 prose、`#` 注释、`$` 伪代码与 `_docs/test` 元数据不受影响。
- `Backend ENV/src/Compiler/flow/internal/shared.cjs`：Interface 体解析路径（`desugarIndentEntries`）对退役关键字行产出归属到所属 Interface 的诊断。displayFrame 语义经测试确认无需改动：事件目录组（`collectStageEventGroups`）已声明 `displayFrame:false`，普通可视分支（parse.cjs `stampAlts`）已声明 `true`，`handlerGroups` 作为独立回调索引不拥有 frame 字段；消费者不从 ID 前缀推断。
- `Backend ENV/src/Compiler/flow/internal/resolve.cjs`：抽出单一决策核心 `crossDecision`，同时给出命中与诊断。`resolveCrossCall` 取命中并保持 hit/null 形状（成功=同结构对象 domain/interface/envName/event，失败=null），但查找语义修正为按实际声明归属解析到真实接收 Domain/Interface，不再只锚定自动首个 Domain port face；`resolveCrossTarget`/`collectCrossResolveErrors` 取诊断并经 `resolvePlan` 汇总。策略：显式 `=> ENV` 必须唯一解析到有效 Interface，缺失/歧义/无效 Interface 报错；隐式按连接候选查找实际 In 订阅，恰一个解析、零个合法 outbound-only（返回 null、不创建 Call）、多个或声明了无效 Interface 报错；源 Bridge/port 未声明报错。源声明校验修复：`import bridge` 会把名字自动写入 `env.ports`，因此不能只凭 `env.ports` 判定，须校验 Bridge 名在 `ir.bridges` 真实 `declare`，否则漏报未 declare 的 Bridge；保留 export→export 迁移豁免。callStructure.cjs（C-01）未改。

直接测试（新增，保留此前卡的既有断言）：
- `test/lib/flow/parse.test.mjs`（13/13）：每种退役关键字在 Interface 体实际输入中报错（覆盖 shared.cjs Interface-body 路径）、围栏内 `#`/`$` prose 豁免、围栏外普通 prose 含退役词不报错、加载真实 `_docs`（含 `_docs/test` 元数据）不误报退役诊断、alt/else/opt 正向保留、tabGroups displayFrame true/false 与 handlerGroups 独立索引。
- `test/lib/flow/validatePlan.test.mjs`（25/25）：显式唯一/缺失/环境不存在/Interface 无效、隐式唯一/无订阅 outbound-only/歧义、源 port 未声明。
- `test/lib/flow/internal/resolve.test.mjs`（7/7）：真实 workspace 的 UI `Context.updateWorkspace → App.In.ProjectRequest` 命中 `Gateway.serveProject`（校验 domain/interface/envName/event 各字段）并验证 callStructure.cjs 源码未被本卡修改；`resolveCrossCall` 命中形状兼容（成功=同结构对象、outbound-only=null）；显式目标同一 Environment 内两 Domain 订阅相同 Type 的歧义负例；隐式无订阅 outbound-only；已声明 Bridge 但源 port 缺失；import 不存在的 Bridge 后从它发 cross 报源 Bridge/port 未声明。

命令与结果（repo root）：
- `node --test "Backend ENV/test/lib/flow/parse.test.mjs" "Backend ENV/test/lib/flow/validatePlan.test.mjs" "Backend ENV/test/lib/flow/internal/resolve.test.mjs"` → 45 tests，45 pass，0 fail，exit 0（parse 13、validatePlan 25、resolve 7）。
- `npm --prefix "Backend ENV" run typecheck` → exit 0。
- `npm --prefix "Backend ENV" test` → 230 tests，230 pass，0 fail，exit 0。
- `git diff --check` → exit 0；`git diff --cached --check` → exit 0。
- 未改 App Bridge/OpenAPI/wire shape（未触碰 `flow/types.ts`、`src/shared/bridge/**`、OpenAPI 文件）；callStructure.cjs（C-01）未改。

未决事项（交主 Agent）：修正后真实 workspace 的 15 个 cross 在新策略下全部 0 诊断（8 个命中实际接收 Domain/Interface、7 个合法 outbound-only），与既有 `resolveErrors==[]`/`warnings==[]` 断言一致，未产生回归。docs validator 基线实测 `ok=false`、14 pending-source errors、0 other、7 warnings（未声称 Validate 成功）。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

### C-06 增量目标：语义节点 UTF-8 源范围

为后续 C-04 的源码批注 Flow target 投影，Parser 对每个直接由 Controlled Flow 输入产生、可作为当前逻辑 Flow 元素来源的语义节点保留 `sourceRange: { startByte, endByte }`。偏移是相对于传入 `compileFlow(source)` 的完整 UTF-8 字符串的半开字节区间，包含外层 Controlled Flow fence 之前的字节偏移；节点范围覆盖去掉行首缩进与行尾空白后的完整源行，包含行内注释、`: file.md` 后缀和行尾 `{`。多字节字符与 CRLF 均按原始 UTF-8 字节计算。Parser 合成的节点、由关系推导的拓扑字段和无直接源行的运行时元素不得伪造 sourceRange。

本增量只增加位置事实，不改变语法、名称解析、节点身份、诊断、顺序、IR 语义或 wire shape。`sourceRange` 是当前编译的来源索引，不是批注身份；Parser 不接受批注 key，也不负责寻找注释或生成 UI elementRef。接口体解析节点保留来源范围；`expandDeclaredEvents` 注入的克隆体在克隆点剥离 `sourceRange`，因为它们没有独立的直接源身份；通用 `cloneBlocks` 仍原样保留字段。C-06 唯一拥有 `parse.cjs`、`shared.cjs` 与其直接 parser tests；允许 `shared.cjs` 接收可选 source-line metadata 以把 Interface-body 解析结果配回来源行，省略参数时旧调用行为不变。`flow/types.ts` 仍由 C-04 唯一 owner 管理。验收需直接验证 Unicode/CRLF/围栏偏移、嵌套实际节点范围，以及合成/派生/克隆展开节点没有伪造范围。

增量交付记录（2026-10-15）：Cursor case `7a327b32-1345-4922-9efc-31bd30221967` 在用户 API key rate limit 下中断，未交付测试或稳定结果；主 Agent核对并接手剩余实现、修正 Fence 起点 UTF-8 偏移，完成 source-line 覆盖、克隆展开剥离、直接测试和文档。接口体中的原始节点保留 sourceRange；A 选项决策在 `expandDeclaredEvents` 克隆点剥离其副本范围，`cloneBlocks` 通用语义保持。另更新 `stageContainment.test.mjs`，使该结构回归测试比较时忽略新增的位置元数据。

独立验收：`node --test "Backend ENV/test/lib/flow/parse.test.mjs"` 为 14/14；parse + stageContainment 为 17/17；Backend `npm run typecheck` 与 `git diff --check` 均退出码 0。关联更广的 parse/resolve/validate/CallStructure/sequence 定向集合为 65/67：两个既有失败分别是 workspace cross fixture 期望 15 个而实际枚举 14 个，以及当前自指项目文档仍有未解析接口/声明（详见 `_docs/__Progress.md`）；无依据将它们归咎于 sourceRange，也不标此关联集合全通过。Cursor 未运行任何验证。完整 Backend suite 的最新结果另由主 Agent记在进度和执行台账。
