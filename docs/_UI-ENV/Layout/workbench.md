# 工作台壳

实现 Interface：`startWorkspace()`、`endWorkspace()`、`revealAnnotation()`

实现 Stage Behavior：`updateWorkspace()`

实现文件：`UI ENV/src/Layout/components/FlowWorkbench.tsx`、`UI ENV/src/Layout/components/ProjectOverviewCard.tsx`、`UI ENV/src/Layout/workspace/useWorkbenchLayout.ts`、`UI ENV/src/Layout/workspace/useDocsPanelLayout.ts`、`UI ENV/src/Layout/workspace/useWorkspaceLifecycle.ts`、`UI ENV/src/Layout/workspace/useWorkspace.ts`、`UI ENV/src/Layout/workspace/persistWorkspace.ts`、`UI ENV/src/Layout/workspace/model.ts`

## 简要描述

生命层描述一个浏览器工作台实例：Start 建立空工作台和订阅；Update 是工作台已运行期间的事件作用域；End 是实例卸载时的资源释放。它不代表 Agent 的规划步骤，也不是每次请求都重新走一遍的命令链。

## 公开边界

`updateWorkspace()` 是运行期工作台的私有阶段行为，由 Stage scope 引用，不是公开 Interface。项目选择、重载和 ProjectSnapshot 回程是该契约内的事件与异步续体；请求和接纳只服务本 Domain，不声明 `loadProject()` / `acceptProject()` 公开 Interface，也不绘制同 Domain 接口调用。项目选择和重载各自发送 ProjectRequest 并等待 ProjectSnapshot；它们是独立事件，不用一个线性的 I/O 列表伪装成顺序执行。`useWorkspace` 内的 `requestProjectSnapshot` 是复用的私有实现函数，组件回调不构成 Domain 公开边界。

## 进入与完成条件

- Start 由工作台挂载触发。首屏项目目录来自服务端 props；此时可以没有选中的项目，也可以尚未取得 ProjectSnapshot。建立工作台、Present 控制器和 Annotation 观察器后进入 Update，不等待首次网络请求、问题回答或批注集合。
- Update 由 Start 成功进入，在整个实例运行期间保持有效。下面的 `handle` 是彼此独立的真实事件入口；书写顺序不表示它们依次发生，不表示等待全部事件完成。每次事件只处理自己的数据，完成后仍在 Update。
- 项目选择（包括 URL 首次选择）、SSE 通知重载触发项目请求；快照接纳完成后才有文档和图面投影。PresentView 只更新问答；AnnotationView 只更新批注，不重新编译项目或重画全部流程。
- WorkspaceClosing 表示 React 子树卸载，不是请求的返回结果。它触发唯一的 End 出口；初始化异常直接抛出，不构造成功出口。
- End 清理浏览器订阅、timer、observer、animation frame 和迟到响应的提交权。它不删除服务端会话、磁盘批注或浏览器已保存的阅读位置与偏移；工作台已经卸载，不能把 End 当作仍可显示的页面状态。

## 页面结构

1. **左卡片**：文档读面（docs-surface）。
2. **右卡片**（自上而下）：项目概览（内容区右上角 ProjectDockBar）→ STAGES → CONTROL。
3. 根上挂 Floating 正中浮层。

左右卡片视觉分离。Update 内部接纳步骤提交快照和恢复后的 ViewState；快照提交与图宿主就绪后，React 的 Diagram 子树投影同一快照。运行期轮询与点击拥有各自 Event，不把这些独立回调伪装成一次同步跨 Domain 调用。

## 工作台分栏

| 分割 | 含义 | 默认 | 夹紧 |
| --- | --- | --- | --- |
| `mainSplit` | 左卡片宽度比例 | 0.5 | 0.28–0.72 |
| `stagesSplit` | 右卡片最上项目概览高度比例 | 0.22 | 0.12–0.4 |
| `controlSplit` | 右卡片中间 STAGES 高度比例 | 0.48 | ≥0.18，且 CONTROL≥0.22 |

CONTROL 占右卡片剩余高度。上横线只改概览|STAGES（冻结 CONTROL）；下横线只改 STAGES|CONTROL（冻结概览）；邻格到下限即停。

## 文档面板分栏

左栏三条横分割与工作台 chrome 同键持久化：

| 分割 | 含义 | 默认 | 夹紧 |
| --- | --- | --- | --- |
| `envSplit` | ENV 概览高度占 ENV 栈比例 | 0.3 | 0.16–0.58 |
| `domainSplit` | Domain 概览高度占 Domain 栈比例 | 0.34 | 0.18–0.62 |
| `designSplit` | 设计描述高度占设计栈比例 | 0.42 | 0.22–0.70 |

比例为全局阅读 chrome，不按 Domain 名分桶；切换 Domain 不得重置。三条 Docs 横线与工作台横线共用同一视觉。

## 持久化

键：`my-ai-workspace:layout`（含 main/stages/control 与 env/domain/design）。旧抽屉键仅迁移。首帧默认；mount 后恢复；恢复完成前不回写。

## 伪代码

```pseudo
startWorkspace()
  $ 工作台挂载；首屏目录来自 props，URL 项目选择交给运行期加载事件 : FlowWorkbench.tsx
  mount Floating.runPresent as coroutine : FlowWorkbench.tsx
  mount Annotation.runAnnotations as coroutine : FlowWorkbench.tsx
  $ 建立实例与订阅即可；网络请求和 Human 输入不属于初始化完成条件 : useWorkspaceLifecycle.ts
  out Layout.updateWorkspace() : useWorkspaceLifecycle.ts

updateWorkspace()
  $ 以下为已运行实例中的独立回调作用域；不是顺序执行的命令列表 : FlowWorkbench.tsx
  handle trigger Layout.ProjectSelected : FlowWorkbench.tsx
    $ 内部 requestProjectSnapshot：写 selected 和 URL；空选择清空 Project 与 ViewState，否则递增请求 generation 并设置 loading : useWorkspace.ts
    App.out ProjectRequest : useWorkspace.ts
    await ProjectSnapshot : useWorkspace.ts
      handle result Layout.App.In.ProjectSnapshot : useWorkspace.ts
        $ 仅最新请求且实例仍有效时规范化并接纳 WorkspaceProject；过期响应不提交 : useWorkspace.ts
        $ 同名项目恢复并消毒内存或 localStorage ViewState；换项目恢复目标项目持久化或默认首 Stage/tab : persistWorkspace.ts
        $ 提交快照和 ViewState；保存阅读位置并结束 loading；文档与图宿主响应同一状态 : useWorkspace.ts
      $ 请求失败进入含 error 的空 WorkspaceProject；撤销提交权后的结果丢弃 : useWorkspace.ts
  handle trigger Layout.ProjectReloadRequested : useWorkspace.ts
    $ 内部 requestProjectSnapshot：写 selected 和 URL；空选择清空 Project 与 ViewState，否则递增请求 generation 并设置 loading : useWorkspace.ts
    App.out ProjectRequest : useWorkspace.ts
    await ProjectSnapshot : useWorkspace.ts
      handle result Layout.App.In.ProjectSnapshot : useWorkspace.ts
        $ 仅最新请求且实例仍有效时规范化并接纳 WorkspaceProject；过期响应不提交 : useWorkspace.ts
        $ 同名项目恢复并消毒内存或 localStorage ViewState；换项目恢复目标项目持久化或默认首 Stage/tab : persistWorkspace.ts
        $ 提交快照和 ViewState；保存阅读位置并结束 loading；文档与图宿主响应同一状态 : useWorkspace.ts
      $ 请求失败进入含 error 的空 WorkspaceProject；撤销提交权后的结果丢弃 : useWorkspace.ts
  handle Layout.DocsHostReady -> renderDocs() : FlowWorkbench.tsx
  handle Diagram.StageMapHostReady -> renderStageMap() : FlowWorkbench.tsx
  handle Diagram.SequenceHostReady -> renderSequence() : FlowWorkbench.tsx
  handle Floating.PresentPollRequested -> pollPresent() : FlowWorkbench.tsx
  handle Floating.PresentAnswerSubmitted -> answerPresent() : FlowWorkbench.tsx
  handle Annotation.AnnotationPollRequested -> readAnnotations() : FlowWorkbench.tsx
  handle Annotation.AnnotationRevealRequested -> revealAnnotation() : FlowWorkbench.tsx
  handle Annotation.AnnotationSelectionRequested -> chooseAnnotation() : FlowWorkbench.tsx
  handle Layout.WorkspaceClosing : useWorkspaceLifecycle.ts
    out Layout.endWorkspace() : useWorkspaceLifecycle.ts

endWorkspace()
  $ React 卸载触发各资源所有者的 cleanup，不再设置已卸载组件的状态 : useWorkspaceLifecycle.ts
  unmount Floating.runPresent as coroutine : FlowWorkbench.tsx
  unmount Annotation.runAnnotations as coroutine : FlowWorkbench.tsx
  $ Layout 关闭 SSE，撤销在途项目请求提交权；释放焦点观察器和子树 : FlowWorkbench.tsx

revealAnnotation({{AnnotationTarget}})
  $ 依据当前 WorkspaceProject 反查目标所属 Environment、Domain、内部设计与 Interface : model.ts
  $ 从流程索引反查目标对应的 Stage 与 event tab；无匹配时保持为空 : model.ts
  $ 规范化内部文档页签身份并提交新的 Focus revision : useWorkspace.ts
```

## 运行期事件读面

Control 顶部在当前 Stage 含 handlerGroups 时提供“触发事件”选择器。选项来自编译后的 FlowIR，UI 不扫描源码或猜测事件。一次仅投影选中的独立回调及其完整跨 Domain 回程；切换仅更新 ViewState，不执行业务。StageMap 的输入和出口仍由 Stage 契约生成。

## 场景核对

1. 空工作台打开：Start 注册 → Update；没有项目快照，不要求先画项目图。
2. 选择项目：ProjectSelected → ProjectRequest → ProjectSnapshot → 内部接纳步骤；文档与 Diagram 宿主根据接纳的快照投影。
3. 验证完成：SSE 通知匹配当前项目 → ProjectReloadRequested；重新请求并接纳，同项目保留有效阅读位置。
4. 问答：PresentPollRequested 读取问题；Human 提交触发另一次 PresentAnswerSubmitted，不占用 Start，也不重绘项目图。
5. 批注：AnnotationPollRequested 读取集合；点击标签另行触发 AnnotationRevealRequested → Layout.revealAnnotation；选择方案通过独立请求回写。
6. 关闭：WorkspaceClosing → End；清理资源并禁止迟到结果再提交，保留持久化事实。
