# 诊断与失败结果

实现文件：`Backend ENV/src/Workspace/diagnosticOutcome.ts`

作为可选独立能力，归一 Workspace 的诊断聚合、失败阶段与结果载荷，不重复底层规则或协议包装。

## 当前实现与迁移来源

`Backend ENV/src/Workspace/compileProject.ts`、`validateWorkspaceDocs.cjs` 当前承担结果组合；新设计须与 [project-workflows](project-workflows.md) 在职责区段上分开。

实现文件 `Backend ENV/src/Workspace/diagnosticOutcome.ts` 已按本设计新建（原为 pending 计划认领，该路径的缺文件诊断已闭合）。直接测试 `Backend ENV/test/lib/workspace/diagnosticOutcome.test.mjs` 由本设计唯一认领。主 Agent在 B-03 唯一 owner 的 `compileProject.ts` 协调 `validateProject()` 调用本设计纯函数；该文件 owner 仍为 B-03。其余调用顺序与底层规则仍归 [project-workflows](project-workflows.md) 与 FileRules/Compiler。来源路径保留其原 owner，目标路径由当前内部设计唯一认领；公开 Interface 是否启用独立于文件是否存在，由主 Agent维护。

## 目标机制

本设计只提取纯的结果归一函数：`normalizeValidationOutcome(status, errors, warnings) → ValidationOutcome`。它接收 Workspace 已从 ProjectDocuments、Compiler 和 FileRules 获得的最终状态及诊断数组，稳定保留首个出现的诊断文本、对完全相同文本去重、同一文本同时出现在 errors/warnings 时只保留 error，并按当前规则计算 `ok`（status 为 200 且 errors 为空）。它不解析错误文本、不增加诊断来源/阶段字段，也不决定底层诊断等级。

`ValidationOutcome` 仍严格是 `{ ok, errors, warnings }`；`CompiledProject.status` 和现有带来源前缀的诊断文本保留当前失败来源信息。不得为本设计增加 HTTP/MCP 字段、修改协议载荷或改变错误文本。`project-workflows` 负责何时调用与传入哪些结果；`diagnosticOutcome.ts` 独占纯数组归一算法，避免调用编排和聚合算法重复认领。

## 上下游与职责

消费已定义的 Compiler/FileRules 结果；供 [project-workflows](project-workflows.md) 用例及 [validate-tool](../Gateway/validate-tool.md)/[app-bridge](../Gateway/app-bridge.md) 协议映射消费；不改变底层诊断规则、不实现 MCP/HTTP 错误包装。

## 状态与失败

Compiler 拥有语义诊断，FileRules 拥有机械规则诊断；Workspace 只组合已提供结果。缺路径、文档读取、编译、文档规则与投影的既有状态码/消息保持原样，不在 `ValidationOutcome` 上增加失败阶段枚举。对合法模型的规则输出不得混入缺失必需 documentFacts 的内部不变量异常。

主 Agent 已为先行的 Compiler `semantic-validation` 单元确认诊断契约：ValidationOutcome 保持 `ok/errors/warnings`，不新增结构化 diagnostic id 或 wire 字段；Compiler 决定语义诊断等级，Workspace 只聚合；完全相同的消息按文本去重且 error 优先。严格编译中的 Parser `ir.warnings` 全部是阻断错误，不应再次作为 warning 暴露。C-05 已负责 Parser 诊断分类；W-01 只归一 Workspace 已得到的结果。HTTP 状态/JSON-RPC error/isError 属于 Gateway 映射，不由聚合算法替代。

## 与用例编排分工

[项目用例编排](project-workflows.md)决定何时读取/编译/校验；结果归一化只在当前设计拥有的区段实现。此卡认领独立 `diagnosticOutcome.ts` 纯函数，不认领 `compileProject.ts` 的调用顺序或 `validateWorkspaceDocs.cjs` 的底层规则。

## 交付条件

每种失败有可辨识结果，同源诊断按确定契约处理；结果类型/生产链/测试一致，无 [project-workflows](project-workflows.md) 重复认领。新建与否及原因单独记录。

Cursor Agent负责该设计的实现闭环，主 Agent负责 Domain 边界和独立复核；测试场景维护在所属 `_docs/test/` 文档，实际结果未产生前保持未验证。

## W-01 交付记录（2026-10-14）

- 新建实现文件：`Backend ENV/src/Workspace/diagnosticOutcome.ts`（本设计唯一认领），实现纯函数 `normalizeValidationOutcome(status, errors, warnings) → ValidationOutcome`：errors/warnings 各自按文本稳定去重并保留首次出现顺序，同一文本同时出现在 errors 时只保留 error，`ok` 严格为 `status === 200 && 归一后 errors 为空`；不修改输入数组，输出为新数组，形状保持 `{ ok, errors, warnings }`。
- 集成：主 Agent在 B-03 唯一 owner 的 `compileProject.ts` 中协调将 `validateProject()` 接到本设计纯函数；保留其现有 fallback（非数组 errors 回退 `body.error`）与其余输出行为。`compileProject.ts` 的唯一源码 owner 仍为 B-03；W-01 唯一实现文件为 `diagnosticOutcome.ts`。未改调用顺序、诊断文本、状态映射或协议字段。
- 新增直接测试：`Backend ENV/test/lib/workspace/diagnosticOutcome.test.mjs`（本设计唯一认领）——稳定顺序、重复 error、重复 warning、error 优先于 warning、status 200/400 组合、无错误成功与输入不可变性。
- Cursor 实际运行命令：无（未运行测试、typecheck、diff 检查或自检）；测试结果待主 Agent独立复核。

### 主 Agent 独立验收

- 首轮审查发现 type-only 导入 `compileProject.ts` 仍构成静态模块依赖环；主 Agent移除反向导入，改用本模块的结构类型返回，并将调用伪代码标为内部动作。Cursor case `e0db17e4-49f1-4a1e-9bd6-cd011b7443b9` 已记录该修复及验证。
- 主 Agent运行直接测试：7/7 通过；`npm run typecheck` 通过；`domain-dependency-graph.test.mjs` 2/2 通过；`git diff --check` 与 `git diff --cached --check` 通过。
- Backend 全量测试：313 项，301 通过、12 失败；12 项为既有 OpenAPI、文档计数/规则、F-04、C-06 和 Workspace 生命周期跨设计失败，本卡不报全量通过。实时文档校验 `ok=false`，43 errors、0 warnings；未宣称 Validate 成功。
- W-01 独立验收通过；Cursor 未运行任何检查。
