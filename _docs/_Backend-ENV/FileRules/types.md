# FileRules Types

## SourceOwnershipContext

类别：Opaque domain context。

由 FileRules `prepareSourceOwnership()` 创建，Workspace 在同一项目请求中仅将它原样传给 FileRules `validateDocumentRules()`。Workspace 不读取、不修改、不序列化其内部字段；调用结束后不得跨请求保存或复用。

该类型故意不暴露 FileRules 内部索引、Map/Set、owner 记录或文件扫描细节。若 Workspace 需要新的派生事实，应通过一个明确的 FileRules Interface 返回，而不是读取该上下文的私有结构。

## SourceOwnershipInput

类别：结构体。

| 字段 | 类型 | 可选 | 含义 |
|---|---|---|---|
| `projectDir` | `string` | 否 | 已解析的项目根目录。 |
| `environments` | `EnvironmentDoc[]` | 否 | ProjectDocuments 生成的 Environment/Domain 文档模型。 |
| `options` | `{ enforceDomainLayout: boolean }` | 否 | 文件规则选项；生产工作流启用 Domain 布局检查。 |

## StageInterfaceCoverageInput

类别：结构体。

| 字段 | 类型 | 可选 | 含义 |
|---|---|---|---|
| `environments` | `EnvironmentDoc[]` | 否 | 当前项目的 Environment/Domain 文档模型。 |
| `blocks` | `unknown[]` | 否 | Compiler 生成的纯 Stage 投影块数据。 |

## FileRuleWarnings

类别：结构体。

| 字段 | 类型 | 可选 | 含义 |
|---|---|---|---|
| `warnings` | `string[]` | 否 | Stage 覆盖扫描产生的非阻断警告。 |
