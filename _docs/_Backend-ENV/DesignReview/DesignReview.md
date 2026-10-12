# Domain DesignReview

## 简介

DesignReview 保存 Agent 针对当前项目提交的最新一组空间批注。批注只保存语义目标、文案和建议位置，不保存屏幕坐标；刷新页面可恢复，进程结束后清空。

## 维护状态

1. 按项目划分的 AnnotationSet 集合，保存在进程内 Map，进程结束后清空。

2. 集合序号与方案选择结果；不保存屏幕位置。

## to do

完成 Control Flow 元素与步骤身份的存在性校验和稳定性闭环；当前差异见 STRUCT-01/02/07。本 Domain 已有集合替换、读取与清理能力，不能用这些能力的通过结果替代细粒度目标验证。

## 历史

（暂无）

## 边界

负责批注集合的服务端事实与参数规范化；不查 DOM、不决定卡片位置、不绘制箭头。

## 源码归属

源码由内部设计文件认领；本主文件不重复列源码。

## 实现契约

集合生命周期与目标校验边界见[批注会话](./annotation-session.md)，App Bridge 路由挂载现状见[Gateway 路由地图](../Gateway/app-bridge.md)，共享字段定义见[Backend Environment Types](../types.md)。

### 目标与不变量

- 每个项目至多保留一份当前 AnnotationSet；replace 是原子替换，不与旧轮次混合。
- AnnotationTarget 至少包含 environment、domain、internalFile、interface、stage、elementId、flowElementId 或 stepId 之一。
- 提交集合前必须用当前 ProjectSnapshot 校验语义身份。不存在的 Environment、Domain、内部文档、Interface、Stage，或未注册的 `elementId`，必须拒绝整组提交并返回包含 annotation id 与失败字段的错误；不得保存成一个永远无法显示的暗标签。
- 已通过身份校验但当前阅读界面尚未打开的目标属于“当前不可见”，Store 不把这种可导航状态误判为非法。
- 同一集合内 id 唯一，顺序保持 Agent 提交顺序。

### Interface 落地

公开 Interface 为 `readAnnotations()` 与 `selectAnnotation()`，分别对应 App 读取与方案选择；MCP 写入由 Gateway 的 `serveAnnotations()` 调用内部 store 操作。
