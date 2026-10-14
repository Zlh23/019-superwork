# 语义与文档校验

实现文件：`Backend ENV/src/Compiler/flow/internal/validatePlan.cjs`、`Backend ENV/src/Compiler/flow/internal/judge.cjs`、`Backend ENV/src/Compiler/flow/internal/validateStageProjections.cjs`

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

同 Domain Interface 连续性规则必须保留每个调用点的所属调用者。只有被调用 Interface 的全部调用点都由同一个 Interface 发起时，才可据此证明其被固定且独占；多个 Interface 共享调用同一目标时，不得分别把该目标判为各自独占。入口绑定仍按 Event / Stage 契约单独排除。

## Workspace 校验用例

Compiler 只接收已经由 ProjectDocuments 装配好的 source，并返回 IR、流程 errors 与 warnings。Workspace 将它与 FileRules 的文档检查组合成完整校验；`/api/project` 与 MCP 入口都走 Workspace 同一项目用例。errors 为空才发布 project-update；浏览器通过 SSE 收到当前项目名后重新装载 ProjectSnapshot。Compiler 不读磁盘、不触发通知、不创建 ProjectSnapshot。MCP 工具参数与传输面见 `Gateway/json-rpc-surface.md`。

## 已编译输入复用

Stage 投影校验优先使用 projectIr 对已有 IR 逐 Stage 投影；覆盖检查直接投影同一 IR，不重新解析 source。校验规则不依赖 Stage 或 Domain 的固定名称。

## 重构目标与实现迁移

该设计承担：执行 FlowIR 硬性语义、调用/返回/变量时间轴与 Stage 投影检查，输出来源明确、阻断与展示含义准确的诊断。

### 目标契约

依 [diagnostic-outcome](../Workspace/diagnostic-outcome.md) 已确认的诊断模型，定义一条 diagnostic identity/severity 来源及 error promotion 去重规则；阻断与展示等级分离或合并的策略要由确认契约决定。明确无 projection function 是非法输入还是合法 skip，不静默假设；为 judge 规则和各失败分类补直接测试。

### 审查基线与实现差距

`validatePlan.cjs` 把 IR warnings 加入阻断 errors，而 Compiler facade 同时原样返回 warnings；Workspace 和 MCP 再分别传播/合并，导致同源诊断可同时出现在 error/warning 通道。`validateStageProjections()` 缺 projection function 时静默通过；judge 规则无具名直接测试。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

Workspace ValidationOutcome 与 MCP/UI diagnostics 的统一契约先确认；不在 Compiler 单元修改 MCP 封装。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

同一底层诊断不会违反确认规则地重复或等级漂移；projection 缺失路径行为有明示且测试；文档解释错误阶段保留。运行 Compiler validation、Workspace、Gateway validate tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
