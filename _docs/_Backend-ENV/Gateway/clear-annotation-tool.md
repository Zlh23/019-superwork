# clear_workspace_annotations 工具（已退役）

实现 Interface：`serveClearAnnotations()`

实现文件：`Backend ENV/src/Gateway/mcpClearAnnotationsTool.ts`

**当前状态：** 工具已退役。`serveClearAnnotations()` 不再调用 DesignReview clear、不读取/清除 AnnotationSet、不验证 project 参数；它对所有输入立即返回确定性的 MCP 错误，告知调用者 `clear_workspace_annotations` 已退役并应使用源码编辑清除批注。工具描述符（`CLEAR_WORKSPACE_ANNOTATIONS_TOOL`）暂时保留，以便 G-04 在清理 MCP 路由注册时一并移除。

## 退役行为

- 调用 `serveClearAnnotations(id, args)` 立即返回 JSON-RPC result：
  ```json
  {
    "ok": false,
    "reason": "clear_workspace_annotations 已退役：Agent 批注现在记录在源码中的 workspace-annotation marker 与 workspace-annotations YAML block；请使用源码编辑清除批注，而不是本 MCP 工具。"
  }
  ```
- `isError` 标记为 `true`；`content` 为上述 JSON 字符串的 `text` 项。
- 不读取文件系统、不调用 DesignReview clear/get、不读写 AnnotationSet Store、不产生任何副作用。
- 不验证 `project` 参数；所有参数值都被忽略。

## 迁移边界

- Agent 新增、修改、删除批注：使用普通源码编辑，在项目文档中维护 workspace-annotation marker 与 workspace-annotations YAML block。
- 批注事实的唯一来源：项目源码文件中的批注记录；不再通过 MCP 工具提交或清除 AnnotationSet。
- G-04 负责从 `tools/list` 与路由分发中移除 `clear_workspace_annotations` 注册；本设计（G-03）只负责将 handler 退役为确定性错误。

## 保留的导入/导出形状

`CLEAR_WORKSPACE_ANNOTATIONS_TOOL` 和 `serveClearAnnotations` 的导出名称与签名保持不变，以维持 G-04 的 `mcpRoute.ts` 编译：

```typescript
// mcpRoute.ts (G-04 owned, not changed here)
import { CLEAR_WORKSPACE_ANNOTATIONS_TOOL, serveClearAnnotations } from "@backend/Gateway/mcpClearAnnotationsTool";
```

## 伪代码

```pseudo
serveClearAnnotations()
  $ 忽略 id/args 并返回确定性退役错误 : mcpClearAnnotationsTool.ts
```

## 测试预期

- 对任意输入调用 `serveClearAnnotations(id, args)`，返回 `isError: true` 且 result 文本包含"已退役"。
- 调用不创建、不替换、不清除内存中的 AnnotationSet。
- 不依赖 Workspace、Compiler 或 DesignReview store 的内部状态。
- 直接测试：`Backend ENV/test/lib/gateway/mcpClearAnnotations.retired.test.mjs`

## 重构目标与实现迁移（历史记录）

该设计原本承担：适配 MCP 清理请求到公开批注清理能力，保留按项目清理与幂等回执。

### 目标契约（历史）

Gateway 清理路径调用 DesignReview clear，幂等回执和工具注册与设计一致。

### 退役决策

用户确认的架构决定退役旧 AnnotationSet 操作路径。Agent 批注改为项目源码中的 workspace-annotation marker 与 workspace-annotations YAML block；批注事实来自源码而非 MCP 操作的 AnnotationSet。本工具作为过渡期确定性错误返回，直到 G-04 完成路由清理。

### 依赖与责任

- G-04 负责从 MCP 工具清单与路由分发中移除 `clear_workspace_annotations`。
- 本设计（G-03）只负责 `mcpClearAnnotationsTool.ts` 的实现退役。
- 相邻设计的私有实现不属于当前任务。

### 交付依据

- `serveClearAnnotations()` 对任意输入立即返回退役错误。
- 不调用 DesignReview clear/get、不读取/清除 AnnotationSet state。
- 工具描述符与导出形状保持编译兼容，直到 G-04 清理。
- 更新本设计文档描述退役行为与迁移边界。
- 添加直接测试证明退役 handler 返回错误且不产生副作用。
