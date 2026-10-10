# 生命周期语义修正 · 产品验证（2026-10-09）

使用本轮生产构建，后台 `npm run start`，工作目录为本项目，地址 `http://127.0.0.1:9664/?project=010-my-ai-workspace`。以下验证只判定生命周期图的真实表达，不宣称批注身份等独立缺口已修复。

## Test LIFE-01 · Start 注册与直接进入

Action: 打开工作台，切生命层并打开 Start。
Expected: Start 只有持续控制器注册与直接 Update 出口，没有问答/批注网络等待或预先绘制项目图。
Evidence Mode: both
Observed: Start 显示两个 mount 控制器注册；StageMap 直接进入 Update，没有网络读取、问答等待和初始化画图调用。
Evidence: 截图与后端编译快照相符。
Judgment: PASS

![Start](./_AI-verification/2026-10-09-lifecycle/LIFE-01.png)
[后端快照](./_AI-verification/2026-10-09-lifecycle/project.json)

## Test LIFE-02 · Update 事件归属

Action: 打开 Update，检查项目、问答、批注和关闭事件。
Expected: 图中能辨认事件触发及对应调用和消息；可逐事件阅读；不存在 runtime 二选一或新快照自循环，普通事件不产生End出口。
Evidence Mode: both
Observed: 选择项目事件显示ProjectRequest、路径解析、ProjectSnapshot和一次acceptProject；问答和批注方案选择分别呈现自己的Store与完整回程。每次只显示当前事件，没有普通轮询到End的连线；关闭事件单独显示End出口。
Evidence: 已逐张查看截图；所有11个事件独立编译无warning，Stage输入仍只有一个。
Judgment: PASS

![项目加载](./_AI-verification/2026-10-09-lifecycle/LIFE-02-project.png)
![问答读取](./_AI-verification/2026-10-09-lifecycle/LIFE-02-present.png)
![批注选择](./_AI-verification/2026-10-09-lifecycle/LIFE-02-annotation.png)
![关闭出口](./_AI-verification/2026-10-09-lifecycle/LIFE-02-closing.png)
[后端快照](./_AI-verification/2026-10-09-lifecycle/project.json)

## Test LIFE-03 · End 释放资源

Action: 打开 End，检查持续控制器的卸载流程；关闭本轮验证页。
Expected: 图中表达控制器卸载，没有网络请求、服务端数据删除或额外 Stage 出口；实例结束后不再调度该页面的轮询。
Evidence Mode: both
Observed: End 显示两个unmount，只有入口没有额外出口或网络调用；本轮验证页已关闭。组件cleanup停止timer/SSE/observer/frame，响应提交权保护经源码核对；未专项注入迟到网络响应。
Evidence: End图面与后端语义快照；资源清理范围与限制如上。
Judgment: PASS

此结果只覆盖图面与实际页面关闭，不作为所有网络竞态专项测试通过的证明。

![End](./_AI-verification/2026-10-09-lifecycle/LIFE-03.png)
[后端快照](./_AI-verification/2026-10-09-lifecycle/project.json)

---

## 历史：结构整理验证（2026-10-09，生命周期图已由 LIFE 系列替代）

# 结构整理 · 产品验证（2026-10-09）

本轮依据用户确认的整理计划验证已有行为；不验证或宣称交接功能缺口已经修复。测试资源只在独立预览进程创建，保留用户 9664 工作台状态。预览命令为 `npx next start "UI ENV" --port 9665`，工作目录为本项目，地址 `http://127.0.0.1:9665/?project=010-my-ai-workspace`；进程使用本轮生产构建并从磁盘装载整理后的文档。证据存放于 `_AI-verification/2026-10-09-cleanup/`，自动检查日志放在 `Agent/evidence/2026-10-09-cleanup/`。

## Test CLEAN-01 · 文档导航

Action: 打开本项目，切换 Backend/UI/Agent、Domain 和内部设计。
Expected: 概览与正文可读，包含 AnnotationStore/Annotation，导航不报错。
Evidence Mode: frontend
Observed: Backend AnnotationStore、UI Annotation、Agent 及其内部设计可正常切换；概览与源码归属可读。
Evidence: 三张已保存并查看的截图确认各 Environment/Domain 的导航状态。
Judgment: PASS

![Backend](./_AI-verification/2026-10-09-cleanup/CLEAN-01-backend.jpg)
![UI](./_AI-verification/2026-10-09-cleanup/CLEAN-01-ui.jpg)
![Agent](./_AI-verification/2026-10-09-cleanup/CLEAN-01-agent.jpg)

## Test CLEAN-02 · 源码跳转

Action: 在生命层 Start Stage 上右键定位对应设计与源码；查看内部设计伪代码和源码文件列表。
Expected: 导航到 Layout/startWorkspace 的实际认领设计，文件身份一致。
Evidence Mode: frontend
Observed: 右键 Start 后定位 UI / Layout / 工作台壳 / startWorkspace()；源码树包含 FlowWorkbench.tsx 与 useWorkspaceLifecycle.ts。
Evidence: 截图中当前 Interface、内部设计和源码列表一致。
Judgment: PASS

![源码定位](./_AI-verification/2026-10-09-cleanup/CLEAN-02-source.jpg)

## Test CLEAN-03 · 两流程层与 Start 转移

Action: 切协作/生命层，分别查看 Plan/Build、Start/Update/End；打开 Start Control Flow。
Expected: 层间没有转移，Start 只有一个入口，成功直接连 Update，没有 WorkspaceReady switch。
Evidence Mode: both
Observed: 协作层呈现 Plan / Build；生命层呈现 Start / Update / End；Start Control Flow 含四个初始化调用，StageMap 从 Start 输出直连 Update，未出现 WorkspaceReady。
Evidence: 实际图面截图与后端 stages 响应一致；不据此宣称所有 Update 事件链已实现。
Judgment: PASS

![生命层](./_AI-verification/2026-10-09-cleanup/CLEAN-03-lifecycle.jpg)
![协作层](./_AI-verification/2026-10-09-cleanup/CLEAN-01-backend.jpg)
[后端快照](./_AI-verification/2026-10-09-cleanup/backend-initial.json)

## Test CLEAN-04 · 批注定位与方案

Action: 在独立预览提交测试用批注，点击标签跨页面揭示目标，选择再反选方案。
Expected: 可定位真实文档/步骤或图元素；方案可选与反选，描述注释无方案；结束移除本轮测试集合。
Evidence Mode: both
Observed: 测试集合从工作台壳跨页定位 loadProject 接口，再跨流程层定位 Plan switch-0；Debug 红卡有方案且选/反选写回，description 蓝卡只有说明。测试集合已清空。步骤身份另列 CLEAN-08，未混同为通过。
Evidence: 接口与流程目标可见；选中响应为 cleanup-interface=verified，反选为空，清理返回 set=null。
Judgment: PASS

![接口定位](./_AI-verification/2026-10-09-cleanup/CLEAN-04-interface.jpg)
![流程定位](./_AI-verification/2026-10-09-cleanup/CLEAN-04-flow.jpg)
[提交](./_AI-verification/2026-10-09-cleanup/CLEAN-04-annotation-submit.json) · [选择](./_AI-verification/2026-10-09-cleanup/CLEAN-04-selected.json) · [反选](./_AI-verification/2026-10-09-cleanup/CLEAN-04-unselected.json) · [清理](./_AI-verification/2026-10-09-cleanup/CLEAN-04-cleared.json)

## Test CLEAN-05 · 问答入口

Action: 在独立预览发起测试用 present 问题并通过 UI 回答。
Expected: 正中浮层显示问题，提交后工具返回实际回答；不阻塞 Start → Update。
Evidence Mode: both
Observed: 独立预览显示测试问题，点击入口可用后浮层显示已答完；阻塞 MCP 工具返回同一问答与 replies。问答已关闭，不影响已完成的 Start 初始化。
Evidence: 问题/回答截图和 MCP 回程均确认同一 questionId。
Judgment: PASS

![问题](./_AI-verification/2026-10-09-cleanup/CLEAN-05-question.jpg)
![回答](./_AI-verification/2026-10-09-cleanup/CLEAN-05-answer.jpg)
[请求](./_AI-verification/2026-10-09-cleanup/CLEAN-05-request.json) · [返回](./_AI-verification/2026-10-09-cleanup/CLEAN-05-response.json)

## Test CLEAN-06 · 文档与工程检查

Action: 执行文档校验、源码唯一认领核对、全量测试、根/UI 类型检查和生产构建。
Expected: 文档零错误，14 条真实覆盖 warning 有分类；所有源码唯一认领、测试不在 src；测试/类型/构建通过。
Evidence Mode: backend
Observed: 文档 0 error / 14 warning；155 个源码唯一认领，未认领/重复认领/放在 src 中的测试均为0；169/169测试、根/UI类型检查与构建通过。构建保留7条动态文件系统tracing warning，未扩大为打包优化任务。
Evidence: 检查日志和源码认领索引提供本轮实际结果。
Judgment: PASS

[文档与认领](../Agent/evidence/2026-10-09-cleanup/docs-and-ownership.json) · [测试](../Agent/evidence/2026-10-09-cleanup/tests.log) · [根类型检查](../Agent/evidence/2026-10-09-cleanup/typecheck-root.log) · [UI类型检查](../Agent/evidence/2026-10-09-cleanup/typecheck-ui.log) · [构建](../Agent/evidence/2026-10-09-cleanup/build.log)

## Test CLEAN-07 · 独立记录与开放问题

Action: 核对 Progress/Problem-Audit/HANDOFF 与正式文档中的当前事实、历史标识和问题链接。
Expected: 当前记录唯一；STRUCT-01～06 保持 OPEN，未完成行为不被文档宣称完成。
Evidence Mode: backend
Observed: Progress 与 Problem-Audit 为唯一当前记录；Agent 指路文件保持链接，旧交接与旧Progress内容明确标为History。STRUCT-01～07均OPEN，无未完成能力被标已修复。
Evidence: 当前记录与问题审计及人工复核结果一致；文档检查只证明其机械覆盖的约束。
Judgment: PASS

[记录复核](../Agent/evidence/2026-10-09-cleanup/record-review.json)

## Test CLEAN-08 · 原有步骤身份能力复核

Action: 从真实 CallStructure 提取 loadProject 首步身份 step-93，对照文档快照/当前DOM，并尝试提交相同语义步骤目标。
Expected: 原有设计要求真实步骤身份贯通快照、服务端验证和读面；缺口保持OPEN而不假造身份。
Evidence Mode: both
Observed: CallStructure首步含step-93，快照steps均无stepId，当前DOM的data-step-id数量为0，提交真实step-93被服务端拒绝。能力未达到设计要求，登记STRUCT-07；本轮不实现功能修复。
Evidence: 后端完整响应、真实步骤写入拒绝、DOM记录及截图相互一致；此失败不作为本轮结构整理未完成，而作为明确保留的原有功能缺口。
Judgment: FAIL

![当前步骤读面](./_AI-verification/2026-10-09-cleanup/CLEAN-08-step.jpg)
[文档快照](./_AI-verification/2026-10-09-cleanup/backend-initial.json) · [真实步骤拒绝](./_AI-verification/2026-10-09-cleanup/CLEAN-08-step-rejection.json) · [DOM身份](./_AI-verification/2026-10-09-cleanup/CLEAN-08-step-dom.json)


## Test BOUNDARY-01 · Layout 内部项目处理不公开

Action: 用最新生产构建打开本仓项目，进入生命层 Update，选择 ProjectSelected 与 ProjectReloadRequested，检查 Control Flow；从 Layout 的 updateWorkspace 进入文档并展开接口。
Expected: Layout 公开目录不含 loadProject / acceptProject；项目请求与快照接纳在 updateWorkspace 内可读；两种事件各有唯一请求和回程，图上保留 Backend Compiler.loadProject，文档及流程可继续导航。
Evidence Mode: both
Observed: 最新生产服务启动于项目根目录，使用 npm run start，地址 http://127.0.0.1:9664。实际 URL 项目装载成功；进入 Update 后切换两个事件，图上 Layout 仅有 updateWorkspace，Backend 保留 Compiler.loadProject 和 Catalog.resolveProject。展开 updateWorkspace 出现范围框和伪代码锚点，文档包含内部请求、generation 校验、接纳及 ViewState 恢复；公开方法页签不含原加载/接纳接口。两次页面观察均无 alert；GET 快照中的 Layout 声明与 POST 两条事件链一致。
Evidence: 截图显示阶段、所选事件、接口归属及展开框；浏览器 DOM 保留完整内部步骤，服务端响应保留各一条 ProjectRequest / ProjectSnapshot。

![项目选择与 Update 展开](./_AI-verification/2026-10-09-boundary/BOUNDARY-01-selected.png)
![项目重载事件](./_AI-verification/2026-10-09-boundary/BOUNDARY-01-reload.png)
[浏览器观察](./_AI-verification/2026-10-09-boundary/BOUNDARY-01-browser.json) · [当前快照](./_AI-verification/2026-10-09-boundary/BOUNDARY-01-snapshot.json) · [项目选择投影](./_AI-verification/2026-10-09-boundary/BOUNDARY-01-ProjectSelected-response.json) · [重载投影](./_AI-verification/2026-10-09-boundary/BOUNDARY-01-ProjectReloadRequested-response.json)

Judgment: PASS

Scope: 本条仅验证 Layout 两个内部功能的公开边界收回、真实装载及阅读投影；没有把切换事件选择器当成执行业务请求，也未重新验证全部网络竞态。


## Test SCOPE-01 · Update 阶段作用域与项目回程

Action: 最新生产版本装载本仓项目，进入 Update，切项目选择/重载事件，打开阶段行为文档并展开；读取同版本 ProjectSnapshot 与 FlowProjection。
Expected: Update 的 Stage 根是 scope，updateWorkspace 不在公开接口声明中；读面标为阶段行为。两个 trigger 各有请求与原请求 result 续体，result 不在独立事件列表中。StageMap 保留 Start → Update 和单个阶段根，Control 与服务端模型一致且无页面错误。
Evidence Mode: both
Observed: 项目根目录 npm run start 的最新生产版本服务于 http://127.0.0.1:9664。页面真实装载本仓项目后恢复 Update；StageMap 的唯一 Update 端口 data-root-kind=scope，Start → Update 连线保留。读面出现「阶段行为 · updateWorkspace()」，Control 显示「阶段作用域内的事件处理」。项目选择与重载分别显示四条真实消息；接口展开、伪代码定位可用，两次观察无 alert。服务端声明中 updateWorkspace 已从 declaredInterfaces 移至 declaredBehaviors，StageScope 包含两个 trigger 的 invocation 回程，浏览器树与对应服务端展开投影一致。
Evidence: 页面截图、DOM 元数据及同版本 HTTP 快照/投影相互对应；切事件是阅读操作，不作为实际执行重载的证据。

![项目选择作用域](./_AI-verification/2026-10-09-scope/SCOPE-01-selected.png)
![项目重载作用域](./_AI-verification/2026-10-09-scope/SCOPE-01-reload.png)
[服务端快照](./_AI-verification/2026-10-09-scope/SCOPE-01-snapshot.json) · [项目选择投影](./_AI-verification/2026-10-09-scope/SCOPE-01-ProjectSelected.json) · [重载投影](./_AI-verification/2026-10-09-scope/SCOPE-01-ProjectReloadRequested.json) · [浏览器选择](./_AI-verification/2026-10-09-scope/SCOPE-01-browser-selected.json) · [浏览器重载](./_AI-verification/2026-10-09-scope/SCOPE-01-browser-reload.json)

Judgment: PASS

Scope: 仅验证项目请求场景的 StageScope、trigger/result 与公开边界；没有重新注入全部竞态、迁移其余 legacy 事件或完成全项目公开能力审查。

# 点击连续性验证 · 2026-10-10

生产构建 `npm run start`，工作目录 `/home/zlh/projects/010-my-ai-workspace`，地址 `http://127.0.0.1:9664/?project=010-my-ai-workspace`。修复为 FlowDiagram 的 ResizeObserver 在新 Scene 未就绪时跳过旧图 fit；服务已重启。

## Test CLICK-01 · Interface 点击

Action: 在 Plan Control Flow 点击 Plan 接口，再次点击接口；与修复前相同操作对比。
Expected: 左侧文档与展开连线更新，但整张图不横跳。
Evidence Mode: frontend
Observed: 修复前 25 帧中出现 50.5px 横跳；修复后 Interface 和再次 Interface 的 45 帧中仅 0.015625px 布局舍入，车道位置保持不变。已查看每组截图拼图。
Evidence: 以下连续截图与对应屏幕坐标记录。
Judgment: PASS

![修复前连续帧](./_AI-verification/2026-10-10-click-recording/before-contact.png)
![修复后接口连续帧](./_AI-verification/2026-10-10-click-recording/after-interface-contact.png)
![再次点击连续帧](./_AI-verification/2026-10-10-click-recording/repeat-contact.png)
[修复前坐标](./_AI-verification/2026-10-10-click-recording/before.json)
[修复后坐标](./_AI-verification/2026-10-10-click-recording/after-interface.json)

## Test CLICK-02 · Domain 点击

Action: 在接口展开后点击 Compiler Domain。
Expected: 文档焦点切到 Compiler，接口对照线收起，整张图位置保持不变。
Evidence Mode: frontend
Observed: 25 帧中仅 0.015625px 布局舍入，Compiler 文档焦点与图内颜色正确更新，车道未横跳。
Evidence: 以下连续截图与对应屏幕坐标记录。
Judgment: PASS

![Domain 点击连续帧](./_AI-verification/2026-10-10-click-recording/after-domain-contact.png)
[坐标记录](./_AI-verification/2026-10-10-click-recording/after-domain.json)
