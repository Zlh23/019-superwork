# Documents · Types

使用 ProjectDoc、EnvironmentDoc、EnvDomain、DomainInterface、TypesCatalog、TestStatus 与 WorkspaceViewState。

## InterfaceBodyStep

字段依据：`UI ENV/src/Diagram/geometry/layout/expandInterfaceInScene.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| kind | "pseudo" \| "call" \| "note" | 种类判别 |
| text | string | 文本内容 |
| depth? | number | depth |
| stepId? | string | 内部步骤身份 |
| index? | number | 当前题目序号 |

## DesignReading

字段依据：`Backend ENV/src/ProjectDocuments/parseDocParts.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| intro | string | 开头简述 |
| sections | DesignSection[] | 可折叠主题集合 |
