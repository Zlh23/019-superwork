# 按规划构建

实现 Interface：`Build() → {{BuildResult}}`

实现 Skill：`document-first-change`

Build 读取已经通过 Validate 的 Plan 与正式文档，并以它们作为系统修改的唯一需求来源。

一次 Build 以一个 Environment/Domain 内部设计单元为工作单位。该单元锚定一份正式内部设计，并将它所需的源码、Type、测试及直接调用点作为同一个实现闭环；文件数量不决定拆分。若 Plan 涉及多个独立设计单元，应写明依赖顺序并逐单元实现和验收。

## 构建边界

只有 `status=ready` 的 Plan 可以进入 Build。若实现时发现文档缺口，不能在代码中临时猜测；应结束本次 Build，并产生需要重新进入 Plan 的证据。

实现中出现文档未声明的新决定时，即使代码可运行也属于文档缺口。Build 必须先返回 Plan 更新
所属 Domain 契约、内部设计、Type 与测试场景，不能把决定只留在代码、注释或测试名称中。

## 完成条件

代码、文档检测、自动测试以及涉及 UI 时的真实页面证据必须一致。每个新增运行时文件必须被内部
设计覆盖，每个新增行为必须有正式契约与验收场景。BuildResult 明确记录成功、失败或需要重新规划，不能用“命令执行完成”代替项目完成。

## 伪代码

```pseudo
Build() → {{BuildResult}}
  $ 读取 Plan；仅当 status=ready、DocumentRevision 完整，且 ValidationResult 存在、iterationId 与 Plan.iterationId 相同并且 ok=true 时继续 : SKILL.md
  switch ready 输入门禁
    case Plan 非 ready、ValidationResult 缺失/错配/ok=false 或 DocumentRevision 不完整 => BuildResult : SKILL.md
      $ 不写任何文件，返回 status=replan，并记录失败字段/ID/证明缺口及零写入证据 : SKILL.md
      $ return {{BuildResult}} : SKILL.md
    case 全部通过 => 继续 : SKILL.md
      $ 接受 ready Plan 与对应本轮 ValidationResult，进入文档版本复核 : SKILL.md
  $ 写入前按 plan-document-revision 的冻结目标和依赖重新解析完整清单并复算 revision : SKILL.md
  switch 当前完整清单与 Plan.documentRevision : SKILL.md
    case 算法、完整成员集合、排序路径和每个摘要逐项完全一致 => 实现 : SKILL.md
      $ 仅按 ready Plan 执行已冻结范围，运行设计规定的验证 : SKILL.md
      $ 按一个内部设计完成正式设计、源码、类型、测试和认领；跨 Domain 问题回交主 Agent : SKILL.md
      $ 执行所属设计的验证；失败则返回 status=failed 并保留证据 : SKILL.md
      $ 需要范围外正式输入/写入、新决定或文档缺口时停止并返回 status=replan；不得扩展原 Plan : SKILL.md
      $ 全部验收完成才返回 status=complete : SKILL.md
      $ return {{BuildResult}} : SKILL.md
    case 成员新增/移除、路径/摘要失配或版本证明不可用 => BuildResult : SKILL.md
      $ 写入前立即停止；不写任何文件，返回 status=replan 并附可定位证据及零写入证据 : SKILL.md
      $ return {{BuildResult}} : SKILL.md
```

## 重构目标与实现迁移

该设计承担：消费 ready Plan 与对应文档版本，执行该内部设计的文件变更、验证与交付；发现变化/缺口返回 replan。

### 目标契约

把 Build 入口写成：读取 ready Plan→核对文档 revision→不匹配则返回 replan/重新 Validate→按确认 scope 修改正式设计/源码/types/tests→运行所需验证→产出完整结果。更新 Agent Domain 文件写入边界，准确区分 Agent 修改正式文件与 Backend 只提供校验；明示测试/Source ownership 也属于 Build 范围。

### 审查基线与实现差距

正文要求只有 ready Plan 才可 Build，遇文档缺口/新决定需 replan；伪代码没有 ready 门禁或 `BuildResult.status=replan` 分支。Plan Type 没有冻结文档版本；Agent Domain 主文档只说修改文档，而 Build Skill 会改源码、types、测试及必要映射。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[plan-iteration](plan-iteration.md) Plan revision type 与 Stage/Validate contract；不能 Build 一个未经同一文档版本验证的 Plan。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；执行 Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

伪代码显式表示 ready guard（含匹配且 `ok=true` 的 ValidationResult）、写入前完整清单重解析、revision mismatch/证明缺失时零写入并 replan、范围外正式输入/写入时 replan、实现/验证和交付结果；Domain 主文档覆盖文档、源码、类型、测试；Agent Skill 行为及 Agent ENV 入口一致。按多个 Plan 状态与 revision 组合走查完整情景，并通过 Project/Domain 文档验证。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 文件操作按动态计划执行

读取当前设计的源码变更条目，按已明确的依赖执行创建、修改、弃用、删除或移动；先检查源/目标、消费者和 owner。待删除/移动的标记本身不是操作完成证据。执行后更新实际认领、源码/类型/测试/调用和条目状态，异常/冲突回写 blocked 或 replan，独立复核前不标 completed。

Build 消费的唯一文档版本算法见 [验证文档版本](plan-document-revision.md)。本设计只执行 ready 门禁和写入前重检；不得只重算旧文件列表而漏检清单成员增删，也不得在 mismatch/证明不可用时先写后报 replan。该协作侧检查不代表 Backend 原子快照。
