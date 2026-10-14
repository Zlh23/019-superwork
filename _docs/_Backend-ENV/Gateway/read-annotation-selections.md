# read_workspace_annotation_selections 工具

实现 Interface：`serveAnnotationSelections()`

实现文件：`Backend ENV/src/Gateway/mcpAnnotationSelectionsTool.ts`

Agent 只读查询指定项目当前批注、候选解决方案及 Human 的选择；未选明确返回 null。

## 伪代码

```pseudo
serveAnnotationSelections()
  $ 校验 project 并读取当前 AnnotationSet : mcpAnnotationSelectionsTool.ts
  $ 投影问题、solutions 与 selectedSolutionId : mcpAnnotationSelectionsTool.ts
  Mcp.out AnnotationSelectionView : mcpAnnotationSelectionsTool.ts
```

## 重构目标与实现迁移

该设计承担：将当前批注集合及方案选择投影为 MCP 只读查询结果，不修复或修改领域状态。

### 目标契约

明确 read model 的原子关系：已选 id 必须能映射 solution；无选择/空集合时字段如何为空；若内部状态不一致如何 fail/normalize。保留此工具只读、不承担修复 Store 状态。补输入失败、空状态、选中与未选投影测试。

### 审查基线与实现差距

MCP 查询将 Store selection 投影为 `selectedSolutionId` 与 `selectedSolution`，伪代码漏掉后者；没有空 AnnotationSet/缺 project/失败包装的直接测试。公开写路径保证引用有效，但未定义内部失配时的投影。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

先由 [annotation-session](../DesignReview/annotation-session.md) 确认 selection invariant；异常或协议错误编码由 [json-rpc-surface](json-rpc-surface.md) adapter contract 统一。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

类型、伪代码、MCP result 和真实 Store projection 字段齐全；坏引用不产生含混半状态。运行 annotation selection tests/typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
