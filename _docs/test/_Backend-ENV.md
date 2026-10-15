environment Backend ENV
  pretest Node 服务监听 9765
  pretest projects 根目录可读
  pretest 非法项目名被 safeProjectDir 拒绝

  domain Workspace
    listProjects()
      [x] 只列有效项目
        in: projects root
        out: sorted ProjectCatalog
        note: 隐藏目录和缺少 _docs/__Project.md 的目录被过滤
    resolveProject()
      [x] 防止路径穿越
        in: project name
        out: ProjectPath or empty
        note: 空值、分隔符和 .. 被拒绝

  domain Gateway
    serveValidate()
      [x] validate_project 委托 Compiler 并在通过后刷新 UI
        in: ValidationRequest
        out: ValidationResult
        note: 失败不发布 project-update

## 文档驱动重构验证（尚未运行）

以下是目标契约场景，不能将文档更新或静态审查标为通过。实现单元须补充实际输入、断言与命令，并按类型/接口/源码归属和真实用户旅程分别记录结果。

### FileRules / source-ownership

- [ ] 以 [source-ownership](../_Backend-ENV/FileRules/source-ownership.md) 的正式输入与当前生产入口验证：建立请求内源码归属索引，展开精确/glob 认领、路径与真实行数，向 Workspace 提供可透传的 ownership context。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：测试断言真实非空的归属路径/行数，三个错误场景各自能失败；设计列出 wrapper；FileRules facade 仍是生产跨域入口。运行 FileRules 相关测试和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### ProjectDocuments / source-assembly（源码批注增量）

- [ ] 固定输入集合只包括装配实际读取的 Project/Bridge/Environment 文件与贡献伪代码体的 Domain 实现 Markdown；不读取这些文件的内部设计、测试和未声明 Markdown 不扫描。
- [ ] 正例：单文件多个 marker/record、跨文件重复 key 检出、Unicode anchor 的 UTF-8 半开 byte ranges 与原文一致；空批注仍产生非空 sourceRevision，改任一受编译文件原始字节则修订变化。
- [ ] 负例：缺失/重复 marker、缺失/重复/孤立 YAML record、重复或非法 YAML block、anchor 不再紧邻/不精确、非法字段均产生带 source path 的诊断；任一错误不得静默产生不完整有效模型。
- [ ] Controlled Flow 装配结果移除 `workspace-annotations` YAML fence；原 `loadProjectSource()` string 消费者保持兼容。该卡仅验证源文件事实，不验证 Compiler view target、App Bridge 写回或 UI 展示。

### ProjectDocuments / document-projection（源码批注阅读投影增量）

- [x] 顶层精确 `workspace-annotations` YAML fence 从 Project、Environment、Domain 主文件及内部设计阅读投影剔除；marker/原文保留，嵌套、未闭合和带额外 info token 示例保留，派生字段不泄漏 YAML 内容。临时 fixtures 覆盖四类文档及测试树；真实工作区投影不变。主 Agent 独立运行 `node --test "Backend ENV/test/lib/_docs/parseDocParts.test.mjs"`（16/16）、source-annotation 两文件测试（24/24）、Backend typecheck 和 `git diff --check`，均退出码 0。
- [ ] Backend 全量测试未通过：270 项，255 pass、15 fail。含 Workspace validator 两处断言仍期望 14 条错误、当前实测 41 条；以及 OpenAPI、FileRules、Compiler/Flow 等设计断言。该问题留作相关卡/总体验收处理，不标成本卡通过证据。详情见 [document-projection 交付记录](../_Backend-ENV/ProjectDocuments/document-projection.md)。

### Compiler / flow-projection（StageMap 输入根类型）

- [x] 以真实 parse → `buildStageTopologyPages()` 生产路径验证：每个实际 Stage 输入端口由 `ids.inputs` 生成唯一 ID，并在 `inputKinds` 下得到对应的 `scope` 或 `in`；直接由 `scope Domain.behavior()` 与 `in Domain.interface()` 构造的 IR 能区分两种类型。
### Gateway / app-bridge（G-02 StageMap wire-contract increment）

- [ ] StageMap legacy `controlPortOrder`（inputs string[] / outputs {eventLabel,condition}[]）HTTP 请求验证通过，返回 200 并 echo 原值
- [ ] StageMap sibling `controlPortOrderByIdentity`（inputs {domain,interface}[] / outputs {domain,interface,condition}[]）HTTP 请求验证通过，返回 200 并 echo 原值
- [x] `projectRequest` 的两个字段同时非空时，在 `loadProject()` 之前返回 400；两个字段省略时不会被误拒。
- [x] `projectRequest` 拒绝 legacy 输入类型错误和 identity 必填字段缺失（400）；OpenAPI focused test 也拒绝多余字段。
- [x] OpenAPI `StageMapProjection` 要求 `controlPortOrderByIdentity`，接受 null 或 semantic identity object；topology schema 要求 `stageInContracts` object。
- [ ] legacy 与 identity 两种有效 order 的 live HTTP 请求均返回 200 并 echo 原值（未执行：现存集成测试在更早的 Control Flow 422 后停止）。
- [x] 确认无输入 Stage 的合成空 Start 孔没有伪造根类型；`inputKinds` 只覆盖真实声明根的端口 ID，stageIns、ID、navigation 与既有拓扑字段不回退。主 Agent运行 `stageTopology.test.mjs`（4/4）和 Backend typecheck，均退出码 0。
- [x] C-04 增量：真实输入端口的 `stageInContracts` 与 `stageIns` 一一对应并保留 canonical eventLabel/domain/interface；合成空 Start 孔不产生身份记录；同短名跨 Domain 保持可区分。主 Agent运行 `stageTopology.test.mjs`（6/6）、Backend typecheck 与 `git diff --check`，均通过。Backend 全量与文档 validator 未运行。
- [x] 本卡仅负责 Backend Compiler producer/type/direct tests；Alpha 1.0.002 OpenAPI、Gateway wire schema/serialization 与 UI 消费留 G-02/后续 UI 卡。主 Agent全量验证：Backend 274 项，259 pass/15 fail；失败的 15 个测试名称与 C-04 前的全量结果完全相同，未产生新失败，不报全量通过。
- [x] 源码批注增量：`projectSourceAnnotations(sequenceModel, sourceMap, records)` 消费当前投影 SequenceModel 与其私有 Symbol 键 range sidecar（折叠展开复制保留该 Symbol，JSON 序列化忽略；公开行不出现 sourceRange 属性，不新增公开 FlowViewModel 字段）。anchorRange 完整落在唯一 sourceMap segment 内并按等长线性平移到编译字节坐标，仅当被恰一个直接来源且实际发射的 message/note/switch 行 sourceRange 完整包含时输出 `{annotationKey, elementRef=该行现有 annotationId}`；零或多匹配不产生 Flow target，但 Workspace 仍保留 document target。覆盖唯一映射、无匹配/仅文档、歧义（一个来源节点发射多行）、Unicode UTF-8 字节偏移、重编译后 elementRef 可变而 annotationKey 不变；不 fuzzy-match、不按 CallNode/显示顺序/UI ID 生成身份。本增量不含 Workspace 接线。主 Agent独立验收：`node --test test/lib/flow/sourceAnnotationProjection.test.mjs` 8/8，`npm run typecheck` 与 diff checks 通过；Backend 全量未运行且最近结果为 314 项中 300 通过、14 失败。

### Compiler / syntax-resolution（源码位置增量）

- [x] Parser 为实际 FlowNode 输出相对于完整 `compileFlow(source)` UTF-8 输入的半开 sourceRange；Unicode 前缀、CRLF、围栏偏移、缩进、嵌套 Interface/分支节点、注释与实现文件后缀均由直接测试核对字节片段。`node --test "Backend ENV/test/lib/flow/parse.test.mjs"` 14/14 通过。
- [x] 分支 arm、事件派生 call、Interface-body 克隆展开和推导 Stage outputs / stageScopes 不伪造 sourceRange；原语法、名称解析、节点身份及诊断保持。Stage 输入 callNode 属于真实来源节点并携带范围；sourceRange 仅是编译期位置事实，不是批注身份。`stageContainment.test.mjs` 通过剥离该独立位置元数据继续比较原结构。主 Agent运行 parse + stageContainment 17/17、Backend typecheck 与 `git diff --check`，均退出码 0。

### FileRules / documentation-contract

- [ ] 以 [documentation-contract](../_Backend-ENV/FileRules/documentation-contract.md) 的正式输入与当前生产入口验证：消费 Workspace 传入的完整文档模型/facts 与归属上下文，执行文档规则并输出 FileRuleReport，不自行重新解析领域事实。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：diff 对比 HEAD 与工作区逐项可解释；测试分别验证合法规则输出及模型不变量失败；工作区差异仍可追踪。运行对应文档/规则测试和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### FileRules / source-layout

- [ ] 以 [source-layout](../_Backend-ENV/FileRules/source-layout.md) 的正式输入与当前生产入口验证：定义并机械落实 Environment/Domain 目录、运行时/测试隔离、符号链接与唯一认领的合法布局。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：源码树图、production option 与实际路径行为一致；新旧目录均有明确迁移/移除条件；新增负例准确失败。运行 FileRules 相关测试和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### FileRules / document-format

- [ ] 以 [document-format](../_Backend-ENV/FileRules/document-format.md) 的正式输入与当前生产入口验证：定义 Project/Environment/Domain/内部设计/类型/测试文档格式及其元数据与认领要求，作为各设计写作和检查的共同契约。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：新旧文档模板与目录图一致；格式检查只按已确认规则拒绝；对应正/负测试非空且可定位。运行 Backend FileRules/documentation tests 与 typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### FileRules / controlled-flow

- [ ] 以 [controlled-flow](../_Backend-ENV/FileRules/controlled-flow.md) 的正式输入与当前生产入口验证：维护 Controlled Flow 语言对象、受支持语法和拒绝规则的唯一说明，供 Compiler 落实，不自己拥有解析器。
- [ ] 旧语法诊断（目标场景，实现待 C-06）：分别以 `phase ...`、`pretest ...`、`ai ...`、`human ...` 行出现在 Controlled Flow 围栏实际解析输入中作为输入，预期 Parser 对四种旧行各产出解析诊断报错，不再静默跳过。当前 Parser 仍静默跳过，本场景尚未由运行测试验证，不得标为通过。
- [ ] 不误报边界：相同单词出现在普通 prose、代码样例与 `_docs/test` 的 `pretest ...` 测试元数据中时不产生诊断；拒绝范围仅限 Controlled Flow 实际解析输入。
- [ ] 条件语法层次：`alt` / `else` / `opt` 通用语法在 Controlled Flow 输入中仍可正常解析（正例）；项目文档统一书写 `switch/case` 的约定不导致 Parser 拒绝 `alt`（反例），其 AST/IR/序列投影与测试保持不变。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### ProjectDocuments / source-assembly

- [ ] 以 [source-assembly](../_Backend-ENV/ProjectDocuments/source-assembly.md) 的正式输入与当前生产入口验证：定位并读取正式 Project/Bridge/Environment/Domain 文件，装配唯一 Controlled Flow source 并组合外层文档模型。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：缺失输入失败、固定顺序、声明壳剔除都由有效直接测试保护；实现认领准确且没有不经行为比对的去重。运行 Backend ProjectDocuments tests 和 typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### ProjectDocuments / document-projection

- [ ] 以 [document-projection](../_Backend-ENV/ProjectDocuments/document-projection.md) 的正式输入与当前生产入口验证：将正式文档转换为阅读模型、类型/引用/目录信息与原始 documentFacts，区分内部事实与对 UI 的投影。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：facts 不泄露到 UI wire DTO；排序/lineCount 测试迭代真实数据；Backend/UI 对标题行为有同一契约和对照测试；设计准确列出认领源文件。运行 Backend 文档测试、UI Bridge 相关测试与两侧 typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Workspace / project-workflows

- [ ] 以 [project-workflows](../_Backend-ENV/Workspace/project-workflows.md) 的正式输入与当前生产入口验证：按明确顺序编排项目目录、读取、编译、规则检查和投影，构造快照/验证结果并保持请求内复用。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：伪代码顺序与源码调用链一致，失败/通知场景与 MCP/App Bridge 约定一致；有直接负例。运行 Workspace/Gateway 验证测试和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。
- [x] 批注 Workspace 用例直接测试：document target 保留、无 Flow 匹配、invalid request/project/annotation、stale sourceRevision、候选 Compiler 与 FileRules 失败不写、原子写回成功返回新修订、I/O 错误为领域 outcome；本项不声称覆盖正向 Flow target，C-04 的直接投影测试覆盖该行为。Gateway status mapping 不下沉到 Workspace。主 Agent独立运行 `TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/lib/workspace/annotationView.test.mjs`（8/8）、`npm run typecheck` 与 `git diff --check`，均退出码 0。Backend 全量未运行；最新全量仍为 314 项中 300 通过、14 失败。

### Compiler / call-structure

- [ ] 以 [call-structure](../_Backend-ENV/Compiler/call-structure.md) 的正式输入与当前生产入口验证：构造 Interface 调用实例、作用域、步骤来源、分支与 await 续体，声明 CallNode/step 身份可保证的稳定范围。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：types、call-structure、Compiler 输出及 Annotation target 验证对 identity 使用一致；递归边界由直接测试保护；fallback 删除需有消费者/兼容证据。运行 callStructure/sequence/executionTree tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Compiler / compile-pipeline

- [ ] 以 [compile-pipeline](../_Backend-ENV/Compiler/compile-pipeline.md) 的正式输入与当前生产入口验证：协调语法/引用/结构/语义校验阶段，提供编译结果与失败数据，区分生产门面与兼容组合入口。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：文档伪代码每一步映射到生产模块；不同入口差异显式且无矛盾；失败/重复告警用已有或新增测试保护。运行 Compiler pipeline/parse/Workspace tests 与 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Compiler / compiler-entry

- [x] 以 [compiler-entry](../_Backend-ENV/Compiler/compiler-entry.md) 的正式输入与当前入口验证：说明 flow.cjs 的 CommonJS 与 UMD 分支如何转交 internal index，并与 Workspace 的 compileFlow.cjs 生产门面、flow/parse.ts L2 adapter 区分；将仓内引用证据和未知仓外兼容义务分开。
- [x] CommonJS 导出逐键转发、隔离无 CommonJS VM 环境将同一 API 赋给 root.Flow，加载限制由 3 项 compilerEntry 直接测试覆盖。主 Agent验证：compilerEntry 3/3、parse+compilerEntry 16/16、UI fromGraph/pipeline/stageMapModel 37/37、Backend typecheck 与 diff check 通过。emit-await 一并运行时 2 项既有断言因当前 Context/Annotations 文档诊断失败；属跨设计基线，不标这些断言通过。未删除导出，未据仓内证据声明外部兼容。
- [x] 确认 C-03 唯一认领 flow.cjs wrapper 与新增直接测试；无 private implementation owner 转移或跨设计修改。Backend 全量最近基线 277 项/262 pass/15 fail，本卡无运行时改动且聚焦调用方验证通过；不报全量通过。

### Compiler / compile-pipeline

- [x] 以 `flow/parse.ts` TypeScript L2 adapter 与 C-05 生产 `compileFlow.cjs` 的 `ir` 对照同一有效 Controlled Flow fixture；确保 parse adapter 返回完整 FlowIR/StageMap topology，生产 facade错误/警告 envelope 保持其独立契约，且 C-02 不接管 C-05 facade、C-06 Parser 或 C-04 types owner。
- [x] 直接经 `tsx` 加载 adapter 测试（`node --test "Backend ENV/test/lib/flow/compilePipeline.test.mjs"`，3/3）并运行 Backend typecheck；Workspace 的源装配/请求复用仍由 Workspace 卡验收。
- [x] 真实调用路径审查和对照用例证明当前 parse adapter 已符合目标，无运行时代码修改。其余 flow.cjs/UMD API 兼容结论留给 C-03。
- [ ] 主 Agent全量验证：Backend 277 项，262 pass、15 fail。失败测试名称与 C-04 前全量结果相同，详情见执行登记；不报全量通过。

### Compiler / flow-projection

- [ ] 以 [flow-projection](../_Backend-ENV/Compiler/flow-projection.md) 的正式输入与当前生产入口验证：从 FlowIR/CallStructure 构造 Control Flow、StageMap topology、执行树/语义行等权威逻辑投影，不生成浏览器几何。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：Backend 真实生产 topology 能表达根类型；本设计输出与 Compiler types 一致；OpenAPI/wire 映射由 G-02、Workspace 接纳由 B-03、全链验收由主 Agent完成；graph 现状文档不再谎报已删。运行 `stageTopology`/projection tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Compiler / semantic-validation

- [ ] 以 [semantic-validation](../_Backend-ENV/Compiler/semantic-validation.md) 的正式输入与当前生产入口验证：执行 FlowIR 硬性语义、调用/返回/变量时间轴与 Stage 投影检查，输出来源明确、阻断与展示含义准确的诊断。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：同一底层诊断不会违反确认规则地重复或等级漂移；projection 缺失路径行为有明示且测试；文档解释错误阶段保留。运行 Compiler validation、Workspace、Gateway validate tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Compiler / syntax-resolution

- [ ] 以 [syntax-resolution](../_Backend-ENV/Compiler/syntax-resolution.md) 的正式输入与当前生产入口验证：解析 Controlled Flow 声明和步骤，解析名称/Event/Bridge 引用，形成与语言规则一致的 IR/引用结果。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：Parser/resolvePlan/validator 对每种已确认输入有正反例；输出类型与文档伪代码匹配；handlerGroups 默认语义可追踪。运行 parse/resolve/validate tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### DesignReview / annotation-session

- [ ] 以 [annotation-session](../_Backend-ENV/DesignReview/annotation-session.md) 的正式输入验证两个纯规则接口：批注记录语义规则及当前源码 key/solution 选择规则；确认规则错误可定位且无状态副作用。
- [ ] 对每个字段枚举、正文、方案唯一性/描述型限制、selected solution 引用与 null 清除建立正反例；证明接口不读文件/sourceRevision、不编译、不修改输入，且 legacy Store/route 仍可由尚未迁移的消费者使用。运行 D-01 定向测试、Backend typecheck 与 diff check；全量集成测试由主 Agent运行。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Gateway / annotation-tool（已退役）

- [x] 以 [annotation-tool](../_Backend-ENV/Gateway/annotation-tool.md) 的退役设计验证：`serveAnnotations()` 对任意输入立即返回确定性 MCP 错误（"已退役"），不加载 Workspace、不验证目标、不读写 AnnotationSet store。
- [x] 直接测试 `Backend ENV/test/lib/gateway/mcpAnnotationTool.retired.test.mjs`：任意输入返回 `isError: true` 且文本含"已退役"；不修改内存中的 AnnotationSet；工具描述符 `ANNOTATE_WORKSPACE_TOOL` 保留以便 G-04 清理路由。主 Agent独立运行 5/5、Backend typecheck、静态依赖图 2/2；Workspace docs validator 测试 49/51，仍有全局诊断数与跨卡 fixture 失败，文档验证未通过。
- [x] 确认 Type、公开 Interface 与真实源码 owner 一致：G-01 唯一认领 mcpAnnotationTool.ts；导出形状保留至 G-04 移除路由注册。Backend typecheck 通过。

### Gateway / app-bridge

- [x] G-02 以 Alpha 1.0.002 OpenAPI、Backend annotation adapter、UI DTO 与 source-owned annotation 契约闭环。GET 映射：缺失/非法 project 400、项目或 `__Project.md` 不存在 404、无效 source records 422、读取/装配 I/O 或意外异常 500。POST 映射按 OpenAPI 为 400/404/409/422/500；Workspace 返回领域结果，不做 HTTP mapping。
- [x] 定向验收：`TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/gateway/annotationRoute.adapter.test.mjs` 18/18；Backend `npm run typecheck` 通过；UI `node --test test/contracts/appBridge.contract.test.mjs` 2/2、UI `npm run typecheck` 通过；C-04 StageMap producer `node --test test/lib/flow/internal/stageTopology.test.mjs` 4/4；`git diff --check` 通过。
- [x] Backend `test/contracts/appBridge.contract.test.mjs` 已执行但未全通过：注解路由断言通过，后续 Control Flow POST 因当前文档校验诊断返回 422，既有断言预期 200；因此后续 StageMap HTTP payload 断言未执行。文档验证仍 `ok=false`；不得将 Backend contract 或全量套件记作通过。Backend 最新全量基线仍 314 项中 300 通过、14 失败，未因 G-02 重跑。
- [x] 源归属闭环：`appBridge.ts` 与 UI Flow wire type 的持久 source owner 仍为 U-03，G-02 仅实施 Alpha 1.0.002 DTO 增量；`Gateway/server.ts` 路由 import 为主 Agent项目集成，G-05 仍独占 transport/lifecycle。

### Gateway / clear-annotation-tool（已退役）

- [x] 以 [clear-annotation-tool](../_Backend-ENV/Gateway/clear-annotation-tool.md) 的退役设计验证：`serveClearAnnotations()` 对任意输入立即返回确定性 MCP 错误（"已退役"），不调用 DesignReview clear/get、不读取/清除 AnnotationSet。
- [x] 直接测试 `Backend ENV/test/lib/gateway/mcpClearAnnotations.retired.test.mjs`：任意输入返回 `isError: true` 且文本含"已退役"；不修改内存中的 AnnotationSet；工具描述符 `CLEAR_WORKSPACE_ANNOTATIONS_TOOL` 保留以便 G-04 清理路由。
- [x] 确认 Type、公开 Interface 与真实源码 owner 一致：G-03 唯一认领 mcpClearAnnotationsTool.ts；导出形状保留至 G-04 移除路由注册。

### Gateway / json-rpc-surface

- [x] 以 [json-rpc-surface](../_Backend-ENV/Gateway/json-rpc-surface.md) 的正式输入与当前生产入口验证：实现 MCP HTTP/JSON-RPC 握手、工具清单/分发、通知/请求和协议错误映射。
- [x] G-04 实现完成：清理 G-01/G-03/G-06 退役工具路由注册（仅保留 validate_project）；请求结构验证（jsonrpc "2.0"、非空 method、params 对象、id 字符串或整数）；无效请求保留有效 id（-32600）；id 缺失为 notification，显式 null id → -32600，空字符串 id 合法；notifications/initialized 带 id → -32600；initialize 必须含字符串 protocolVersion，缺失/非字符串 → -32602；initialize 版本回显（相同则回显客户端，否则服务器版本 2024-11-05）；通用 notification 抑制（任何 method 无 id 均无响应）；ping 带 id 返回 {} 成功响应；批处理空数组 -32600；全 notification 批处理 HTTP 202 无 body；混合批处理仅返回 request 响应。新增协议测试 `Backend ENV/test/gateway/json-rpc-protocol.test.mjs`（38/38 通过）。Backend typecheck 通过。未运行全量 Backend 套件；未编辑 server.ts。
- [x] 主 Agent定向验收命令 `TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/gateway/json-rpc-protocol.test.mjs`：38/38；Backend `npm run typecheck` 通过，`git diff --check` 通过。覆盖 request ID/invalid request、通知与混合/全通知批处理、initialize 版本/参数、ping、错误码、tools/list、health summary 与 SSE。Backend 全量和文档 validator 未运行；已知 Backend 全量 314/300/14，文档验证仍 `ok=false`。
- [x] 确认 Type、公开 Interface 与真实源码 owner 一致：`mcpRoute.ts` 与 `test/gateway/json-rpc-protocol.test.mjs` 由 G-04 唯一认领；测试直接调用 GET/POST handlers，不引入 G-05 `server.ts`，退役 annotation handlers 继续保留导出但不再注册。

### Gateway / migration-ownership

- [x] 以 [migration-ownership](../_Backend-ENV/Gateway/migration-ownership.md) 的正式输入与当前入口验证：Node/Fetch POST body 与响应转换、404 与未注册 method、SSE 流式响应、客户端 abort 后项目更新订阅被清理、并发请求及 listen/close。`server.test.mjs` 11/11；主 Agent另以真实子进程启动 Backend 并分别发送 SIGINT/SIGTERM，两者均在启动后以退出码 0 关闭。
- [x] 主 Agent项目级集成已更新 Gateway、Architecture 与 Backend ENV entry：入口只组合 route handlers、处理传输与生命周期，不持有项目业务状态。Gateway adapter + MCP protocol tests 合并 56/56；Backend `npm run typecheck` 与 `git diff --check` 通过。未运行 Backend 全量或文档 validator；最新全量基线仍为 314 项中 300 通过、14 失败，文档验证仍 `ok=false`。
- [x] 唯一认领：G-05 认领 `Backend ENV/src/Gateway/server.ts` 与 `Backend ENV/test/gateway/server.test.mjs`；各 route/handler 与其直接测试仍由各自设计认领，无公开类型变更或重复 Domain owner。

### Gateway / read-annotation-selections（已退役）

- [x] 以 [read-annotation-selections](../_Backend-ENV/Gateway/read-annotation-selections.md) 的退役设计验证：`serveAnnotationSelections()` 对任意输入立即返回确定性 MCP 错误（"已退役"），不加载 Workspace、不读取/投影 AnnotationSet store。
- [x] 直接测试 `Backend ENV/test/annotation/mcpAnnotationSelections.retired.test.mjs`：任意输入返回 `isError: true` 且文本含"已退役"；不修改内存中的 AnnotationSet；工具描述符 `READ_ANNOTATION_SELECTIONS_TOOL` 保留以便 G-04 清理路由。
- [x] 确认 Type、公开 Interface 与真实源码 owner 一致：G-06 唯一认领 mcpAnnotationSelectionsTool.ts；导出形状保留至 G-04 移除路由注册。

### Gateway / validate-tool

- [ ] 以 [validate-tool](../_Backend-ENV/Gateway/validate-tool.md) 的正式输入与当前生产入口验证：适配 MCP Validate 到 Workspace 验证用例，投影诊断及成功通知条件，区分业务失败与协议异常。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：validate 工具端到端测试直接验证 Gateway 层条件；测试清单不得声称未测试行为已完成；SSE event 仍只表示失效，UI 后续重取。运行 MCP validate/route/Workspace tests 和 Backend typecheck。
- [ ] G-07 直接测试 `Backend ENV/test/lib/gateway/mcpValidateTool.test.mjs`（本设计唯一认领）覆盖：正常成功+一次发布、警告成功+一次发布、业务失败 isError:false 不发布、缺项目 JSON-RPC -32001 不发布、参数缺失/类型错误 invalid 回调不呼叫 Workspace、Workspace 执行异常 -32603 不发布、publish 失败 -32603 且不泄漏原始异常细节、工具描述符保留。依赖注入通过 `createServeValidate({validateProjectFn, publishFn})`；不变更 mcpRoute.ts。命令 `TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/lib/gateway/mcpValidateTool.test.mjs`。主 Agent 独立验收待运行。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Workspace / diagnostic-outcome

- [ ] 以 [diagnostic-outcome](../_Backend-ENV/Workspace/diagnostic-outcome.md) 的正式输入与当前生产入口验证：作为可选独立能力，归一 Workspace 的诊断聚合、失败阶段与结果载荷，不重复底层规则或协议包装。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：每种失败有可辨识结果，同源诊断按确定契约处理；结果类型/生产链/测试一致，无 B-03 重复认领。新建与否及原因单独记录。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。
- [ ] W-01 直接测试 `Backend ENV/test/lib/workspace/diagnosticOutcome.test.mjs` 覆盖稳定顺序、重复 error、重复 warning、error 优先于 warning、status 200/400 组合、无错误成功与输入不可变性；命令 `TSX_TSCONFIG_PATH="$PWD/tsconfig.json" node --import "$PWD/node_modules/tsx/dist/loader.mjs" --test test/lib/workspace/diagnosticOutcome.test.mjs`。Cursor 未运行，结果待主 Agent复核。

## pending 源码认领契约（未运行）

- [ ] 合法未存在路径保留声明及 owner；当前校验器报缺文件 error，记录为允许的实施缺口。
- [ ] 跨 Environment/Domain、重复计划认领、非法路径仍拒绝，不因 pending 获得豁免。
- [ ] 待展开 glob 保留模式与数量未知状态，不伪造统计；已存在零行文件与不存在文件可区分。

## 动态文件计划场景（尚未实现/运行）

- [ ] 文档保留 action 与 status；标记 delete/move/deprecate 不执行文件系统操作，不改现有 owner。
- [ ] move 完整保留源→目标路径与目标设计；重复条目/路径冲突可定位，完成后实际引用/类型/测试/owner 一致。
- [ ] pending 虚线、动作标签与真实文件/测试状态有明确区别；有真实回合才显示 in-progress。
- [ ] delete 的前置消费者/兼容检查未完成时仍为 pending/blocked，不伪造 completed；执行与独立复核结果回写。
