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
