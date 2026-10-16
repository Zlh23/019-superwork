# 项目与阅读位置

实现 Interface：`useContextController()`

实现文件：`UI ENV/src/Context/**`、`UI ENV/src/shared/bridge/appBridge.ts`、`UI ENV/src/shared/domainColors.ts`、`UI ENV/src/shared/environmentDisplay.ts`

## 项目读取与并发隔离

项目切换递增请求代数，并立即清除旧项目的 Focus 和快照；旧请求不能覆盖新项目，失败后可重试，错误与空项目保留明确状态。

## Environment 与 Domain 选择

选择父级时清除不属于该范围的 Aspect 和接口身份；恢复保存位置时逐级验证 Environment、Domain、Aspect 和接口，并清除失效祖先下的子级身份。项目间 Focus 按项目隔离。

## Aspect 与接口联动

选择 Aspect 后默认读取其首个接口；接口列表点击会写入唯一 Focus，并同步右侧接口内容。

## 伪代码

```pseudo
useContextController()
  $ 读取项目快照并校验 Alpha 1.1 版本
  $ 以请求代数隔离过期响应
  $ 同步选择和浏览器阅读位置

```
