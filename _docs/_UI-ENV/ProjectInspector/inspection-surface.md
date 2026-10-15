# 项目检查面

实现 Interface：`renderProjectInspector()`

实现文件：`UI ENV/src/ProjectInspector/components/InspectionSurface.tsx`、`UI ENV/src/ProjectInspector/components/ProjectTypes.tsx`、`UI ENV/src/ProjectInspector/components/ProjectOverviewCard.tsx`、`UI ENV/src/ProjectInspector/components/TestsTree.tsx`、`UI ENV/src/ProjectInspector/inspection.css`、`UI ENV/src/ProjectInspector/index.ts`

测试文件：`UI ENV/test/features/project-inspector/inspection-surface.test.mjs`

状态：目标组件、目标源码、类型契约、直接测试和目标路径认领已由主 Agent独立验收。U-02 已启用并接入 `@/ProjectInspector` public facade；U-17 已完成 Review 来源迁移、旧源码退役和唯一 owner handoff。

## 责任与边界

本设计在 ProjectInspector 下实现项目概览、编译诊断、测试记录、类型目录和统一阅读导航。只消费 Context 提供的 `WorkspaceProject`、`WorkspaceFocus` 与导航回调；不复制项目快照、诊断等级、类型模型、测试状态或 Focus，也不解析业务文档来重建 Backend 事实。测试状态仅展示快照记录，不执行测试。

检查面独立于 Annotations。它不读取或写入源码批注，不接收批注集合，也不把本地窗口位置/尺寸当作业务状态。工作台组合、项目选择和 Context 请求生命周期归 Layout/Context；本设计通过 `@/ProjectInspector` 导出 `renderProjectInspector(input: ProjectInspectorInput)` 供组合。

## 输入、状态与数据投影

`InspectionSurfaceProps` 消费 `project: WorkspaceProject | null`、可选 `focus: WorkspaceFocus | null`、必需的 `onNavigate(FocusInput)`，以及可选读取状态 `status`/`readError`。读取状态区分 `idle`、`loading`、`ready` 与 `error`；未传 `status` 时从当前快照推导 ready/idle，读取错误不得混入编译诊断数组。项目为空时显示选择提示，加载时显示状态提示，读取失败时以 alert 显示读取错误，成功快照则显示其概览与事实。`project.errors`、`project.warnings` 保持快照顺序和原始文本。

概览使用 ProjectSnapshot 的 `projectDoc.headText || projectDoc.markdown`，标题章节解析复用 Documents 的 `OverviewSectionsView`，类型悬停目录由当前快照 Environment 类型合并产生。诊断页签分别显示原始 `errors`/`warnings` 及计数；空集合保留页签并显示准确空态。测试页签消费 `testTree`，展示目录 `passed/total`、测试状态及输入/预期/记录，并经 Context 回调提交阅读 Focus。类型页签消费 Environment `types`；Environment 展开、类型展开与窗口状态都是本地视图状态。

页签固定为概览、错误、警告、测试、类型。点击当前页签切换展开状态，点击另一页签切换并展开。浮动页签栏可拖动；移动距离超过 4px 后才改位置，并吞掉本次误触点击。右下角尺寸柄仅在展开时存在，最小展开尺寸为 320×160，且受视口剩余空间约束；收起保留已有尺寸。拖动和调整尺寸用互不共享的指针会话，pointerup、pointercancel 和卸载都会结束会话与窗口监听。

## 类型揭示规范

`workspace-type-reveal` 事件的 `name` 和可选 `envName` 仅作为当前快照查找请求。先按精确 Environment/类型名匹配；仅在精确匹配失败且大小写折叠后恰有一个候选时，才采用其规范名称。已给 Environment 但找不到该 Environment 时不退回全局查找。未给 Environment 时，只有跨所有 Environment 的结果唯一才接受；同名类型跨 Environment 重复或大小写折叠仍有多个候选时不猜测。未知、空或歧义目标不改变当前选择。成功揭示后切到类型页签、展开面板和目标 Environment/类型行，滚动目标到可见区域。点击另一个 Environment 只调用 `onNavigate({envName})`，不维护私有 Focus。

## 行为流程

```pseudo
renderProjectInspector(input)
  $ 将 ProjectSnapshot / WorkspaceFocus / Context 导航回调传入 InspectionSurface : InspectionSurface.tsx
  $ status 缺省时按 project.error 与快照是否存在推导 effectiveStatus : InspectionSurface.tsx
  switch effectiveStatus : InspectionSurface.tsx
    case loading : InspectionSurface.tsx
      $ 显示读取中状态，不显示成功空集 : InspectionSurface.tsx
    case error : InspectionSurface.tsx
      $ 显示读取错误，不混入编译 diagnostics : InspectionSurface.tsx
    case idle : InspectionSurface.tsx
      switch project : InspectionSurface.tsx
        case null : InspectionSurface.tsx
          $ 显示未选择项目提示 : InspectionSurface.tsx
        case WorkspaceProject : InspectionSurface.tsx
          switch activeKind : InspectionSurface.tsx
            case overview : InspectionSurface.tsx
              $ ProjectOverviewCard 消费 projectDoc 和 Environment types : ProjectOverviewCard.tsx
            case error : InspectionSurface.tsx
              $ errors 按原顺序展示；空集合显示准确空态 : InspectionSurface.tsx
            case warn : InspectionSurface.tsx
              $ warnings 按原顺序展示；空集合显示准确空态 : InspectionSurface.tsx
            case tests : InspectionSurface.tsx
              $ TestsTree 消费 testTree 并经 Context 回调导航 : TestsTree.tsx
            case types : InspectionSurface.tsx
              $ ProjectTypes 消费当前快照类型与揭示目标 : ProjectTypes.tsx
    case ready : InspectionSurface.tsx
      switch activeKind : InspectionSurface.tsx
        case overview : InspectionSurface.tsx
          $ ProjectOverviewCard 消费 projectDoc 和 Environment types : ProjectOverviewCard.tsx
        case error : InspectionSurface.tsx
          $ errors 按原顺序展示；空集合显示准确空态 : InspectionSurface.tsx
        case warn : InspectionSurface.tsx
          $ warnings 按原顺序展示；空集合显示准确空态 : InspectionSurface.tsx
        case tests : InspectionSurface.tsx
          $ TestsTree 消费 testTree 并经 Context 回调导航 : TestsTree.tsx
        case types : InspectionSurface.tsx
          $ ProjectTypes 消费当前快照类型与揭示目标 : ProjectTypes.tsx
  $ tab click 更新本地 activeKind / expanded；Focus 只由 Context 回调提供 : InspectionSurface.tsx
  on workspace-type-reveal(name, envName) : InspectionSurface.tsx
    $ 规范化到恰好一个当前快照身份；未知或多义时忽略 : ProjectTypes.tsx
    $ 展开类型页与目标 Environment/类型行 : InspectionSurface.tsx
  pointer drag / resize : InspectionSurface.tsx
    $ 独立会话、阈值、视口限制；up/cancel/unmount 清理 : InspectionSurface.tsx
```

## 类型与公开边界

本设计类型见 [ProjectInspector Types](types.md)。`InspectionSurfaceProps` 与 `ProjectTypeTarget` 是本设计的实现类型，不是 App Bridge wire DTO。`resolveProjectTypeTarget(project, target)` 是本设计的确定性查找函数，不承担跨 Environment 类型猜测。`renderProjectInspector(input)` 是由 `UI ENV/src/ProjectInspector/index.ts` 导出的公开 Domain 入口；Layout 通过该入口传入快照、Focus 与导航回调。

组件复用 Documents 当前 OverviewSectionsView、TypeHover/TypeDefinitionContent 和 ProjectSnapshot DTO。Documents 的跨 Domain 稳定公开组件 props 契约仍由相应主 Agent/提供者设计维护；本设计不把其内部源文件加入 ProjectInspector 认领。

## 迁移与源码归属

本设计唯一认领上述 ProjectInspector 源文件、公开 `index.ts` 和 U-21 直接测试文件。旧 Review 路径 `Review/components/ReviewNotifications.tsx`、`Review/components/ProjectTypes.tsx`、`Review/notifications.css` 已由 U-17 比较目标后删除；这些是冗余来源实现的退役，不是把目标文件冒充源文件 move。Documents 中无生产消费者的 `ProjectOverviewCard.tsx`/`TestsTree.tsx` 旧副本亦已删除；本设计唯一认领活动检查组件，事实与导航契约仍由 Documents/Context 提供。

Review 的检查面源码 owner handoff 已完成。U-02 已将 ReviewWorkspace 从活动 Workbench 卸载，并通过 Layout 样式表装入 ProjectInspector 样式。Layout 已删除失效的 Review CSS 导入；`UI ENV/src/Layout/layout.css` 直接引入本设计的 `inspection.css`。共享 Layout 文件不属于本设计。`inspection.css` 包含本设计目标组件使用的样式，不含已无 JSX 消费的 `.workspace-diagnostics-drag`、`.workspace-notice-target`、`.workspace-diagnostics-toggle`。

## 方法到测试映射与验收证据

U-21 直接测试：`UI ENV/test/features/project-inspector/inspection-surface.test.mjs`，13 项；首项通过公开 `@/ProjectInspector` renderer 入口。关键行为映射如下：

| 行为 / 方法 | 直接测试证据 |
| --- | --- |
| 公开 renderer 的概览、诊断快照映射；InspectionSurface 的 idle/loading/error 分支 | `public renderer mounts snapshot overview and diagnostics`、`inspection surface distinguishes idle, loading, and read failure states` |
| 测试树与错误/警告页签的正常和空状态 | `test tab shows the snapshot test tree and its empty state`、`diagnostic tabs render their own snapshot messages and empty states` |
| `resolveProjectTypeTarget` 精确身份、唯一大小写规范化、重复与未定义目标处理 | `type target resolver uses exact identity...`、`type reveal canonicalizes case...` |
| Environment/测试阅读经 Context `onNavigate` 单向提交 | `choosing an Environment...`、`TestTree forwards document navigation...` |
| 页签点击展开/收起 | `clicking active tab collapses; selecting another tab expands` |
| 页签拖动 4px 阈值、窗口边界和拖动释放 click 抑制 | `tab drag begins only beyond 4px...` |
| resize 的最小值/视口最大值、pointer identity 隔离、pointercancel | `resize has independent pointer identity and clamps...` |
| pointer 全局监听与活动会话的卸载清理 | `pointer listeners are removed and active sessions are cleared on unmount` |
| CSS 有效/失效 selector 与目标元素关系 | `inspection stylesheet retains selectors used by the surface...` |

实现回合运行 13/13 通过。

验收命令：

```sh
cd "UI ENV" && node --import ./node_modules/tsx/dist/loader.mjs --test test/features/project-inspector/inspection-surface.test.mjs
cd "UI ENV" && npm run typecheck
git diff --check
```

主 Agent独立复验：U-21 直接测试 13/13、UI `npm run typecheck` 与 `git diff --check` 通过。没有运行 UI 全量测试、build、lint、文档 validator 或浏览器场景；真实浏览器视觉效果仍未验证。

### 主 Agent 集成核对（2026-10-16）

将本设计的机器可读 owner 标记对齐 UI Environment 的规范签名 `renderProjectInspector()`，并为每条伪代码步骤注明唯一生产文件；目标测试 13/13、UI typecheck 与入口可达性回归 1/1 通过。U-06 删除的 Documents 旧副本不再构成第二个实现。剩余的孤立 Interface 诊断说明 Controlled Flow 尚未表达 Layout 对该 renderer 的组合调用，待主 Agent跨设计接线；其余文档验证当前仍失败。
