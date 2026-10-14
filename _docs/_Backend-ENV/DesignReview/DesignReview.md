# Domain DesignReview

## 简介

DesignReview 保存 Agent 针对当前项目提交的最新一组空间批注。批注只保存语义目标、文案和建议位置，不保存屏幕坐标；刷新页面可恢复，进程结束后清空。

## 维护状态

1. 按项目划分的 AnnotationSet 集合，保存在进程内 Map，进程结束后清空。

2. 集合序号与方案选择结果；不保存屏幕位置。

## 边界

负责批注集合的服务端事实与参数规范化；不查 DOM、不决定卡片位置、不绘制箭头。

## 源码归属

源码由内部设计文件认领；本主文件不重复列源码。

## 实现契约

集合生命周期与目标校验边界见[批注会话](./annotation-session.md)，App Bridge 路由挂载现状见[Gateway 路由地图](../Gateway/app-bridge.md)，共享字段定义见[Backend Environment Types](../types.md)。

### 目标与不变量

- 每个项目至多保留一份当前 AnnotationSet；replace 是原子替换，不与旧轮次混合。
- AnnotationTarget 至少包含 environment、domain、internalFile、interface、stage、flowElementId 或 stepId 之一。
- 提交集合前必须用当前 ProjectSnapshot 校验语义身份。不存在的 Environment、Domain、内部文档、Interface、Stage、Control Flow 元素或 Interface 步骤，必须拒绝整组提交并返回包含 annotation id 与失败字段的错误；不得保存成一个永远无法显示的暗标签。
- 已通过身份校验但当前阅读界面尚未打开的目标属于“当前不可见”，Store 不把这种可导航状态误判为非法。
- 同一集合内 id 唯一，顺序保持 Agent 提交顺序。

### Interface 落地

公开 Interface 为 `readAnnotations()` 与 `selectAnnotation()`，分别对应 App 读取与方案选择；MCP 写入由 Gateway 的 `serveAnnotations()` 调用内部 store 操作。

### 重构目标结构与职责

把局部结构校验与依赖 ProjectSnapshot 的目标闭合区分；设计明确的公开读/选/提交/清理能力及调用入口，保证失败不部分替换；不新增持久化承诺。

### 内部设计归属

[annotation-session](annotation-session.md)。

### 当前实现与迁移

Backend ENV/src/DesignReview/store.ts、targetValidation.ts、route.ts；目标快照校验目前由 MCP 写路径组合，Store 是进程内 Map。

现有代码与目标职责的差距由下属内部设计分别落实；Domain 主文档不认领源码。公开 Interface 仅在所属 Environment 主文件声明，并由恰好一份内部设计实现。目标公开能力尚未启用时，不用 export 或现行私有调用冒充正式公共接口。

### 执行责任

主 Agent负责本 Domain 文档、公开边界与跨设计协调；内部设计分别交给 Cursor Agent，逐份完成与复核，不自行扩张到相邻 Domain。实现以各内部设计的正式契约为依据，项目级顺序见 [正式文档执行编排](../../_Agent-ENV/Agent/refactoring-execution.md)。
