# 项目检查面

实现文件：`UI ENV/src/ProjectInspector/components/InspectionSurface.tsx`、`UI ENV/src/ProjectInspector/components/ProjectTypes.tsx`、`UI ENV/src/ProjectInspector/components/ProjectOverviewCard.tsx`、`UI ENV/src/ProjectInspector/components/TestsTree.tsx`、`UI ENV/src/ProjectInspector/inspection.css`

在 ProjectInspector 下完整定义并实现概览/诊断/测试/类型检查面、空错状态与公开阅读导航。

## 当前实现与迁移来源

来源为 `UI ENV/src/Review/components/ReviewNotifications.tsx`、`ProjectTypes.tsx`、`notifications.css`，以及 Documents 当前仅被 Review 使用的 `ProjectOverviewCard.tsx`、`TestsTree.tsx`；目标目录 `UI ENV/src/ProjectInspector/`，旧组合代码另归 [workbench](../Layout/workbench.md)。`ProjectDocView` 是 App Bridge 响应类型，由 [framework-entry](../Layout/framework-entry.md) 移入 `shared/bridge/appBridge.ts`，解除 Context/Bridge 对 Documents 组件的反向类型依赖。

目标机制尚未完成源码迁移；实现文件声明是允许提前登记的计划认领，以下尚不存在的目标文件属于 pending。当前校验器仍会产生“实现文件不存在”诊断，该实施缺口暂时接受，不能写成实现完成。来源路径保留其原 owner，目标路径由当前内部设计唯一认领；公开 Interface 是否启用独立于文件是否存在，由主 Agent维护。

## 目标机制

在新路径完整建立正式设计、类型、源码/测试认领并迁移 ReviewNotifications、ProjectTypes、ProjectOverviewCard、TestsTree、notifications.css 的检查面部分；定义检查面板的四类数据投影、empty/loading/error 状态、diagnostic 排序/严重级别展示、type reveal 回调与 Context focus。明确文档标题别名从 Backend ProjectSnapshot 提供，UI 不额外解析另一套 overview sections。

## 上下游与职责

[ProjectInspector](ProjectInspector.md) 结构准备、主 Agent为 [notification-surface](../Review/notification-surface.md)/[inspection-surface](inspection-surface.md) 制定的迁移映射、[document-projection](../../_Backend-ENV/ProjectDocuments/document-projection.md)/[app-bridge](../../_Backend-ENV/Gateway/app-bridge.md)、[project-context](../Context/project-context.md) 和 Documents public reveal Interface。

## 状态与失败

五个浮动页签分别为 overview/errors/warnings/tests/types。数据来自当前 ProjectSnapshot；检查面不重新解析文档或改变诊断等级。无诊断和空测试仍显示可操作的页签及准确空态。加载/失败与成功空集合有不同呈现。

短点击其他页签切换并展开；点击当前页签切换展开。超过 4px 的移动进入拖动并阻止误点击，无独立标题栏或收起按钮。尺寸与拖动使用独立指针会话，取消/卸载清理。类型揭示使用所属 Environment 与类型身份，经 Documents/Context 的公共能力阅读；未定义身份不猜目标，重复名称保持引用处 Environment。测试状态只呈现文档记录，不自动执行测试。

## 源码转移

ReviewNotifications 的检查面迁入 `components/InspectionSurface.tsx`，ProjectTypes 迁入 `components/ProjectTypes.tsx`，ProjectOverviewCard 和 TestsTree 从 Documents 迁入 ProjectInspector，notifications.css 的检查面部分迁入 `inspection.css`，均位于 `UI ENV/src/ProjectInspector/`。ReviewWorkspace 的组合拆回 Layout；批注读取/空间层不属于本设计。来源设计 [评审汇总与通知](../Review/notification-surface.md)核对迁出后的引用、源码和测试，无重复认领。

## 交付条件

Overview/diagnostics/tests/types 展示与 snapshot 类型字段一一对应；type reveal 支持重复/未定义/大小写目标的规范处理；selector 只有活跃消费者；组件测试覆盖显示/空态/点击导航。

Cursor Agent负责该设计的实现闭环，主 Agent负责 Domain 边界和独立复核；测试场景维护在所属 `_docs/test/` 文档，实际结果未产生前保持未验证。

## 输入输出与类型

消费 UI Environment 的 ProjectSnapshot 和 WorkspaceFocus，局部状态使用 {{ProjectInspectorViewState}}。数据加载/导航/选择的 wire 契约不由当前设计另造；具体公开签名由主 Agent在 Environment 中声明并映射唯一实现。类型定义见 [本 Domain Types](types.md)。当前目标类型尚未声称已有 TS 实现。

## 迁入动作关联

源码创建/迁移对应 [来源设计](../Review/notification-surface.md)中的 inspector-surface-move、inspector-types-move、inspector-style-move，以及 Documents [docs-surface](../Documents/docs-surface.md) 中的 inspector-overview-move、inspector-tests-move。来源设计拥有迁移动作与当前路径；本设计只认领目标路径，并在迁移完成后接收唯一 owner。旧 ReviewWorkspace 待删除由来源设计/Layout 前置条件共同核对；当前设计不提前删除旧组合壳。
