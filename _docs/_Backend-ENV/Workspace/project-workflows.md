# 项目用例编排

实现 Interface：`listProjects() → {{ProjectCatalog}}`、`loadProject() → {{ProjectSnapshot}}`、`projectFlow() → {{FlowProjection}}`、`validateProject() → {{ValidationOutcome}}`

实现文件：`Backend ENV/src/Workspace/catalogRoot.ts`、`Backend ENV/src/Workspace/compileProject.ts`、`Backend ENV/src/Workspace/projectDiscovery.ts`、`Backend ENV/src/Workspace/projectPath.ts`、`Backend ENV/src/Workspace/projectRequest.ts`、`Backend ENV/src/Workspace/projects.ts`、`Backend ENV/src/Workspace/validateWorkspaceDocs.cjs`、`Backend ENV/src/Workspace/prepareWorkspaceModel.cjs`、`Backend ENV/src/shared/compilationFiles.cjs`

Workspace 是跨 Domain 的唯一用例编排者。列表用例委托项目发现；项目读取按固定次序请求文档模型、文件规则和编译结果；响应组装只组合这些结果，不重复实现其业务判断。项目路径只允许 projects 根目录的直接子目录，且必须具有 `_docs/__Project.md`；路径解析不能接受用户提供的绝对路径或目录分隔符。流程查看请求先验证 ViewState，再从编译结果选择合法 StageMap 页面或 Control Flow 投影；客户端不能提交 source、IR 或权威步骤。StageMap 的父页面拓扑来自同一已编译模型，所有几何由 UI 计算。跨域调用只使用其他 Domain 明确声明的公开 Interface：`compileFlow.cjs` 提供编译、校验与阅读模型操作，`flow/project.ts` 提供 `project(ir, viewState)`；FileRules 只通过 `public.cjs` 提供文件规则操作。Workspace 不导入 `flow/internal/`。

## 伪代码

```pseudo
listProjects() → {{ProjectCatalog}}
  Workspace 项目发现并排序 → ProjectCatalog : projectDiscovery.ts

loadProject() → {{ProjectSnapshot}}
  $ 校验项目名并解析 projects 根目录下的直接子目录 : projects.ts
  ProjectDocuments.readProject() → {{ProjectDocumentModel}} : compileProject.ts
  FileRules.prepareSourceOwnership() → {{SourceOwnershipContext}} : prepareWorkspaceModel.cjs
  FileRules.validateDocumentRules() → {{FileRuleReport}} : compileProject.ts
  Compiler.compileFlow() → {{CompiledFlow}} : compileProject.ts
  $ 组合 ProjectSnapshot、源码归属与流程诊断 : compileProject.ts

projectFlow() → {{FlowProjection}}
  $ 复用本次请求的 ProjectSnapshot 与 FlowIR，校验阅读选择 : projectRequest.ts
  Compiler.project() → {{FlowViewModel}} : projectRequest.ts
  $ 组合 FlowProjection 响应并交给 Gateway；浏览器自行计算场景几何 : projectRequest.ts

validateProject() → {{ValidationOutcome}}
  ProjectDocuments.readProject() → {{ProjectDocumentModel}} : validateWorkspaceDocs.cjs
  FileRules.validateDocumentRules() → {{FileRuleReport}} : validateWorkspaceDocs.cjs
  FileRules.validateStageInterfaceCoverage() → {{FileRuleWarnings}} : validateWorkspaceDocs.cjs
  Compiler.compileFlow() → {{CompiledFlow}} : validateWorkspaceDocs.cjs
  $ 组合文档、源码归属与流程诊断 → ValidationOutcome : compileProject.ts
```

工作区用例不得把公开用例职责下沉到 Compiler，也不得允许被调用 Domain 回调 Workspace。

`projectFlow()` 的错误区分输入形状错误与编译或目标不成立；`loadProject()` 和 `projectFlow()` 的中间对象仅属于请求，不建立跨请求缓存。
