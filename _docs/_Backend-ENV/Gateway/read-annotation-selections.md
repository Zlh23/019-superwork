# read_workspace_annotation_selections 工具（已退役）

实现 Interface：`serveAnnotationSelections()`

实现文件：`Backend ENV/src/Gateway/mcpAnnotationSelectionsTool.ts`

**当前状态：** 工具已退役。`serveAnnotationSelections()` 不再加载项目、不再读取 AnnotationSet、不投影选择视图；它对所有输入立即返回确定性的 MCP 错误，告知调用者 `read_workspace_annotation_selections` 已退役并应直接从项目文件查看批注与方案选择。工具描述符（`READ_ANNOTATION_SELECTIONS_TOOL`）暂时保留，以便 G-04 在清理 MCP 路由注册时一并移除。

## 退役行为

- 调用 `serveAnnotationSelections(id, args)` 立即返回 JSON-RPC result：
  ```json
  {
    "ok": false,
    "reason": "read_workspace_annotation_selections 已退役：Agent 批注现在记录在源码中的 workspace-annotation marker 与 workspace-annotations YAML block；请直接在项目文件中查看批注与方案选择，而不是调用本 MCP 工具。"
  }
  ```
- `isError` 标记为 `true`；`content` 为上述 JSON 字符串的 `text` 项。
- 不读取文件系统、不加载 Workspace、不调用 DesignReview store、不产生任何副作用。
- 不验证 `project` 参数；所有参数值都被忽略。

## 迁移边界

- Agent/Human 查看批注与方案选择：直接在项目文件中查看 workspace-annotation marker 与 workspace-annotations YAML block；或经 App Bridge `GET /api/annotations` 获取编译后的 AnnotationView。
- 批注事实的唯一来源：项目源码文件中的批注记录；不再通过 MCP `read_workspace_annotation_selections` 查询 AnnotationSet Store。
- G-04 负责从 `tools/list` 与路由分发中移除 `read_workspace_annotation_selections` 注册；本设计（G-06）只负责将 handler 退役为确定性错误。

## 保留的导入/导出形状

`READ_ANNOTATION_SELECTIONS_TOOL` 和 `serveAnnotationSelections` 的导出名称与签名保持不变，以维持 G-04 的 `mcpRoute.ts` 编译：

```typescript
// mcpRoute.ts (G-04 owned, not changed here)
import { READ_ANNOTATION_SELECTIONS_TOOL, serveAnnotationSelections } from "@backend/Gateway/mcpAnnotationSelectionsTool";
```

## 伪代码

```pseudo
serveAnnotationSelections()
  $ 忽略 id/args 并返回确定性退役错误 : mcpAnnotationSelectionsTool.ts
```

## 测试预期

- 对任意输入调用 `serveAnnotationSelections(id, args)`，返回 `isError: true` 且 result 文本包含"已退役"。
- 调用不读取 AnnotationSet Store、不加载项目、不产生副作用。
- 不依赖 Workspace、Compiler 或 DesignReview store 的内部状态。
- 直接测试：`Backend ENV/test/annotation/mcpAnnotationSelections.retired.test.mjs`

## 重构目标与实现迁移（历史记录）

该设计原本承担：将当前批注集合及方案选择投影为 MCP 只读查询结果，不修复或修改领域状态。

### 目标契约（历史）

明确 read model 的原子关系：已选 id 必须能映射 solution；无选择/空集合时字段如何为空；若内部状态不一致如何 fail/normalize。保留此工具只读、不承担修复 Store 状态。补输入失败、空状态、选中与未选投影测试。

### 退役决策

用户确认的架构决定退役旧 AnnotationSet 操作路径。Agent 批注改为项目源码中的 workspace-annotation marker 与 workspace-annotations YAML block；批注事实来自源码而非 MCP 操作的 AnnotationSet。本工具作为过渡期确定性错误返回，直到 G-04 完成路由清理。

### 依赖与责任

- G-04 负责从 MCP 工具清单与路由分发中移除 `read_workspace_annotation_selections`。
- 本设计（G-06）只负责 `mcpAnnotationSelectionsTool.ts` 的实现退役。
- 相邻设计的私有实现不属于当前任务。

### 交付依据

- `serveAnnotationSelections()` 对任意输入立即返回退役错误。
- 不读取 AnnotationSet Store、不加载 Workspace、不投影选择视图。
- 工具描述符与导出形状保持编译兼容，直到 G-04 清理。
- 更新本设计文档描述退役行为与迁移边界。
- 添加直接测试证明退役 handler 返回错误且不产生副作用。
