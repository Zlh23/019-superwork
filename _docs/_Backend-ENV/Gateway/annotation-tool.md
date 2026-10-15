# annotate_workspace 工具（已退役）

实现 Interface：`serveAnnotations()`

实现文件：`Backend ENV/src/Gateway/mcpAnnotationTool.ts`

**当前状态：** 工具已退役。`serveAnnotations()` 不再加载项目、不再验证目标、不读写 AnnotationSet；它对所有输入立即返回确定性的 MCP 错误，告知调用者 `annotate_workspace` 已退役并应使用源码批注。工具描述符（`ANNOTATE_WORKSPACE_TOOL`）暂时保留，以便 G-04 在清理 MCP 路由注册时一并移除。

## 退役行为

- 调用 `serveAnnotations(id, args)` 立即返回 JSON-RPC result：
  ```json
  {
    "ok": false,
    "reason": "annotate_workspace 已退役：Agent 批注现在记录在源码中的 workspace-annotation marker 与 workspace-annotations YAML block；请使用源码编辑提交批注，而不是本 MCP 工具。"
  }
  ```
- `isError` 标记为 `true`；`content` 为上述 JSON 字符串的 `text` 项。
- 不读取文件系统、不编译项目、不调用 DesignReview store、不产生副作用。
- 不验证 `project`、`annotations` 或其他参数；所有参数值都被忽略。

## 迁移边界

- Agent 新增、修改、删除批注：使用普通源码编辑，在项目文档中维护 workspace-annotation marker 与 workspace-annotations YAML block。
- 批注事实的唯一来源：项目源码文件中的批注记录；不再通过 MCP `annotate_workspace` 提交。
- 旧 AnnotationSet Store（`replaceAnnotationSet`）仍然由其他设计单元（如 clear/read 工具）使用，直到它们各自退役/清理。
- G-04 负责从 `tools/list` 与路由分发中移除 `annotate_workspace` 注册；本设计（G-01）只负责将 handler 退役为确定性错误。

## 保留的导入/导出形状

`ANNOTATE_WORKSPACE_TOOL` 和 `serveAnnotations` 的导出名称与签名保持不变，以维持 G-04 的 `mcpRoute.ts` 编译：

```typescript
// mcpRoute.ts (G-04 owned, not changed here)
import { ANNOTATE_WORKSPACE_TOOL, serveAnnotations } from "@backend/Gateway/mcpAnnotationTool";
```

## 伪代码

```pseudo
serveAnnotations()
  $ 忽略 id/args 并返回确定性退役错误 : mcpAnnotationTool.ts
```

## 测试预期

- 对任意输入调用 `serveAnnotations(id, args)`，返回 `isError: true` 且 result 文本包含“已退役”。
- 调用不创建、替换或清除内存中的 AnnotationSet。
- 不依赖 Workspace、Compiler 或 DesignReview store 的内部状态。

## 重构目标与实现迁移（历史记录）

该设计原本承担：将 MCP annotate 参数映射到项目快照及公开批注提交能力，包装成功/失败回执，不实现领域批注规则。

### 目标契约（历史）

把工具作为薄 MCP adapter：参数规范化→Workspace `submitAnnotations()`→DesignReview `submitAnnotationSet()`→MCP 回执。

### 退役决策

用户确认的架构决定退役旧 AnnotationSet 提交路径。Agent 批注改为项目源码中的 workspace-annotation marker 与 workspace-annotations YAML block；批注事实来自源码而非 MCP 提交的 AnnotationSet。本工具作为过渡期确定性错误返回，直到 G-04 完成路由清理。

### 依赖与责任

- G-04 负责从 MCP 工具清单与路由分发中移除 `annotate_workspace`。
- 本设计（G-01）只负责 `mcpAnnotationTool.ts` 的实现退役。
- 相邻设计的私有实现不属于当前任务。

### 交付依据

- `serveAnnotations()` 对任意输入立即返回退役错误。
- 不加载 Workspace、不验证目标、不读写 AnnotationSet state。
- 工具描述符与导出形状保持编译兼容，直到 G-04 清理。
- 更新本设计文档描述退役行为与迁移边界。
- 添加直接测试证明退役 handler 返回错误且不产生副作用。
