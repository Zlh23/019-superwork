# Prepare Source Ownership

实现 Interface：`prepareSourceOwnership() → {{SourceOwnershipContext}}`

实现文件：`Backend ENV/src/FileRules/public.cjs`、`Backend ENV/src/FileRules/sourceOwnership.cjs`

Workspace calls this public FileRules operation after ProjectDocuments has produced the environment/domain model. Its call input uses the `SourceOwnershipInput` shape. FileRules applies the unique source ownership and directory rules, records resolved source paths and line counts onto the model as currently required by the project response, and returns an opaque context for the same request's later `validateDocumentRules()` call.

The context is owned by FileRules. Workspace must pass it through without inspecting it; raw source indexes, canonical path maps, claim records and filesystem traversal stay private. This interface does not expose `sourceOwnership.cjs` or grant callers the ability to author ownership records.

`projectDir` is the real project root. `environments` is the current `ProjectDocumentModel.environments` array. `options.enforceDomainLayout` controls whether declared Domain directory membership is checked; Workspace's production workflow sets it to `true`. The returned object is request-local and must not be persisted.

## 伪代码

```pseudo
prepareSourceOwnership() → {{SourceOwnershipContext}}
  $ 展开并校验源码 owner 声明、Environment/Domain 路径与唯一认领 : sourceOwnership.cjs
  $ 回填解析后的文件路径及真实行数 : sourceOwnership.cjs
  $ 返回供同次 FileRules.validateDocumentRules() 消费的不透明上下文 : public.cjs
```
