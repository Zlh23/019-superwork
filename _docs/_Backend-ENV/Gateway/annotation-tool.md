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
