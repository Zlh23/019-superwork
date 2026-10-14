# Domain DesignReview

## 简介

DesignReview 校验项目源码中声明的批注记录、锚点引用与方案选择语义。批注锚点及完整内容属于源文件并随项目持久保存；Compiler 提供当前快照位置。DesignReview 不维护另一份进程内 AnnotationSet 权威副本。

## 维护状态

1. 当前编译快照中的 SourceAnnotation[] 视图；原始批注由 ProjectDocuments 读取的源文件持久提供。

2. 方案 key/选择是否合法的局部业务规则；选择事实回写源文件，不由本 Domain 持有独立状态。

## 边界

负责批注记录局部字段/引用规则和方案选择合法性；不读取或写入项目文件、不编译项目、不查 DOM、不决定卡片位置、不绘制箭头。Workspace 将当前编译的 SourceAnnotation model 交入校验；源文件的读取、选择更新和原子提交归 ProjectDocuments/Workspace。

## 源码归属

源码由内部设计文件认领；本主文件不重复列源码。

## 实现契约

集合生命周期与目标校验边界见[批注会话](./annotation-session.md)，App Bridge 路由挂载现状见[Gateway 路由地图](../Gateway/app-bridge.md)，共享字段定义见[Backend Environment Types](../types.md)。

### 目标与不变量

- 每条源码批注由源文件内的 marker key 关联完整记录；marker key 是文件内容，不等同于任何 CallNode、step、flowElement、DOM 或投影行 ID。
- 原文旁只放 HTML comment marker，批注正文与候选方案写在同文件下方 `workspace-annotations` YAML block；record 的 anchorText 精确匹配 marker 后原文，Compiler 解析二者关系并返回当前 source range。
- Human 选择的 solution key 写回同一条源码批注记录；不使用进程内 AnnotationSet 作为权威状态。
- ProjectSnapshot 中每个 source annotation 必须由唯一 marker key 关联至同文件批注区的一条记录；缺失、重复或孤立引用报错，不创建暗标签。
- 界面当前未打开目标属于“当前不可见”；不改变源记录和源码身份。
- 方案选择必须属于该记录当前提供的唯一 solution key；写回前检查源修订版本。

### Interface

Environment 声明的 `validateSourceAnnotations(records)` 与 `validateAnnotationSelection(records, annotationKey, solutionId)` 是 DesignReview 唯一目标公开规则接口，均返回 `AnnotationRuleResult`。Workspace 传入 ProjectDocuments 从当前源码解析的记录；DesignReview 不访问文件、revision、编译器或 App Bridge。旧 `readAnnotations()`、`selectAnnotation()`、`submitAnnotationSet`、`clearAnnotations` 和进程内 `AnnotationSet` Store 只保留为迁移来源，分别由 Gateway/Workspace 卡迁移；所有旧消费者迁走前不得删除共享 legacy 实现。

### 重构目标结构与职责

把源码 marker/YAML record 的结构规则、编译范围验证和选择更新分层；Agent 普通文件编辑是批注新增/修改/删除入口，UI 选择通过 App Bridge 经 Workspace 写回源文件。不得将 CallNode/step/flow ID 作为批注身份。旧 AnnotationSet 生命周期按独立设计记录迁移与退役；marker key/anchorText/YAML block 格式已由主 Agent与用户确认，具体错误映射和 wire version 仍须在相关卡片派发前闭合。

### 内部设计归属

[annotation-session](annotation-session.md)。

### 当前实现与迁移

Backend ENV/src/DesignReview/store.ts、targetValidation.ts、route.ts；旧 AnnotationSet 目前由进程内 Map 持有，快照目标校验目前由 Gateway MCP 写路径组合。目标迁移后源文件是批注事实；Workspace 编排选择回写，DesignReview 暴露纯规则验证，旧 Store/submit/clear/read-selection 分别按登记卡迁移或退役。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
