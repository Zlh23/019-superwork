# 项目与阅读位置

实现 Interface：`useContextController()`

## 切换项目时清除旧 Focus 并阻止旧请求覆盖新项目

- 项目切换会递增请求代数，并立即清除旧项目的 Focus 和快照。
- 过期请求不能覆盖新项目的读取结果。
- 失败请求可以重试，错误和空项目都有明确状态。

## 只恢复当前项目中有效的阅读位置

- 选择父级时会清除不属于该范围的子级选择。
- 恢复保存位置时会逐级验证 Environment、Domain、Aspect 和接口。
- Aspect 的保存身份使用完整 path：`Environment//Domain//Aspect`，不依赖 Markdown 文件名。
- 祖先选择失效时，其下级选择也会清除。
- Focus 按项目隔离。

## 选中 Aspect 后同步显示其接口说明

- 选择 Aspect 后默认选中其首个接口。
- 点击接口会更新唯一 Focus，并同步右侧接口内容。
