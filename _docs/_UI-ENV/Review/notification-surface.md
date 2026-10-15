# 评审汇总与通知

状态：迁移与退役已由 U-17 执行；本文件保留为来源设计和可追溯迁移记录，不再声明活动 `renderReview()` Interface 或旧源码 owner。

来源实现文件（已退役）：`UI ENV/src/Review/ReviewWorkspace.tsx`、`UI ENV/src/Review/components/ReviewNotifications.tsx`、`UI ENV/src/Review/components/ProjectTypes.tsx`、`UI ENV/src/Review/notifications.css`

原 Review 汇总入口组合通知和批注。迁移后，项目检查由 ProjectInspector 消费 Context 的快照与 Focus；批注由 Annotations 消费源码批注视图；Layout 通过两个 Domain 的公开 renderer 组合它们。诊断原文和计数仍来自项目快照，窗口几何仍是检查面的本地视图状态。

## 导航契约

历史 Review 接收项目文档、诊断与批注只读快照。当前 ProjectInspector 将测试、Environment 和类型导航交给 Context；Annotations 将源码批注揭示交给 Context。两者不维护第二份 Focus，也不依赖旧 Review UI 身份。

## 生命周期

旧 `ReviewHostReady` 事件和 `renderReview()` 并不存在于生产实现；活动 Workbench 由 Layout 直接组合目标 Domain。Annotations 的观察器生命周期归其目标设计；检查窗口拖动不触发项目重新编译。

## 伪代码

```pseudo
Layout composition
  $ 以同一 Context snapshot / focus / navigation 分别调用公开 renderAnnotations 与 renderProjectInspector : FlowWorkbench.tsx
  $ ProjectInspector 显示概览、错误、警告、测试与类型事实 : ProjectInspector/InspectionSurface.tsx
  $ Annotations 展示源码批注并通过 Context 揭示 : Annotations/AnnotationWorkspace.tsx
```

### 通知展开与遮挡

通知栏保留类别计数和拖动；标题提供显式展开/收起按钮。收起只隐藏正文，不丢弃错误或警告，不改变Context焦点。点击类别重新展开对应正文。按钮不触发标题拖动；用户可收起通知正文后操作被浮层覆盖的目录和图表。

## 五页浮动汇总

浮动栏固定提供项目概览、错误、警告、测试、类型五个 Tab，无诊断也保持可用。概览复用 Documents 的项目描述；测试复用 Documents 的测试树。目录显示通过数/总数，测试叶显示通过、失败、未验证状态点并可展开输入、预期及记录。只展示文档记录，不自动执行测试。

浮动汇总的滚动正文同样预留两侧滚动条空间与正文留白，切换概览、诊断和测试时不因滚动条出现而重新挤压宽度。

## 浮动窗口页签与类型

窗口不显示独立通知标题栏；页签栏直接拖动，短点击切换，移动超过4px才开始拖动并阻止误切换。收起按钮保留在页签栏内。类型从项目快照的各Environment.types读取，按Environment组织；当前Context Focus的Environment展开，点击另一Environment提交统一Focus。类型叶可折叠显示类型定义，不生成类型或测试状态点。类型引用与类型目录共用同一渲染：斜体标记、悬停定义预览和点击定位浮动窗口；字段表沿用原悬停预览的三列样式，不另造卡片式字段布局。

类型目录行与文档内引用都使用统一的 TypeRichText / TypeDefinitionContent；同一字段定义以斜体名称和三列字段表呈现。目录行可折叠，展开时不重复显示类型标题；悬停预览继续显示原有标题、说明与三列字段表。点击引用切换浮动窗口并定位对应定义，同时关闭临时悬停层以避免同一类型重复显示；悬停预览保持可用。

## 页签收起、尺寸与类型揭示

点击当前活动页签切换正文展开；其他页签切换并展开，不保留独立收起按钮。右下角提供指针尺寸手柄，展开尺寸最小320×160，最大不超过当前视口剩余空间；收起只保留页签，恢复沿用尺寸。移动与尺寸调整使用独立指针会话，取消均清理。

文档类型引用通过 Documents 的类型目录解析得到 Environment 与类型名称，以 `workspace-type-reveal` 导航请求交给浮动窗口；请求打开类型页、对应 Environment 和类型卡片并滚动揭示。未定义引用不猜目标，重复名称使用引用处 Environment。类型卡片内引用也可继续跳转。

## 重构目标与实现迁移

该设计承担：完整登记旧检查汇总/组合设计到 ProjectInspector、Annotations、Layout 的迁移，核对旧文档收口。

### 目标契约

已完成逐项映射：overview、errors、warnings、tests、types、五页签、类型揭示及检查窗口拖动/尺寸行为由 [inspection-surface](../ProjectInspector/inspection-surface.md) 接纳；批注事实、导航和 Overlay 由 [annotation-workflow](../Annotations/annotation-workflow.md) 接纳；组合由 Layout/[workbench](../Layout/workbench.md) 接纳。U-21 已建立目标实现与 public renderer，U-19 已建立批注目标实现与 public renderer，U-02 已在生产工作台接线并卸载 ReviewWorkspace。旧宿主事件/标题栏叙述按上述生产边界废止；目标行为的直接测试由 U-19 与 U-21 分别维护。

### 审查基线与实现差距

历史差异：设计前半写独立通知标题栏/收起按钮，后半明确没有标题栏、只有可拖动页签；实际组件只有 `ReviewNotifications` 页签。`ReviewHostReady→renderReview` 文档事件不存在，旧 `FlowWorkbench` 曾直接组合挂载。CSS `.workspace-diagnostics-drag`、`.workspace-notice-target`、`.workspace-diagnostics-toggle` 无 TSX 使用；剩余 overview/tests 活跃样式由 ProjectInspector 目标样式承接。

上述审查基线用于说明为什么旧文档叙述不再是目标契约。迁移后的检查面直接行为由 U-21 测试映射，批注行为由 U-19 测试映射；本卡的静态退役核对不代替浏览器/产品场景验收。

### 依赖与责任

主 Agent已明确 [Review](Review.md) 与 [Layout](../Layout/Layout.md)/[Annotations](../Annotations/Annotations.md)/[ProjectInspector](../ProjectInspector/ProjectInspector.md) 的职责映射；本卡记录独立来源收口。Review 主文档/类型、Environment Domain 注册和 Layout shell 入口已由主 Agent在 U-16/U-17 汇合时统一退役收口。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；本卡执行者负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

原文档每项有效契约有接纳者；不存在的宿主事件/矛盾标题栏已从目标契约移除；活跃检查样式与直接测试映射由 ProjectInspector 维护；Review 运行时源码已删除且不再由本设计认领。Layout shell 的旧 CSS import 由主 Agent同步删除。文档和直接代码测试不证明浏览器产品场景通过。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 源码变更计划

检查面归 ProjectInspector，批注归 Annotations，组合归 Layout。Review 中四份 U-17 旧文件已删除；目标实现并非机械 move，而是已由目标设计实现并独立验证的承接者。Delete 状态仅在消费者/替代能力核对后标为 completed。

```source-changes
- id: inspector-surface-move
  action: delete
  status: completed
  path: UI ENV/src/Review/components/ReviewNotifications.tsx
  reason: 已由 ProjectInspector inspection-surface 目标实现承接；旧组件不再有消费者
  dependsOn: [ProjectInspector/inspection-surface, Layout/workbench]
  verification: [目标五页检查面与类型揭示测试映射, 全仓引用核对, 旧路径唯一 owner 撤销]
- id: inspector-types-move
  action: delete
  status: completed
  path: UI ENV/src/Review/components/ProjectTypes.tsx
  reason: 类型目录与揭示由 ProjectInspector inspection-surface 目标实现承接；旧组件不再有消费者
  dependsOn: [ProjectInspector/inspection-surface, Layout/workbench]
  verification: [类型目标解析与 Context 导航测试映射, 全仓引用核对, 旧路径唯一 owner 撤销]
- id: inspector-style-move
  action: delete
  status: completed
  path: UI ENV/src/Review/notifications.css
  reason: 检查面所需活跃样式已由 ProjectInspector inspection-surface 独立维护；Review-only 无效 selector 随旧实现退役
  dependsOn: [ProjectInspector/inspection-surface, Layout/workbench]
  verification: [ProjectInspector selector 测试映射, 唯一 owner 撤销, 主 Agent移除 Layout shell 的旧 CSS import]
- id: review-wrapper-delete
  action: delete
  status: completed
  path: UI ENV/src/Review/ReviewWorkspace.tsx
  reason: 两个目标 Domain 已由 Layout 经各自公开 renderer 组合；Review 组合壳不再需要
  dependsOn: [Annotations/annotation-workflow, ProjectInspector/inspection-surface, Layout/workbench]
  verification: [Layout 接纳两个公开能力, 全仓调用与测试引用已迁移, 无有效消费者, 唯一 owner 撤销]
```

## U-17 执行记录

- 目标实现比较：ProjectInspector 已独立实现检查状态、概览/诊断/测试/类型、类型揭示与窗口交互；旧 ReviewNotifications/ProjectTypes 与目标实现的行为契约一致，无需复制或保留旧组件。Annotations 已独立实现批注工作流；Layout 是唯一组合方。
- 删除旧源码：`ReviewWorkspace.tsx`、`components/ReviewNotifications.tsx`、`components/ProjectTypes.tsx`、`notifications.css`。旧 `ReviewWorkspace` 组合不再拥有批注或检查面的挂载。
- 源码与测试静态核对：源组件旧路径无代码/测试消费者；Layout 已删除旧 Review CSS 导入，并由 `UI ENV/src/Layout/layout.css` 引入 `../ProjectInspector/inspection.css`，无悬空 CSS 导入。该共享 Layout 文件已由主 Agent在 U-16/U-17 汇合时整合。
- 目标检查直接测试映射：`UI ENV/test/features/project-inspector/inspection-surface.test.mjs`（U-21，13 项）；批注直接测试映射：`UI ENV/test/features/annotations/annotation-workflow.test.mjs`（U-19，24 项含公开 renderer）。U-17 不添加重复的第二套目标组件测试。
- 主 Agent独立验收：U-21 ProjectInspector 直接测试串行 13/13；UI `npm run typecheck` 退出 0；根目录源码/测试搜索未发现退役 Review 路径消费者；两个目标 CSS 文件存在；`git diff --check` 通过。未运行 UI 全量测试、build、文档 validator 或浏览器/产品场景；视觉和真实浏览器行为仍未验证。
