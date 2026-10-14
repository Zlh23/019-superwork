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
- [ ] 正常、失败/空态与迁移边界分别核对；预期：文档样例、Parser 识别、validator 规则和 ViewState 类型逐项一致；已确认支持/拒绝行为有正反例。运行 Backend flow parse/validation tests、FileRules 测试和 typecheck。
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

### Compiler / call-structure

- [ ] 以 [call-structure](../_Backend-ENV/Compiler/call-structure.md) 的正式输入与当前生产入口验证：构造 Interface 调用实例、作用域、步骤来源、分支与 await 续体，声明 CallNode/step 身份可保证的稳定范围。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：types、call-structure、Compiler 输出及 Annotation target 验证对 identity 使用一致；递归边界由直接测试保护；fallback 删除需有消费者/兼容证据。运行 callStructure/sequence/executionTree tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Compiler / compile-pipeline

- [ ] 以 [compile-pipeline](../_Backend-ENV/Compiler/compile-pipeline.md) 的正式输入与当前生产入口验证：协调语法/引用/结构/语义校验阶段，提供编译结果与失败数据，区分生产门面与兼容组合入口。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：文档伪代码每一步映射到生产模块；不同入口差异显式且无矛盾；失败/重复告警用已有或新增测试保护。运行 Compiler pipeline/parse/Workspace tests 与 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Compiler / compiler-entry

- [ ] 以 [compiler-entry](../_Backend-ENV/Compiler/compiler-entry.md) 的正式输入与当前生产入口验证：组织 Compiler 兼容出口、CJS/TS 桥接与正式跨域门面的关系，限定导出及加载环境的兼容承诺。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：所有受支持入口的签名、环境条件和错误/返回类型可定位；新增测试覆盖保留的入口；任何删除都有兼容确认。运行 Compiler facade tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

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

- [ ] 以 [annotation-session](../_Backend-ENV/DesignReview/annotation-session.md) 的正式输入与当前生产入口验证：规范化并维护项目批注集合、目标合法性、原子替换、读取与选择，明确局部不变量和快照依赖校验。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：DesignReview 对自身局部不变量的拒绝有直接测试；snapshot-dependent validation 的唯一入口有文档/调用图；批注现有原子替换/选择状态行为保持或按确认迁移。运行 Store/target validation tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Gateway / annotation-tool

- [ ] 以 [annotation-tool](../_Backend-ENV/Gateway/annotation-tool.md) 的正式输入与当前生产入口验证：将 MCP annotate 参数映射到项目快照及公开批注提交能力，包装成功/失败回执，不实现领域批注规则。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：伪代码、schema、生产调用链和失败回执相符；非法一个目标也不部分替换；运行 MCP annotation tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Gateway / app-bridge

- [ ] 以 [app-bridge](../_Backend-ENV/Gateway/app-bridge.md) 的正式输入与当前生产入口验证：将 Workspace/DesignReview 的公开数据映射到 App Bridge HTTP/JSON/SSE 路由与 OpenAPI wire 契约。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：OpenAPI、Backend serialization、UI wire DTO、SSE 消费/重取流程一致；contract tests 覆盖真实 scope/in production payload 和错误状态；运行 Backend contract tests/typecheck，UI Bridge tests/typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Gateway / clear-annotation-tool

- [ ] 以 [clear-annotation-tool](../_Backend-ENV/Gateway/clear-annotation-tool.md) 的正式输入与当前生产入口验证：适配 MCP 清理请求到公开批注清理能力，保留按项目清理与幂等回执。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：空白拒绝、未知项目幂等回执、工具注册及正常清理均有直接测试；运行 MCP clear tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Gateway / json-rpc-surface

- [ ] 以 [json-rpc-surface](../_Backend-ENV/Gateway/json-rpc-surface.md) 的正式输入与当前生产入口验证：实现 MCP HTTP/JSON-RPC 握手、工具清单/分发、通知/请求和协议错误映射。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：针对每种 request/notification/ping/batch/error 的协议测试验证 id/响应数/错误码；尤其无 id 的 tools call 不回包、带 id ping 有关联成功响应。运行 MCP route tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Gateway / migration-ownership

- [ ] 以 [migration-ownership](../_Backend-ENV/Gateway/migration-ownership.md) 的正式输入与当前生产入口验证：启动独立 HTTP 服务、转换 Node/Fetch 请求响应、挂载路由、关闭进程与传播断连取消。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：server/route/handler 源码认领完整，协议入口无领域状态，Project/Architecture/Backend entry 的集成更新列入主 Agent项目级变更；运行 Gateway route/contract tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Gateway / read-annotation-selections

- [ ] 以 [read-annotation-selections](../_Backend-ENV/Gateway/read-annotation-selections.md) 的正式输入与当前生产入口验证：将当前批注集合及方案选择投影为 MCP 只读查询结果，不修复或修改领域状态。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：类型、伪代码、MCP result 和真实 Store projection 字段齐全；坏引用不产生含混半状态。运行 annotation selection tests/typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Gateway / validate-tool

- [ ] 以 [validate-tool](../_Backend-ENV/Gateway/validate-tool.md) 的正式输入与当前生产入口验证：适配 MCP Validate 到 Workspace 验证用例，投影诊断及成功通知条件，区分业务失败与协议异常。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：validate 工具端到端测试直接验证 Gateway 层条件；测试清单不得声称未测试行为已完成；SSE event 仍只表示失效，UI 后续重取。运行 MCP validate/route/Workspace tests 和 Backend typecheck。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

### Workspace / diagnostic-outcome

- [ ] 以 [diagnostic-outcome](../_Backend-ENV/Workspace/diagnostic-outcome.md) 的正式输入与当前生产入口验证：作为可选独立能力，归一 Workspace 的诊断聚合、失败阶段与结果载荷，不重复底层规则或协议包装。
- [ ] 正常、失败/空态与迁移边界分别核对；预期：每种失败有可辨识结果，同源诊断按确定契约处理；结果类型/生产链/测试一致，无 B-03 重复认领。新建与否及原因单独记录。
- [ ] 确认 Type、公开 Interface 与真实源码 owner 一致；新增 Domain 不重复认领，未完成迁移的源 owner 不提前解除。

## pending 源码认领契约（未运行）

- [ ] 合法未存在路径保留声明及 owner；当前校验器报缺文件 error，记录为允许的实施缺口。
- [ ] 跨 Environment/Domain、重复计划认领、非法路径仍拒绝，不因 pending 获得豁免。
- [ ] 待展开 glob 保留模式与数量未知状态，不伪造统计；已存在零行文件与不存在文件可区分。

## 动态文件计划场景（尚未实现/运行）

- [ ] 文档保留 action 与 status；标记 delete/move/deprecate 不执行文件系统操作，不改现有 owner。
- [ ] move 完整保留源→目标路径与目标设计；重复条目/路径冲突可定位，完成后实际引用/类型/测试/owner 一致。
- [ ] pending 虚线、动作标签与真实文件/测试状态有明确区别；有真实回合才显示 in-progress。
- [ ] delete 的前置消费者/兼容检查未完成时仍为 pending/blocked，不伪造 completed；执行与独立复核结果回写。
