# 架构边界

本文件只说明当前运行时的数据边界和 Environment 职责。文件格式、源码认领与 Controlled Flow 语言由 Backend 的 [FileRules](./_Backend-ENV/FileRules/FileRules.md) 定义；流程细节归各 Domain 内部设计，不在这里复制。

## 文档到界面

```text
_docs/
  → Gateway 接收 App / MCP 协议请求
  → Workspace 发现项目、协调一次请求并组装 ProjectSnapshot / ValidationOutcome；批注写入由 Workspace 编排源文件更新与候选编译
      ├─ ProjectDocuments 读取 source、批注锚点/正文和文档阅读模型，并负责文档文件提交
      ├─ FileRules 校验文件、源码归属与 Domain 全局唯一
      └─ Compiler 编译 FlowIR / CallStructure/源码批注位置，并按阅读选择生成逻辑流程投影
  → Gateway 将 MCP 批注写入交给 Workspace；批注读取消费当前编译快照
  → Gateway 将项目快照与逻辑流程模型经 App Bridge 返回 UI
  → UI Context 管理当前项目、阅读位置与 Focus
      ├─ Documents 呈现文档、类型与源码索引
      ├─ Diagram 绘制 StageMap、Control Flow 与 Overlay
      ├─ Annotations 呈现批注与方案选择
      ├─ ProjectInspector 呈现项目检查与诊断
      └─ Layout 组合工作台与面板
```

`_docs/` 是本项目的正式设计来源。Backend 负责编译出有语义的数据；UI 消费该数据并负责浏览器布局、SVG 绘制和交互。UI 不从文档或坐标重新推导调用关系。

## Environment 边界

### Backend ENV

Backend 是独立 Node HTTP 服务，入口为 `Backend ENV/src/Gateway/server.ts`。入口负责 Node HTTP 与 Fetch 请求/响应转换、按路由组合 Gateway handlers，以及每请求断连取消和进程关闭；默认监听 `127.0.0.1:9765`，可由 `HOST` / `PORT` 配置，SIGINT/SIGTERM 会优雅关闭。它不保存项目业务状态。Backend 只使用自己的依赖，不依赖 Next.js 或 React。Domain 清单和本 Environment 的运行入口见 [Backend ENV 概览](./_Backend-ENV/_Backend-ENV.md)；各 Domain 主文档说明本地职责与实现契约。

Backend 静态依赖无循环：Gateway → Workspace → ProjectDocuments / FileRules / Compiler；Gateway 另行调用 DesignReview。ProjectDocuments 产出原始 documentFacts，经 Workspace 传给 FileRules；FileRules 不读取 ProjectDocuments 私有解析器；Compiler 与 ProjectDocuments 共用 Backend/shared 的纯文本语法工具。没有被调用的 Domain 反向调用 Workspace。Domain 名称在同一 Project 的所有 Environment 中全局唯一。

目标依赖保持单向：Workspace → ProjectDocuments、FileRules、Compiler、DesignReview；Gateway → Workspace；ProjectDocuments、FileRules、Compiler、DesignReview 不调用 Workspace 或彼此私有实现。原文旁写 HTML 注释 marker；完整批注正文、候选方案和 Human 选择位于同一源文件下方的 `workspace-annotations` YAML 区块。YAML record 的 `anchorText` 必须精确匹配 marker 后紧邻原文，项目级唯一 key 只负责配对；编辑锚文本不做模糊重定位。Agent 通过普通文件编辑增删改批注；UI 的方案选择经 App Bridge 更新源码记录。ProjectDocuments 持有源文件读取/候选提交能力，Workspace 编排修订检查、候选编译与单文件原子提交。Compiler 从源码生成当前批注位置；DesignReview 校验批注规则与选择，不另存一份脱离源码的权威批注集合。`sourceRevision` 是全部受编译源文件路径和原始字节的非空指纹；冲突、无效锚点和写入失败均不得静默覆盖或产生部分写入。

### UI ENV

UI 是独立 Next.js 应用，入口位于 `UI ENV/app/`，页面实现位于 `UI ENV/src/`。Domain 清单和运行入口见 [UI ENV 概览](./_UI-ENV/_UI-ENV.md)；各 Domain 主文档说明本地职责与实现契约。`src/shared/` 只放跨 UI Domain 复用的实现及 UI 自己维护的 Bridge 数据类型。

### Agent ENV

Agent ENV 是协作约定，不属于 Backend 或 UI 的产品运行时。Plan / Build 流程见 [Agent ENV 概览](./_Agent-ENV/_Agent-ENV.md) 与 Agent Domain 内部设计。

## Environment 通信与依赖

- Backend 和 UI 各自维护 `package.json`、lockfile 与 `node_modules`；仓库根脚本只编排安装、检查和启动，不承载产品依赖。
- UI 通过 App Bridge 的 HTTP/JSON/SSE 契约访问 Backend。Next API Route 是薄代理，不导入 Backend 源码。
- UI 保存自己的 wire DTO；共享响应以 Bridge 契约为准，不以跨 Environment 的 TypeScript import 代替通信。
- Agent ENV 描述 Agent 与人的协作约定，不是 Backend 或 UI 的运行时依赖。

## 状态与流程的呈现边界

- StageMap 消费编译后的 Stage 层级、入口、出口和转移。
- Control Flow 消费编译后的调用、消息和执行顺序。
- Stage 与调用语义由文档和 Backend 编译结果决定；UI 只计算屏幕几何并绘制。
- 页面 Tab 是查看位置，不代表额外的运行状态；当前 Focus 由 Context 持有。

## Domain 状态所有权与依赖

| Environment / Domain | 权威状态或数据 | 依赖与公开边界 |
| --- | --- | --- |
| Backend / Workspace | 单次用例的请求内模型、顺序与聚合结果；不持有跨请求项目事实 | 调用 ProjectDocuments、FileRules、Compiler、DesignReview；Gateway 通过 Workspace 已声明的用例进入 |
| Backend / ProjectDocuments | 从磁盘读取的文档事实、source annotation marker/record、源码字节范围、装配 source map 与非空 sourceRevision；Human 选择是源码事实 | 向 Workspace 提供 ProjectDocumentModel、源码范围映射、选择字段写回候选构造和受限单文件原子提交；不调用规则或编译器 |
| Backend / FileRules | 不持有可变运行状态；正式规则和本次检查结果 | 消费 Workspace 提供的模型/归属上下文；只经 FileRules facade 暴露规则操作 |
| Backend / Compiler | 不持有跨编译调用状态；本次编译的 IR、调用结构、诊断、语义源码范围和批注到当前 Flow 元素的逻辑映射 | 接收 Workspace/ProjectDocuments 提供的编译 source map 与 source annotation range；marker 邻近的精确 source text 是批注锚点，YAML key 负责与详情配对；CallNode/step/DOM ID 仅作当前编译或投影引用；不读 UI 状态、不生成浏览器几何 |
| Backend / DesignReview | 批注结构校验与评审选择规则；批注事实由项目源码提供 | 消费 Workspace 提供的编译模型；不把进程内 AnnotationSet 当权威来源，不直接读写项目文件、不生成 MCP 回执 |
| Backend / Gateway | 请求级协议上下文与连接生命周期；不拥有项目或批注事实 | 唯一 HTTP/MCP/SSE 适配层；批注读取与 UI 选择写回通过 Workspace 的公开用例，旧批注 MCP 工具退役 |
| UI / Layout | 分栏比例与拖动状态；比例按现有本地持久化契约保存 | 组合 Context、Documents、Diagram、Annotations、ProjectInspector；不持有项目语义或 Focus |
| UI / Context | 当前项目、快照、加载代次、阅读位置、Stage 与唯一 Focus | 消费 App Bridge；向其他 UI Domain 提供导航/Focus 能力 |
| UI / Documents | 文档面板折叠、源码树开合与筛选等阅读视图状态 | 消费 Context；只呈现后端文档，不拥有检查事实或流程语义 |
| UI / Diagram | 打开/展开视图及瞬时场景几何、动画资源 | 消费 Backend 逻辑投影与 Context 选择；向文档连接及批注 Overlay 提供约定几何能力 |
| UI / Annotations | 当前揭示项、揭示代次、目标观察与瞬时几何；仅手动偏移按项目本地保存 | 消费源编译 AnnotationView、App Bridge 方案选择写回、Context 导航及 Diagram 几何；不拥有源文件批注事实 |
| UI / ProjectInspector | 检查面板页签、展开与局部筛选状态 | 展示 Context 快照内的概览/诊断/测试/类型；使用 Documents 阅读和 Context 导航能力 |
| Agent / Agent | 当前 Plan/Build 迭代及正式文档版本证据 | 通过 MCP 使用 Backend Validate；遵循获准的单设计文件写入范围，不复制 Backend 规则 |

该表定义状态归属和方向；每个可调用的 Interface 只在所属 Environment 的正式声明中定义。待新增的 UI Domain 只在其设计和迁移满足生效条件后启用公开调用，不能以 React props、模块导出或历史调用代替正式声明。

## 公开 Interface 契约

签名表区分当前已声明能力和本轮确认的目标能力。目标 Interface 在对应实现设计通过独立验收、调用接线更新且 Environment 声明同步后才生效；在此之前，调用方继续使用迁移来源的现行 Interface。

| Environment / Domain | Interface | 契约与消费者 |
| --- | --- | --- |
| Backend / ProjectDocuments | 当前 `readProject(docsDir) → ProjectDocumentModel`；目标 `prepareAnnotationSelectionWrite(model, annotationKey, solutionId) → SourceUpdateCandidate`; `commitSourceUpdate(docsDir, candidate) → SourceCommitResult` | 读取文档事实、源码 range/source map 和修订；候选只改对应 YAML record 的 selectedSolutionId；提交前复核完整 sourceRevision，并仅对已认领编译输入做单文件原子替换。 |
| Backend / FileRules | `prepareSourceOwnership(input: SourceOwnershipInput) → SourceOwnershipContext`; `validateDocumentRules(docsDir, compiled) → FileRuleReport` | 规则与归属能力；Workspace 传入同一请求的模型与不透明归属上下文，不跨调用读取 ProjectDocuments 私有解析器。 |
| Backend / Compiler | `compileFlow(source) → CompiledFlow`; `project(compiledFlow, viewState) → FlowViewModel`; 目标 `projectSourceAnnotations(compiledFlow, sourceMap, records) → FlowAnnotationTarget[]` | 由 Workspace 调用；将源码 byte range 经 parser/CallStructure/Flow 投影关联到当前逻辑元素；逻辑投影不生成浏览器几何。 |
| Backend / Workspace | 现行 `listProjects()`, `loadProject(projectName)`, `projectFlow(request)`, `validateProject(projectName)`；目标 `readAnnotationView(projectName) → AnnotationView`, `selectAnnotationSolution(request: AnnotationChoiceRequest) → AnnotationView` | 唯一编排批注读取、规则校验、候选编译与 ProjectDocuments 提交；Gateway 不直接读写批注实现。 |
| Backend / DesignReview | `validateSourceAnnotations(records) → AnnotationRuleResult`; `validateAnnotationSelection(records, annotationKey, solutionId) → AnnotationRuleResult` | 消费当前编译出的 source annotation model；不得以 CallNode/step/flow ID 作为权威批注身份，也不读写文件。 |
| Backend / Gateway | `serveProjects()`, `serveProject()`, `serveFlowProjection()`, `serveValidate()` 与批注读取/选择的 App Bridge | 唯一 HTTP/MCP/SSE 适配层；MCP 不再提交/清空批注；批注读取和选择写回映射到 Workspace 用例。旧批注 MCP 工具退役。 |
| UI / Context | 现行 `startWorkspace()`, `endWorkspace()`, `revealAnnotation(target)`；目标补充 `setDocsFocus(input: FocusInput)`, `selectInterface(selection: InterfaceSelection)` | 唯一项目快照、阅读位置和 Focus 所有者；Documents/Diagram/Annotations/ProjectInspector 提交导航意图。 |
| UI / Documents | `renderDocs()` | 呈现文档阅读与正文/测试导航；不拥有全局 Focus 或检查汇总。 |
| UI / Diagram | `renderStageMap()`, `renderSequence()`, `acceptFlowProjection()`；目标新增 `routeOverlayCurvePlan(from, to, obstacles, options) → OverlayRoutePlan` | 消费逻辑流程模型、生成场景与几何；向 Documents/Annotations 提供通用 Overlay 路由。 |
| UI / Annotations | 目标新增 `renderAnnotations(input: AnnotationWorkspaceInput) → UI view` | Layout 提供项目快照、工作台根元素与 Context 导航回调；本 Domain 读取批注视图并维护局部观察/选择/几何。 |
| UI / ProjectInspector | 目标新增 `renderProjectInspector(input: ProjectInspectorInput) → UI view` | Layout 提供项目快照、Focus 与文档导航回调；本 Domain 呈现概览/诊断/测试/类型检查。 |
| UI / Layout | `renderWorkbench()` | 唯一工作台组合与布局比例所有者，组合上述 UI Domain，不接管其状态或语义。 |
| Agent / Agent | `planIteration(input) → PlanOutcome`; `buildFromPlan(plan, verifiedRevision) → BuildOutcome` | Plan/Build 协作入口；版本身份和前置重检由独立 `plan-document-revision` 设计定义。 |

目标 UI `AnnotationWorkspaceInput` 与 `ProjectInspectorInput` 的字段契约须在各自 Types 文档和对应内部设计中闭合后才进入 Environment Controlled Flow。不同 Domain 的类型不可因 React 同进程而直接引用私有实现类型。

## 目标职责与过渡态

Project/Environment 不变，Domain 与内部设计可以按正式文档重构。主 Agent负责 Domain 状态所有权、公开接口、提供者→消费者依赖、卡片范围和跨设计接线；经用户授权的 Codex subagent 每次只处理一个已明确边界的完整内部设计。依赖已满足且路径级文件认领不重叠时可并行；共享汇总文档、台账、进度、Environment/Architecture 和公共入口由主 Agent统一更新。现行 FileRules 的 Domain 目录、源码唯一认领、主文件不得认领和公开 Interface 规则保持。

Review 的批注和检查迁移已由 U-16/U-17 完成独立验收：Review 运行时源码 owner 与活动 Domain 注册已撤销；其主文档和类型仅作历史记录。Annotations/ProjectInspector 分别拥有迁入后的职责，Layout 通过两者公开 renderer 组合。批注锚点和内容属于项目源文件；Compiler 输出的 `elementRef` 只负责当前视图跳转。DesignReview 承担规则与选择，不拥有独立的权威批注副本；全局 Focus 仍归 Context，Workbench 组合仍归 Layout。

跨 Domain 私有调用不得通过现有 export 或历史计划合法化。Agent 通过普通源码编辑修改批注；UI 读取 Compiler 产物，方案选择经 App Bridge → Gateway → Workspace → DesignReview/ProjectDocuments 校验并原子写回 YAML record。MCP 的提交、清空和选择读取工具属于旧 AnnotationSet 工作流，按独立内部设计逐项迁移/退役。用户已确认 marker + 下方 YAML 记录格式与 UI 写回行为，并授权主 Agent 将 breaking App Bridge wire 变更升级至 Alpha 1.0.002；G-02 负责唯一 OpenAPI 与 Backend/UI contract/test 同步。主 Agent同时决定将 C-04 的 StageMap `scope/in` 根类型以 `inputKinds` 纳入同一 1.0.002 契约。其他 1.0.001 route/event 行为继续冻结。CallNode ID 不得作为批注权威身份。

StageMap 的 Alpha 1.0.002 DTO 保留旧 `controlPortOrder` 字段，并新增并列 `controlPortOrderByIdentity` 字段，输入携带 `{domain, interface}`，输出另含精确 `condition`。至多一个字段可非空。旧标签项只允许精确 canonical label/condition 匹配；不得缩写或模糊匹配。UI 展示标签和当前视图端口 ID 都不是语义身份。Compiler topology 提供 `(stage, domain, interface)` 输入映射；StageRail 保留 FlowViewModel 中的 Domain/Interface 身份，StageMap 请求生产者传递该身份，几何消费者只对唯一精确匹配重排。此增量按 C-04 → G-02 → U-10 → U-11 → U-14 串行实现，不改变其他 1.0.001 行为。
