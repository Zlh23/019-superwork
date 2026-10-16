# 最小工作台

实现 Interface：`DocumentWorkbench()`


## 连续浏览 Environment、Domain、Aspect、Feature Group、源码与接口 README

- 左侧区域展示 Environment 和 Domain。
- 中间区域展示 Aspect 和 Feature Group 卡片。
- 右侧上方横向并列展示源码树和接口列表，下方展示所选接口的 README 内容。

## Domain 与 Aspect 作为连续外框呈现，Environment 位于框外

- Domain 和 Aspect 共用一个连续外框。
- Environment 显示在联合外框之外。
- 栏宽或高度改变后，外框会重新测量边界。

## 调整各阅读区域尺寸并保存与恢复比例

- 左右栏宽度可以调整。
- Environment 与 Domain 的高度可以分别调整。
- 右侧接口栏将源码树与接口列表横向并列放在 README 上方，各区域在可用空间内滚动。
- 布局会保存各区域的比例，不会保存图形状态。
