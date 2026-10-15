# 项目上下文与统一 Focus

实现 Interface：`startWorkspace()`、`endWorkspace()`、`revealAnnotation()`

实现 Stage Behavior：`updateWorkspace()`

实现文件：`UI ENV/src/Context/documentNavigation.ts`、`UI ENV/src/Context/useContextController.ts`、`UI ENV/src/Context/useContextLifecycle.ts`、`UI ENV/src/Context/persistContext.ts`、`UI ENV/src/Context/model.ts`、`UI ENV/src/Context/useContextFocus.ts`、`UI ENV/src/shared/bridge/Compiler/flow/index.ts`、`UI ENV/src/shared/bridge/Compiler/flow/types.ts`、`UI ENV/src/shared/bridge/ProjectDocuments/**`、`UI ENV/src/shared/bridge/backendProxy.ts`、`UI ENV/src/shared/bridge/appBridge.ts`

UI 侧 App Bridge wire DTO (`appBridge.ts`) 和 Compiler Flow wire type (`Compiler/flow/types.ts`) 的 source 所有权属于 U-03 本设计；G-02 在本轮授权范围内实施了 Alpha 1.0.002 的 DTO/schema 增量变更，但 U-03 仍是持久唯一的 UI source owner。本设计只消费它们，不与 Gateway 重复认领。

生命层描述一个浏览器工作台实例：Start 建立空工作台和订阅；Update 是工作台已运行期间的事件作用域；End 是实例卸载时的资源释放。它不代表 Agent 的规划步骤，也不是每次请求都重新走一遍的命令链。

## 公开边界

`updateWorkspace()` 是运行期工作台的私有阶段行为，由 Stage scope 引用，不是公开 Interface。项目选择、重载和 ProjectSnapshot 回程是该契约内的事件与异步续体；请求和接纳只服务本 Domain，不声明 `loadProject()` / `acceptProject()` 公开 Interface，也不绘制同 Domain 接口调用。项目选择和重载各自发送 ProjectRequest 并等待 ProjectSnapshot；它们是独立事件，不用一个线性的 I/O 列表伪装成顺序执行。`useContextController` 内的 `requestProjectSnapshot` 是复用的私有实现函数，组件回调不构成 Domain 公开边界。

App Bridge 通过 HTTP/JSON/SSE 连接两个独立进程。Alpha 1.0.001 的唯一线格式规范是 [`_docs/bridge/app-bridge.openapi.yaml`](../../bridge/app-bridge.openapi.yaml)：项目读取、两种流程投影、批注请求、错误状态与 SSE 事件均以该文件为准。UI 侧 wire DTO 与纯展示解析副本由 `src/shared/bridge/**` 认领；这些副本不能导入 Backend 文件，也不能含有服务端编译实现。`appBridge.ts` 及其 DTO 是该目录中的依赖叶子，不能导入 Context 或 Documents 组件类型；Context 的本地快照模型从该 DTO 映射并扩展加载态。Next API Route 仅调用 `proxyBackendRequest`，不 re-export Backend 处理器。`project-update` 只携带变更项目名，Context 随后重新请求完整快照；它不携带快照，也没有重放保证。

## 进入与完成条件

- Start 由工作台挂载触发。首屏项目目录来自服务端 props；此时可以没有选中的项目，也可以尚未取得 ProjectSnapshot。建立 Context 与 Annotations 观察器后进入 Update，不等待首次网络请求或 ProjectSnapshot。
- Update 由 Start 成功进入，在整个实例运行期间保持有效。下面的 `handle` 是彼此独立的真实事件入口；书写顺序不表示它们依次发生，不表示等待全部事件完成。每次事件只处理自己的数据，完成后仍在 Update。
- 项目选择（包括 URL 首次选择）与 SSE 通知触发 ProjectSnapshot 刷新，并通知 Annotations 重新请求源码 AnnotationView；Human 方案写回由 App Bridge 返回更新后的 AnnotationView。UI 不轮询 AnnotationSet，也不启动定时批注轮询。
- WorkspaceClosing 表示 React 子树卸载，不是请求的返回结果。它触发唯一的 End 出口；初始化异常直接抛出，不构造成功出口。
- End 清理浏览器订阅、timer、observer、animation frame 和迟到响应的提交权。它不删除服务端会话、磁盘批注或浏览器已保存的阅读位置与偏移；工作台已经卸载，不能把 End 当作仍可显示的页面状态。

## 伪代码

```pseudo
startWorkspace()
  $ 工作台挂载；首屏目录来自 props，URL 项目选择交给运行期加载事件 : useContextController.ts
  mount Annotations observer : useContextController.ts
  $ 建立实例与订阅即可；网络请求和 Human 输入不属于初始化完成条件 : useContextLifecycle.ts
  out Context.updateWorkspace() : useContextLifecycle.ts

updateWorkspace()
  $ 以下为已运行实例中的独立回调作用域；不是顺序执行的命令列表 : useContextController.ts
  handle trigger Context.ProjectSelected : useContextController.ts
    $ 内部 requestProjectSnapshot：写 selected 和 URL；空选择清空 Project 与 ViewState，否则递增请求 generation 并设置 loading : useContextController.ts
    App.out ProjectRequest : useContextController.ts
    await ProjectSnapshot : useContextController.ts
      handle result Context.App.In.ProjectSnapshot : useContextController.ts
        $ 仅最新请求且实例仍有效时规范化并接纳 WorkspaceProject；过期响应不提交 : useContextController.ts
        $ 同名项目恢复并消毒内存或 localStorage ViewState；换项目恢复目标项目持久化或默认首 Stage/tab : persistContext.ts
        $ 提交快照和 ViewState；保存阅读位置并结束 loading；文档与图宿主响应同一状态 : useContextController.ts
      $ 请求失败进入含 error 的空 WorkspaceProject；撤销提交权后的结果丢弃 : useContextController.ts
  handle trigger Context.ProjectReloadRequested : useContextController.ts
    $ 内部 requestProjectSnapshot：写 selected 和 URL；空选择清空 Project 与 ViewState，否则递增请求 generation 并设置 loading : useContextController.ts
    App.out ProjectRequest : useContextController.ts
    await ProjectSnapshot : useContextController.ts
      handle result Context.App.In.ProjectSnapshot : useContextController.ts
        $ 仅最新请求且实例仍有效时规范化并接纳 WorkspaceProject；过期响应不提交 : useContextController.ts
        $ 同名项目恢复并消毒内存或 localStorage ViewState；换项目恢复目标项目持久化或默认首 Stage/tab : persistContext.ts
        $ 提交快照和 ViewState；保存阅读位置并结束 loading；文档与图宿主响应同一状态 : useContextController.ts
      $ 请求失败进入含 error 的空 WorkspaceProject；撤销提交权后的结果丢弃 : useContextController.ts
  handle Documents.DocsHostReady -> renderDocs() : useContextController.ts
  handle Diagram.StageMapHostReady -> renderStageMap() : useContextController.ts
  handle Diagram.SequenceHostReady -> renderSequence() : useContextController.ts
  handle Annotations.AnnotationHostReady -> renderAnnotations() : useContextController.ts
  handle Annotations.AnnotationRevealRequested({{sourceRevision, sourceFile, annotationKey}}) : useContextController.ts
    switch sourceRevision : useContextController.ts
      case 过期 => 重新读取 ProjectSnapshot 与 AnnotationView : useContextController.ts
        $ 仅以最新源码快照按 sourceFile / annotationKey 解析当前位置；无唯一匹配时不更新 Focus : model.ts
      case 当前 => 直接解析当前位置并更新 Focus : model.ts
        $ 精确匹配唯一源码归属后提交新的 Focus revision : useContextController.ts
  handle Annotations.AnnotationChoiceRequested({{project, sourceRevision, annotationKey, solutionId}}) : useContextController.ts
    App.out AnnotationChoiceRequest : appBridge.ts
    await AnnotationChoiceResult : appBridge.ts
      $ 接纳更新后的 AnnotationView；失败保留旧选择并显示可重试结果 : useContextController.ts
  handle Context.WorkspaceClosing : useContextLifecycle.ts
    out Context.endWorkspace() : useContextLifecycle.ts

endWorkspace()
  $ React 卸载触发各资源所有者的 cleanup，不再设置已卸载组件的状态 : useContextLifecycle.ts
  unmount Annotations.runAnnotations as coroutine : useContextController.ts
  $ Context 关闭 SSE，撤销在途项目请求提交权；释放 Context 的焦点观察器与子树 : useContextController.ts

revealAnnotation({{SourceAnnotationNavigationTarget}})
  $ 读取 AnnotationView.sourceRevision；不匹配时重新读取 ProjectSnapshot 和 AnnotationView : useContextController.ts
  $ 依据 sourceFile / annotationKey 在当前源码 marker 投影中定位 : model.ts
  $ 从当前 marker 投影反查文档 Focus、Stage 与事件页签；无匹配时保持为空 : model.ts
  $ 规范化内部文档页签身份并提交新的 Focus revision : useContextController.ts
```

## 运行期事件阅读界面

Control 顶部在当前 Stage 含 handlerGroups 时提供“触发事件”选择器。选项来自编译后的 FlowIR，UI 不扫描源码或猜测事件。一次仅投影选中的独立回调及其完整跨 Domain 回程；切换仅更新 ViewState，不执行业务。StageMap 的输入和出口仍由 Stage 契约生成。

## 场景核对

1. 空工作台打开：Start 注册 → Update；没有项目快照，不要求先画项目图。
2. 选择项目：ProjectSelected → ProjectRequest → ProjectSnapshot → 内部接纳步骤；文档与 Diagram 宿主根据接纳的快照投影。
3. 验证完成：SSE 通知匹配当前项目 → ProjectReloadRequested；重新请求并接纳，同项目保留有效阅读位置。
4. Annotations 呈现源码批注与方案；独立 Present 问答 UI 已弃用，不启动旧问答轮询。
5. 批注：在项目选择、project-update 通知和用户刷新时读取源码 AnnotationView；点击 marker 通过 annotationKey 揭示；选择方案经 App Bridge 写回专用 YAML 记录，成功后接纳返回视图。
6. 关闭：WorkspaceClosing → End；清理资源并禁止迟到结果再提交，保留持久化事实。

## Stage 目录增量导航

消费 FlowIR.stageParents，在 StageMap 顶栏提供根与祖先路径，选择包含子 Stage 的卡片入口进入该父级的子图。目录查看位置与 Control Flow 的 Stage 选择分开；打开父级显示其原有 Control Flow，点击子 Stage 显示子级原有 Control Flow。外部批注打开一个子 Stage 时导航到其父级目录。没有包含关系时直接显示该视图收到的 Stage 集合，不合成流程分层。

## 项目请求事件契约


- `handle trigger Context.ProjectSelected` 和 `handle trigger Context.ProjectReloadRequested` 是独立外部触发；不能按定义顺序串行执行。
- `handle result Context.App.In.ProjectSnapshot` 只允许位于相同 Type 的 await 续体中；这是原请求的返回，不绑定公开接纳接口，也不加入 Stage 触发事件目录。
- `handle notification Domain.Event` 表达事实通知；公开调用仍通过原有 `handle Domain.Event -> interface()`，兼容旧语法，本轮只迁移项目事件。
- 请求运行策略为 Context 实例共享 generation 的 latest-wins；旧响应及卸载后的响应不得提交。编译模型保留行为种类和 await 所属关系；真实响应身份由运行期 generation 负责，静态编译树不是实际执行记录。
- 编译 StageScope 保留 owner / behavior / handlers；每个 handler 是独立执行路径，不对不同触发事件规定总顺序。阶段转移由真实 out / switch 推导，仍独立于事件阅读选择。

## Focus 所有权

Context 是项目快照、阅读位置和 Focus 的唯一所有者。Documents、Diagram、Review 通过导航回调提出意图，不各自创建 Focus。Context 解析目标的 Environment / Domain / 内部文件 / Interface，决定 Stage 与事件页签、可见 Interface 展开，并同步保存阅读状态。Stage 目录位置归 Context；图形几何和分栏比例不归 Context。

Focus 的淡化由 useContextFocus 订阅语义路径，DOM 仅用于呈现和观察，不作为目标身份。点击文档不会制造调用，当前 Flow 没有目标 Interface 时只定位文档。Layout 只组合这些阅读界面，不解析 Focus。

## 兼容与弃用

保留 WorkspaceProject / WorkspaceFocus / WorkspaceViewState 类型名与已有 localStorage 键。持久化导航身份必须匹配当前 Project 的真实 Environment、Domain、Stage 与 Tab；旧 Domain 名和旧 Tab ID 不做别名迁移。Present 已整体退役，Backend 不再暴露旧问答 API 或 MCP 工具。

## 文档导航投影

Context 从快照和 Focus 解析文档页签。无 Focus 时使用第一个 Environment 与 Domain；无匹配 Interface 时保持文档级阅读。Documents 只展示该投影并发送点击意图，不在挂载 effect 中回写默认选择覆盖恢复状态；内部方法折叠属于展示状态，不改变 Focus。

### 目录浏览与Focus揭示

Stage目录浏览位置独立于Control所选Stage。Focus/Stage真正改变时揭示对应父目录；同项目快照刷新且activeStage/父级值不变，不得覆盖用户显式返回根目录。同步依据Stage、父级标识与项目身份，不依赖stageParents对象引用变化。

openStageDocument接受StageMap交付的完整Domain/Interface目标，使用该契约定位内部设计；目标存在时不由Tab显示名称反推方法。

Context 不引入 Compiler 运行时，也不读取 Interface 体为图形生成步骤。接口展开只提交完整目标身份，后端交付 steps、segmentation 与 membership。删除旧 getInterfaceSteps 适配与没有行为的展开存在性确认回调；可见接口导航仍消费最终 Scene 的语义目标。

项目快照接纳时保留 Compiler 的 testTree，与项目文档和 Environment 一同替换，提供给 Review，不在 Context 重算测试状态。

测试树与文档共享 Focus；testId 可标识当前测试卡片，空字符串表示明确收起，缺省时接口定位展示第一条测试。测试选择不维护第二份关注状态。

选择内部设计时，如果未显式选择 Interface 且设计认领接口，Context 将其首个接口作为统一 Focus，避免文档本地自动展开与测试树位置不一致。

## 实现迁移与交付

该设计承担：维护当前项目/快照、阅读位置、Stage 目录与唯一 Focus，提供公开导航并处理异步请求、更新及恢复。

### 已完成实现

- `shared/bridge/appBridge.ts` 定义所有 wire DTO（EnvironmentDoc、ProjectDocView、TestDirectory、PhaseTests、TestRow、InterfaceBodyStep、DomainInterface、EnvDomain、EnvDocParts），不导入 Backend 或 Documents 组件类型
- `Context/model.ts` 从 appBridge 导入并 re-export 类型，消除重复定义
- `Context/useContextController.ts` 实现 project selection、snapshot loading、SSE reload、annotation reveal with source-identity resolution
- `Context/persistContext.ts` 实现 localStorage 读写、ViewState sanitization、同名项目重载优先级（内存 > 持久化 > 默认）
- `Context/documentNavigation.ts` 从 Focus 投影文档页签导航
- `Context/useContextLifecycle.ts` 管理 Start/Update 生命周期
- `Context/useContextFocus.ts` 订阅 Focus 变化并更新 DOM data attributes
- `shared/bridge/Compiler/flow/index.ts` re-export Flow IR 类型
- `shared/bridge/ProjectDocuments/*` 纯展示解析层（无变更）
- `shared/bridge/backendProxy.ts` HTTP 代理（U-01 已有测试）

### Annotation 源码身份导航

`revealAnnotation()` 使用 `SourceAnnotationNavigationTarget`（project + sourceRevision + sourceFile + annotationKey），这是唯一权威且有效的导航目标类型。sourceRevision 来自 App Bridge GET /api/annotations 返回的 `SourceAnnotationViewDTO.sourceRevision`（项目编译源码的内容指纹），不是 ProjectSnapshotDTO 或 __Project.md 的文本。若 sourceRevision 与当前不符，先刷新 ProjectSnapshot 并重新获取 AnnotationView，再对最新快照解析。Context 从 `DomainDocumentFile.implementationFiles` / `resolvedImplementationFiles` 和 `InterfaceBodyStep.sourceFile` 建立 sourceFile → {envName, domainName, interfaceSig, documentId} 映射；Interface 通过 `implementedInterfaces` 关联内部设计。sourceFile 和 annotationKey 必须精确匹配且恰好一个；无匹配或多重归属时返回空导航，不生成虚构 Focus。

实现使用依赖注入的 helper `revealAnnotation(target, deps)`，让 stale refresh 路径可测试：deps 提供 readAnnotationView、refreshProjectSnapshot、getGeneration、isSelectedProject 和 currentProject。

`LegacyAnnotationNavigationTarget` 仅供未迁移 consumer（如当前 ReviewWorkspace）编译的类型兼容；运行时直接拒绝，不用于导航。旧 compilation/display ID（stage/flowElementId/stepId 作为持久身份）已废弃。

**测试覆盖：** stale-refresh.test.mjs 测试成功用例（stale revision → refresh → resolve to new Domain/Stage）和项目切换中断用例（refresh 期间 project/generation 变化 → 返回 null）。

### 依赖与责任

主 Agent 的 Domain 设计确定新 UI Domain 与 composition；[project-selection](project-selection.md)、Annotations 和 ProjectInspector 的消费者接口按提供者契约迁移。主 Agent 负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent 负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。

### 交付依据与验证

直接单元测试覆盖：Focus 解析、ViewState sanitization、localStorage 持久化、同名项目重载优先级、stale domain fallback、annotation source-identity resolution（stale revision、新快照解析、无匹配、null project、项目切换中断）、document navigation 投影。具体命令见 [`_docs/test/_UI-ENV.md`](../../test/_UI-ENV.md) 的 Context / project-context 场景。Consumer 通过公开 Context interface 交互。一次只交付该内部设计，主 Agent 独立复核后才认定完成。
