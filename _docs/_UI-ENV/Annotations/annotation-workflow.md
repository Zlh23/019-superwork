# 批注工作流

实现文件：`UI ENV/src/Annotations/components/AnnotationWorkspace.tsx`、`UI ENV/src/Annotations/annotationLayout.ts`、`UI ENV/src/Annotations/annotation.css`

在 Annotations 下定义并实现源码批注读取/展示、Human 方案选择写回、目标揭示、观察器与瞬时几何生命周期。

## 当前实现与迁移来源

来源为 `UI ENV/src/Review/components/AnnotationWorkspace.tsx`、`annotationLayout.ts`、`annotation.css`；目标目录 `UI ENV/src/Annotations/`。目标机制尚未完成源码迁移；不存在的目标文件是计划认领，不能创建占位文件。

现行 Review 代码消费进程内 AnnotationSet、用编译/界面 target 身份定位并通过请求代次隔离响应；这些是迁移来源行为，不是目标契约。源码 marker/记录成为批注事实；旧状态须由新快照读模型和选择写回链替代后再退役。

## 目标机制

通过 App Bridge `GET /api/annotations?project=...` 接收由项目源码编译出的 `AnnotationView`，包括非空 `sourceRevision` 和有序 `SourceAnnotation[]`。项目切换、project-update 通知或用户刷新时读取；不按固定间隔轮询。每条批注由源文件 marker 与同文件下方专用 YAML 区块中的记录配对；Compiler 投影当前 source marker 的文档/流程位置。UI 的 annotation key 是源码记录身份，CallNode、step、Flow element、DOM 与 overlay route ID 仅是当前读取结果中的临时导航/展示引用。

Human 点击候选方案后，通过 App Bridge `POST /api/annotations` 发送 project、sourceRevision、annotationKey 与 solutionId（再次点击当前方案时发送 null）。Backend 校验来源修订和候选方案并把选择写入该记录；成功响应更新当前视图，过期修订要求刷新，规则失败保留原选择并显示可重试错误。UI 不把选择保存在 AnnotationSet 或浏览器本地状态，也不调用 MCP 写批注。

## 上下游与职责

[Annotations](Annotations.md) 定义 UI 职责；Backend 读模型由 ProjectDocuments / Compiler 提供，写回由 Workspace 协调 DesignReview 规则与 ProjectDocuments 原子更新；[annotation-session](../../_Backend-ENV/DesignReview/annotation-session.md) 和 [app-bridge](../../_Backend-ENV/Gateway/app-bridge.md) 提供对应契约。UI 只调用 App Bridge，不依赖 Backend 内部实现。

## 状态与失败

本地观察状态以 `project + sourceRevision + annotationKey` 为范围；项目切换、源修订变化或卸载使迟到响应和几何观察失效。`selectedAnnotationKey` 只表达当前 UI 揭示项，不表达 Human 的方案选择；方案选择始终来自源文件。

批注顺序由 Backend 源文档顺序提供；debug 批注可选择/取消候选方案，description 不提供方案选择。读取失败保留当前有效快照并显示可辨识错误及重试入口，不构造假成功。选择写回遇到过期修订、未知 annotation key 或无效 solution key 时不得覆盖源文件；UI 显示失败并允许刷新后重试。

目标揭示把 `{ project, sourceRevision, sourceFile, annotationKey }` 及该 AnnotationView 中当前有效的 view target 引用交给 Context。Context 依据 source file/当前引用更新 Focus；若修订已变化，先刷新 AnnotationView 再按 annotationKey 重新解析。不存在或不唯一时不制造页面、DOM 目标或几何。目标可见后才构造空间层；目标/修订变化使观察失效。Observer、timer、rAF、route candidate 与拖动偏移按项目/修订生命周期清理。

## 源码转移

AnnotationWorkspace、annotationLayout、annotation.css 迁入 `UI ENV/src/Annotations/`；方法、关联类型、测试和公开声明在同一内部设计任务内完成。来源设计 [批注工具条与空间层](../Review/annotation-surface.md)记录转移和旧入口退役；两个设计不得同时认领同一真实文件。

## 交付条件

流程图/伪代码覆盖 ready、empty、read failure、selection success/failure、stale revision、race、cancel 与 reveal；每条状态分支映射到明确组件方法和测试；UI 测试树认领状态及异步清理。验收要证明点击选择写回源文件并在重新读取后仍可见，且 Agent 普通文件编辑与 UI 写回不会以已知旧修订覆盖彼此。

Cursor Agent 负责该设计的实现闭环，主 Agent负责 Domain 边界和独立复核；测试场景维护在所属 `_docs/test/` 文档，实际结果未产生前保持未验证。

## 输入输出与类型

消费 UI Environment 的 ProjectSnapshot、`AnnotationView` 和 Context `AnnotationNavigationTarget`，局部状态使用 {{AnnotationsViewState}}。写回请求为 `AnnotationChoiceRequest`。数据字段由 [本 Domain Types](types.md) 唯一维护；不使用 `AnnotationSet`、`AnnotationTarget` 或 `setId` 作为目标契约。

## 迁入动作关联

源码创建/迁移对应 [来源设计](../Review/annotation-surface.md)中的 annotations-workspace-move、annotations-layout-move、annotations-style-move。目标计划认领已登记；来源条目保存动作状态。未来执行这份内部设计时回写同一动作，不在两份设计各启动一次移动。
