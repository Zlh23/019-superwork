# clear_workspace_annotations 工具

实现 Interface：`serveClearAnnotations()`

实现文件：`Backend ENV/src/Gateway/mcpClearAnnotationsTool.ts`

Agent 清除指定项目当前的完整 AnnotationSet。清除是幂等操作，且与提交新集合分离，不能通过向 `annotate_workspace` 传空数组模拟。

## 输入输出

- 输入 `project`：必填的项目目录名。
- 有集合时返回 `{ ok: true, cleared: true, setId, count }`。
- 没有集合时返回 `{ ok: true, cleared: false, setId: null, count: 0 }`。
- project 为空时返回 `{ ok: false, reason }` 并标记 MCP tool error。

## 伪代码

```pseudo
serveClearAnnotations()
  $ 校验 project 并读取清除前集合 : mcpClearAnnotationsTool.ts
  DesignReview.clear project : mcpClearAnnotationsTool.ts
  Mcp.out AnnotationClearReceipt : mcpClearAnnotationsTool.ts
```

## 重构目标与实现迁移

该设计承担：适配 MCP 清理请求到公开批注清理能力，保留按项目清理与幂等回执。

### 目标契约

在 消费者/接入边界迁移后保持其只负责参数、路由、回执与错误映射；补纯空白输入测试，明确“项目不存在”与“空 annotation set”回执含义，不把无项目判成编译故障。

### 审查基线与实现差距

Gateway 清理路径调用 DesignReview clear，幂等回执和工具注册与设计一致；缺少纯空白 project 输入的直接测试，不存在项目时返回空集合回执且不编译项目。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

Gateway 保留 Domain；DesignReview public clear behavior 不变，只在适配依赖变化时激活。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

空白拒绝、未知项目幂等回执、工具注册及正常清理均有直接测试；运行 MCP clear tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
