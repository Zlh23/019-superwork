# annotate_workspace 工具

实现 Interface：`serveAnnotations()`

实现文件：`Backend ENV/src/Gateway/mcpAnnotationTool.ts`

Agent 一次提交完整批注集合。工具验证语义目标并原子替换该项目的上一轮批注；前端自行解析目标和布局，不接受绝对坐标或箭头路径。

## 输入契约

- `project`：必填项目目录名。
- `title`：可选集合标题，缺省为“Agent 注释”。
- `annotations`：必填非空数组，顺序即 UI 稳定编号顺序。
- 每条 annotation 必须含 `message` 与至少拥有一个语义字段的 `target`。
- `kind` 可为 `debug / description`，缺省为 `debug`。debug 可带 solutions；description 禁止带 solutions；其他类型拒绝。
- `id` 和 `title` 可省略；Backend 按数组顺序补齐。
- `severity` 可为 `note / suggestion / warning`；它表达语义等级，不控制颜色。
- `placement` 可为 `auto / top / right / bottom / left`；它是偏好，不是绝对位置。

Agent 不得提交 x/y、矩形、CSS selector、DOM 路径或箭头曲线。跨页面定位使用 Environment、Domain、InternalFile、Interface、Stage，或由当前项目编译器提供并验证的 `stepId` / `flowElementId`。

## 调用示例

```json
{
  "project": "010-my-ai-workspace",
  "title": "布局优化建议",
  "annotations": [
    {
      "id": "diagram-density",
      "title": "图面过密",
      "kind": "debug",
      "message": "此处节点与连线竞争同一空间，建议扩大纵向间隔。",
      "severity": "suggestion",
      "placement": "right",
      "target": {
        "environment": "UI",
        "domain": "Diagram",
        "internalFile": "scene-layout",
        "interface": "renderFlow"
      }
    }
  ]
}
```

## 输出与原子性

- 成功：`{ "ok": true, "setId": "...", "count": 1 }`。
- 失败：`{ "ok": false, "reason": "..." }`，同时 MCP tool result 标记为 error。
- 只有整组验证成功才替换旧集合；部分成功不是合法状态。
- 再次调用表示提交新一轮完整评审，不是向旧集合追加。

## 伪代码

```pseudo
serveAnnotations()
  $ 校验 project、集合标题和每条批注的语义目标 : mcpAnnotationTool.ts
  DesignReview.replace AnnotationSet : mcpAnnotationTool.ts
  Mcp.out AnnotationReceipt : mcpAnnotationTool.ts
```

## 重构目标与实现迁移

该设计承担：将 MCP annotate 参数映射到项目快照及公开批注提交能力，包装成功/失败回执，不实现领域批注规则。

### 目标契约

把工具作为薄 MCP adapter：参数规范化→Workspace `submitAnnotations()`→DesignReview `submitAnnotationSet()`→MCP 回执；Workspace 持有项目读取/编译和跨 Domain 顺序，DesignReview 持有目标闭合、规范化与原子替换。明确 error 包装、默认字段及失败不部分写入。测试工具入口而非只测下游 Store，并覆盖错误映射/完整成功链。

### 审查基线与实现差距

MCP annotate 伪代码漏写实际先 `Workspace.loadProject()` 再全量 target validation、最后原子替换；没有专门工具外壳测试，severity 默认值未在本设计重复声明。批注业务状态属于 DesignReview。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

服从 [call-structure](../Compiler/call-structure.md)/[annotation-session](../DesignReview/annotation-session.md) 的身份与目标校验入口；不修改 DesignReview 私有实现或自行改变 schema。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

伪代码、schema、生产调用链和失败回执相符；非法一个目标也不部分替换；运行 MCP annotation tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
