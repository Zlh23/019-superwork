# 项目与阅读位置

实现 Interface：`useContextController()`

## 项目读取与并发隔离

- 项目切换会递增请求代数，并立即清除旧项目的 Focus 和快照。
- 过期请求不能覆盖新项目的读取结果。
- 失败请求可以重试，错误和空项目都有明确状态。

## Environment 与 Domain 选择

- 选择父级时会清除不属于该范围的子级选择。
- 恢复保存位置时会逐级验证 Environment、Domain、Aspect 和接口。
- 祖先选择失效时，其下级选择也会清除。
- Focus 按项目隔离。

## Aspect 与接口联动

- 选择 Aspect 后默认选中其首个接口。
- 点击接口会更新唯一 Focus，并同步右侧接口内容。
