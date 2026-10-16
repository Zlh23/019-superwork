# 基础文档读取

实现 Interface：`readProject()`

## 读取唯一项目 JSON 并生成快照模型

- 每个项目只从 `_docs/project.json` 读取结构数据；Markdown 结构文件不参与运行时读取。
- JSON 使用受支持的 `schemaVersion`，并包含 Project、Environment、Domain、Aspect、接口文字和源码归属映射。
- Aspect 的 `featureGroups` 直接提供卡片组及其 Feature 列表；不从开发 spec 推导或补充项目数据。
- 接口项的 `markdown` 字段完整保留，由 UI 单独按 Markdown 渲染，与 Aspect 的 Feature 数据分开。
- 源码归属读取 JSON 顶层的 `sourceOwnership`，但不把它暴露到 App Bridge 快照。

## 验证输入边界并保持读取隔离

- JSON 必须是普通对象，版本及必需字段类型不符时返回明确读取错误。
- 只读取固定文件 `_docs/project.json`；文件必须位于文档目录内且不能是符号链接。
- Feature Group 至少包含一个 Feature；接口文字不得串入 Aspect 内容。
- 项目读取及随后源码检查使用的文件缓存只在当前同步请求内复用，不跨请求共享。
