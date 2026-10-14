# 评审汇总与通知

实现 Interface：`renderReview()`

实现文件：`UI ENV/src/Review/ReviewWorkspace.tsx`、`UI ENV/src/Review/components/ReviewNotifications.tsx`、`UI ENV/src/Review/components/ProjectTypes.tsx`、`UI ENV/src/Review/notifications.css`

Review 的汇总入口组合通知和批注。编译错误、警告分类与计数由项目事实构建。指针拖动是瞬时视图状态。

## 导航契约

Review 接收项目文档、诊断与批注只读快照。批注导航目标携带语义身份，通过 onAnnotationNavigate 请求 Context 更新唯一导航状态；导航目标使用当前快照中的真实 Environment、Domain 与 Tab 身份，不把旧 UI Domain 或旧 Tab ID 转换成新身份。

## 生命周期

ReviewHostReady 在 Update 的宿主就绪回调挂载汇总表面，不是独立业务 Stage。批注观察器的 Start 注册/End 清理保持原契约。通知拖动不触发项目重新编译。

## 伪代码

```pseudo
renderReview()
  $ 挂载 ReviewWorkspace，组合诊断通知与 AnnotationWorkspace；业务事实保持各自来源 : ReviewWorkspace.tsx
  $ 汇总错误、警告和项目概览、测试、类型 : ReviewNotifications.tsx
  $ 分类与拖动只修改本地视图 : ReviewNotifications.tsx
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

对旧检查面和组合职责逐项映射：overview/diagnostics/tests/types 与页签交互到 [inspection-surface](../ProjectInspector/inspection-surface.md)，批注能力到 [annotation-workflow](../Annotations/annotation-workflow.md)，ReviewWorkspace 组合到 Layout/[workbench](../Layout/workbench.md)。统一旧设计迁移说明与引用；目标接纳后撤销旧认领、退役 notification-surface。若不拆分，本卡直接调整原设计并记录新设计不新增的结论。

### 审查基线与实现差距

设计前半写独立通知标题栏/收起按钮，后半明确没有标题栏、只有可拖动页签；实际仅有 `ReviewNotifications` tab。`ReviewHostReady→renderReview` 文档事件在源码不存在，`FlowWorkbench` 直接组合挂载。CSS `.workspace-diagnostics-drag`、`.workspace-notice-target`、`.workspace-diagnostics-toggle` 无 TSX 使用；动态 `overview/tests` 选择器仍活跃。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

主 Agent先明确 [Review](Review.md) 与 [Layout](../Layout/Layout.md)/[Annotations](../Annotations/Annotations.md)/[ProjectInspector](../ProjectInspector/ProjectInspector.md) 的职责映射；新目标实现完成后，本卡逐项确认源设计收口。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

原文档每项有效契约有接纳者；旧宿主事件/标题栏矛盾被记录并在目标解决；活跃样式/测试映射不丢失；旧路径/源码认领无残余，结论独立记录。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 源码变更计划

检查面归 ProjectInspector，组合归 Layout；旧文件保持当前状态和认领。这里的 delete 是带前置条件的待删除计划，没有立即删除任何文件。

```source-changes
- id: inspector-surface-move
  action: move
  status: pending
  path: UI ENV/src/Review/components/ReviewNotifications.tsx
  target: UI ENV/src/ProjectInspector/components/InspectionSurface.tsx
  targetDesign: _docs/_UI-ENV/ProjectInspector/inspection-surface.md
  reason: 检查面与批注能力分开
  verification: [五页检查面交互, 类型揭示, 导入与唯一 owner]
- id: inspector-types-move
  action: move
  status: pending
  path: UI ENV/src/Review/components/ProjectTypes.tsx
  target: UI ENV/src/ProjectInspector/components/ProjectTypes.tsx
  targetDesign: _docs/_UI-ENV/ProjectInspector/inspection-surface.md
  reason: 类型检查目录随检查面迁移
  verification: [类型读取与导航, 唯一 owner]
- id: inspector-style-move
  action: move
  status: pending
  path: UI ENV/src/Review/notifications.css
  target: UI ENV/src/ProjectInspector/inspection.css
  targetDesign: _docs/_UI-ENV/ProjectInspector/inspection-surface.md
  reason: 检查面样式随能力迁移
  verification: [活跃选择器保留, 全局挂载更新, 唯一 owner]
- id: review-wrapper-delete
  action: delete
  status: pending
  path: UI ENV/src/Review/ReviewWorkspace.tsx
  reason: 两个目标 Domain 独立挂载后旧组合壳不再需要
  dependsOn: [annotations-workspace-move, inspector-surface-move, Layout/workbench]
  verification: [Layout 接纳两个公开能力, 全仓调用与测试引用已迁移, 无有效消费者, 唯一 owner 同步]
```
