# 最小工作台

实现 Interface：`DocumentWorkbench()`

实现文件：`UI ENV/src/Layout/**`、`UI ENV/src/shared/bridge/backendProxy.ts`

## Alpha 1.1 清理记录

- 删除无消费者的 `diagramAnchors.ts` 与 `envLabelStyle.ts`。
- 工作台容器类名统一为 `workbench-panel`；移除无对应 keyframes 的旧进入动画。
- Focus 淡化过渡保留，并改用 `--workbench-ease`。

## 六项结构的阅读布局

左侧组合 Environment 与 Domain，中间展示 Aspect、Feature 卡片、源码与接口列表，右侧仅显示选中接口的文字内容。

## Domain 与 Aspect 联合外框

外框沿 Domain 与 Aspect 两区的联合轮廓绘制；Environment 留在框外。栏宽和高度变化后重新测量边界。

## 拖动与布局保存

左右宽度、Environment/Domain 高度及 Feature/源码高度均可调整。只保存剩余布局比例，不持久化已移除的图形状态。

## 伪代码

```pseudo
DocumentWorkbench()
  $ 组合 Environment、Domain、Aspect、源码及接口阅读区
  $ 绘制 Domain 与 Aspect 的联合外框
  $ 连接拖动分隔条、项目选择与刷新

```
