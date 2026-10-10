# Layout · Types

使用 ProjectDoc、EnvironmentDoc、EnvDomain、DomainInterface、TypesCatalog、TestStatus 与 WorkspaceViewState。

## InterfaceBodyStep

伪代码读面与展开投影的目标契约使用同一条编译步骤：`kind` 为 `pseudo / call / note`，`text` 为正文，`depth` 为可选缩进深度，`sourceFile` 为可选源码归属，`stepId` 为编译器生成的稳定步骤身份。UI 类型中的 `stepId` 可选；当前文档快照和历史数据均可能缺失该字段（STRUCT-07），缺失时不得按行号或 DOM 次序伪造身份。
