# Documents · Types

使用 ProjectDoc、EnvironmentDoc、EnvDomain、DomainInterface、TypesCatalog、TestStatus 与 WorkspaceViewState。

## InterfaceBodyStep

字段依据：`UI ENV/src/shared/bridge/appBridge.ts`（App Bridge DTO）。UI wire 步骤类型，由 Documents 组件消费，不是 Diagram 内部投影类型。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| kind | "pseudo" \| "call" \| "note" | 种类判别 |
| text | string | 文本内容 |
| depth? | number | depth |
| stepId? | string | 后端投影的稳定步骤身份 |
| sourceFile? | string | canonical source path（完整路径，不是 basename） |

## DesignReading

字段依据：`Backend ENV/src/ProjectDocuments/parseDocParts.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| features | Feature[] | 可折叠卡片集合，每个 Feature 包含 title、markdown、children；无独立简介字段 |
