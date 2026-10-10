# read_workspace_annotation_selections 工具

实现 Interface：`serveAnnotationSelections()`

实现文件：`Backend ENV/src/McpServer/mcpAnnotationSelectionsTool.ts`

## 简要描述

Agent 只读查询指定项目当前批注、候选解决方案及 Human 的选择；未选明确返回 null。

## 伪代码

```pseudo
serveAnnotationSelections()
  $ 校验 project 并读取当前 AnnotationSet : mcpAnnotationSelectionsTool.ts
  $ 投影问题、solutions 与 selectedSolutionId : mcpAnnotationSelectionsTool.ts
  Mcp.out AnnotationSelectionView : mcpAnnotationSelectionsTool.ts
```
