# 最小工作台

实现 Interface：`DocumentWorkbench()`


## 六项结构的阅读布局

- 左侧区域展示 Environment 和 Domain。
- 中间区域展示 Aspect、Feature Group 卡片、源码及接口列表。
- 右侧区域展示所选接口的 README 内容。

## Domain 与 Aspect 联合外框

- Domain 和 Aspect 共用一个连续外框。
- Environment 显示在联合外框之外。
- 栏宽或高度改变后，外框会重新测量边界。

## 拖动与布局保存

- 左右栏宽度可以调整。
- Environment 与 Domain 的高度可以分别调整。
- Feature Group 与源码区域的高度可以调整。
- 布局会保存各区域的比例，不会保存图形状态。
