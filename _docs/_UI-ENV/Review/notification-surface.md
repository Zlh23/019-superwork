# 评审汇总与通知

实现 Interface：`renderReview()`

实现文件：`UI ENV/src/Review/ReviewWorkspace.tsx`、`UI ENV/src/Review/components/ReviewNotifications.tsx`、`UI ENV/src/Review/components/ProjectTypes.tsx`、`UI ENV/src/Review/pendingNavigation.ts`、`UI ENV/src/Review/notifications.css`

Review 的汇总入口组合通知和批注。编译错误、警告、Pending 分类与计数由项目事实构建；Pending 导航解析属于 Review，不由工作台壳猜测。指针拖动和定位强调是瞬时视图状态。

## 导航契约

Review 接收项目的 Environment 文档、诊断和 pendingDesigns 只读快照。文件目标解析成 Environment/Domain/内部设计身份，Stage/Control 目标携带 Stage。通过 onDocsFocus、onStageSelect、onAnnotationNavigate 三个端口请求 Context 更新唯一导航状态；文件定位不顺带选中业务 Stage。旧 UI Domain Floating/Annotation 在当前项目只有新名称且映射唯一时仅将 Annotation 规范化到 Review；Floating/Present 已弃用，不伪造目标，旧名称仍真实存在的其他项目不迁移；后端 Review 等名称不变。

## 生命周期

ReviewHostReady 在 Update 的宿主就绪回调挂载汇总表面，不是独立业务 Stage。批注观察器的 Start 注册/End 清理保持原契约。通知拖动不触发项目重新编译，回调退出后保留斜线 Pending。

## 伪代码

```pseudo
renderReview()
  $ 挂载 ReviewWorkspace，组合诊断通知与 AnnotationWorkspace；业务事实保持各自来源 : ReviewWorkspace.tsx
  $ 汇总错误、警告和 Pending，按文件与状态身份生成定位请求 : pendingNavigation.ts
  $ 分类、拖动与揭示强调只修改本地视图，通过导航端口请求 Context : ReviewNotifications.tsx
```

### 通知展开与遮挡

通知栏保留类别计数和拖动；标题提供显式展开/收起按钮。收起只隐藏正文，不丢弃错误、警告或Pending，不改变Context焦点。点击类别重新展开对应正文。按钮不触发标题拖动；用户可收起通知正文后操作被浮层覆盖的目录和图表。

Pending揭示高亮按状态名称或Environment/Domain/内部设计身份匹配，禁止用正文片段搜寻目标。没有唯一匹配时仅执行已确认导航，不高亮相邻或同文案区域。

Pending内部文件导航优先使用快照中真实document.path与所属Environment/Domain，不从目录名改写Environment显示名。重复文件归属拒绝定位；Environment概览使用快照file路径，旧缺少file快照仅保留历史目录适配。

## 五页浮动汇总

浮动栏固定提供项目概览、错误、警告、Pending、测试五个 Tab，无诊断也保持可用。概览复用 Documents 的项目描述；测试复用 Documents 的测试树。目录显示通过数/总数，测试叶显示通过、失败、未验证状态点并可展开输入、预期及记录。只展示文档记录，不自动执行测试。

浮动汇总的滚动正文同样预留两侧滚动条空间与正文留白，切换概览、诊断和测试时不因滚动条出现而重新挤压宽度。

## 浮动窗口页签与类型

窗口不显示独立通知标题栏；页签栏直接拖动，短点击切换，移动超过4px才开始拖动并阻止误切换。收起按钮保留在页签栏内。窗口有项目概览、错误、警告、Pending、测试、类型六页。类型从项目快照的各Environment.types读取，按Environment组织；当前Context Focus的Environment展开，点击另一Environment提交统一Focus。类型叶可折叠显示类型定义，不生成类型或测试状态点。类型引用与类型目录共用同一渲染：斜体标记、悬停定义预览和点击定位浮动窗口；字段表沿用原悬停预览的三列样式，不另造卡片式字段布局。

类型目录行与文档内引用都使用统一的 TypeRichText / TypeDefinitionContent；同一字段定义以斜体名称和三列字段表呈现。目录行可折叠，展开时不重复显示类型标题；悬停预览继续显示原有标题、说明与三列字段表。点击引用切换浮动窗口并定位对应定义，同时关闭临时悬停层以避免同一类型重复显示；悬停预览保持可用。

## 页签收起、尺寸与类型揭示

点击当前活动页签切换正文展开；其他页签切换并展开，不保留独立收起按钮。右下角提供指针尺寸手柄，展开尺寸最小320×160，最大不超过当前视口剩余空间；收起只保留页签，恢复沿用尺寸。移动与尺寸调整使用独立指针会话，取消均清理。

文档类型引用通过 Documents 的类型目录解析得到 Environment 与类型名称，以 `workspace-type-reveal` 导航请求交给浮动窗口；请求打开类型页、对应 Environment 和类型卡片并滚动揭示。未定义引用不猜目标，重复名称使用引用处 Environment。类型卡片内引用也可继续跳转。
