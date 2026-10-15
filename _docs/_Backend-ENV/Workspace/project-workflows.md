# 项目用例编排

实现 Interface：`listProjects() → {{ProjectCatalog}}`、`loadProject() → {{ProjectSnapshot}}`、`projectFlow() → {{FlowProjection}}`、`validateProject() → {{ValidationOutcome}}`、`readAnnotationView() → {{WorkspaceOutcome<AnnotationView>}}`、`selectAnnotationSolution() → {{WorkspaceOutcome<AnnotationView>}}`

实现文件：`Backend ENV/src/Workspace/catalogRoot.ts`、`Backend ENV/src/Workspace/compileProject.ts`、`Backend ENV/src/Workspace/projectDiscovery.ts`、`Backend ENV/src/Workspace/projectPath.ts`、`Backend ENV/src/Workspace/projectRequest.ts`、`Backend ENV/src/Workspace/projects.ts`、`Backend ENV/src/Workspace/validateWorkspaceDocs.cjs`、`Backend ENV/src/Workspace/prepareWorkspaceModel.cjs`、`Backend ENV/src/shared/compilationFiles.cjs`

测试文件：`Backend ENV/test/lib/workspace/annotationView.test.mjs`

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
  $ 汇集文档、源码归属与流程诊断 : compileProject.ts
  $ 归一 status、errors、warnings → ValidationOutcome : compileProject.ts

readAnnotationView() → {{WorkspaceOutcome<AnnotationView>}}
  $ 安全解析项目路径并读取当前 ProjectDocumentModel : compileProject.ts
  DesignReview.validateSourceAnnotations(model.sourceAnnotations) → {{AnnotationRuleResult}} : compileProject.ts
  Compiler.compileFlow(model.source) → {{CompiledFlow}} : compileProject.ts
  Compiler.project(ir, viewState) → {{FlowViewModel}} : compileProject.ts
  Compiler.projectSourceAnnotations(viewModel.sequenceModel, model.sourceMap, model.sourceAnnotations) → {{FlowAnnotationTarget[]}} : compileProject.ts
  $ 每条源码批注至少产生 document target；Flow target 仅由 C-04 facade 唯一确定时追加 : compileProject.ts
  $ sourceRevision 原样透传 : compileProject.ts

selectAnnotationSolution() → {{WorkspaceOutcome<AnnotationView>}}
  $ 读取同一项目的 ProjectDocumentModel；比较 request.sourceRevision : compileProject.ts
  DesignReview.validateAnnotationSelection(model.sourceAnnotations, request.annotationKey, request.solutionId) → {{AnnotationRuleResult}} : compileProject.ts
  ProjectDocuments.prepareAnnotationSelectionWrite(model, request.annotationKey, request.solutionId) → {{SourceUpdateCandidate}} : compileProject.ts
  Compiler.compileFlow(candidate.source) → {{CompiledFlow}} : compileProject.ts
  $ 校验候选批注语义；准备候选 ownership 并由 validateWorkspaceDocs 调用 FileRules/Compiler 完整规则 : compileProject.ts
  ProjectDocuments.commitSourceUpdate(docsDir, candidate) → {{SourceCommitResult}} : compileProject.ts
  $ 把成功/领域失败作为 WorkspaceOutcome 返回；Gateway 负责 HTTP 映射 : compileProject.ts
```

工作区用例不得把公开用例职责下沉到 Compiler，也不得允许被调用 Domain 回调 Workspace。

`projectFlow()` 的错误区分输入形状错误与编译或目标不成立；`loadProject()` 和 `projectFlow()` 的中间对象仅属于请求，不建立跨请求缓存。

## 重构目标与实现迁移

该设计承担：按明确顺序编排项目目录、读取、编译、规则检查和投影，构造快照/验证结果并保持请求内复用。

### 目标契约

让每个 Workspace 用例按生产调用图描述 read→compile→prepare→FileRules→snapshot/outcome；明确校验失败、装配失败、成功且带 warning 的结果形态和通知触发条件。更新真实路径归属；补直接失败路径验证。核实 Compiler 是否实际读取快照文件，并据证据修订 shared-contracts 使用限制的集成建议。

Agent 不通过 MCP 提交/清除批注集合；新增、编辑、删除批注均作为普通项目源码修改。Human 在 UI 选择方案时，目标用例读取当前 ProjectSnapshot，校验对全部受编译文件路径和字节计算的非空 sourceRevision、项目级唯一 annotationKey 与候选 solutionId；调用 DesignReview 校验选择规则；调用 ProjectDocuments 仅更新 `workspace-annotations` YAML record 的 `selectedSolutionId`，生成候选文档并重新编译验证；原修订仍匹配时才单文件原子提交。修订已变化返回冲突，非法批注/方案返回可定位校验错误，I/O 失败不修改源文件；失败后 UI 保留旧选择并可刷新重试。Gateway 只适配 App Bridge；旧 MCP annotation/clear/read-selection 工具按各自卡片退役。

目标 Interface 由 Workspace 唯一编排：`readAnnotationView() → WorkspaceOutcome<AnnotationView>` 和 `selectAnnotationSolution() → WorkspaceOutcome<AnnotationView>`。运行时参数与字段见 `AnnotationChoiceRequest`。读取先验证 source record 结构和 DesignReview 语义；对每条有效批注保留带 sourceFile/anchorRange 的 document target。Compiler 错误时仍返回 document targets，不生成 Flow targets；Compiler 成功时仅由 C-04 facade 对同一源码范围唯一对应的实际 Flow 语义元素追加 Flow target。source annotation key 是权威身份，viewTargets 只属于本次阅读快照。选择依次检查旧 revision、调用 DesignReview 规则、让 ProjectDocuments 构造候选、验证候选批注语义并由 `validateWorkspaceDocs()` 协调 Compiler 与 FileRules、让 ProjectDocuments 提交时再次比较 revision；任何一步失败都不得写源文件。成功结果携带新 sourceRevision 和候选源码重新投影的 SourceAnnotation 列表。Gateway 独占领域结果到 HTTP 状态及错误 envelope 的映射。

### 审查基线与实现差距

`compileProject.ts:51-65` 实际先读取、编译，再经 prepare/validate 运行 FileRules；独立文档校验也先编译再查规则。设计伪代码给出的顺序及 `projectPath.ts`、`validateWorkspaceDocs.cjs` 实现映射不准确；projectRequest 400/422、非法项目名和缺 Project 文档缺少直接测试证据。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

依赖 ProjectDocuments、FileRules、Compiler、DesignReview 的已确认输入/输出；WorkspaceOutcome 表达领域失败，不把协议错误映射搬入 Workspace。ProjectDocuments 的候选 prepare/commit 仅从其 Environment 已声明的 `readProject.cjs` 公共入口导入。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

伪代码顺序与源码调用链一致，失败/通知场景与 MCP/App Bridge 约定一致；有直接负例。运行 Workspace/Gateway 验证测试和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## B-03 交付记录（2026-10-15）

- 初稿由 Cursor case `eb01df1d-8dce-43fb-9863-a534044e1003` 生成，首次独立验证未通过：定向测试 7 项/5 项失败，typecheck 报 `TS2322`；Workspace 返回 HTTP status、遗漏候选 FileRules 验证、错误导入 ProjectDocuments 私有/不存在导出。Cursor 的设计文档 IDE Edit 调用报错后未停止，主 Agent记录 major issue 并接手修正。ProjectDocuments public API 缺口已在独立 B-01 correction commit `5017f69` 解决。
- 主 Agent修正：Workspace 现在通过 `WorkspaceOutcome<T>` 返回领域错误，不映射 HTTP；`readAnnotationView()` 先验证源码批注，Flow 编译失败时保留 document targets；选择写回使用 ProjectDocuments Environment 的公共入口，验证候选批注、Compiler 和 `validateWorkspaceDocs()`/FileRules 后才提交原子写回。
- 直接测试：`Backend ENV/test/lib/workspace/annotationView.test.mjs` 使用可清理临时项目，覆盖 document target/无 Flow 匹配、坏输入、过期 revision、无效选择、候选 FileRules/编译拒绝且不写、成功提交、写入失败领域结果。
- 主 Agent独立验证：定向测试 8/8；Backend typecheck 通过；B-01 public entry 测试 5/5、C-04 Flow projection 测试 8/8、静态依赖图 2/2、`git diff --check` 通过。Workspace 文档 validator 测试 49/51；仍有计划错误数断言与跨设计 fixture 诊断，文档验证保持未通过。Backend 全量测试未运行，既有最新结果仍为 314 项中 300 通过、14 失败。

### 主 Agent 集成核对（2026-10-16）

- 把 `实现文件` 与 `测试文件` 声明拆成独立字段，避免文档解析器把分号后的测试路径并入源码路径；W-01 结果归一调用标记为 B-03 唯一 `compileProject.ts` owner 中的协调调用点，纯归一实现仍由 W-01 独占。
- 限定实时文档验证复核后，Workspace 的 `compilationFiles.cjs` 缺文件/归属诊断已消失；全局仍有其他跨设计文档错误，validator 为 `ok=false`，不代表 B-03 或文档验证整体通过。
